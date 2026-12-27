import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const appId = 'app.gereh.puzzle';
const javaDir = join('android', 'app', 'src', 'main', 'java', ...appId.split('.'));
await mkdir(javaDir, { recursive: true });

// F-Droid build variant (GEREH_FDROID=1): F-Droid delivers updates itself, so
// no updater plugin, install/notification/foreground-service permissions,
// WorkManager dependency or receivers are added, and the Capacitor template's
// INTERNET permission is removed (the game is fully offline). The generated
// project's versionCode/versionName are set from src/version.js so the
// F-Droid build recipe needs no signing init script. The default GitHub
// build below is unchanged.
if (process.env.GEREH_FDROID === '1') {
  const { VERSION } = await import('../src/version.js');
  const { getAndroidVersionMetadata } = await import('./android-version.mjs');
  const { versionName, versionCode } = getAndroidVersionMetadata(VERSION);

  await writeFile(join(javaDir, 'MainActivity.java'), [
    'package app.gereh.puzzle;',
    '',
    'import com.getcapacitor.BridgeActivity;',
    '',
    'public class MainActivity extends BridgeActivity {}',
    '',
  ].join('\n'));

  const manifestPath = join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
  let manifest = await readFile(manifestPath, 'utf8');
  manifest = manifest.replace(
    /\s*<uses-permission android:name="android\.permission\.INTERNET" \/>/,
    '',
  );
  await writeFile(manifestPath, manifest);

  const gradlePath = join('android', 'app', 'build.gradle');
  let gradle = await readFile(gradlePath, 'utf8');
  gradle = gradle
    .replace(/versionCode \d+/, 'versionCode ' + versionCode)
    .replace(/versionName "[^"]*"/, 'versionName "' + versionName + '"');
  await writeFile(gradlePath, gradle);

  console.log('F-Droid variant: no updater, no INTERNET permission, version '
    + versionName + ' (' + versionCode + ').');
  process.exit(0);
}

const mainActivity = `package app.gereh.puzzle;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GerehUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        GerehUpdateManager.captureUpdateIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        GerehUpdateManager.captureUpdateIntent(this, intent);
    }
}
`;

const updateManager = `package app.gereh.puzzle;

import android.Manifest;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONArray;
import org.json.JSONObject;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

/**
 * Shared native update logic used by the Capacitor plugin, the periodic
 * WorkManager check and the download-complete receiver.
 *
 * Trust boundary: the only network endpoints ever contacted are the public
 * GitHub releases API for this repository and the exact release-asset URLs
 * derived from a validated vX.Y.Z tag. Anything else is rejected.
 */
public final class GerehUpdateManager {
    static final String PREFS = "gereh_updater";
    static final String CHANNEL_ID = "gereh_updates";
    static final String WORK_NAME = "gereh-update-check";
    static final String VERIFY_RETRY_WORK_NAME = "gereh-update-verify-retry";
    static final String DOWNLOAD_RETRY_WORK_NAME = "gereh-update-download-retry";
    static final String DOWNLOAD_WORK_NAME = "gereh-update-download";
    static final String ENGINE_PARALLEL = "parallel";
    static final int NOTIFICATION_DOWNLOAD = 2404;
    static final String RETRY_MODE_KEY = "gereh_retry_mode";
    static final String RETRY_MODE_VERIFY = "verify";
    static final String RETRY_MODE_DOWNLOAD = "download";
    static final int MAX_AUTO_DOWNLOAD_RETRIES = 3;
    static final String EXTRA_UPDATE_ACTION = "gereh_update_action";
    static final String EXTRA_UPDATE_VERSION = "gereh_update_version";
    static final String RELEASES_API =
        "https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest";
    static final String DOWNLOAD_PREFIX =
        "https://github.com/mehditofighi73/gereh-android/releases/download/";
    static final long REMIND_INTERVAL_MS = 3L * 24L * 60L * 60L * 1000L;

    private static final int NOTIFICATION_AVAILABLE = 2401;
    private static final int NOTIFICATION_READY = 2402;
    private static final int NOTIFICATION_FAILED = 2403;
    private static final Pattern TAG_PATTERN =
        Pattern.compile("^v(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$");
    private static final Pattern APK_PATTERN =
        Pattern.compile("^gereh-v([0-9]+[.][0-9]+[.][0-9]+)-android[.]apk$");

    private GerehUpdateManager() {}

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static DownloadManager downloadManager(Context context) {
        return (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
    }

    // ── preferences mirrored from the web layer ──────────────────────────

    static boolean autoCheckEnabled(Context context) {
        return preferences(context).getBoolean("auto_check", true);
    }

    static boolean autoDownloadEnabled(Context context) {
        return preferences(context).getBoolean("auto_download", true);
    }

    static boolean meteredDownloadAllowed(Context context) {
        return preferences(context).getBoolean("allow_metered", false);
    }

    static boolean isEnglish(Context context) {
        return "en".equals(preferences(context).getString("lang", "fa"));
    }

    static boolean isSnoozed(Context context, String version) {
        SharedPreferences prefs = preferences(context);
        return version != null
            && version.equals(prefs.getString("snoozed_version", null))
            && System.currentTimeMillis() < prefs.getLong("snoozed_until", 0L);
    }

    // ── scheduling ───────────────────────────────────────────────────────

    static void schedulePeriodicChecks(Context context) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                GerehUpdateWorker.class, 12, TimeUnit.HOURS)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.MINUTES)
            .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request);
    }

    static void cancelPeriodicChecks(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
    }

    /**
     * One-time checksum re-verification after a transient network failure.
     * The downloaded APK is kept; only the tiny checksum fetch is retried,
     * with WorkManager exponential backoff on any connected network.
     */
    static void scheduleVerifyRetry(Context context) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(
                GerehUpdateRetryWorker.class)
            .setConstraints(constraints)
            .setInputData(new Data.Builder()
                .putString(RETRY_MODE_KEY, RETRY_MODE_VERIFY)
                .build())
            .setInitialDelay(30, TimeUnit.SECONDS)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(
            VERIFY_RETRY_WORK_NAME, ExistingWorkPolicy.KEEP, request);
    }

    /**
     * Bounded automatic re-download after a transient DownloadManager
     * failure. Respects the metered preference through the network
     * constraint: unmetered-only unless the user allowed mobile data.
     */
    static void scheduleDownloadRetry(Context context, int attempt) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(meteredDownloadAllowed(context)
                ? NetworkType.CONNECTED : NetworkType.UNMETERED)
            .build();
        long delayMinutes = attempt <= 1 ? 1L : attempt == 2 ? 5L : 15L;
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(
                GerehUpdateRetryWorker.class)
            .setConstraints(constraints)
            .setInputData(new Data.Builder()
                .putString(RETRY_MODE_KEY, RETRY_MODE_DOWNLOAD)
                .build())
            .setInitialDelay(delayMinutes, TimeUnit.MINUTES)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(
            DOWNLOAD_RETRY_WORK_NAME, ExistingWorkPolicy.KEEP, request);
    }

    static void cancelRetryWork(Context context) {
        WorkManager workManager = WorkManager.getInstance(context);
        workManager.cancelUniqueWork(VERIFY_RETRY_WORK_NAME);
        workManager.cancelUniqueWork(DOWNLOAD_RETRY_WORK_NAME);
    }

    // ── network / version helpers ────────────────────────────────────────

    static boolean isConnected(Context context) {
        ConnectivityManager connectivity =
            (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivity == null) return false;
        if (Build.VERSION.SDK_INT < 23) return true;
        NetworkCapabilities capabilities =
            connectivity.getNetworkCapabilities(connectivity.getActiveNetwork());
        return capabilities != null
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    static boolean isMetered(Context context) {
        ConnectivityManager connectivity =
            (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        return connectivity != null && connectivity.isActiveNetworkMetered();
    }

    static String installedVersion(Context context) {
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                return context.getPackageManager().getPackageInfo(
                    context.getPackageName(), PackageManager.PackageInfoFlags.of(0)).versionName;
            }
            return context.getPackageManager()
                .getPackageInfo(context.getPackageName(), 0).versionName;
        } catch (Exception error) {
            return null;
        }
    }

    /** Returns negative/zero/positive like a semver core comparison. */
    static int compareVersions(String left, String right) {
        int[] a = parseCore(left);
        int[] b = parseCore(right);
        if (a == null || b == null) return 0;
        for (int i = 0; i < 3; i++) {
            if (a[i] != b[i]) return a[i] < b[i] ? -1 : 1;
        }
        return 0;
    }

    private static int[] parseCore(String version) {
        if (version == null) return null;
        Matcher matcher = TAG_PATTERN.matcher(version.startsWith("v") ? version : "v" + version);
        if (!matcher.matches()) return null;
        return new int[] {
            Integer.parseInt(matcher.group(1)),
            Integer.parseInt(matcher.group(2)),
            Integer.parseInt(matcher.group(3)),
        };
    }

    static boolean isTrustedApk(String url, String fileName) {
        if (url == null || fileName == null) return false;
        Matcher matcher = APK_PATTERN.matcher(fileName);
        if (!matcher.matches()) return false;
        String expected = DOWNLOAD_PREFIX + "v" + matcher.group(1) + "/" + fileName;
        return expected.equals(url);
    }

    static String versionFromFileName(String fileName) {
        if (fileName == null) return null;
        Matcher matcher = APK_PATTERN.matcher(fileName);
        return matcher.matches() ? matcher.group(1) : null;
    }

    static String checksumUrlFor(String apkUrl, String fileName) {
        if (!isTrustedApk(apkUrl, fileName)) return null;
        return apkUrl.substring(0, apkUrl.length() - fileName.length())
            + fileName.replace("-android.apk", "-android-apk.sha256");
    }

    static boolean isTransientHttpStatus(int status) {
        return status == 403 || status == 408 || status == 425 || status == 429
            || (status >= 500 && status <= 599);
    }

    static final class Release {
        String version;
        String apkName;
        String apkUrl;
        String checksumUrl;
    }

    /**
     * Fetches and strictly validates the latest stable release.
     * Returns null when there is no usable stable release (draft,
     * prerelease, bad tag, missing/untrusted assets, permanent HTTP
     * error); throws on transient failure (network, 403/429 rate limit,
     * 408/425, GitHub 5xx) so WorkManager can retry with backoff.
     */
    static Release fetchLatestRelease() throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(RELEASES_API).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "Gereh-Android-Updater");
            int responseCode = connection.getResponseCode();
            if (responseCode != 200) {
                if (isTransientHttpStatus(responseCode)) {
                    throw new IOException(
                        "Transient GitHub release check failure: HTTP " + responseCode);
                }
                return null;
            }
            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }
            JSONObject release = new JSONObject(body.toString());
            if (release.optBoolean("draft", true) || release.optBoolean("prerelease", true)) {
                return null;
            }
            String tag = release.optString("tag_name", "");
            Matcher tagMatcher = TAG_PATTERN.matcher(tag);
            if (!tagMatcher.matches()) return null;
            String version = tag.substring(1);
            String apkName = "gereh-" + tag + "-android.apk";
            String checksumName = "gereh-" + tag + "-android-apk.sha256";
            String expectedApkUrl = DOWNLOAD_PREFIX + tag + "/" + apkName;
            String expectedChecksumUrl = DOWNLOAD_PREFIX + tag + "/" + checksumName;
            JSONArray assets = release.optJSONArray("assets");
            if (assets == null) return null;
            boolean apkFound = false;
            boolean checksumFound = false;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null) continue;
                String name = asset.optString("name", "");
                String url = asset.optString("browser_download_url", "");
                if (apkName.equals(name) && expectedApkUrl.equals(url)) apkFound = true;
                if (checksumName.equals(name) && expectedChecksumUrl.equals(url)) checksumFound = true;
            }
            if (!apkFound || !checksumFound) return null;
            Release result = new Release();
            result.version = version;
            result.apkName = apkName;
            result.apkUrl = expectedApkUrl;
            result.checksumUrl = expectedChecksumUrl;
            return result;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    // ── download lifecycle ───────────────────────────────────────────────

    static boolean isParallelDownload(Context context, long downloadId) {
        SharedPreferences prefs = preferences(context);
        return downloadId > 0
            && downloadId == prefs.getLong("download_id", -1L)
            && ENGINE_PARALLEL.equals(prefs.getString("download_engine", null));
    }

    static File downloadDir(Context context) {
        File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        return dir != null ? dir : context.getFilesDir();
    }

    static File apkFile(Context context, String fileName) {
        return new File(downloadDir(context), fileName);
    }

    static File partFile(Context context, String fileName) {
        return new File(downloadDir(context), fileName + ".part");
    }

    static void deleteQuietly(File file) {
        if (file != null) {
            try { file.delete(); } catch (Exception ignored) {}
        }
    }

    /** Progress notification shown by the foreground download worker. */
    static Notification downloadProgressNotification(
            Context context, String version, long done, long total) {
        boolean english = isEnglish(context);
        String title = english
            ? "Downloading Gereh " + version
            : "در حال دانلود نسخهٔ " + version + " گره";
        NotificationCompat.Builder builder = baseNotification(context)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(title)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setContentIntent(updateIntent(context, "update", version, 6));
        if (total > 0) {
            int percent = (int) Math.min(100, done * 100 / total);
            builder.setProgress(100, percent, false)
                .setContentText(percent + "%");
        } else {
            builder.setProgress(0, 0, true);
        }
        return builder.build();
    }

    static void cancelDownloadNotification(Context context) {
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(NOTIFICATION_DOWNLOAD);
    }

    /**
     * Schedules the parallel ranged download. The network constraint
     * encodes the metered rule: unmetered-only unless the user allowed
     * mobile data (an explicit tap passes allowMetered=true). Unique
     * work with KEEP so re-scheduling can never restart a live download;
     * the explicit-override path cancels first, then re-schedules, and
     * the worker resumes from the partial file.
     */
    static void scheduleDownloadWork(Context context, boolean allowMetered) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(allowMetered
                ? NetworkType.CONNECTED : NetworkType.UNMETERED)
            .build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(
                GerehDownloadWorker.class)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(
            DOWNLOAD_WORK_NAME, ExistingWorkPolicy.KEEP, request);
    }

    static int downloadStatus(Context context, long downloadId) {
        if (downloadId <= 0) return -1;
        if (isParallelDownload(context, downloadId)) {
            return preferences(context).getInt(
                "download_status_code", DownloadManager.STATUS_PENDING);
        }
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = downloadManager(context).query(query)) {
            if (cursor == null || !cursor.moveToFirst()) return -1;
            return cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
        } catch (Exception error) {
            return -1;
        }
    }

    static int downloadReason(Context context, long downloadId) {
        if (downloadId <= 0) return 0;
        if (isParallelDownload(context, downloadId)) {
            return preferences(context).getInt("download_reason_code", 0);
        }
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = downloadManager(context).query(query)) {
            if (cursor == null || !cursor.moveToFirst()) return 0;
            return cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
        } catch (Exception error) {
            return 0;
        }
    }

    /**
     * Starts (or reuses) the update download for a trusted APK.
     *
     * Downloads run through GerehDownloadWorker: four parallel ranged
     * connections with resume from a partial file, because a single
     * DownloadManager connection is throttled to a few KB/s on some
     * routes (a 4 MB APK taking 10-15 minutes). The JS contract is
     * unchanged: a download id plus DownloadManager-style status/reason
     * codes and byte counts in preferences.
     *
     * Reuse is deliberately narrow: same file/version only, in-flight or
     * paused entries, and completed files that are ready or awaiting
     * checksum re-verification. A completed file already marked failed
     * (checksum mismatch) and any different version are always replaced,
     * so a retry can never install or re-verify a stale file. An
     * explicit user tap wins over a metered-blocked queue entry by
     * re-scheduling with mobile data allowed; the partial file and
     * segment progress are kept, so it resumes instead of restarting.
     * A legacy DownloadManager entry from an older app version is reused
     * as-is unless the explicit override replaces it.
     */
    static long enqueueDownload(Context context, String url, String fileName,
                                String checksumUrl, boolean allowMetered,
                                boolean explicitUserAction) {
        if (!isTrustedApk(url, fileName)) return -1L;
        String version = versionFromFileName(fileName);
        String expectedChecksum = checksumUrlFor(url, fileName);
        if (checksumUrl != null && !checksumUrl.equals(expectedChecksum)) return -1L;

        SharedPreferences prefs = preferences(context);
        long existingId = prefs.getLong("download_id", -1L);
        String existingFile = prefs.getString("file_name", null);
        boolean sameVersion = version != null
            && version.equals(prefs.getString("download_version", null));
        boolean sameFile = sameVersion && fileName.equals(existingFile);
        boolean parallel = ENGINE_PARALLEL.equals(prefs.getString("download_engine", null));

        if (existingId > 0 && sameFile) {
            int status = downloadStatus(context, existingId);
            String state = prefs.getString("download_state", "none");
            boolean reusable = status == DownloadManager.STATUS_PENDING
                || status == DownloadManager.STATUS_RUNNING
                || status == DownloadManager.STATUS_PAUSED
                || (status == DownloadManager.STATUS_SUCCESSFUL
                    && !"failed".equals(state));
            boolean meteredBlocked = !prefs.getBoolean("download_allow_metered", false);
            boolean explicitOverride = explicitUserAction && allowMetered && meteredBlocked
                && status != DownloadManager.STATUS_SUCCESSFUL;
            if (reusable && !explicitOverride) {
                if (parallel && (status == DownloadManager.STATUS_PENDING
                        || status == DownloadManager.STATUS_PAUSED)) {
                    // Re-arm the worker in case it was lost (process death,
                    // constraint change); KEEP makes this a no-op if live.
                    scheduleDownloadWork(context,
                        prefs.getBoolean("download_allow_metered", false));
                }
                return existingId;
            }
            if (explicitOverride && parallel) {
                // Resume the same partial download on mobile data.
                WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD_WORK_NAME);
                prefs.edit()
                    .putBoolean("download_allow_metered", true)
                    .putInt("download_status_code", DownloadManager.STATUS_PENDING)
                    .putInt("download_reason_code", 0)
                    .putString("download_state", "downloading")
                    .putLong("download_generation",
                        prefs.getLong("download_generation", 0L) + 1)
                    .apply();
                scheduleDownloadWork(context, true);
                return existingId;
            }
            // Replace: legacy entry, failed file, or explicit override of
            // a legacy DownloadManager queue entry.
            if (parallel) {
                WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD_WORK_NAME);
                deleteQuietly(partFile(context, fileName));
                deleteQuietly(apkFile(context, fileName));
            } else {
                downloadManager(context).remove(existingId);
            }
        } else if (existingId > 0) {
            if (parallel) {
                WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD_WORK_NAME);
                if (existingFile != null) deleteQuietly(partFile(context, existingFile));
            } else {
                downloadManager(context).remove(existingId);
            }
        }

        if (explicitUserAction) {
            // A manual tap supersedes any scheduled automatic retry and
            // earns a fresh bounded-retry budget for this version.
            WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD_RETRY_WORK_NAME);
        }
        // Transient-failure retries of the same version resume the partial
        // file; anything else starts clean.
        boolean resumePartial = sameFile
            && "retry-waiting".equals(prefs.getString("download_state", "none"));
        if (!resumePartial) {
            deleteQuietly(partFile(context, fileName));
            deleteQuietly(apkFile(context, fileName));
        }
        long id = 1000000000L + (System.currentTimeMillis() % 1000000000L);
        SharedPreferences.Editor editor = prefs.edit()
            .putLong("download_id", id)
            .putString("download_engine", ENGINE_PARALLEL)
            .putString("file_name", fileName)
            .putString("download_version", version)
            .putString("download_url", url)
            .putString("download_checksum_url", expectedChecksum)
            .putBoolean("download_allow_metered", allowMetered)
            .putString("download_state", "downloading")
            .putInt("download_status_code",
                !allowMetered && isMetered(context)
                    ? DownloadManager.STATUS_PAUSED
                    : DownloadManager.STATUS_PENDING)
            .putInt("download_reason_code",
                !allowMetered && isMetered(context)
                    ? DownloadManager.PAUSED_QUEUED_FOR_WIFI : 0)
            .putLong("download_generation",
                prefs.getLong("download_generation", 0L) + 1)
            .remove("download_failure_kind")
            .remove("download_failure_reason")
            .remove("download_failure_handled_id")
            .remove("download_failure_handled_reason");
        if (!resumePartial) {
            editor.putLong("download_bytes_done", 0L)
                .putLong("download_bytes_total", -1L)
                .remove("download_segments");
        }
        if (explicitUserAction || !sameVersion) {
            editor.putString("download_retry_version", version)
                .putInt("download_retry_attempt", 0);
        }
        if (!sameVersion) {
            editor.remove("last_failure_notified_key")
                .remove("last_ready_notified_version");
        }
        editor.apply();
        scheduleDownloadWork(context, allowMetered);
        return id;
    }

    static void clearDownload(Context context, boolean removeFile) {
        SharedPreferences prefs = preferences(context);
        long id = prefs.getLong("download_id", -1L);
        String fileName = prefs.getString("file_name", null);
        boolean parallel = ENGINE_PARALLEL.equals(prefs.getString("download_engine", null));
        cancelRetryWork(context);
        WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD_WORK_NAME);
        cancelDownloadNotification(context);
        prefs.edit()
            .remove("download_id")
            .remove("file_name")
            .remove("download_version")
            .remove("download_url")
            .remove("download_checksum_url")
            .remove("download_allow_metered")
            .remove("download_state")
            .remove("download_failure_kind")
            .remove("download_failure_reason")
            .remove("download_failure_handled_id")
            .remove("download_failure_handled_reason")
            .remove("download_retry_version")
            .remove("download_retry_attempt")
            .remove("download_engine")
            .remove("download_status_code")
            .remove("download_reason_code")
            .remove("download_bytes_done")
            .remove("download_bytes_total")
            .remove("download_segments")
            .putLong("download_generation",
                prefs.getLong("download_generation", 0L) + 1)
            .apply();
        if (removeFile && parallel && fileName != null) {
            deleteQuietly(partFile(context, fileName));
            deleteQuietly(apkFile(context, fileName));
        } else if (removeFile && id > 0) {
            downloadManager(context).remove(id);
        }
    }

    // ── download failure classification + bounded automatic retry ───────

    static boolean isTransientDownloadFailure(int reason) {
        if (reason >= 500 && reason <= 599) return true;
        return reason == DownloadManager.ERROR_HTTP_DATA_ERROR
            || reason == DownloadManager.ERROR_CANNOT_RESUME
            || reason == DownloadManager.ERROR_UNKNOWN;
    }

    static String downloadFailureKind(int reason) {
        if (reason >= 500 && reason <= 599) return "http-server";
        if (reason >= 400 && reason <= 499) return "http-client";
        if (reason == DownloadManager.ERROR_HTTP_DATA_ERROR) return "http-data";
        if (reason == DownloadManager.ERROR_CANNOT_RESUME) return "cannot-resume";
        if (reason == DownloadManager.ERROR_INSUFFICIENT_SPACE) return "insufficient-space";
        if (reason == DownloadManager.ERROR_DEVICE_NOT_FOUND) return "device-not-found";
        if (reason == DownloadManager.ERROR_FILE_ALREADY_EXISTS) return "file-exists";
        if (reason == DownloadManager.ERROR_FILE_ERROR) return "file-error";
        if (reason == DownloadManager.ERROR_TOO_MANY_REDIRECTS) return "too-many-redirects";
        if (reason == DownloadManager.ERROR_UNHANDLED_HTTP_CODE) return "unhandled-http";
        return "unknown";
    }

    static final class DownloadFailureOutcome {
        boolean retryScheduled;
        boolean transientFailure;
        boolean exhausted;
        String kind;
        int attempt;
    }

    /**
     * Records a DownloadManager failure exactly once per download entry
     * (receiver, worker and foreground polling may all observe it) and
     * either schedules a bounded automatic retry for transient reasons or
     * settles into a permanent failed state with one deduped notification.
     * Paused/waiting states are not failures and never reach this method.
     */
    static DownloadFailureOutcome handleDownloadFailure(
            Context context, long downloadId, int reason) {
        SharedPreferences prefs = preferences(context);
        DownloadFailureOutcome outcome = new DownloadFailureOutcome();
        outcome.kind = downloadFailureKind(reason);
        outcome.transientFailure = isTransientDownloadFailure(reason);
        String version = prefs.getString("download_version", null);
        if (downloadId <= 0 || downloadId != prefs.getLong("download_id", -1L)) {
            outcome.attempt = prefs.getInt("download_retry_attempt", 0);
            return outcome;
        }
        boolean alreadyHandled = downloadId
                == prefs.getLong("download_failure_handled_id", -1L)
            && reason == prefs.getInt("download_failure_handled_reason", Integer.MIN_VALUE);
        int attempt = version != null
                && version.equals(prefs.getString("download_retry_version", null))
            ? prefs.getInt("download_retry_attempt", 0) : 0;
        outcome.attempt = attempt;
        if (alreadyHandled) {
            outcome.retryScheduled = "retry-waiting".equals(
                prefs.getString("download_state", "none"));
            outcome.exhausted = outcome.transientFailure
                && attempt >= MAX_AUTO_DOWNLOAD_RETRIES;
            return outcome;
        }

        boolean mayAutoRetry = outcome.transientFailure
            && attempt < MAX_AUTO_DOWNLOAD_RETRIES
            && autoDownloadEnabled(context)
            && !isSnoozed(context, version);
        outcome.exhausted = outcome.transientFailure
            && attempt >= MAX_AUTO_DOWNLOAD_RETRIES;
        if (mayAutoRetry) {
            int nextAttempt = attempt + 1;
            outcome.attempt = nextAttempt;
            outcome.retryScheduled = true;
            prefs.edit()
                .putString("download_state", "retry-waiting")
                .putString("download_failure_kind", outcome.kind)
                .putInt("download_failure_reason", reason)
                .putLong("download_failure_handled_id", downloadId)
                .putInt("download_failure_handled_reason", reason)
                .putString("download_retry_version", version)
                .putInt("download_retry_attempt", nextAttempt)
                .apply();
            scheduleDownloadRetry(context, nextAttempt);
            return outcome;
        }

        // Permanent failure, exhausted retries, or automatic retry not
        // permitted by preferences: remove the partial entry so a manual
        // retry always downloads fresh, and notify at most once.
        if (isParallelDownload(context, downloadId)) {
            String failedFile = prefs.getString("file_name", null);
            if (failedFile != null) {
                deleteQuietly(partFile(context, failedFile));
                deleteQuietly(apkFile(context, failedFile));
            }
            prefs.edit()
                .putInt("download_status_code", DownloadManager.STATUS_FAILED)
                .putInt("download_reason_code", reason)
                .apply();
        } else {
            downloadManager(context).remove(downloadId);
        }
        prefs.edit()
            .remove("download_id")
            .remove("file_name")
            .putString("download_state", "failed")
            .putString("download_failure_kind", outcome.kind)
            .putInt("download_failure_reason", reason)
            .putLong("download_failure_handled_id", downloadId)
            .putInt("download_failure_handled_reason", reason)
            .apply();
        if (!isSnoozed(context, version)) {
            notifyDownloadFailed(context, version, outcome.kind, reason);
        }
        return outcome;
    }

    /** Tri-state checksum verification outcome. */
    enum VerificationResult {
        VALID,
        MISMATCH,
        TRANSIENT_ERROR
    }

    private static VerificationResult recordVerificationMismatch(
            Context context, long downloadId) {
        if (isParallelDownload(context, downloadId)) {
            String badFile = preferences(context).getString("file_name", null);
            if (badFile != null) {
                deleteQuietly(partFile(context, badFile));
                deleteQuietly(apkFile(context, badFile));
            }
        } else {
            downloadManager(context).remove(downloadId);
        }
        preferences(context).edit()
            .remove("download_id")
            .remove("file_name")
            .putString("download_state", "failed")
            .putString("download_failure_kind", "mismatch")
            .apply();
        return VerificationResult.MISMATCH;
    }

    private static VerificationResult recordVerificationTransient(Context context) {
        // Keep the downloaded APK and every preference needed to re-verify
        // it later; a network error must never delete a good download.
        preferences(context).edit()
            .putString("download_state", "verify-pending")
            .putString("download_failure_kind", "verify-transient")
            .apply();
        return VerificationResult.TRANSIENT_ERROR;
    }

    /**
     * Fetches the published checksum line with a few short in-call retries
     * for transient network/HTTP failures. Returns null on transient
     * failure; throws IllegalStateException for a published checksum file
     * that is malformed or names a different APK (a real mismatch).
     */
    private static String fetchExpectedChecksum(String checksumUrl, String apkFileName) {
        for (int attempt = 0; attempt < 3; attempt++) {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(checksumUrl).openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setRequestProperty("Accept", "text/plain");
                connection.setRequestProperty("User-Agent", "Gereh-Android-Updater");
                int responseCode = connection.getResponseCode();
                if (responseCode != 200) {
                    if (isTransientHttpStatus(responseCode) || responseCode == 404) {
                        // 404 can be brief asset-propagation lag right
                        // after a release is published.
                        sleepQuietly(500L * (attempt + 1));
                        continue;
                    }
                    throw new IllegalStateException(
                        "Published checksum unavailable: HTTP " + responseCode);
                }
                String checksumLine;
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                    checksumLine = reader.readLine();
                }
                if (checksumLine == null
                        || !checksumLine.matches("(?i)^[a-f0-9]{64}[ ]+[*]?.+$")) {
                    throw new IllegalStateException("Published checksum file is malformed.");
                }
                String[] parts = checksumLine.trim().split("[ ]+", 2);
                if (parts.length != 2 || !parts[1].trim().equals(apkFileName)) {
                    throw new IllegalStateException(
                        "Published checksum names a different APK.");
                }
                return parts[0].toLowerCase();
            } catch (IllegalStateException error) {
                throw error;
            } catch (Exception error) {
                sleepQuietly(500L * (attempt + 1));
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        return null;
    }

    private static void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        }
    }

    /**
     * Verifies the downloaded APK against the published SHA-256 checksum.
     * Must be called off the main thread.
     *
     * - VALID: state becomes ready; retry bookkeeping is reset.
     * - MISMATCH (hash differs, or the published checksum is malformed /
     *   names another file): the APK is deleted, state becomes failed, and
     *   a retry downloads fresh.
     * - TRANSIENT_ERROR (checksum fetch network/HTTP failure, or the APK
     *   could not be read): the APK and prefs are kept, state becomes
     *   verify-pending, and a background re-verification is scheduled
     *   unless the caller is already that retry work.
     */
    static VerificationResult verifyDownloadedSha256(
            Context context, long downloadId, String checksumUrl, String apkFileName) {
        return verifyDownloadedSha256(context, downloadId, checksumUrl, apkFileName, true);
    }

    static VerificationResult verifyDownloadedSha256(
            Context context, long downloadId, String checksumUrl, String apkFileName,
            boolean scheduleRetryOnTransient) {
        String expectedChecksumUrl = null;
        Matcher apkMatcher = apkFileName == null ? null : APK_PATTERN.matcher(apkFileName);
        if (apkMatcher != null && apkMatcher.matches()) {
            expectedChecksumUrl = DOWNLOAD_PREFIX + "v" + apkMatcher.group(1) + "/"
                + apkFileName.replace("-android.apk", "-android-apk.sha256");
        }
        if (downloadId <= 0 || expectedChecksumUrl == null
                || !expectedChecksumUrl.equals(checksumUrl)) {
            // An untrusted/misdirected request says nothing about the file
            // on disk: never install it, but do not delete it either.
            return recordVerificationTransient(context);
        }
        String expected;
        try {
            expected = fetchExpectedChecksum(checksumUrl, apkFileName);
        } catch (IllegalStateException error) {
            return recordVerificationMismatch(context, downloadId);
        }
        if (expected == null) {
            VerificationResult result = recordVerificationTransient(context);
            if (scheduleRetryOnTransient) scheduleVerifyRetry(context);
            return result;
        }
        try {
            InputStream apkStream;
            if (isParallelDownload(context, downloadId)) {
                File apk = apkFile(context, apkFileName);
                if (!apk.isFile() || apk.length() == 0) {
                    VerificationResult result = recordVerificationTransient(context);
                    if (scheduleRetryOnTransient) scheduleVerifyRetry(context);
                    return result;
                }
                apkStream = new FileInputStream(apk);
            } else {
                Uri apkUri = downloadManager(context).getUriForDownloadedFile(downloadId);
                if (apkUri == null) {
                    VerificationResult result = recordVerificationTransient(context);
                    if (scheduleRetryOnTransient) scheduleVerifyRetry(context);
                    return result;
                }
                apkStream = context.getContentResolver().openInputStream(apkUri);
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = apkStream) {
                if (input == null) {
                    VerificationResult result = recordVerificationTransient(context);
                    if (scheduleRetryOnTransient) scheduleVerifyRetry(context);
                    return result;
                }
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
            }
            StringBuilder actual = new StringBuilder();
            for (byte value : digest.digest()) {
                actual.append(String.format("%02x", value & 0xff));
            }
            if (!actual.toString().equals(expected)) {
                return recordVerificationMismatch(context, downloadId);
            }
            preferences(context).edit()
                .putString("download_state", "ready")
                .remove("download_failure_kind")
                .remove("download_failure_reason")
                .putInt("download_retry_attempt", 0)
                .apply();
            WorkManager.getInstance(context).cancelUniqueWork(VERIFY_RETRY_WORK_NAME);
            return VerificationResult.VALID;
        } catch (Exception error) {
            VerificationResult result = recordVerificationTransient(context);
            if (scheduleRetryOnTransient) scheduleVerifyRetry(context);
            return result;
        }
    }

    // ── notifications ────────────────────────────────────────────────────

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            isEnglish(context) ? "Gereh updates" : "به‌روزرسانی گره",
            NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(isEnglish(context)
            ? "Notifies you when a new Gereh version is ready"
            : "وقتی نسخهٔ تازهٔ گره آماده شود خبرت می‌کند");
        manager.createNotificationChannel(channel);
    }

    static boolean notificationsAllowed(Context context) {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(
                    context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        if (Build.VERSION.SDK_INT < 24) return true;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.areNotificationsEnabled();
    }

    private static PendingIntent updateIntent(Context context, String action,
                                              String version, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
            | Intent.FLAG_ACTIVITY_CLEAR_TOP
            | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra(EXTRA_UPDATE_ACTION, action);
        intent.putExtra(EXTRA_UPDATE_VERSION, version);
        return PendingIntent.getActivity(context, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void post(Context context, int id, Notification notification) {
        if (!notificationsAllowed(context)) return;
        ensureChannel(context);
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(id, notification);
    }

    private static NotificationCompat.Builder baseNotification(Context context) {
        ensureChannel(context);
        return new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
    }

    /**
     * Posts the "new version" notification at most once per version, then
     * one reminder per remind interval. Returns true when posted.
     */
    static boolean notifyUpdateAvailable(Context context, String version, boolean downloading) {
        SharedPreferences prefs = preferences(context);
        long now = System.currentTimeMillis();
        boolean sameVersion = version != null
            && version.equals(prefs.getString("last_notified_version", null));
        long lastAt = prefs.getLong("last_notified_at", 0L);
        if (sameVersion && now - lastAt < REMIND_INTERVAL_MS) return false;
        if (!notificationsAllowed(context)) return false;
        boolean english = isEnglish(context);
        String title = english
            ? "Gereh " + version + " is ready"
            : "نسخهٔ " + version + " گره آماده است";
        String text = downloading
            ? (english
                ? "The new version is downloading automatically. Tap to see progress."
                : "نسخهٔ تازه خودش در حال دانلود است؛ برای دیدن پیشرفت بزن.")
            : (english
                ? "A new version is available. Tap to download it."
                : "نسخهٔ تازه‌ای منتشر شده؛ برای دانلود بزن.");
        Notification notification = baseNotification(context)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(updateIntent(context, "update", version, 1))
            .addAction(0, english ? "Download" : "دانلود کن",
                updateIntent(context, "download", version, 2))
            .build();
        post(context, NOTIFICATION_AVAILABLE, notification);
        prefs.edit()
            .putString("last_notified_version", version)
            .putLong("last_notified_at", now)
            .apply();
        return true;
    }

    /** Ready notification at most once per version. */
    static boolean notifyReadyToInstall(Context context, String version) {
        SharedPreferences prefs = preferences(context);
        if (version != null
                && version.equals(prefs.getString("last_ready_notified_version", null))) {
            return false;
        }
        if (!notificationsAllowed(context)) return false;
        boolean english = isEnglish(context);
        String title = english
            ? "Gereh " + version + " is ready to install"
            : "نسخهٔ " + version + " گره آمادهٔ نصب است";
        String text = english
            ? "Download complete and verified. Tap to install."
            : "دانلود کامل و بررسی شد؛ برای نصب بزن.";
        Notification notification = baseNotification(context)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(updateIntent(context, "install", version, 3))
            .addAction(0, english ? "Install" : "نصب کن",
                updateIntent(context, "install", version, 4))
            .build();
        post(context, NOTIFICATION_READY, notification);
        prefs.edit().putString("last_ready_notified_version", version).apply();
        return true;
    }

    /**
     * Failure notification at most once per version + failure kind + reason,
     * so the periodic worker can never re-notify the same failure every run.
     */
    static boolean notifyDownloadFailed(
            Context context, String version, String kind, int reason) {
        SharedPreferences prefs = preferences(context);
        String key = version + "|" + kind + "|" + reason;
        if (key.equals(prefs.getString("last_failure_notified_key", null))) {
            return false;
        }
        if (!notificationsAllowed(context)) return false;
        boolean english = isEnglish(context);
        boolean verifyTransient = "verify-transient".equals(kind);
        String title = verifyTransient
            ? (english ? "Gereh update check needs a retry"
                       : "بررسی بروزرسانی گره نیازمند تلاش دوباره است")
            : (english ? "Gereh update download failed"
                       : "دانلود بروزرسانی گره ناموفق بود");
        String text = verifyTransient
            ? (english
                ? "Version " + version + " downloaded, but the file check could not "
                    + "finish because of the network. Tap to retry the check."
                : "نسخهٔ " + version + " دانلود شد، اما بررسی سلامت فایل به‌خاطر شبکه "
                    + "کامل نشد؛ برای تلاش دوباره بزن.")
            : (english
                ? "Tap to try downloading version " + version + " again."
                : "برای تلاش دوبارهٔ دانلود نسخهٔ " + version + " بزن.");
        Notification notification = baseNotification(context)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(updateIntent(context, "download", version, 5))
            .build();
        post(context, NOTIFICATION_FAILED, notification);
        prefs.edit().putString("last_failure_notified_key", key).apply();
        return true;
    }

    static boolean notifyDownloadFailed(Context context, String version) {
        return notifyDownloadFailed(context, version, "unknown", 0);
    }

    static void clearNotifications(Context context) {
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        manager.cancel(NOTIFICATION_AVAILABLE);
        manager.cancel(NOTIFICATION_READY);
        manager.cancel(NOTIFICATION_FAILED);
    }

    // ── notification tap handoff to the web layer ────────────────────────

    static void captureUpdateIntent(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(EXTRA_UPDATE_ACTION);
        if (action == null) return;
        preferences(context).edit()
            .putString("pending_action", action)
            .putString("pending_version", intent.getStringExtra(EXTRA_UPDATE_VERSION))
            .apply();
        intent.removeExtra(EXTRA_UPDATE_ACTION);
        intent.removeExtra(EXTRA_UPDATE_VERSION);
    }
}
`;

const updateWorker = `package app.gereh.puzzle;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * Periodic on-device update check (~12h, network required). Fetches only
 * the public GitHub releases API for this repository, notifies once per
 * version (with a 3-day reminder), and starts the automatic download on
 * unmetered networks when the user left that setting on.
 *
 * Transient failures (network, GitHub rate limit/5xx, checksum fetch)
 * return Result.retry() a bounded number of times; a genuinely unusable
 * release is a successful no-op. Failure/ready notifications are deduped
 * in GerehUpdateManager so this worker can never spam every run.
 */
public class GerehUpdateWorker extends Worker {
    public GerehUpdateWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        try {
            // If a previous download finished/failed while the app was
            // closed and the completion receiver was missed, settle it here.
            Result settled = settleCompletedDownload(context);
            if (settled != null) return settled;

            if (!GerehUpdateManager.autoCheckEnabled(context)) return Result.success();
            GerehUpdateManager.Release release = GerehUpdateManager.fetchLatestRelease();
            SharedPreferences prefs = GerehUpdateManager.preferences(context);
            // Only a completed check (usable release or not) earns the
            // last-check timestamp; transient failures throw before here.
            prefs.edit().putLong("last_check_at", System.currentTimeMillis()).apply();
            if (release == null) return Result.success();
            String installed = GerehUpdateManager.installedVersion(context);
            if (installed == null
                    || GerehUpdateManager.compareVersions(installed, release.version) >= 0) {
                return Result.success();
            }
            prefs.edit()
                .putString("known_version", release.version)
                .putString("known_apk_name", release.apkName)
                .putString("known_apk_url", release.apkUrl)
                .putString("known_checksum_url", release.checksumUrl)
                .apply();
            if (GerehUpdateManager.isSnoozed(context, release.version)) {
                return Result.success();
            }

            String state = prefs.getString("download_state", "none");
            boolean sameVersion = release.version.equals(
                prefs.getString("download_version", null));
            if (sameVersion && "ready".equals(state)) {
                GerehUpdateManager.notifyReadyToInstall(context, release.version);
                return Result.success();
            }
            if (sameVersion && ("verify-pending".equals(state)
                    || "retry-waiting".equals(state)
                    || "failed".equals(state))) {
                // Verify/download retries are owned by the one-time retry
                // work (or a manual tap after permanent failure); the
                // periodic check must not re-download or re-notify here.
                // Re-arm the retry work in case it ran while snoozed or
                // automatic downloads were off (unique work dedupes).
                if ("verify-pending".equals(state)) {
                    GerehUpdateManager.scheduleVerifyRetry(context);
                } else if ("retry-waiting".equals(state)
                        && GerehUpdateManager.autoDownloadEnabled(context)) {
                    GerehUpdateManager.scheduleDownloadRetry(context,
                        Math.max(1, prefs.getInt("download_retry_attempt", 1)));
                }
                return Result.success();
            }
            boolean downloading = false;
            if (GerehUpdateManager.autoDownloadEnabled(context)
                    && (!GerehUpdateManager.isMetered(context)
                        || GerehUpdateManager.meteredDownloadAllowed(context))) {
                long id = GerehUpdateManager.enqueueDownload(context, release.apkUrl,
                    release.apkName, release.checksumUrl,
                    GerehUpdateManager.meteredDownloadAllowed(context), false);
                downloading = id > 0;
            }
            GerehUpdateManager.notifyUpdateAvailable(context, release.version, downloading);
            return Result.success();
        } catch (Exception error) {
            // Transient failures retry with WorkManager backoff, bounded so
            // a long outage cannot drain the battery; the next periodic
            // run (or foreground check) tries again afterwards.
            return getRunAttemptCount() < 3 ? Result.retry() : Result.success();
        }
    }

    /**
     * Returns a Result when a completed download still needs settling and
     * that settling decides this run's outcome; null to continue checking.
     */
    private Result settleCompletedDownload(Context context) {
        SharedPreferences prefs = GerehUpdateManager.preferences(context);
        long id = prefs.getLong("download_id", -1L);
        String fileName = prefs.getString("file_name", null);
        String checksumUrl = prefs.getString("download_checksum_url", null);
        String version = prefs.getString("download_version", null);
        String state = prefs.getString("download_state", "none");
        if (id <= 0 || fileName == null || checksumUrl == null) return null;
        if ("ready".equals(state) || "failed".equals(state)
                || "retry-waiting".equals(state)) {
            return null;
        }
        int status = GerehUpdateManager.downloadStatus(context, id);
        if (status == DownloadManager.STATUS_FAILED) {
            GerehUpdateManager.handleDownloadFailure(
                context, id, GerehUpdateManager.downloadReason(context, id));
            return null;
        }
        if (status != DownloadManager.STATUS_SUCCESSFUL) return null;
        GerehUpdateManager.VerificationResult result =
            GerehUpdateManager.verifyDownloadedSha256(
                context, id, checksumUrl, fileName, false);
        if (result == GerehUpdateManager.VerificationResult.VALID) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
            return null;
        }
        if (result == GerehUpdateManager.VerificationResult.MISMATCH) {
            GerehUpdateManager.notifyDownloadFailed(context, version, "mismatch", 0);
            return null;
        }
        // Transient checksum failure: the APK is kept. Retry this work a
        // bounded number of times, then leave verify-pending state plus a
        // single deduped notification for the user/manual retry.
        if (getRunAttemptCount() < 3) return Result.retry();
        GerehUpdateManager.scheduleVerifyRetry(context);
        if (!GerehUpdateManager.isSnoozed(context, version)) {
            GerehUpdateManager.notifyDownloadFailed(
                context, version, "verify-transient", 0);
        }
        return Result.success();
    }
}
`;

const updateRetryWorker = `package app.gereh.puzzle;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * One-time bounded retries scheduled by GerehUpdateManager:
 * - verify mode re-checks the kept APK's checksum after a transient
 *   network failure, without downloading anything again;
 * - download mode re-enqueues the APK after a transient DownloadManager
 *   failure, respecting auto-download, snooze and metered preferences
 *   (the metered rule is also encoded as a WorkManager constraint).
 */
public class GerehUpdateRetryWorker extends Worker {
    public GerehUpdateRetryWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        String mode = getInputData().getString(GerehUpdateManager.RETRY_MODE_KEY);
        if (GerehUpdateManager.RETRY_MODE_VERIFY.equals(mode)) {
            return retryVerification(context);
        }
        if (GerehUpdateManager.RETRY_MODE_DOWNLOAD.equals(mode)) {
            return retryDownload(context);
        }
        return Result.success();
    }

    private Result retryVerification(Context context) {
        SharedPreferences prefs = GerehUpdateManager.preferences(context);
        long id = prefs.getLong("download_id", -1L);
        String fileName = prefs.getString("file_name", null);
        String checksumUrl = prefs.getString("download_checksum_url", null);
        String version = prefs.getString("download_version", null);
        if (id <= 0 || fileName == null || checksumUrl == null) return Result.success();
        if ("ready".equals(prefs.getString("download_state", "none"))) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
            return Result.success();
        }
        if (GerehUpdateManager.downloadStatus(context, id)
                != DownloadManager.STATUS_SUCCESSFUL) {
            return Result.success();
        }
        GerehUpdateManager.VerificationResult result =
            GerehUpdateManager.verifyDownloadedSha256(
                context, id, checksumUrl, fileName, false);
        if (result == GerehUpdateManager.VerificationResult.VALID) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
            return Result.success();
        }
        if (result == GerehUpdateManager.VerificationResult.MISMATCH) {
            GerehUpdateManager.notifyDownloadFailed(context, version, "mismatch", 0);
            return Result.success();
        }
        if (getRunAttemptCount() < 3) return Result.retry();
        if (!GerehUpdateManager.isSnoozed(context, version)) {
            GerehUpdateManager.notifyDownloadFailed(
                context, version, "verify-transient", 0);
        }
        return Result.success();
    }

    private Result retryDownload(Context context) {
        SharedPreferences prefs = GerehUpdateManager.preferences(context);
        String version = prefs.getString("download_version", null);
        String fileName = prefs.getString("file_name", null);
        String url = prefs.getString("download_url", null);
        String checksumUrl = prefs.getString("download_checksum_url", null);
        if (version == null || fileName == null || url == null) {
            // Fall back to the last known release recorded by the checker.
            version = prefs.getString("known_version", null);
            fileName = prefs.getString("known_apk_name", null);
            url = prefs.getString("known_apk_url", null);
            checksumUrl = prefs.getString("known_checksum_url", null);
        }
        if (version == null || fileName == null || url == null) return Result.success();
        if (!GerehUpdateManager.autoDownloadEnabled(context)
                || GerehUpdateManager.isSnoozed(context, version)) {
            return Result.success();
        }
        String installed = GerehUpdateManager.installedVersion(context);
        if (installed != null
                && GerehUpdateManager.compareVersions(installed, version) >= 0) {
            return Result.success();
        }
        String state = prefs.getString("download_state", "none");
        if ("ready".equals(state)) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
            return Result.success();
        }
        if ("verify-pending".equals(state)) {
            GerehUpdateManager.scheduleVerifyRetry(context);
            return Result.success();
        }
        long existingId = prefs.getLong("download_id", -1L);
        int status = GerehUpdateManager.downloadStatus(context, existingId);
        if (status == DownloadManager.STATUS_PENDING
                || status == DownloadManager.STATUS_RUNNING
                || status == DownloadManager.STATUS_PAUSED
                || status == DownloadManager.STATUS_SUCCESSFUL) {
            return Result.success();
        }
        long id = GerehUpdateManager.enqueueDownload(context, url, fileName,
            checksumUrl, GerehUpdateManager.meteredDownloadAllowed(context), false);
        return id > 0 ? Result.success() : Result.failure();
    }
}
`;

const downloadWorker = `package app.gereh.puzzle;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicLongArray;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Parallel ranged APK downloader.
 *
 * Why not DownloadManager: it uses a single connection, which some
 * routes throttle to a few KB/s, turning a 4 MB update into a 10-15
 * minute wait. Four ranged connections over the same route finish in
 * seconds, and segment progress persisted in preferences lets an
 * interrupted download resume instead of restarting.
 *
 * Contract with the rest of the updater is unchanged: preferences hold
 * the download id, a DownloadManager-style status/reason code and byte
 * counts; completion verifies the SHA-256 checksum and posts the same
 * notifications. If the server ignores Range requests, the download
 * falls back to a single stream. A generation counter guards every
 * status write so a cancelled worker can never overwrite its successor.
 */
public class GerehDownloadWorker extends Worker {
    private static final int SEGMENTS = 4;
    private static final int BUFFER = 64 * 1024;

    private Context context;
    private SharedPreferences prefs;
    private long downloadId;
    private long generation;
    private String version;
    private String fileName;
    private String url;
    private String checksumUrl;
    private volatile long lastProgressWriteMs;

    public GerehDownloadWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        context = getApplicationContext();
        prefs = GerehUpdateManager.preferences(context);
        downloadId = prefs.getLong("download_id", -1L);
        generation = prefs.getLong("download_generation", 0L);
        version = prefs.getString("download_version", null);
        fileName = prefs.getString("file_name", null);
        url = prefs.getString("download_url", null);
        checksumUrl = prefs.getString("download_checksum_url", null);
        if (downloadId <= 0 || fileName == null || url == null
                || !GerehUpdateManager.isTrustedApk(url, fileName)
                || !GerehUpdateManager.ENGINE_PARALLEL.equals(
                    prefs.getString("download_engine", null))) {
            return Result.success();
        }
        int status = prefs.getInt("download_status_code", DownloadManager.STATUS_PENDING);
        if (status == DownloadManager.STATUS_SUCCESSFUL) return Result.success();

        writeStatus(DownloadManager.STATUS_RUNNING, 0);
        showForeground(prefs.getLong("download_bytes_done", 0L),
            prefs.getLong("download_bytes_total", -1L));
        try {
            download();
        } catch (DownloadFailure failure) {
            return onFailure(failure);
        } catch (Exception error) {
            return onFailure(new DownloadFailure(
                DownloadManager.ERROR_HTTP_DATA_ERROR, error));
        }
        if (isStopped() || !generationCurrent()) return Result.success();
        return settle();
    }

    private static final class DownloadFailure extends Exception {
        final int reason;
        DownloadFailure(int reason, Throwable cause) {
            super(cause);
            this.reason = reason;
        }
    }

    private boolean generationCurrent() {
        return generation == prefs.getLong("download_generation", 0L)
            && downloadId == prefs.getLong("download_id", -1L);
    }

    private synchronized void writeStatus(int status, int reason) {
        if (!generationCurrent()) return;
        prefs.edit()
            .putInt("download_status_code", status)
            .putInt("download_reason_code", reason)
            .apply();
    }

    private void showForeground(long done, long total) {
        try {
            android.app.Notification notification =
                GerehUpdateManager.downloadProgressNotification(context, version, done, total);
            ForegroundInfo info = Build.VERSION.SDK_INT >= 29
                ? new ForegroundInfo(GerehUpdateManager.NOTIFICATION_DOWNLOAD, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                : new ForegroundInfo(GerehUpdateManager.NOTIFICATION_DOWNLOAD, notification);
            setForegroundAsync(info);
        } catch (Exception ignored) {
            // Foreground promotion is best-effort; the download and the
            // in-app progress bar do not depend on it.
        }
    }

    private HttpURLConnection open(String range) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("User-Agent", "Gereh-Android-Updater");
        connection.setRequestProperty("Accept-Encoding", "identity");
        if (range != null) connection.setRequestProperty("Range", range);
        return connection;
    }

    private void download() throws Exception {
        File part = GerehUpdateManager.partFile(context, fileName);
        long total = prefs.getLong("download_bytes_total", -1L);
        long[] segmentDone = readSegments();
        if (total <= 0 || segmentDone == null || !part.isFile()) {
            total = probeOrSingleStream(part);
            if (total < 0) return; // single-stream fallback already wrote the file
            segmentDone = new long[SEGMENTS];
            try (RandomAccessFile raf = new RandomAccessFile(part, "rw")) {
                raf.setLength(total);
            }
            writeProgress(0L, total, segmentDone, true);
        }
        downloadSegments(part, total, segmentDone);
        if (isStopped() || !generationCurrent()) return;
        File target = GerehUpdateManager.apkFile(context, fileName);
        GerehUpdateManager.deleteQuietly(target);
        if (!part.renameTo(target)) {
            throw new DownloadFailure(DownloadManager.ERROR_FILE_ERROR,
                new IOException("Could not move downloaded APK into place"));
        }
        writeProgress(total, total, segmentDone, true);
        writeStatus(DownloadManager.STATUS_SUCCESSFUL, 0);
    }

    /**
     * Probes Range support with a one-byte request. Returns the total
     * size when ranges work; when the server answers 200 instead, streams
     * that very response to the final file and returns -1.
     */
    private long probeOrSingleStream(File part) throws Exception {
        HttpURLConnection connection = open("bytes=0-0");
        try {
            int code = connection.getResponseCode();
            if (code == 206) {
                String contentRange = connection.getHeaderField("Content-Range");
                if (contentRange != null) {
                    int slash = contentRange.lastIndexOf('/');
                    if (slash >= 0) {
                        try {
                            long total = Long.parseLong(contentRange.substring(slash + 1).trim());
                            if (total > 0) return total;
                        } catch (NumberFormatException ignored) {}
                    }
                }
                throw new DownloadFailure(DownloadManager.ERROR_HTTP_DATA_ERROR,
                    new IOException("Missing Content-Range"));
            }
            if (code == 200) {
                long total = connection.getContentLengthLong();
                File target = GerehUpdateManager.apkFile(context, fileName);
                long done = 0;
                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(target)) {
                    byte[] buffer = new byte[BUFFER];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        if (isStopped() || !generationCurrent()) return -1;
                        output.write(buffer, 0, count);
                        done += count;
                        writeProgress(done, total, null, false);
                    }
                }
                writeProgress(done, total > 0 ? total : done, null, true);
                writeStatus(DownloadManager.STATUS_SUCCESSFUL, 0);
                return -1;
            }
            throw new DownloadFailure(code >= 400 && code <= 599
                ? code : DownloadManager.ERROR_UNHANDLED_HTTP_CODE,
                new IOException("HTTP " + code));
        } finally {
            connection.disconnect();
        }
    }

    private void downloadSegments(File part, long total, long[] initialDone) throws Exception {
        final long segmentSize = (total + SEGMENTS - 1) / SEGMENTS;
        final AtomicLongArray done = new AtomicLongArray(SEGMENTS);
        for (int i = 0; i < SEGMENTS; i++) done.set(i, initialDone[i]);
        final AtomicReference<DownloadFailure> failure = new AtomicReference<>();
        ExecutorService pool = Executors.newFixedThreadPool(SEGMENTS);
        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < SEGMENTS; i++) {
            final int segment = i;
            final long start = segment * segmentSize;
            final long end = Math.min(total, start + segmentSize) - 1;
            if (end < start) continue;
            futures.add(pool.submit(() -> {
                try {
                    downloadSegment(part, segment, start, end, done, total);
                } catch (DownloadFailure error) {
                    failure.compareAndSet(null, error);
                } catch (Exception error) {
                    failure.compareAndSet(null, new DownloadFailure(
                        DownloadManager.ERROR_HTTP_DATA_ERROR, error));
                }
                return null;
            }));
        }
        pool.shutdown();
        for (Future<?> future : futures) {
            try { future.get(); } catch (Exception ignored) {}
        }
        if (failure.get() != null) throw failure.get();
        long sum = 0;
        long[] snapshot = new long[SEGMENTS];
        for (int i = 0; i < SEGMENTS; i++) {
            snapshot[i] = done.get(i);
            sum += snapshot[i];
        }
        if (sum < total) {
            throw new DownloadFailure(DownloadManager.ERROR_HTTP_DATA_ERROR,
                new IOException("Download ended early: " + sum + "/" + total));
        }
    }

    private void downloadSegment(File part, int segment, long start, long end,
                                 AtomicLongArray done, long total) throws Exception {
        long offset = start + done.get(segment);
        if (offset > end) return;
        HttpURLConnection connection = open("bytes=" + offset + "-" + end);
        try {
            int code = connection.getResponseCode();
            if (code != 206) {
                throw new DownloadFailure(code >= 400 && code <= 599
                    ? code : DownloadManager.ERROR_UNHANDLED_HTTP_CODE,
                    new IOException("Range request HTTP " + code));
            }
            try (InputStream input = connection.getInputStream();
                 RandomAccessFile raf = new RandomAccessFile(part, "rw")) {
                raf.seek(offset);
                byte[] buffer = new byte[BUFFER];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (isStopped() || !generationCurrent()) return;
                    raf.write(buffer, 0, count);
                    long segmentDone = done.addAndGet(segment, count);
                    if (start + segmentDone > end + 1) {
                        throw new DownloadFailure(DownloadManager.ERROR_HTTP_DATA_ERROR,
                            new IOException("Segment overflow"));
                    }
                    long sum = 0;
                    long[] snapshot = new long[SEGMENTS];
                    for (int i = 0; i < SEGMENTS; i++) {
                        snapshot[i] = done.get(i);
                        sum += snapshot[i];
                    }
                    writeProgress(sum, total, snapshot, false);
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private long[] readSegments() {
        String raw = prefs.getString("download_segments", null);
        if (raw == null) return null;
        String[] parts = raw.split(",");
        if (parts.length != SEGMENTS) return null;
        long[] result = new long[SEGMENTS];
        try {
            for (int i = 0; i < SEGMENTS; i++) result[i] = Long.parseLong(parts[i]);
        } catch (NumberFormatException error) {
            return null;
        }
        return result;
    }

    private synchronized void writeProgress(long done, long total, long[] segments, boolean force) {
        if (!generationCurrent()) return;
        long now = System.currentTimeMillis();
        if (!force && now - lastProgressWriteMs < 400) return;
        lastProgressWriteMs = now;
        SharedPreferences.Editor editor = prefs.edit()
            .putLong("download_bytes_done", done)
            .putLong("download_bytes_total", total);
        if (segments != null) {
            StringBuilder raw = new StringBuilder();
            for (int i = 0; i < segments.length; i++) {
                if (i > 0) raw.append(',');
                raw.append(segments[i]);
            }
            editor.putString("download_segments", raw.toString());
        }
        editor.apply();
        showForeground(done, total);
    }

    private Result settle() {
        GerehUpdateManager.cancelDownloadNotification(context);
        if (checksumUrl == null) return Result.success();
        GerehUpdateManager.VerificationResult result =
            GerehUpdateManager.verifyDownloadedSha256(
                context, downloadId, checksumUrl, fileName);
        if (result == GerehUpdateManager.VerificationResult.VALID) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
        } else if (result == GerehUpdateManager.VerificationResult.MISMATCH) {
            GerehUpdateManager.notifyDownloadFailed(context, version, "mismatch", 0);
        }
        // TRANSIENT_ERROR: file kept, verify retry already scheduled.
        return Result.success();
    }

    private Result onFailure(DownloadFailure failure) {
        GerehUpdateManager.cancelDownloadNotification(context);
        if (isStopped() || !generationCurrent()) return Result.success();
        boolean connected = GerehUpdateManager.isConnected(context);
        if (!connected) {
            // Network dropped mid-download: keep the partial file and let
            // WorkManager re-run us when the constraint is met again.
            writeStatus(DownloadManager.STATUS_PAUSED,
                DownloadManager.PAUSED_WAITING_FOR_NETWORK);
            return getRunAttemptCount() < 10 ? Result.retry() : Result.success();
        }
        writeStatus(DownloadManager.STATUS_FAILED, failure.reason);
        GerehUpdateManager.DownloadFailureOutcome outcome =
            GerehUpdateManager.handleDownloadFailure(context, downloadId, failure.reason);
        if (outcome.retryScheduled) {
            // Retry worker re-enqueues and resumes from the partial file.
            return Result.success();
        }
        return Result.success();
    }
}

`;
const downloadReceiver = `package app.gereh.puzzle;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Reacts to DownloadManager completion even when the game is closed:
 * verifies the SHA-256 checksum on a background thread, then posts the
 * "ready to install" notification. A transient checksum-fetch failure
 * keeps the APK and schedules re-verification; a real mismatch deletes
 * it. Download failures are classified for bounded automatic retry.
 * Installation itself only ever starts from a user tap inside the app.
 */
public class GerehDownloadReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
        long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
        SharedPreferences prefs = GerehUpdateManager.preferences(context);
        long pendingId = prefs.getLong("download_id", -1L);
        if (completedId <= 0 || completedId != pendingId) return;
        final String fileName = prefs.getString("file_name", null);
        final String checksumUrl = prefs.getString("download_checksum_url", null);
        final String version = prefs.getString("download_version", null);
        final Context appContext = context.getApplicationContext();
        final PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                int status = GerehUpdateManager.downloadStatus(appContext, completedId);
                if (status == DownloadManager.STATUS_SUCCESSFUL
                        && fileName != null && checksumUrl != null) {
                    GerehUpdateManager.VerificationResult result =
                        GerehUpdateManager.verifyDownloadedSha256(
                            appContext, completedId, checksumUrl, fileName);
                    if (result == GerehUpdateManager.VerificationResult.VALID) {
                        GerehUpdateManager.notifyReadyToInstall(appContext, version);
                    } else if (result
                            == GerehUpdateManager.VerificationResult.MISMATCH) {
                        GerehUpdateManager.notifyDownloadFailed(
                            appContext, version, "mismatch", 0);
                    }
                    // TRANSIENT_ERROR: file kept, verify retry scheduled by
                    // the manager; no misleading failure notification.
                } else if (status == DownloadManager.STATUS_FAILED) {
                    GerehUpdateManager.handleDownloadFailure(appContext, completedId,
                        GerehUpdateManager.downloadReason(appContext, completedId));
                }
            } finally {
                pendingResult.finish();
            }
        }).start();
    }
}
`;

const plugin = `package app.gereh.puzzle;

import android.Manifest;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import java.io.File;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "GerehUpdater",
    permissions = {
        @Permission(alias = GerehUpdaterPlugin.NOTIFICATIONS,
            strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class GerehUpdaterPlugin extends Plugin {
    static final String NOTIFICATIONS = "notifications";

    private DownloadManager manager() {
        return GerehUpdateManager.downloadManager(getContext());
    }

    private SharedPreferences preferences() {
        return GerehUpdateManager.preferences(getContext());
    }

    @Override
    public void load() {
        GerehUpdateManager.ensureChannel(getContext());
        if (GerehUpdateManager.autoCheckEnabled(getContext())) {
            GerehUpdateManager.schedulePeriodicChecks(getContext());
        }
    }

    // ── install permission (existing flow) ───────────────────────────────

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject result = new JSObject();
        result.put("allowed", Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(intent);
        }
        call.resolve();
    }

    // ── notification permission ──────────────────────────────────────────

    @PluginMethod
    public void getNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("required", Build.VERSION.SDK_INT >= 33);
        result.put("granted", GerehUpdateManager.notificationsAllowed(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33
                || getPermissionState(NOTIFICATIONS) == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", GerehUpdateManager.notificationsAllowed(getContext()));
            call.resolve(result);
            return;
        }
        requestPermissionForAlias(NOTIFICATIONS, call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted",
            getPermissionState(NOTIFICATIONS) == PermissionState.GRANTED
                && GerehUpdateManager.notificationsAllowed(getContext()));
        call.resolve(result);
    }

    // ── preference sync + background scheduling ──────────────────────────

    @PluginMethod
    public void syncUpdatePreferences(PluginCall call) {
        boolean previousAutoDownload = GerehUpdateManager.autoDownloadEnabled(getContext());
        boolean previousAllowMetered = GerehUpdateManager.meteredDownloadAllowed(getContext());
        SharedPreferences.Editor editor = preferences().edit();
        Boolean autoCheck = call.getBoolean("autoCheck");
        Boolean autoDownload = call.getBoolean("autoDownload");
        Boolean allowMetered = call.getBoolean("allowMetered");
        String lang = call.getString("lang");
        if (autoCheck != null) editor.putBoolean("auto_check", autoCheck);
        if (autoDownload != null) editor.putBoolean("auto_download", autoDownload);
        if (allowMetered != null) editor.putBoolean("allow_metered", allowMetered);
        if ("fa".equals(lang) || "en".equals(lang)) editor.putString("lang", lang);
        String snoozedVersion = call.getString("snoozedVersion");
        Object snoozedUntilRaw = call.getData().opt("snoozedUntil");
        if (snoozedVersion != null && snoozedUntilRaw instanceof Number) {
            editor.putString("snoozed_version", snoozedVersion);
            editor.putLong("snoozed_until", ((Number) snoozedUntilRaw).longValue());
        }
        editor.apply();
        GerehUpdateManager.ensureChannel(getContext());
        if (GerehUpdateManager.autoCheckEnabled(getContext())) {
            GerehUpdateManager.schedulePeriodicChecks(getContext());
        } else {
            GerehUpdateManager.cancelPeriodicChecks(getContext());
        }
        // Re-arm a waiting retry when the preferences that gate it change,
        // so toggling automatic/mobile-data downloads cannot strand it.
        String state = preferences().getString("download_state", "none");
        if ("retry-waiting".equals(state)
                && GerehUpdateManager.autoDownloadEnabled(getContext())
                && (!previousAutoDownload
                    || previousAllowMetered
                        != GerehUpdateManager.meteredDownloadAllowed(getContext()))) {
            androidx.work.WorkManager.getInstance(getContext())
                .cancelUniqueWork(GerehUpdateManager.DOWNLOAD_RETRY_WORK_NAME);
            GerehUpdateManager.scheduleDownloadRetry(getContext(),
                Math.max(1, preferences().getInt("download_retry_attempt", 1)));
        } else if ("verify-pending".equals(state)) {
            GerehUpdateManager.scheduleVerifyRetry(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleUpdateChecks(PluginCall call) {
        GerehUpdateManager.schedulePeriodicChecks(getContext());
        call.resolve();
    }

    @PluginMethod
    public void cancelUpdateChecks(PluginCall call) {
        GerehUpdateManager.cancelPeriodicChecks(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getNetworkStatus(PluginCall call) {
        ConnectivityManager connectivity = (ConnectivityManager)
            getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        boolean connected = false;
        if (connectivity != null && Build.VERSION.SDK_INT >= 23) {
            NetworkCapabilities capabilities =
                connectivity.getNetworkCapabilities(connectivity.getActiveNetwork());
            connected = capabilities != null
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        }
        JSObject result = new JSObject();
        result.put("connected", connected);
        result.put("metered", GerehUpdateManager.isMetered(getContext()));
        call.resolve(result);
    }

    // ── notifications + tap handoff ──────────────────────────────────────

    @PluginMethod
    public void showUpdateNotification(PluginCall call) {
        String version = call.getString("version");
        String state = call.getString("state", "available");
        if (version == null) {
            call.reject("Missing update version.");
            return;
        }
        if ("ready".equals(state)) {
            GerehUpdateManager.notifyReadyToInstall(getContext(), version);
        } else if ("failed".equals(state)) {
            GerehUpdateManager.notifyDownloadFailed(getContext(), version,
                preferences().getString("download_failure_kind", "unknown"),
                preferences().getInt("download_failure_reason", 0));
        } else if ("verify-pending".equals(state)) {
            GerehUpdateManager.notifyDownloadFailed(
                getContext(), version, "verify-transient", 0);
        } else {
            GerehUpdateManager.notifyUpdateAvailable(
                getContext(), version, "downloading".equals(state));
        }
        call.resolve();
    }

    @PluginMethod
    public void clearUpdateNotifications(PluginCall call) {
        GerehUpdateManager.clearNotifications(getContext());
        call.resolve();
    }

    @PluginMethod
    public void consumePendingUpdateAction(PluginCall call) {
        SharedPreferences prefs = preferences();
        JSObject result = new JSObject();
        String action = prefs.getString("pending_action", null);
        if (action != null) {
            result.put("action", action);
            result.put("version", prefs.getString("pending_version", null));
            prefs.edit().remove("pending_action").remove("pending_version").apply();
        }
        call.resolve(result);
    }

    @PluginMethod
    public void getUpdateState(PluginCall call) {
        SharedPreferences prefs = preferences();
        JSObject result = new JSObject();
        long id = prefs.getLong("download_id", -1L);
        if (id > 0) result.put("downloadId", id);
        result.put("fileName", prefs.getString("file_name", null));
        result.put("version", prefs.getString("download_version", null));
        result.put("checksumUrl", prefs.getString("download_checksum_url", null));
        result.put("state", prefs.getString("download_state", "none"));
        result.put("failureKind", prefs.getString("download_failure_kind", null));
        result.put("failureReason", prefs.getInt("download_failure_reason", 0));
        result.put("retryAttempt", prefs.getInt("download_retry_attempt", 0));
        result.put("knownVersion", prefs.getString("known_version", null));
        result.put("knownApkName", prefs.getString("known_apk_name", null));
        result.put("knownApkUrl", prefs.getString("known_apk_url", null));
        result.put("knownChecksumUrl", prefs.getString("known_checksum_url", null));
        result.put("lastCheckAt", prefs.getLong("last_check_at", 0L));
        result.put("lastNotifiedVersion", prefs.getString("last_notified_version", null));
        result.put("lastNotifiedAt", prefs.getLong("last_notified_at", 0L));
        call.resolve(result);
    }

    // ── download lifecycle (existing flow, extended) ─────────────────────

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        String checksumUrl = call.getString("checksumUrl");
        boolean allowMetered = Boolean.TRUE.equals(call.getBoolean("allowMetered", true));
        boolean explicit = Boolean.TRUE.equals(call.getBoolean("explicitUserAction", false));
        if (!GerehUpdateManager.isTrustedApk(url, fileName)) {
            call.reject("Untrusted APK download request.");
            return;
        }
        try {
            long id = GerehUpdateManager.enqueueDownload(
                getContext(), url, fileName, checksumUrl, allowMetered, explicit);
            if (id <= 0) {
                call.reject("Untrusted APK download request.");
                return;
            }
            JSObject result = new JSObject();
            result.put("downloadId", id);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not start APK download.", error);
        }
    }

    @PluginMethod
    public void getPendingDownload(PluginCall call) {
        JSObject result = new JSObject();
        long id = preferences().getLong("download_id", -1L);
        String fileName = preferences().getString("file_name", "");
        if (id > 0 && fileName != null && !fileName.isEmpty()) {
            result.put("downloadId", id);
            result.put("fileName", fileName);
            result.put("version", preferences().getString("download_version", null));
            result.put("checksumUrl", preferences().getString("download_checksum_url", null));
            result.put("state", preferences().getString("download_state", "none"));
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearPendingDownload(PluginCall call) {
        boolean removeFile = Boolean.TRUE.equals(call.getBoolean("removeFile", false));
        GerehUpdateManager.clearDownload(getContext(), removeFile);
        call.resolve();
    }

    private long readDownloadId(PluginCall call) {
        Object rawId = call.getData().opt("downloadId");
        if (!(rawId instanceof Number)) return -1L;
        Number number = (Number) rawId;
        double numeric = number.doubleValue();
        if (!Double.isFinite(numeric) || numeric <= 0 || numeric != Math.rint(numeric)) return -1L;
        return number.longValue();
    }

    @PluginMethod
    public void getDownloadStatus(PluginCall call) {
        long id = readDownloadId(call);
        if (id <= 0) {
            call.reject("Invalid download ID.");
            return;
        }
        if (GerehUpdateManager.isParallelDownload(getContext(), id)) {
            SharedPreferences prefs = preferences();
            int status = prefs.getInt("download_status_code",
                DownloadManager.STATUS_PENDING);
            long downloaded = prefs.getLong("download_bytes_done", 0L);
            long total = prefs.getLong("download_bytes_total", -1L);
            String state = "pending";
            if (status == DownloadManager.STATUS_RUNNING) state = "running";
            else if (status == DownloadManager.STATUS_PAUSED) state = "paused";
            else if (status == DownloadManager.STATUS_SUCCESSFUL) state = "successful";
            else if (status == DownloadManager.STATUS_FAILED) state = "failed";
            JSObject result = new JSObject();
            result.put("status", state);
            result.put("downloadedBytes", downloaded);
            result.put("totalBytes", total);
            if (total > 0) {
                result.put("progress", Math.min(100, (int) (downloaded * 100 / total)));
            }
            if (status == DownloadManager.STATUS_FAILED
                    || status == DownloadManager.STATUS_PAUSED) {
                result.put("reason", prefs.getInt("download_reason_code", 0));
            }
            call.resolve(result);
            return;
        }
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(id);
        try (Cursor cursor = manager().query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("APK download was not found.");
                return;
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            String state = "pending";
            if (status == DownloadManager.STATUS_RUNNING) state = "running";
            else if (status == DownloadManager.STATUS_PAUSED) state = "paused";
            else if (status == DownloadManager.STATUS_SUCCESSFUL) state = "successful";
            else if (status == DownloadManager.STATUS_FAILED) state = "failed";
            JSObject result = new JSObject();
            result.put("status", state);
            result.put("downloadedBytes", downloaded);
            result.put("totalBytes", total);
            if (total > 0) {
                result.put("progress", Math.min(100, (int) (downloaded * 100 / total)));
            }
            if (status == DownloadManager.STATUS_FAILED
                    || status == DownloadManager.STATUS_PAUSED) {
                // Paused reasons distinguish waiting-for-network / retry /
                // queued-for-Wi-Fi from a generic pause in the UI.
                result.put("reason", cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read APK download status.", error);
        }
    }

    @PluginMethod
    public void verifyDownloadedSha256(PluginCall call) {
        long id = readDownloadId(call);
        String checksumUrl = call.getString("checksumUrl");
        String apkFileName = call.getString("apkFileName");
        // Network + hashing must not block the bridge thread.
        new Thread(() -> {
            GerehUpdateManager.VerificationResult verification =
                GerehUpdateManager.verifyDownloadedSha256(
                    getContext(), id, checksumUrl, apkFileName);
            JSObject result = new JSObject();
            // Tri-state outcome plus the legacy boolean for compatibility.
            result.put("outcome",
                verification == GerehUpdateManager.VerificationResult.VALID ? "valid"
                : verification == GerehUpdateManager.VerificationResult.MISMATCH
                    ? "mismatch" : "transient");
            result.put("valid",
                verification == GerehUpdateManager.VerificationResult.VALID);
            result.put("state",
                preferences().getString("download_state", "none"));
            call.resolve(result);
        }).start();
    }

    @PluginMethod
    public void handleDownloadFailure(PluginCall call) {
        long id = readDownloadId(call);
        if (id <= 0) {
            call.reject("Invalid download ID.");
            return;
        }
        Object rawReason = call.getData().opt("reason");
        int reason = rawReason instanceof Number
            ? ((Number) rawReason).intValue()
            : GerehUpdateManager.downloadReason(getContext(), id);
        GerehUpdateManager.DownloadFailureOutcome outcome =
            GerehUpdateManager.handleDownloadFailure(getContext(), id, reason);
        JSObject result = new JSObject();
        result.put("retryScheduled", outcome.retryScheduled);
        result.put("transient", outcome.transientFailure);
        result.put("exhausted", outcome.exhausted);
        result.put("kind", outcome.kind);
        result.put("attempt", outcome.attempt);
        result.put("state", preferences().getString("download_state", "none"));
        call.resolve(result);
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        long id = readDownloadId(call);
        if (id <= 0) {
            call.reject("Invalid download ID.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            JSObject result = new JSObject();
            result.put("permissionRequired", true);
            call.resolve(result);
            return;
        }
        try {
            Uri apkUri;
            if (GerehUpdateManager.isParallelDownload(getContext(), id)) {
                String fileName = preferences().getString("file_name", null);
                File apk = fileName == null ? null
                    : GerehUpdateManager.apkFile(getContext(), fileName);
                apkUri = apk != null && apk.isFile()
                    ? FileProvider.getUriForFile(getContext(),
                        getContext().getPackageName() + ".gerehfileprovider", apk)
                    : null;
            } else {
                apkUri = manager().getUriForDownloadedFile(id);
            }
            if (apkUri == null) {
                call.reject("The downloaded APK is not ready.");
                return;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
            GerehUpdateManager.clearNotifications(getContext());
            JSObject result = new JSObject();
            result.put("openedInstaller", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not open Android package installer.", error);
        }
    }
}
`;


const fileProvider = `package app.gereh.puzzle;

import androidx.core.content.FileProvider;

/** Serves the verified update APK to the Android package installer. */
public class GerehFileProvider extends FileProvider {
}
`;

await writeFile(join(javaDir, 'MainActivity.java'), mainActivity);
await writeFile(join(javaDir, 'GerehUpdaterPlugin.java'), plugin);
await writeFile(join(javaDir, 'GerehUpdateManager.java'), updateManager);
await writeFile(join(javaDir, 'GerehUpdateWorker.java'), updateWorker);
await writeFile(join(javaDir, 'GerehUpdateRetryWorker.java'), updateRetryWorker);
await writeFile(join(javaDir, 'GerehDownloadReceiver.java'), downloadReceiver);
await writeFile(join(javaDir, 'GerehDownloadWorker.java'), downloadWorker);
await writeFile(join(javaDir, 'GerehFileProvider.java'), fileProvider);
const xmlDir = join('android', 'app', 'src', 'main', 'res', 'xml');
await mkdir(xmlDir, { recursive: true });
await writeFile(join(xmlDir, 'gereh_file_paths.xml'), [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<paths>',
  '    <external-files-path name="gereh_downloads" path="Download/" />',
  '    <files-path name="gereh_files" path="." />',
  '</paths>',
  '',
].join('\n'));

const manifestPath = join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = await readFile(manifestPath, 'utf8');
let manifestChanged = false;
for (const permission of [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
]) {
  if (!manifest.includes(permission)) {
    const opening = manifest.match(/<manifest\b[^>]*>/);
    if (!opening) throw new Error('Android manifest root element was not found.');
    manifest = manifest.replace(
      opening[0],
      opening[0] + '\n    <uses-permission android:name="' + permission + '" />',
    );
    manifestChanged = true;
  }
}
if (!manifest.includes('GerehDownloadReceiver')) {
  if (!manifest.includes('</application>')) {
    throw new Error('Android manifest application element was not found.');
  }
  const receiver = [
    '        <receiver',
    '            android:name=".GerehDownloadReceiver"',
    '            android:exported="false">',
    '            <intent-filter>',
    '                <action android:name="android.intent.action.DOWNLOAD_COMPLETE" />',
    '            </intent-filter>',
    '        </receiver>',
    '    </application>',
  ].join('\n');
  manifest = manifest.replace('</application>', receiver);
  manifestChanged = true;
}
if (!manifest.includes('GerehFileProvider')) {
  const additions = [
    '        <provider',
    '            android:name=".GerehFileProvider"',
    '            android:authorities="${applicationId}.gerehfileprovider"',
    '            android:exported="false"',
    '            android:grantUriPermissions="true">',
    '            <meta-data',
    '                android:name="android.support.FILE_PROVIDER_PATHS"',
    '                android:resource="@xml/gereh_file_paths" />',
    '        </provider>',
    '        <service',
    '            android:name="androidx.work.impl.foreground.SystemForegroundService"',
    '            android:foregroundServiceType="dataSync"',
    '            tools:node="merge" />',
    '    </application>',
  ].join('\n');
  manifest = manifest.replace('</application>', additions);
  if (!manifest.includes('xmlns:tools')) {
    manifest = manifest.replace(/<manifest\b/,
      '<manifest xmlns:tools="http://schemas.android.com/tools"');
  }
  manifestChanged = true;
}
if (manifestChanged) await writeFile(manifestPath, manifest);

const gradlePath = join('android', 'app', 'build.gradle');
let gradle = await readFile(gradlePath, 'utf8');
let gradleChanged = false;
for (const dependency of [
  'implementation "androidx.work:work-runtime:2.9.1"',
  'implementation "androidx.core:core:$androidxCoreVersion"',
]) {
  const artifact = dependency.match(/"([^:"]+:[^:"]+):/)[1] + ':';
  if (!gradle.includes(artifact)) {
    const dependencies = gradle.match(/dependencies\s*\{/);
    if (!dependencies) throw new Error('Android app dependencies block was not found.');
    gradle = gradle.replace(dependencies[0], dependencies[0] + '\n    ' + dependency);
    gradleChanged = true;
  }
}
if (gradleChanged) await writeFile(gradlePath, gradle);

console.log('GerehUpdater plugin, update notifications, background checks and install permission configured.');

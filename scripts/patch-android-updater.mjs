import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const appId = 'app.gereh.puzzle';
const javaDir = join('android', 'app', 'src', 'main', 'java', ...appId.split('.'));
await mkdir(javaDir, { recursive: true });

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
import android.net.Uri;
import android.os.Build;
import android.os.Environment;

import java.io.BufferedReader;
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
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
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
            .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request);
    }

    static void cancelPeriodicChecks(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
    }

    // ── network / version helpers ────────────────────────────────────────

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

    static final class Release {
        String version;
        String apkName;
        String apkUrl;
        String checksumUrl;
    }

    /**
     * Fetches and strictly validates the latest stable release.
     * Returns null when there is no usable stable release; throws on
     * network failure so WorkManager can retry with backoff.
     */
    static Release fetchLatestRelease() throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(RELEASES_API).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "Gereh-Android-Updater");
            if (connection.getResponseCode() != 200) return null;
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

    static int downloadStatus(Context context, long downloadId) {
        if (downloadId <= 0) return -1;
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = downloadManager(context).query(query)) {
            if (cursor == null || !cursor.moveToFirst()) return -1;
            return cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
        } catch (Exception error) {
            return -1;
        }
    }

    /**
     * Starts (or reuses) the DownloadManager download for a trusted APK.
     * Returns the download id, or -1 when the request is untrusted.
     * An explicit user tap always wins over a metered-blocked queue entry.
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
        if (existingId > 0 && fileName.equals(prefs.getString("file_name", null))) {
            int status = downloadStatus(context, existingId);
            boolean reusable = status == DownloadManager.STATUS_PENDING
                || status == DownloadManager.STATUS_RUNNING
                || status == DownloadManager.STATUS_PAUSED
                || status == DownloadManager.STATUS_SUCCESSFUL;
            boolean meteredBlocked = !prefs.getBoolean("download_allow_metered", false);
            if (reusable && !(explicitUserAction && allowMetered && meteredBlocked
                    && status != DownloadManager.STATUS_SUCCESSFUL)) {
                return existingId;
            }
            downloadManager(context).remove(existingId);
        } else if (existingId > 0) {
            downloadManager(context).remove(existingId);
        }

        boolean english = isEnglish(context);
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        request.setTitle(english ? "Gereh update" : "بروزرسانی گره");
        request.setDescription(english
            ? "Downloading the latest signed Gereh update"
            : "در حال دانلود تازه‌ترین نسخهٔ امضاشدهٔ گره");
        request.setMimeType("application/vnd.android.package-archive");
        request.setNotificationVisibility(
            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setAllowedOverMetered(allowMetered);
        request.setAllowedOverRoaming(false);
        request.setDestinationInExternalFilesDir(
            context, Environment.DIRECTORY_DOWNLOADS, fileName);
        long id = downloadManager(context).enqueue(request);
        prefs.edit()
            .putLong("download_id", id)
            .putString("file_name", fileName)
            .putString("download_version", version)
            .putString("download_checksum_url", expectedChecksum)
            .putBoolean("download_allow_metered", allowMetered)
            .putString("download_state", "downloading")
            .apply();
        return id;
    }

    static void clearDownload(Context context, boolean removeFile) {
        SharedPreferences prefs = preferences(context);
        long id = prefs.getLong("download_id", -1L);
        prefs.edit()
            .remove("download_id")
            .remove("file_name")
            .remove("download_version")
            .remove("download_checksum_url")
            .remove("download_allow_metered")
            .remove("download_state")
            .apply();
        if (removeFile && id > 0) downloadManager(context).remove(id);
    }

    /**
     * Verifies the downloaded APK against the published SHA-256 checksum.
     * Must be called off the main thread. On mismatch the file is removed
     * and the state is recorded as failed.
     */
    static boolean verifyDownloadedSha256(Context context, long downloadId,
                                          String checksumUrl, String apkFileName) {
        String prefix = DOWNLOAD_PREFIX;
        if (downloadId <= 0 || checksumUrl == null || !checksumUrl.startsWith(prefix)
                || apkFileName == null || !APK_PATTERN.matcher(apkFileName).matches()
                || !checksumUrl.endsWith(
                    "/" + apkFileName.replace("-android.apk", "-android-apk.sha256"))) {
            return false;
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(checksumUrl).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("Accept", "text/plain");
            connection.setRequestProperty("User-Agent", "Gereh-Android-Updater");
            String checksumLine;
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                checksumLine = reader.readLine();
            }
            if (checksumLine == null
                    || !checksumLine.matches("(?i)^[a-f0-9]{64}[ ]+[*]?.+$")) {
                return false;
            }
            String[] parts = checksumLine.trim().split("[ ]+", 2);
            if (parts.length != 2 || !parts[1].trim().equals(apkFileName)) return false;
            String expected = parts[0].toLowerCase();
            Uri apkUri = downloadManager(context).getUriForDownloadedFile(downloadId);
            if (apkUri == null) return false;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = context.getContentResolver().openInputStream(apkUri)) {
                if (input == null) return false;
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
            }
            StringBuilder actual = new StringBuilder();
            for (byte value : digest.digest()) {
                actual.append(String.format("%02x", value & 0xff));
            }
            boolean valid = actual.toString().equals(expected);
            if (valid) {
                preferences(context).edit().putString("download_state", "ready").apply();
            } else {
                downloadManager(context).remove(downloadId);
                preferences(context).edit()
                    .remove("download_id")
                    .remove("file_name")
                    .putString("download_state", "failed")
                    .apply();
            }
            return valid;
        } catch (Exception error) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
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

    static void notifyReadyToInstall(Context context, String version) {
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
    }

    static void notifyDownloadFailed(Context context, String version) {
        boolean english = isEnglish(context);
        String title = english ? "Gereh update download failed" : "دانلود بروزرسانی گره ناموفق بود";
        String text = english
            ? "Tap to try downloading version " + version + " again."
            : "برای تلاش دوبارهٔ دانلود نسخهٔ " + version + " بزن.";
        Notification notification = baseNotification(context)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(updateIntent(context, "download", version, 5))
            .build();
        post(context, NOTIFICATION_FAILED, notification);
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
            // If a previous download finished while the app was closed and
            // the completion receiver was missed, verify and notify here.
            verifyCompletedDownload(context);

            if (!GerehUpdateManager.autoCheckEnabled(context)) return Result.success();
            GerehUpdateManager.Release release = GerehUpdateManager.fetchLatestRelease();
            if (release == null) return Result.success();
            String installed = GerehUpdateManager.installedVersion(context);
            if (installed == null
                    || GerehUpdateManager.compareVersions(installed, release.version) >= 0) {
                return Result.success();
            }
            SharedPreferences prefs = GerehUpdateManager.preferences(context);
            prefs.edit()
                .putLong("last_check_at", System.currentTimeMillis())
                .putString("known_version", release.version)
                .putString("known_apk_name", release.apkName)
                .putString("known_apk_url", release.apkUrl)
                .putString("known_checksum_url", release.checksumUrl)
                .apply();
            if (GerehUpdateManager.isSnoozed(context, release.version)) {
                return Result.success();
            }

            boolean downloading = false;
            String state = prefs.getString("download_state", "none");
            boolean sameVersion = release.version.equals(
                prefs.getString("download_version", null));
            if (sameVersion && "ready".equals(state)) {
                GerehUpdateManager.notifyReadyToInstall(context, release.version);
                return Result.success();
            }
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
            // Transient network failures retry with WorkManager backoff;
            // the game itself never depends on this check.
            return Result.retry();
        }
    }

    private void verifyCompletedDownload(Context context) {
        SharedPreferences prefs = GerehUpdateManager.preferences(context);
        long id = prefs.getLong("download_id", -1L);
        String fileName = prefs.getString("file_name", null);
        String checksumUrl = prefs.getString("download_checksum_url", null);
        String version = prefs.getString("download_version", null);
        if (id <= 0 || fileName == null || checksumUrl == null) return;
        if ("ready".equals(prefs.getString("download_state", "none"))) return;
        if (GerehUpdateManager.downloadStatus(context, id)
                != DownloadManager.STATUS_SUCCESSFUL) {
            return;
        }
        boolean valid = GerehUpdateManager.verifyDownloadedSha256(
            context, id, checksumUrl, fileName);
        if (valid) {
            GerehUpdateManager.notifyReadyToInstall(context, version);
        } else {
            GerehUpdateManager.notifyDownloadFailed(context, version);
        }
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
 * "ready to install" (or failure) notification. Installation itself only
 * ever starts from a user tap inside the app.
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
                    boolean valid = GerehUpdateManager.verifyDownloadedSha256(
                        appContext, completedId, checksumUrl, fileName);
                    if (valid) {
                        GerehUpdateManager.notifyReadyToInstall(appContext, version);
                    } else {
                        GerehUpdateManager.notifyDownloadFailed(appContext, version);
                    }
                } else if (status == DownloadManager.STATUS_FAILED) {
                    GerehUpdateManager.preferences(appContext).edit()
                        .putString("download_state", "failed").apply();
                    GerehUpdateManager.notifyDownloadFailed(appContext, version);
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
            GerehUpdateManager.notifyDownloadFailed(getContext(), version);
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
            if (status == DownloadManager.STATUS_FAILED) {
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
            boolean valid = GerehUpdateManager.verifyDownloadedSha256(
                getContext(), id, checksumUrl, apkFileName);
            JSObject result = new JSObject();
            result.put("valid", valid);
            call.resolve(result);
        }).start();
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
            Uri apkUri = manager().getUriForDownloadedFile(id);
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

await writeFile(join(javaDir, 'MainActivity.java'), mainActivity);
await writeFile(join(javaDir, 'GerehUpdaterPlugin.java'), plugin);
await writeFile(join(javaDir, 'GerehUpdateManager.java'), updateManager);
await writeFile(join(javaDir, 'GerehUpdateWorker.java'), updateWorker);
await writeFile(join(javaDir, 'GerehDownloadReceiver.java'), downloadReceiver);

const manifestPath = join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = await readFile(manifestPath, 'utf8');
let manifestChanged = false;
for (const permission of [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.POST_NOTIFICATIONS',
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

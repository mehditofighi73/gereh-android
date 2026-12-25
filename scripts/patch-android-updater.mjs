import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const appId = 'app.gereh.puzzle';
const javaDir = join('android', 'app', 'src', 'main', 'java', ...appId.split('.'));
await mkdir(javaDir, { recursive: true });

const mainActivity = `package app.gereh.puzzle;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GerehUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;

const plugin = `package app.gereh.puzzle;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GerehUpdater")
public class GerehUpdaterPlugin extends Plugin {
    private DownloadManager manager() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("gereh_updater", Context.MODE_PRIVATE);
    }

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

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        if (url == null || fileName == null ||
            !url.startsWith("https://github.com/mehditofighi73/gereh-android/releases/download/") ||
            !fileName.matches("gereh-v[0-9]+[.][0-9]+[.][0-9]+-android[.]apk")) {
            call.reject("Untrusted APK download request.");
            return;
        }
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Gereh update");
            request.setDescription("Downloading the latest signed Gereh update");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, fileName);
            long id = manager().enqueue(request);
            preferences().edit().putLong("download_id", id).putString("file_name", fileName).apply();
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
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearPendingDownload(PluginCall call) {
        long id = preferences().getLong("download_id", -1L);
        boolean removeFile = call.getBoolean("removeFile", false);
        preferences().edit().remove("download_id").remove("file_name").apply();
        if (removeFile && id > 0) manager().remove(id);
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
        String prefix = "https://github.com/mehditofighi73/gereh-android/releases/download/";
        if (id <= 0 || checksumUrl == null || !checksumUrl.startsWith(prefix) ||
            apkFileName == null || !apkFileName.matches("gereh-v[0-9]+[.][0-9]+[.][0-9]+-android[.]apk") ||
            !checksumUrl.endsWith("/" + apkFileName.replace("-android.apk", "-android-apk.sha256"))) {
            call.reject("Invalid APK integrity verification request.");
            return;
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(checksumUrl).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("Accept", "text/plain");
            String checksumLine;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                checksumLine = reader.readLine();
            }
            if (checksumLine == null || !checksumLine.matches("(?i)^[a-f0-9]{64}\\\\s+\\\\*?.+$")) {
                call.reject("The published APK checksum file is invalid.");
                return;
            }
            String[] parts = checksumLine.trim().split("\\\\s+", 2);
            if (parts.length != 2 || !parts[1].trim().equals(apkFileName)) {
                call.reject("The published checksum does not name this APK.");
                return;
            }
            String expected = parts[0].toLowerCase();
            Uri apkUri = manager().getUriForDownloadedFile(id);
            if (apkUri == null) {
                call.reject("The downloaded APK is not ready for verification.");
                return;
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = getContext().getContentResolver().openInputStream(apkUri)) {
                if (input == null) throw new IllegalStateException("Could not open downloaded APK.");
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
            }
            StringBuilder actual = new StringBuilder();
            for (byte value : digest.digest()) actual.append(String.format("%02x", value & 0xff));
            boolean valid = actual.toString().equals(expected);
            if (!valid) {
                manager().remove(id);
                preferences().edit().remove("download_id").remove("file_name").apply();
            }
            JSObject result = new JSObject();
            result.put("valid", valid);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not verify the downloaded APK.", error);
        } finally {
            if (connection != null) connection.disconnect();
        }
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

const manifestPath = join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = await readFile(manifestPath, 'utf8');
if (!manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES')) {
  const opening = manifest.match(/<manifest\b[^>]*>/);
  if (!opening) throw new Error('Android manifest root element was not found.');
  manifest = manifest.replace(opening[0], opening[0] + '\n    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />');
  await writeFile(manifestPath, manifest);
}
console.log('GerehUpdater native plugin and install permission configured.');

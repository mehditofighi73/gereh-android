from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

OUT = Path("artifacts/android-webview")
OUT.mkdir(parents=True, exist_ok=True)

# Verify the built web bundle was actually copied into the Android APK input.
native_public = Path("android/app/src/main/assets/public")
dist_public = Path("dist")
for label, folder in (("native-public", native_public), ("dist-public", dist_public)):
    files = sorted(str(path.relative_to(folder)) for path in folder.rglob("*") if path.is_file()) if folder.exists() else []
    (OUT / f"{label}-files.txt").write_text("\\n".join(files), encoding="utf-8")
    print(f"{label}: exists={folder.exists()} files={len(files)}")
if (native_public / "index.html").exists():
    (OUT / "native-index.html").write_text((native_public / "index.html").read_text(encoding="utf-8"), encoding="utf-8")
if Path("capacitor.config.json").exists():
    (OUT / "capacitor.config.json").write_text(Path("capacitor.config.json").read_text(encoding="utf-8"), encoding="utf-8")

def adb(*args, check=True, binary=False):
    print("ADB:", " ".join(args), flush=True)
    result = subprocess.run(["adb", *args], capture_output=True, text=not binary, timeout=25)
    if check and result.returncode:
        raise RuntimeError(f"adb {' '.join(args)} failed: {result.stderr if not binary else result.returncode}")
    return result.stdout

adb("wait-for-device")
adb("logcat", "-c", check=False)
adb("install", "-r", "android/app/build/outputs/apk/debug/app-debug.apk")
adb("shell", "am", "force-stop", "app.gereh.puzzle", check=False)
adb("shell", "monkey", "-p", "app.gereh.puzzle", "1")
time.sleep(10)

# Capture the actual Android WebView surface and accessibility tree.
adb("shell", "uiautomator", "dump", "/sdcard/gereh-window.xml", check=False)
ui = adb("exec-out", "cat", "/sdcard/gereh-window.xml", check=False)
(OUT / "ui-hierarchy.xml").write_text(ui or "", encoding="utf-8")
shot = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=25)
if shot.returncode == 0 and shot.stdout:
    (OUT / "android-home.png").write_bytes(shot.stdout)

log = adb("logcat", "-d", "-v", "time")
(OUT / "logcat.txt").write_text(log, encoding="utf-8")
print("=== Android UI hierarchy ===")
print((ui or "UI hierarchy unavailable")[:12000])
print("=== Relevant WebView/runtime log lines ===")
relevant = [line for line in log.splitlines() if re.search(
    r"chromium|Gereh runtime|خطای اجرای برنامه|Uncaught|ReferenceError|TypeError|SyntaxError|FATAL EXCEPTION",
    line, re.I
)]
print("\n".join(relevant[-120:]) or "No matching WebView/runtime errors in logcat.")

fatal = re.search(r"FATAL EXCEPTION|Uncaught (?:TypeError|ReferenceError|SyntaxError)|Gereh runtime|Response body is already used", log, re.I)
if fatal:
    raise SystemExit("Android WebView runtime error detected; inspect artifacts/android-webview/logcat.txt")

if "app.gereh.puzzle" not in adb("shell", "pm", "list", "packages"):
    raise SystemExit("Gereh package is not installed on the emulator.")

print("Running DOM and interaction checks inside the real Android WebView...")
subprocess.run(["node", "scripts/android-webview-cdp-smoke.mjs"], check=True)
print("Android WebView DOM and interaction checks passed.")

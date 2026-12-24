import { Capacitor, registerPlugin } from '@capacitor/core';

export const GerehUpdater = registerPlugin('GerehUpdater');
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export const isNative = () => Capacitor.isNativePlatform();

export async function triggerHaptic(kind = 'light') {
  if (!isNative()) return;
  try {
    if (kind === 'success') await Haptics.notification({ type: NotificationType.Success });
    else if (kind === 'error') await Haptics.notification({ type: NotificationType.Error });
    else await Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
  } catch {
    // Haptics are optional; gameplay must never depend on them.
  }
}

/** Write a text file to the app cache and hand it to the system share sheet. */
export async function shareTextFile(name, text) {
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  await Share.share({ title: name, dialogTitle: name, url: uri });
}

/** Write a PNG data URL to app cache and open the native Android share sheet. */
export async function shareImageFile(name, dataUrl) {
  const base64 = String(dataUrl || '').replace(/^data:image\/\w+;base64,/, '');
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: base64,
    directory: Directory.Cache,
  });
  await Share.share({ title: name, dialogTitle: name, url: uri });
}

/** Share plain text through the native Android share sheet. */
export async function shareText(title, text) {
  await Share.share({ title, text, dialogTitle: title });
}

export async function initializeNative(app) {
  if (!isNative()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // System bars are controlled by Android edge-to-edge on newer releases.
  }
  await App.addListener('backButton', () => {
    if (!app.handleBack()) App.exitApp();
  });
  try {
    await SplashScreen.hide();
  } catch {
    // The platform may already have hidden the launch splash.
  }
}

import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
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

export async function initializeNative(app) {
  if (!isNative()) return;
  try {
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#0b1120' });
  } catch {
    // Android 15+ enforces edge-to-edge status-bar behavior.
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

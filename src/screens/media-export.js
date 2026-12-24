import { isShareCancelled } from '../backup-export.js';

/**
 * Recognizes user dismissal across both Capacitor native share errors
 * and Web Share API AbortError rejections.
 */
export function isUserCancelledError(error) {
  return error?.name === 'AbortError' || isShareCancelled(error);
}

/**
 * Exports a PNG data URL cleanly across native Android WebView and web browsers.
 * - On native: always uses the system share sheet (`shareFile`) and never falls back
 *   to an `<a download>` link (which fails silently in Android WebView).
 * - Share cancellation is not an error and returns `{ ok: false, cancelled: true }`.
 * - Real errors are returned as `{ ok: false, cancelled: false, error }` so callers
 *   never display a false success toast.
 */
export async function exportImageDataUrl(filename, dataUrl, { native, shareFile, download }) {
  if (!dataUrl) {
    return { ok: false, cancelled: false, error: new Error('Empty image data URL') };
  }
  if (native) {
    try {
      await shareFile(filename, dataUrl);
      return { ok: true, method: 'share' };
    } catch (error) {
      if (isUserCancelledError(error)) {
        return { ok: false, cancelled: true };
      }
      return { ok: false, cancelled: false, error };
    }
  }
  try {
    download(dataUrl, filename);
    return { ok: true, method: 'download' };
  } catch (error) {
    return { ok: false, cancelled: false, error };
  }
}

/**
 * Shares plain text across native Android (`@capacitor/share`), Web Share API,
 * and web clipboard fallback. Cancellation never falls through to clipboard.
 */
export async function sharePlainText({ title, text }, { native, shareNative, webShare, clipboard }) {
  if (native) {
    try {
      await shareNative(title, text);
      return { ok: true, method: 'share' };
    } catch (error) {
      if (isUserCancelledError(error)) {
        return { ok: false, cancelled: true };
      }
      return { ok: false, cancelled: false, error };
    }
  }

  if (typeof webShare === 'function') {
    try {
      await webShare({ title, text });
      return { ok: true, method: 'share' };
    } catch (error) {
      if (isUserCancelledError(error)) {
        return { ok: false, cancelled: true };
      }
    }
  }

  if (typeof clipboard === 'function') {
    try {
      await clipboard(text);
      return { ok: true, method: 'clipboard' };
    } catch (error) {
      return { ok: false, cancelled: false, error };
    }
  }

  return { ok: false, cancelled: false, error: new Error('Share unavailable') };
}

/**
 * Converts SVG markup to a PNG data URL asynchronously, rejecting on decode error
 * so callers only toast/share after the image is actually rendered.
 */
export function svgMarkupToPngDataUrl(svgMarkup, size = 1024, {
  ImageCtor = globalThis.Image,
  createCanvas = () => document.createElement('canvas'),
} = {}) {
  return new Promise((resolve, reject) => {
    const img = new ImageCtor();
    const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
    img.onload = () => {
      try {
        const canvas = createCanvas();
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      } catch (error) {
        reject(error);
      }
    };
    img.onerror = () => reject(new Error('SVG rasterization failed'));
    img.src = encoded;
  });
}

export function shouldRegisterServiceWorker({ isNative, protocol }) {
  return !isNative && (protocol === 'http:' || protocol === 'https:');
}

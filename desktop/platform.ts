// Used only by the desktop Vite build. Keep pagehide/visibility saves and
// report the local bundle as available without caching a second copy.
export { initLifecycle, haptic } from '../src/platform'
export const offlineStatus = () => 'Ready for offline play.'
export function registerServiceWorker() {}

// Council links must use the public game URL even when composed offline.
export const isNative = () => true

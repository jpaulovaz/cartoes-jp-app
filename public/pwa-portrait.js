/* AcerttaPay 8.0.36: prefer portrait in installed smartphone PWAs only.
 * Tablets, desktop, and browser tabs must retain free orientation.
 * This feature is best-effort: Screen Orientation API/browser support varies.
 */
(() => {
  const currentScreen = window.screen;
  const orientation = currentScreen && currentScreen.orientation;
  if (!orientation || typeof orientation.lock !== 'function') return;

  function installed() {
    return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || navigator.standalone === true);
  }

  function smartphone() {
    const ua = String(navigator.userAgent || '');
    const platform = String(navigator.platform || '');
    const touch = Number(navigator.maxTouchPoints || 0);
    // Guard tablet/convertible identities before the phone test, irrespective of viewport.
    if (/iPad|Tablet|Kindle|Silk|PlayBook/i.test(ua) || (platform === 'MacIntel' && touch > 1)) return false;
    if (/Windows|CrOS|Macintosh/i.test(ua) && !/Windows Phone/i.test(ua)) return false;
    const isAndroid = /Android/i.test(ua);
    const uaMobile = navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean'
      ? navigator.userAgentData.mobile : null;
    if (isAndroid && !/Mobile/i.test(ua) && uaMobile !== true) return false;
    const width = Number(currentScreen.width || 0);
    const height = Number(currentScreen.height || 0);
    if (width > 0 && height > 0 && Math.min(width, height) >= 600) return false;
    return /iPhone|iPod|Windows Phone|IEMobile/i.test(ua)
      || (isAndroid && (/Mobile/i.test(ua) || uaMobile === true));
  }

  if (!installed() || !smartphone()) return;
  let inFlight = false;
  function requestPortrait() {
    if (!installed() || document.visibilityState === 'hidden' || inFlight) return;
    inFlight = true;
    try {
      Promise.resolve(orientation.lock('portrait')).then(() => {
        document.documentElement.dataset.opPortraitLock = 'active';
      }, () => {
        // Never imitate rotation with CSS or block the user when unsupported.
        document.documentElement.dataset.opPortraitLock = 'unsupported';
      }).finally(() => { inFlight = false; });
    } catch (_error) {
      inFlight = false;
      document.documentElement.dataset.opPortraitLock = 'unsupported';
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', requestPortrait, {once:true});
  } else {
    requestPortrait();
  }
  window.addEventListener('pageshow', requestPortrait);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestPortrait();
  });
})();

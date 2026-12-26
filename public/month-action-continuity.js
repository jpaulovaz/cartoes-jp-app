/* 8.4.3: navigation guard only. Page-wide progress overlays have been retired.
 * Native form and in-modal button feedback remains in app.js / month.ejs. */
(function () {
  'use strict';
  if (!/^\/month\/\d{4}\/\d{1,2}\/?$/.test(window.location.pathname)) return;

  let active = false;
  // Clear a leftover transition state from the previous release, if present.
  try { window.sessionStorage.removeItem('acerttapay:month-action-transition:v1'); }
  catch (_) { /* Storage may be unavailable in private mode. */ }

  function beginSubmission() {
    if (active) return false;
    active = true;
    return true;
  }

  function cancel() { active = false; }

  function confirmAndNavigate(url) {
    if (active) return false;
    active = true;
    if (url) window.location.assign(url);
    else window.location.reload();
    return true;
  }

  window.AcMonthActionContinuity = Object.freeze({ beginSubmission, confirmAndNavigate, cancel });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) cancel();
  });
})();

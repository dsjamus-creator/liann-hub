'use strict';
const APP_URL = 'https://lwl-backend-mhgo.onrender.com/phrasepath';
const APP_ORIGIN = new URL(APP_URL).origin;
const PARTITION = 'persist:phrasepath-lwl-v1';
function inside(raw) {
  try { const url = new URL(raw); return url.origin === APP_ORIGIN && url.protocol === 'https:' && !url.username && !url.password; }
  catch { return false; }
}
function outside(raw) {
  try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password && !inside(raw) ? url.href : null; }
  catch { return null; }
}
function locationRequest(contents, permission, details = {}) {
  return Boolean(contents && !contents.isDestroyed() && inside(contents.getURL()) &&
    ['geolocation', 'geolocation-approximate'].includes(permission) &&
    details.isMainFrame === true && inside(details.requestingUrl));
}
module.exports = { APP_URL, APP_ORIGIN, PARTITION, inside, outside, locationRequest };

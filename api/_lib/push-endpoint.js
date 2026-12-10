const pushHosts = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
]);

function isSupportedPushEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      (pushHosts.has(url.hostname) || url.hostname.endsWith(".push.apple.com") ||
        url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}

module.exports = { isSupportedPushEndpoint };

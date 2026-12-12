import { legacyClass } from "../../pwa/classes.js";
import { getPublicClassSlug } from "./familyAccess.js";

let pending;

async function registerClassWorker() {
  const slug = getPublicClassSlug();
  // Preserve the original registration and its PushSubscription for legacy icons.
  const scope = slug === legacyClass ? "/" : `/classe/${slug}`;
  const registration = await navigator.serviceWorker.register("/sw.js", { scope });

  // serviceWorker.ready can still refer to the root worker on first navigation.
  if (!registration.active) {
    const worker = registration.installing || registration.waiting;
    if (!worker) throw new Error("Missing service worker");
    await new Promise((resolve, reject) => {
      function checkState() {
        if (worker.state === "activated") resolve();
        else if (worker.state === "redundant") reject(new Error("Service worker installation failed"));
        else return;
        worker.removeEventListener("statechange", checkState);
      }
      worker.addEventListener("statechange", checkState);
      checkState();
    });
  }
  return registration;
}

export function getClassWorker() {
  pending ??= registerClassWorker().catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}

import { legacyClass } from "../../pwa/classes.js";

export function getPublicClassSlug() {
  const path = window.location.pathname;
  const route = /^\/classe\/([^/]+)/.exec(path) || /^\/pwa\/([a-z0-9-]+)\.html$/.exec(path);
  if (route) return route[1];

  // Legacy home-screen icons launch at /, even after visiting another class.
  return legacyClass;
}

export function getFamilyAccessPin(slug) {
  const storageKey = `classehub-family-pin-${slug}`;
  const params = new URLSearchParams(window.location.search);
  const urlPin = params.get("pin")?.trim();

  if (urlPin) {
    window.localStorage.setItem(storageKey, urlPin);
    return urlPin;
  }

  return window.localStorage.getItem(storageKey) || "";
}

export function saveFamilyAccessPin(slug, pin) {
  const storageKey = `classehub-family-pin-${slug}`;
  window.localStorage.setItem(storageKey, pin);
}

export function clearFamilyAccessPin(slug) {
  window.localStorage.removeItem(`classehub-family-pin-${slug}`);
}

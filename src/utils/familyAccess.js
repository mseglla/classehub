export function getPublicClassSlug() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  const classIndex = parts.indexOf("classe");

  if (classIndex >= 0 && parts[classIndex + 1]) {
    return parts[classIndex + 1];
  }

  if (parts.length === 0) {
    const lastClass = window.localStorage.getItem("classehub-last-class");
    if (lastClass) return lastClass;

    // Existing Senglars sessions may predate the remembered class.
    if (window.localStorage.getItem("classehub-family-pin-senglars") &&
        !window.localStorage.getItem("classehub-family-pin-orenetes")) {
      return "senglars";
    }
  }

  return "orenetes";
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
  window.localStorage.setItem("classehub-last-class", slug);
}

export function clearFamilyAccessPin(slug) {
  window.localStorage.removeItem(`classehub-family-pin-${slug}`);
}

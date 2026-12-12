import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { classes, legacyClass } from "./pwa/classes.js";

const base = JSON.parse(readFileSync(new URL("./pwa/base.json", import.meta.url)));
const pages = new Map();
const manifests = new Map();

for (const [slug, label] of Object.entries(classes)) {
  // Manifest and service worker scopes are URL prefixes.
  if (!/^[a-z0-9-]+$/.test(slug) || Object.keys(classes).some(
    other => other !== slug && other.startsWith(slug)
  )) throw new Error(`Invalid or overlapping class slug: ${slug}`);

  const name = `ClasseHub ${label}`;
  const path = `/classe/${slug}`;
  const manifest = slug === legacyClass ? "/manifest.webmanifest" : `/manifest-${slug}.webmanifest`;
  manifests.set(manifest, JSON.stringify({
    ...base, name, short_name: name, id: path, start_url: path, scope: path,
  }));
  const escapedName = name.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  pages.set(slug, html => html
    .replaceAll("__INSTALL_NAME__", () => escapedName)
    .replace("/manifest.webmanifest", manifest));
}

function slugFor(path) {
  return /^\/classe\/([^/]+)(?:\/alta)?\/?$/.exec(path)?.[1];
}

function serveClasses(server, preview = false) {
  server.middlewares.use((req, res, next) => {
    const [path, query] = req.url.split(/\?(.*)/s);
    const slug = slugFor(path);
    if (manifests.has(path)) {
      res.setHeader("Content-Type", "application/manifest+json");
      return res.end(manifests.get(path));
    }
    if (slug && !pages.has(slug)) {
      res.statusCode = 404;
      return res.end("Classe desconeguda");
    }
    if (slug && preview) {
      req.url = `/pwa/${slug}.html` + (query ? `?${query}` : "");
    }
    next();
  });
}

export default defineConfig({
  plugins: [{
    name: "classehub-install",
    enforce: "post",
    configureServer: serveClasses,
    configurePreviewServer(server) { serveClasses(server, true); },
    transformIndexHtml(html, context) {
      if (!context.server) return html;
      const slug = slugFor(context.originalUrl?.split("?")[0]) ?? legacyClass;
      return pages.get(slug)(html);
    },
    generateBundle(_, bundle) {
      const html = bundle["index.html"].source;
      bundle["index.html"].source = pages.get(legacyClass)(html);
      for (const [slug, render] of pages) {
        this.emitFile({ type: "asset", fileName: `pwa/${slug}.html`, source: render(html) });
      }
      for (const [url, source] of manifests) {
        this.emitFile({ type: "asset", fileName: url.slice(1), source });
      }
    },
  }],
});

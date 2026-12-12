const assert = require("node:assert/strict");
const test = require("node:test");
const { rewrites } = require("../vercel.json");

test("built class pages identify the installation before JavaScript runs", async () => {
  const { build } = await import("vite");
  const { classes } = await import("../pwa/classes.js");
  const { output } = await build({ logLevel: "silent", build: { write: false } });
  const files = new Map(output.map(asset => [asset.fileName, asset.source]));
  const manifestUrls = new Set();

  for (const [slug, label] of Object.entries(classes)) {
    const path = "/classe/" + slug;
    for (const suffix of ["", "/alta"]) {
      const rule = rewrites.find(rule => rule.source === "/classe/:slug" + suffix);
      assert.ok(rewrites.indexOf(rule) < rewrites.findIndex(rule => rule.source === "/(.*)"));
      const html = files.get(rule.destination.replace(":slug", slug).slice(1));
      const links = [...html.matchAll(/<link rel="manifest" href="([^"]+)"/g)];
      assert.equal(links.length, 1);
      const url = links[0][1];
      assert.ok(links[0].index < html.indexOf("<script"));
      assert.ok(html.includes(`<meta name="apple-mobile-web-app-title" content="ClasseHub ${label}"`));
      assert.ok(html.includes(`<title>ClasseHub ${label}</title>`));
      const manifest = JSON.parse(files.get(url.slice(1)));
      for (const key of ["id", "scope", "start_url"]) assert.equal(manifest[key], path);
      for (const key of ["name", "short_name"]) assert.equal(manifest[key], "ClasseHub " + label);
      assert.equal(manifest.display, "standalone");
      manifestUrls.add(url);
    }
  }
  assert.equal(manifestUrls.size, Object.keys(classes).length);
  assert.equal(JSON.parse(files.get("manifest.webmanifest")).id, "/classe/orenetes");
  assert.ok(files.get("index.html").includes('href="/manifest.webmanifest"'));
});

test("each installation uses its own push registration even when the root worker is ready", async t => {
  const root = { active: {}, scope: "/" };
  const registrations = [];
  const original = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
    ready: Promise.resolve(root),
    async register(script, { scope }) {
      assert.equal(script, "/sw.js");
      registrations.push(scope);
      if (scope === "/") return root;
      const worker = new EventTarget();
      worker.state = "installing";
      setImmediate(() => {
        worker.state = "activated";
        worker.dispatchEvent(new Event("statechange"));
      });
      return { installing: worker, scope };
    },
  } });
  t.after(() => {
    delete globalThis.window;
    if (original) Object.defineProperty(navigator, "serviceWorker", original);
    else delete navigator.serviceWorker;
  });

  for (const [pathname, expected] of [["/", "/"], ["/classe/orenetes", "/"],
    ["/classe/senglars/alta", "/classe/senglars"], ["/classe/futura", "/classe/futura"]]) {
    globalThis.window = { location: { pathname } };
    const { getClassWorker } = await import("../src/utils/classWorker.js?route=" + pathname);
    const registration = await getClassWorker();
    assert.equal(registration.scope, expected);
    if (registration.installing) assert.equal(registration.installing.state, "activated");
    assert.equal(await getClassWorker(), registration);
  }
  assert.deepEqual(registrations, ["/", "/", "/classe/senglars", "/classe/futura"]);
});

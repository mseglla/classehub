const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

test("stores, reads and clears PINs independently on each class route", async (t) => {
  const {
    getPublicClassSlug,
    getFamilyAccessPin,
    saveFamilyAccessPin,
    clearFamilyAccessPin,
  } = await import("../src/utils/familyAccess.js");

  const storage = new Map();
  t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected network call"));
  globalThis.window = {
    location: { pathname: "/classe/senglars/alta", search: "" },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  };
  t.after(() => { delete globalThis.window; });

  assert.equal(getPublicClassSlug(), "senglars");
  saveFamilyAccessPin(getPublicClassSlug(), "1234");
  window.location.pathname = "/classe/orenetes";
  assert.equal(getFamilyAccessPin(getPublicClassSlug()), "");

  window.location.search = "?pin=5678";
  assert.equal(getFamilyAccessPin(getPublicClassSlug()), "5678");
  window.location.search = "";
  assert.equal(getFamilyAccessPin("senglars"), "1234");
  storage.set("classehub-last-class", "senglars");
  window.location.pathname = "/";
  assert.equal(getFamilyAccessPin(getPublicClassSlug()), "5678");
  window.location.pathname = "/classe/senglars";
  assert.equal(getFamilyAccessPin(getPublicClassSlug()), "1234");
  clearFamilyAccessPin("senglars");
  assert.equal(getFamilyAccessPin("orenetes"), "5678");
  assert.equal(getFamilyAccessPin("senglars"), "");
  storage.set("classehub-last-class", "senglars");
  window.location.pathname = "/";
  assert.equal(getPublicClassSlug(), "orenetes");
  window.location.pathname = "/classe/orenetes";
  assert.equal(getPublicClassSlug(), "orenetes");
});

test("recovery for a shared email includes only families from the requested class", async () => {
  const classes = [
    { id: 1, slug: "orenetes", name: "Orenetes", is_active: true },
    { id: 2, slug: "senglars", name: "Senglars", is_active: true },
  ];
  const email = "shared@example.test";
  const tables = {
    ch_classes: classes,
    ch_family_contacts: [
      { family_id: 10, email },
      { family_id: 20, email },
    ],
    ch_families: [
      { id: 10, class_id: 1, student_name: "Infant A", access_pin: "1234", is_active: true },
      { id: 20, class_id: 2, student_name: "Infant B", access_pin: "5678", is_active: true },
    ],
  };

  const emails = [];
  const mocks = {
    "@supabase/supabase-js": {
      createClient: () => ({
        from(table) {
          let rows = tables[table];
          return {
            select() { return this; },
            eq(key, value) {
              rows = rows.filter((row) => row[key] === value);
              return this;
            },
            ilike(key, value) {
              if (value.includes("%")) return this;
              return this.eq(key, value);
            },
            in(key, values) {
              rows = rows.filter((row) => values.includes(row[key]));
              return this;
            },
            single: async () => ({ data: rows[0] }),
            then(resolve) { resolve({ data: rows }); },
          };
        },
      }),
    },
    "./_lib/email-rate-limit": { checkEmailRateLimit: async () => true },
    "./_lib/send-email": { sendEmail: async (message) => emails.push(message) },
  };
  const path = require.resolve("../api/send-family-access-link");
  const handlerModule = { exports: {} };
  runInNewContext(readFileSync(path, "utf8"), {
    require(name) {
      assert.ok(Object.hasOwn(mocks, name), `Unexpected module: ${name}`);
      return mocks[name];
    },
    module: handlerModule,
    process: {
      env: {
        SUPABASE_URL: "https://db.example.test",
        SUPABASE_SERVICE_ROLE_KEY: "mock",
        SMTP_USER: "mock",
        SMTP_PASSWORD: "mock",
        PUBLIC_APP_URL: "https://app.example.test",
      },
    },
    URL,
    console,
  }, { filename: path });

  for (const [index, classData] of classes.entries()) {
    await handlerModule.exports({
      method: "POST",
      body: { classSlug: classData.slug, email, pollId: 7 },
    }, {
      status(code) {
        assert.equal(code, 200);
        return this;
      },
      json(body) {
        assert.equal(body.ok, true);
      },
    });

    assert.equal(emails.length, index + 1);
    const message = emails[index];
    const family = tables.ch_families[index];
    const otherFamily = tables.ch_families[1 - index];
    assert.match(message.subject, new RegExp(classData.name));
    assert.ok(message.text.includes(`/classe/${classData.slug}?pin=${family.access_pin}&poll=7`));
    assert.ok(!message.text.includes(otherFamily.student_name));
    assert.ok(!message.text.includes(otherFamily.access_pin));
  }

  await handlerModule.exports({
    method: "POST",
    body: { classSlug: "senglars", email: "%@example.test" },
  }, {
    status(code) {
      assert.equal(code, 200);
      return this;
    },
    json(body) {
      assert.equal(body.ok, true);
    },
  });
  assert.equal(emails.length, 2);
});

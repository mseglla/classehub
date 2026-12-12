const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

test("class data uses the protected API and never falls back on a denied or throttled request", async (t) => {
  const { loadClassFamilyData } = await import("../src/utils/classFamilyData.js");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { pin } = JSON.parse(options.body);
    calls.push([url, options.method, JSON.parse(options.body)]);
    if (pin === "1111") return Response.json({ error: "INVALID_FAMILY_ACCESS" }, { status: 403 });
    if (pin === "3333") return Response.json({ error: "RATE_LIMITED" }, { status: 429 });
    return Response.json({ data: { families: [{ id: 21 }], events: [{ id: 22 }] } });
  });
  const db = { from() { assert.fail("Unexpected direct table read"); } };

  assert.equal((await loadClassFamilyData(db, { id: 2 }, "1111")).error.code, "INVALID_FAMILY_ACCESS");
  assert.equal((await loadClassFamilyData(db, { id: 2 }, "3333")).error.code, "RATE_LIMITED");
  assert.deepEqual((await loadClassFamilyData(db, { id: 2 }, "2222")).data.families, [{ id: 21 }]);
  assert.deepEqual(calls, ["1111", "3333", "2222"].map((pin) =>
    ["/api/class-family-data", "POST", { classId: 2, pin }]));
});

test("transition queries constrain child tables to class parents and class families", async (t) => {
  const { loadClassFamilyData } = await import("../src/utils/classFamilyData.js");
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "FAMILY_DATA_RPC_NOT_INSTALLED" }, { status: 501 }));
  const tables = {
    ch_events: { key: "class_id", rows: [{ id: 20, class_id: 1 }, { id: 21, class_id: 2 }] },
    ch_polls: { key: "class_id", rows: [{ id: 30, class_id: 1, ch_poll_options: [{ id: 50 }] },
      { id: 31, class_id: 2, ch_poll_options: [{ id: 51 }] }] },
    ch_organizations: { key: "class_id", rows: [{ id: 40, class_id: 1 }, { id: 41, class_id: 2 }] },
    ch_checklist_items: { key: "event_id", rows: [{ event_id: 20 }, { event_id: 21 }] },
    ch_poll_votes: { key: "poll_id", rows: [{ poll_id: 30, family_id: 10, option_id: 50 },
      { poll_id: 31, family_id: 11, option_id: 51 }, { poll_id: 31, family_id: 10, option_id: 51 },
      { poll_id: 31, family_id: 11, option_id: 50 }] },
  };
  for (const suffix of ["participants", "responses", "registrations"]) {
    tables["ch_organization_" + suffix] = {
      key: "organization_id",
      rows: [{ organization_id: 40, family_id: 10 },
        { organization_id: 41, family_id: 11 }, { organization_id: 41, family_id: 10 }],
    };
  }
  const filters = [];
  const db = {
    async rpc(name, args) {
      assert.equal(name, "get_public_families_for_class");
      return { data: [{ id: 9 + args.p_class_id }] };
    },
    from(name) {
      const table = tables[name];
      let rows = table.rows;
      const scope = new Set();
      return {
        select() { return this; },
        order() { return this; },
        or(filter) {
          const classId = Number(filter.match(/class_id\.eq\.(\d+)/)[1]);
          return this.eq("class_id", classId);
        },
        eq(key, value) {
          if (key === "is_active") return this;
          return this.in(key, [value]);
        },
        in(key, ids) {
          assert.ok(key === table.key || key === "family_id");
          scope.add(key);
          filters.push([name, key, ids]);
          rows = rows.filter((row) => ids.includes(row[key]));
          return this;
        },
        then(resolve) {
          assert.ok(scope.has(table.key), `Unscoped query for ${name}`);
          if (table.rows[0].family_id) assert.ok(scope.has("family_id"));
          resolve({ data: rows });
        },
      };
    },
  };
  for (const classId of [1, 2]) {
    const { data } = await loadClassFamilyData(db, { id: classId }, "mock");
    assert.deepEqual(data.checklist, [{ event_id: 19 + classId }]);
    assert.deepEqual(data.votes, [{ poll_id: 29 + classId, family_id: 9 + classId, option_id: 49 + classId }]);
    for (const key of ["participants", "responses", "registrations"]) {
      assert.deepEqual(data[key], [{
        organization_id: 39 + classId,
        family_id: 9 + classId,
        ...(key === "registrations" && { comment: null }),
      }]);
    }
  }
  assert.equal(filters.length, 24);
});

test("the manifest keeps the legacy install identity and gives Senglars its own launch URL", () => {
  const legacy = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
  const senglars = JSON.parse(readFileSync("public/manifest-senglars.webmanifest", "utf8"));
  assert.equal(legacy.id, "/classe/orenetes");
  assert.equal(legacy.start_url, "/");
  assert.equal(senglars.start_url, senglars.id);
  assert.equal(senglars.start_url, "/classe/senglars");
  assert.equal(senglars.scope, "/classe/senglars");

  const manifestLink = { href: "/manifest.webmanifest" };
  const manifestScript = readFileSync("index.html", "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(manifestScript, {
    window: { location: { pathname: "/classe/senglars/alta" } },
    document: { querySelector: () => manifestLink },
  });
  assert.equal(manifestLink.href, "/manifest-senglars.webmanifest");
});

test("push clicks retain each class window and preserve event links", async () => {
  const actions = [];
  const listeners = {};
  const windowFor = (slug) => ({
    url: `https://app.example.test/classe/${slug}`,
    async navigate(url) {
      actions.push(["navigate", slug, url]);
      return this;
    },
    focus() { actions.push(["focus", slug]); },
  });
  const windows = [windowFor("orenetes"), windowFor("senglars")];
  const self = {
    location: { origin: "https://app.example.test" },
    addEventListener(name, handler) { listeners[name] = handler; },
    clients: {
      async matchAll() { return windows; },
      openWindow(url) { actions.push(["open", url]); },
    },
    registration: {
      showNotification(title, options) { actions.push(["notification", options.data.url]); },
    },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL });

  let task;
  const waitUntil = (pending) => { task = pending; };
  const click = async (url) => {
    listeners.notificationclick({ notification: { close() {}, data: { url } }, waitUntil });
    await task;
  };
  listeners.push({ data: { json: () => ({ url: "/classe/senglars?event=5" }) }, waitUntil });
  await task;
  await click("/classe/senglars?event=5");
  windows.shift();
  await click("/classe/orenetes?poll=7");
  await click(undefined);
  windows.pop();
  await click("https://external.example.test/classe/orenetes");
  assert.deepEqual(actions, [
    ["notification", "https://app.example.test/classe/senglars?event=5"],
    ["navigate", "senglars", "https://app.example.test/classe/senglars?event=5"],
    ["focus", "senglars"],
    ["open", "https://app.example.test/classe/orenetes?poll=7"],
    ["focus", "senglars"],
    ["open", "/"],
  ]);
});

test("test push resolves its class URL from the authorized subscription class", async () => {
  const calls = [];
  const notifications = [];
  const endpoint = "https://fcm.googleapis.com/fcm/send/mock";
  const db = {
    async rpc(name, args) {
      if (name === "check_push_rate_limit") return { data: true };
      assert.equal(name, "get_family_by_pin");
      return { data: [{ id: args.p_class_id + 10 }] };
    },
    from(table) {
      const filters = {};
      return {
        select() { return this; },
        eq(key, value) { filters[key] = value; return this; },
        async maybeSingle() {
          calls.push([table, filters]);
          if (table === "ch_push_subscriptions") return { data: { endpoint } };
          assert.equal(table, "ch_classes");
          return { data: { slug: filters.id === 1 ? "orenetes" : "senglars" } };
        },
      };
    },
  };
  const mocks = {
    "@supabase/supabase-js": { createClient: () => db },
    "web-push": { async sendNotification(_, payload) { notifications.push(JSON.parse(payload)); } },
    "node:crypto": require("node:crypto"),
    "./_lib/push-environment": { isPushSandbox: () => true },
    "./_lib/push-endpoint": require("../api/_lib/push-endpoint"),
  };
  const handlerModule = { exports: {} };
  runInNewContext(readFileSync("api/send-test-push.js", "utf8"), {
    require(name) {
      assert.ok(Object.hasOwn(mocks, name));
      return mocks[name];
    },
    module: handlerModule,
    process: {
      env: {
        SUPABASE_URL: "https://db.example.test",
        SUPABASE_SERVICE_ROLE_KEY: "mock",
        PUSH_RATE_LIMIT_SECRET: "mock",
        PUSH_TEST_SUBSCRIPTION_ID: "mock",
        PUSH_TEST_VAPID_PUBLIC_KEY: "mock-public",
        PUSH_TEST_VAPID_PRIVATE_KEY: "mock-private",
      },
    },
  });

  for (const [classId, slug] of [[1, "orenetes"], [2, "senglars"]]) {
    const response = {
      status(code) { assert.equal(code, 200); return this; },
      json(body) { assert.equal(body.sent, 1); },
    };
    await handlerModule.exports({
      method: "POST",
      headers: {},
      body: { classId, accessPin: "1234", endpoint },
    }, response);
    const [[, subscription], [, classLookup]] = calls.splice(0);
    assert.equal(subscription.class_id, classId);
    assert.equal(subscription.family_id, classId + 10);
    assert.equal(classLookup.id, classId);
    assert.equal(notifications.at(-1).url, `/classe/${slug}`);
  }
});

test("birthdays remain usable without a birth year, including leap day", async () => {
  const { getBirthdayMonthDay, formatBirthdayDate } = await import("../src/utils/birthdayHelpers.js");
  assert.deepEqual(getBirthdayMonthDay("02-29"), { month: 2, day: 29 });
  assert.equal(formatBirthdayDate("02-29"), formatBirthdayDate("2020-02-29"));
  assert.match(formatBirthdayDate("02-29"), /29/);
});

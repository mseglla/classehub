const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

test("class data uses the protected API and never falls back on a denied or throttled request", async (t) => {
  const { familyRequest } = await import("../src/utils/classFamilyData.js");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { pin } = JSON.parse(options.body);
    calls.push([url, options.method, JSON.parse(options.body)]);
    if (pin === "1111") return Response.json({ error: "INVALID_FAMILY_ACCESS" }, { status: 403 });
    if (pin === "3333") return Response.json({ error: "RATE_LIMITED" }, { status: 429 });
    return Response.json({ data: { families: [{ id: 21 }], events: [{ id: 22 }] } });
  });

  assert.equal((await familyRequest(2, "1111")).error.code, "INVALID_FAMILY_ACCESS");
  assert.equal((await familyRequest(2, "3333")).error.code, "RATE_LIMITED");
  assert.deepEqual((await familyRequest(2, "2222")).data.families, [{ id: 21 }]);
  assert.deepEqual(calls, ["1111", "3333", "2222"].map((pin) =>
    ["/api/class-family-data", "POST", { classId: 2, pin }]));
});

test("missing RPC, unavailable server and invalid JSON never enable direct reads", async t => {
  const { familyRequest } = await import("../src/utils/classFamilyData.js");
  const responses = [
    Response.json({ error: "FAMILY_DATA_RPC_NOT_INSTALLED" }, { status: 501 }),
    new Response("unavailable", { status: 503 }), new Response("bad json"),
  ];
  t.mock.method(globalThis, "fetch", async () => {
    if (!responses.length) throw new Error("offline");
    return responses.shift();
  });
  for (let i = 0; i < 4; i++) assert.ok((await familyRequest(2, "1234")).error);
  assert.doesNotMatch(readFileSync("src/utils/classFamilyData.js", "utf8"), /\.(rpc|from)\(/);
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
  self.registration.scope = "https://app.example.test/classe/senglars";
  windows.pop();
  await click(undefined);
  self.registration.scope = "https://app.example.test/";
  await click("https://external.example.test/classe/orenetes");
  assert.deepEqual(actions, [
    ["notification", "https://app.example.test/classe/senglars?event=5"],
    ["navigate", "senglars", "https://app.example.test/classe/senglars?event=5"],
    ["focus", "senglars"],
    ["open", "https://app.example.test/classe/orenetes?poll=7"],
    ["open", "/"],
    ["open", "https://app.example.test/classe/senglars"],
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
    "./_lib/email-rate-limit": { checkPinOperation: async () => true },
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

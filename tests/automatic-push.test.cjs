const assert = require("node:assert/strict");
const test = require("node:test");
const webpush = require("web-push");
const { drainPush, eventMatchesClass, reminderPayload } = require("../api/_lib/automatic-push");

test("groups timed and untimed events in one notification", () => {
  const events = [{ title: "Excursió", start_time: "09:30:00" }, { title: "Festa", start_time: null }];
  assert.deepEqual(reminderPayload(events, "/classe/orenetes"), {
    title: "Demà · 2 esdeveniments",
    body: "09:30 · Excursió\nFesta",
    url: "/classe/orenetes",
  });
  assert.equal(reminderPayload([], "/classe/orenetes"), null);
});

test("Preview cannot claim deliveries even when the global switch is enabled", async (t) => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, VERCEL_ENV: "preview", PUSH_AUTOMATIC_ENABLED: "true" };
  await drainPush({ rpc: () => assert.fail("Preview attempted to claim deliveries") });
});

test("an expired push deactivates the claimed subscription and records the result", async (t) => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = {
    ...previous,
    VERCEL: "1",
    VERCEL_ENV: "production",
    PUSH_AUTOMATIC_ENABLED: "true",
    VAPID_PUBLIC_KEY: "mock-public",
    VAPID_PRIVATE_KEY: "mock-private",
  };

  const delivery = { job_id: 1, subscription_id: "device", attempts: 1 };
  const selects = {
    ch_push_jobs: { class_id: 1, event_id: 2, expires_at: new Date(Date.now() + 60000).toISOString() },
    ch_classes: { slug: "orenetes" },
    ch_events: { id: 2, class_id: 1, title: "Excursió", event_type: "classe" },
    ch_families: { is_active: true },
    ch_push_subscriptions: {
      family_id: 1,
      endpoint: "https://fcm.googleapis.com/fcm/send/mock",
      p256dh: "mock", auth: "mock", updated_at: "2026-12-10T12:00:00Z",
    },
  };
  const updates = [];
  const db = {
    rpc: async () => ({ data: [delivery] }),
    from(table) {
      const filters = {};
      let changes;
      return {
        select() { return this; },
        eq(key, value) { filters[key] = value; return this; },
        or() { return this; },
        maybeSingle: async () => ({ data: selects[table] }),
        update(value) { changes = value; return this; },
        then(resolve) { updates.push({ table, changes, filters }); resolve({ data: null }); },
      };
    },
  };
  const send = t.mock.method(webpush, "sendNotification", async () => {
    throw Object.assign(new Error("Expired"), { statusCode: 410 });
  });
  await drainPush(db, 2, 1);

  assert.equal(send.mock.callCount(), 1);
  assert.equal(JSON.parse(send.mock.calls[0].arguments[1]).url, "/classe/orenetes?event=2");
  assert.equal(updates[0].table, "ch_push_subscriptions");
  assert.equal(updates[0].changes.is_active, false);
  assert.deepEqual(updates[0].filters, { id: "device", class_id: 1, updated_at: "2026-12-10T12:00:00Z" });
  assert.equal(updates[1].changes.status, "expired");
  assert.equal(updates[1].changes.result_code, 410);
});

test("test push rejects production and a Preview that points at the production database", async (t) => {
  const handler = require("../api/send-test-push");
  const previous = process.env;
  t.after(() => { process.env = previous; });
  const result = () => ({
    status(code) { this.code = code; return this; },
    json(value) { assert.equal(value.error, "TEST_DEVICE_NOT_AUTHORIZED"); },
  });

  for (const [environment, url] of [
    ["production", "https://sandbox.supabase.co"],
    ["preview", "https://production.supabase.co"],
  ]) {
    process.env = {
      ...previous,
      VERCEL: "1",
      VERCEL_ENV: environment,
      SUPABASE_URL: url,
      PUSH_PRODUCTION_SUPABASE_URL: "https://production.supabase.co",
      PUSH_SANDBOX_SUPABASE_URL: "https://sandbox.supabase.co",
      PUSH_TEST_SUBSCRIPTION_ID: "test-device",
    };
    const response = result();
    await handler({ method: "POST" }, response);
    assert.equal(response.code, 403);
  }
});

test("publication passes the verified JWT identity to SQL and ignores client-supplied identity", async (t) => {
  const push = require("../api/_lib/automatic-push");
  const verifiedUser = "00000000-0000-0000-0000-000000000001";
  const rpc = t.mock.fn(async () => ({ data: 2 }));
  t.mock.method(push, "serverClient", () => ({
    auth: {
      getUser: async (token) => {
        assert.equal(token, "validated-token");
        return { data: { user: { id: verifiedUser } } };
      },
    },
    rpc,
  }));
  t.mock.method(push, "drainPush", async () => {});
  const handler = require("../api/event-publication");
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, VERCEL: "1", VERCEL_ENV: "production", PUSH_AUTOMATIC_ENABLED: "false" };

  const res = {
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; },
  };
  await handler({
    method: "POST",
    headers: { authorization: "Bearer validated-token" },
    body: {
      userId: "00000000-0000-0000-0000-000000000002",
      p_user_id: "00000000-0000-0000-0000-000000000002",
      p_enqueue: true,
      classId: 1,
      publicationType: "info",
      requestId: "00000000-0000-0000-0000-000000000003",
      familyIds: [],
      event: { title: "Test", event_type: "classe", start_date: "2026-12-11" },
    },
  }, res);
  assert.equal(res.code, 200);
  assert.equal(rpc.mock.callCount(), 1);
  assert.equal(rpc.mock.calls[0].arguments[1].p_user_id, verifiedUser);
  assert.equal(rpc.mock.calls[0].arguments[1].p_enqueue, false);
});

test("school notices require an explicit matching school and a general event", () => {
  const notice = { event_type: "escola", class_id: null, school_id: "school-a" };
  assert.equal(eventMatchesClass(notice, 1, "school-a"), true);
  assert.equal(eventMatchesClass(notice, 2, "school-a"), true);
  assert.equal(eventMatchesClass(notice, 3, "school-b"), false);
  assert.equal(eventMatchesClass(notice, 4, null), false);
  assert.equal(eventMatchesClass({ ...notice, school_id: null }, 1, "school-a"), false);
  assert.equal(eventMatchesClass({ ...notice, class_id: 1 }, 1, "school-a"), false);
  assert.equal(eventMatchesClass({ event_type: "classe", class_id: 1 }, 1, null), true);
  assert.equal(eventMatchesClass({ event_type: "classe", class_id: 1 }, 2, "school-a"), false);
});

test("delivery rechecks the school on publication and in the daily digest", async (t) => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = {
    ...previous, VERCEL: "1", VERCEL_ENV: "production",
    PUSH_AUTOMATIC_ENABLED: "true", VAPID_PUBLIC_KEY: "mock", VAPID_PRIVATE_KEY: "mock",
  };

  const otherSchool = { id: 8, class_id: null, school_id: "b", event_type: "escola", title: "Altres" };
  const eligible = { id: 9, class_id: null, school_id: "a", event_type: "escola", title: "Escola A" };
  const unscoped = { id: 10, class_id: null, school_id: null, event_type: "escola", title: "Antic" };
  const local = { id: 11, class_id: 1, event_type: "classe", title: "Classe", start_time: "09:00:00" };
  const expiries = new Date(Date.now() + 60_000).toISOString();
  const jobs = {
    1: { id: 1, class_id: 1, event_id: 8, expires_at: expiries },
    2: { id: 2, class_id: 1, event_id: null, reminder_date: "2026-12-11", expires_at: expiries },
  };
  const queries = [];
  const db = {
    rpc: async () => ({ data: Object.keys(jobs).map((id) => ({
      job_id: Number(id), subscription_id: "device", attempts: 1,
    })) }),
    from(table) {
      const filters = {};
      let updating = false;
      return {
        select() { return this; },
        eq(key, value) { filters[key] = value; return this; },
        is(key, value) { filters[key] = value; return this; },
        order() { return this; },
        update() { updating = true; return this; },
        async maybeSingle() {
          return { data: {
            ch_push_jobs: jobs[filters.id],
            ch_classes: { slug: "classe-a", school_id: "a" },
            ch_events: otherSchool,
            ch_families: { is_active: true },
            ch_push_subscriptions: { family_id: 1, endpoint: "https://fcm.googleapis.com/fcm/send/mock" },
          }[table] };
        },
        then(resolve) {
          if (updating) return resolve({ data: null });
          queries.push(filters);
          return resolve({ data: filters.class_id === null ? [eligible, otherSchool, unscoped] : [local] });
        },
      };
    },
  };
  const send = t.mock.method(webpush, "sendNotification", async () => ({ statusCode: 201 }));
  await drainPush(db, null, 1);

  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(queries.find((query) => query.class_id === null), {
    class_id: null, event_type: "escola", school_id: "a", start_date: "2026-12-11",
  });
  assert.equal(JSON.parse(send.mock.calls[0].arguments[1]).body, "09:00 · Classe\nEscola A");
});

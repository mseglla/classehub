const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

test("legacy signup links display only instructions and return to the same class", async t => {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false, envFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: "no-database",
      load(id) {
        if (id.endsWith("/src/lib/supabase.js")) return "export const supabase = null;";
      },
    }],
  });
  t.after(() => vite.close());
  t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected network call"));
  const { default: App } = await vite.ssrLoadModule("/src/App.jsx");
  const { default: Login } = await vite.ssrLoadModule("/src/components/public/FamilyPinAccessScreen.jsx");
  t.after(() => { delete globalThis.window; });
  for (const slug of ["orenetes", "senglars", "unconfigured"]) {
    const path = "/classe/" + slug;
    const login = renderToStaticMarkup(React.createElement(Login, { signupUrl: path + "/alta" }));
    assert.ok(login.includes('href="' + path + '/alta"'));
    assert.match(login, /Com puc accedir a la classe/);
    assert.match(login, /No recordo el PIN/);
    for (const suffix of ["/alta", "/alta/"]) {
      globalThis.window = { location: { pathname: path + suffix, search: "?pin=9999" } };
      const html = renderToStaticMarkup(React.createElement(App));
      assert.match(html, /Sol·licita accés a la classe/);
      assert.match(html, /delegat o delegada/);
      assert.match(html, /Tornar a la classe/);
      assert.deepEqual([...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m => m[1]), [path]);
      assert.doesNotMatch(html, /<form|<input|<button|9999|mailto:|wa\.me/);
    }
  }
});

function response(expected) {
  return {
    setHeader() {},
    status(code) { assert.equal(code, expected); return this; },
    json(value) { return value; },
  };
}

test("retired welcome endpoint cannot read a PIN or start any transport", async () => {
  const handler = {};
  runInNewContext(readFileSync("api/send-welcome-email.js", "utf8"), { module: handler });
  for (const method of ["GET","POST"]) {
    const result = await handler.exports({
      method, get body() { assert.fail("Unexpected body access"); },
    }, response(410));
    assert.equal(JSON.stringify(result), '{"error":"FAMILY_SIGNUP_CLOSED"}');
  }
});

function reminderFixture() {
  const user = { id: "manager", email: "manager@example.invalid", email_confirmed_at: "2026-01-01" };
  const sent = [];
  const contactQueries = [];
  const tables = {
    ch_classes: [{ id: 2, slug: "class-b" }],
    ch_polls: [{ id: 3, class_id: 2, question: "Test" }],
    ch_organizations: [{ id: 4, class_id: 2, organization_type: "registration" }],
    ch_organization_participants: [{ organization_id: 4, family_id: 5 }],
    ch_organization_registrations: [],
    ch_organization_responses: [],
    ch_reminder_logs: [],
    ch_admin_class_permissions: [{ user_id: user.id, class_id: 1, role: "admin" }],
    ch_families: [{ id: 5, class_id: 2, is_active: true, access_pin: "9999" }],
    ch_family_contacts: [{ id: 50, family_id: 5, email: "contact@example.invalid", wants_email_reminders: true }],
    ch_poll_votes: [],
  };
  const db = {
    auth: { getUser: async () => ({ data: { user } }) },
    from(name) {
      let rows = tables[name];
      return {
        select() { return this; },
        eq(key, value) { return this.in(key, [value]); },
        in(key, values) {
          if (name === "ch_family_contacts" && key === "family_id") contactQueries.push([...values]);
          rows = rows.filter(row => values.includes(row[key]));
          return this;
        },
        async insert(row) { assert.equal(name, "ch_reminder_logs"); rows.push(row); return {}; },
        limit() { return this; },
        async single() { return { data: rows[0] }; },
        async maybeSingle() { return this.single(); },
        then(resolve) { resolve({ data: rows }); },
      };
    },
  };
  const mocks = {
    "@supabase/supabase-js": { createClient: () => db },
    "./_lib/send-email": { sendEmail: async message => sent.push(message) },
  };
  function reminder(file) {
    const handler = {};
    runInNewContext(readFileSync(file, "utf8"), {
      module: handler, require: name => mocks[name],
      process: { env: { SUPABASE_URL: "mock", SUPABASE_SERVICE_ROLE_KEY: "mock",
        SMTP_USER: "mock", SMTP_PASSWORD: "mock", PUBLIC_APP_URL: "https://app.example.invalid" } },
    });
    return (body, status, headers = { authorization: "Bearer mock" }) =>
      handler.exports({ method: "POST", headers, body }, response(status));
  }
  const poll = reminder("api/send-poll-reminders.js");
  const org = reminder("api/send-reminders.js");
  const authorize = () =>
    tables.ch_admin_class_permissions.push({ user_id: user.id, role: "delegate", class_id: 2 });
  return { user, tables, authorize, sent, contactQueries, poll, org };
}

test("all reminders require permission for the resource's class", async () => {
  const { poll, org, sent, contactQueries } = reminderFixture();
  for (const [send, args] of [
    [poll, { targetPollId: 3, mode: "test" }],
    [poll, { targetPollId: 3, mode: "bulk" }],
    [org, { organizationId: 4, classId: 1 }],
  ]) {
    await send(args, 401, {});
    await send(args, 403);
  }
  assert.deepEqual(sent, []);
  assert.deepEqual(contactQueries, []);
});

test("ambiguous, legacy and contradictory poll reminders fail without sending", async () => {
  const { poll, authorize, sent, contactQueries, user } = reminderFixture();
  authorize();
  for (const mode of [undefined, "", " ", null, 0, false, [], {}, "unknown", "TEST", "bulk "]) {
    const body = mode === undefined ? { targetPollId: 3 } : { targetPollId: 3, mode };
    const result = await poll(body, 400);
    if (mode === undefined) assert.equal(result.error, "CLIENT_UPDATE_REQUIRED");
  }
  for (const testEmail of ["", null, " ", user.email, "other@example.invalid", false, []]) {
    for (const fields of [{}, { mode: "test" }, { mode: "bulk" }]) {
      const result = await poll({ targetPollId: 3, testEmail, ...fields }, 400);
      assert.equal(result.error, "CLIENT_UPDATE_REQUIRED");
      assert.match(result.message, /Actualitza/);
    }
  }
  for (const body of [null, {}, { mode: "test" }, { mode: "bulk", targetPollId: null },
    { mode: "bulk", targetPollId: 3, testMode: true }, { mode: "test", targetPollId: 3, bulk: true },
    { mode: "test", targetPollId: 3, email: user.email }]) {
    await poll(body, 400);
  }
  assert.deepEqual(contactQueries, []);
  assert.deepEqual(sent, []);
});

test("old and mixed poll contracts never send or query contacts", async () => {
  const { poll, authorize, sent, contactQueries } = reminderFixture();
  authorize();
  for (const mode of ["test", "bulk"]) {
    for (const body of [{ pollId: 3, mode }, { pollId: 3, targetPollId: 3, mode },
      { pollId: 3, testEmail: "" }, { pollId: 3, testEmail: "old@example.invalid" }]) {
      const result = await poll(body, 400);
      assert.equal(result.error, "CLIENT_UPDATE_REQUIRED");
    }
  }
  assert.deepEqual(contactQueries, []);
  assert.deepEqual(sent, []);
});

test("poll test uses only the confirmed account without a PIN, bulk reaches opted-in pending contacts", async () => {
  const { poll, tables, authorize, user, sent, contactQueries } = reminderFixture();
  authorize();
  const account = { ...user };
  const request = { targetPollId: 3, mode: "test" };
  user.email_confirmed_at = null;
  await poll(request, 403);
  Object.assign(user, account);
  for (const email of [null, "", " ", undefined]) {
    user.email = email;
    await poll(request, 403);
  }
  assert.equal(sent.length, 0);
  Object.assign(user, account);
  const result = await poll(request, 200);
  assert.equal(result.sent, 1);
  assert.equal(result.sentFamilies, 0);
  assert.deepEqual(sent.map(message => message.to), [user.email]);
  assert.match(sent[0].text, /classe\/class-b\?poll=3/);
  assert.doesNotMatch(JSON.stringify(sent[0]), /pin=|9999/);
  assert.deepEqual(contactQueries, []);

  tables.ch_families.push({ id: 6, class_id: 2, access_pin: "8888", is_active: true });
  tables.ch_poll_votes.push({ poll_id: 3, family_id: 6 });
  tables.ch_family_contacts.push(
    { id: 51, family_id: 5, email: "second@example.invalid", wants_email_reminders: true },
    { id: 52, family_id: 5, email: "optout@example.invalid", wants_email_reminders: false },
    { id: 60, family_id: 6, email: "voted@example.invalid", wants_email_reminders: true },
  );
  const bulk = await poll({ targetPollId: 3, mode: "bulk" }, 200);
  assert.equal(bulk.sent, 2);
  assert.equal(bulk.sentFamilies, 1);
  assert.deepEqual(sent.map(message => message.to), [user.email, "contact@example.invalid", "second@example.invalid"]);
  assert.match(sent[1].text, /classe\/class-b\?pin=9999&poll=3/);
});

function counts(result) {
  const { pendingFamilies, contacts, sent, sentFamilies, skipped, skippedAlreadySent, errors } = result;
  assert.equal(contacts, sent + skipped + errors.length);
  assert.equal(result.providerMessageIds.length, sent);
  return { pendingFamilies, contacts, sent, sentFamilies, skipped, skippedAlreadySent };
}

test("organization reminders scope the contact query and count contacts separately from families", async () => {
  const { org, tables, authorize, sent, contactQueries } = reminderFixture();
  authorize();
  for (const id of [6, 7, 8, 9, 10, 11]) {
    tables.ch_organization_participants.push({ organization_id: 4, family_id: id });
    tables.ch_families.push({ id, class_id: id === 7 ? 1 : 2, is_active: id !== 6,
      access_pin: id === 8 ? null : "8888" });
    tables.ch_family_contacts.push({ id: id * 10, family_id: id,
      email: `contact${id}@example.invalid`, wants_email_reminders: id !== 9 });
  }
  tables.ch_organization_responses.push({ organization_id: 4, family_id: 10, response: "no" });
  tables.ch_organization_registrations.push({ organization_id: 4, family_id: 11 });
  tables.ch_family_contacts.push(
    { id: 51, family_id: 5, email: "already@example.invalid", wants_email_reminders: true },
    { id: 52, family_id: 5, email: "second@example.invalid", wants_email_reminders: true },
  );
  tables.ch_reminder_logs.push({ organization_id: 4, contact_id: 51, channel: "email", status: "sent" });
  const result = await org({ organizationId: 4 }, 200);
  assert.deepEqual(contactQueries, [[5, 8, 9]]);
  assert.deepEqual(counts(result), {
    pendingFamilies: 3, contacts: 4, sent: 2, sentFamilies: 1, skipped: 2, skippedAlreadySent: 1,
  });
  assert.deepEqual(sent.map(message => message.to), ["contact@example.invalid", "second@example.invalid"]);
  assert.deepEqual(tables.ch_reminder_logs.map(log => log.contact_id), [51, 50, 52]);
  const repeat = await org({ organizationId: 4 }, 200);
  assert.deepEqual(counts(repeat), {
    pendingFamilies: 3, contacts: 4, sent: 0, sentFamilies: 0, skipped: 4, skippedAlreadySent: 3,
  });
  assert.equal(sent.length, 2);
});

test("empty participant, pending, validated or opted-in sets never send", async () => {
  const { org, tables, authorize, sent, contactQueries } = reminderFixture();
  authorize();
  tables.ch_organizations[0].organization_type = "attendance";
  const empty = { pendingFamilies: 0, contacts: 0, sent: 0, sentFamilies: 0, skipped: 0, skippedAlreadySent: 0 };
  const run = async () => counts(await org({ organizationId: 4 }, 200));
  tables.ch_organization_participants.length = 0;
  assert.deepEqual(await run(), empty);
  tables.ch_organization_participants.push({ organization_id: 4, family_id: 5 });
  tables.ch_organization_responses.push({ organization_id: 4, family_id: 5 });
  assert.deepEqual(await run(), empty);
  tables.ch_organization_responses.length = 0;
  tables.ch_families[0].is_active = false;
  assert.deepEqual(await run(), empty);
  assert.deepEqual(contactQueries, []);
  tables.ch_families[0].is_active = true;
  tables.ch_family_contacts[0].wants_email_reminders = false;
  assert.deepEqual(await run(), { ...empty, pendingFamilies: 1 });
  assert.deepEqual(sent, []);
});

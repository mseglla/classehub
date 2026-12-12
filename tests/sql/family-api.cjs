// Run only from run-isolation.py. Stand in for PostgREST transport, executing
// the actual API, limiter and exported PostgreSQL bodies over a private socket.
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const socket = process.argv[2];
assert.match(socket, /^\/tmp\/tmp[\w-]+$/);
const calls = [];
function query(sql) {
  return execFileSync("psql", ["-XqAt", "-h", socket, "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1"], { input: "set role service_role;\n" + sql, encoding: "utf8" }).trim();
}

const transport = {
  async rpc(name, args) {
    calls.push(name);
    assert.match(name, /^[a-z_]+$/);
    const params = Object.entries(args).map(([key, value]) => {
      assert.match(key, /^p_[a-z0-9_]+$/);
      if (Array.isArray(value)) {
        assert.ok(value.every(Number.isSafeInteger));
        return key + " => ARRAY[" + value.join(",") + "]::bigint[]";
      }
      return key + " => '" + String(value).replaceAll("'", "''") + "'";
    });
    const fn = "public." + name + "(" + params.join(",") + ")";
    const rows = ["get_family_by_pin", "get_checklist_item_status_with_pin",
      "set_checklist_item_status_with_pin", "change_family_access_pin"].includes(name);
    const result = rows ? query("select coalesce(json_agg(t),'[]') from " + fn + " t;")
      : query("select to_json(" + fn + ");");
    return { data: JSON.parse(result) };
  },
};

process.env.PUSH_RATE_LIMIT_SECRET = "local-disposable";
const handler = {};
runInNewContext(readFileSync("api/class-family-data.js", "utf8"), {
  module: handler,
  process: { env: { SUPABASE_URL: "https://local.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture" } },
  require(name) {
    if (name === "./_lib/email-rate-limit") return require("../../api/_lib/email-rate-limit");
    assert.equal(name, "@supabase/supabase-js");
    return { createClient: () => transport };
  },
});

async function request(action, input, status = 200, pin = "2222") {
  let response;
  calls.length = 0;
  await handler.exports({
    method: "POST", body: { pin, classId: 2, action, input },
    headers: { "x-vercel-forwarded-for": "192.0.2.1" },
  }, {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { response = { code: this.code, ...body }; },
  });
  assert.equal(response.code, status, action + " " + response.error);
  assert.equal(calls[0], "check_push_rate_limit");
  return response.data;
}

(async () => {
  const session = await request("session");
  assert.equal(session.viewer.id, 102);
  assert.ok(!JSON.stringify(session).includes("child_birth_date"));
  await request("checklist", { p_checklist_item_id: 304, p_is_done: true });
  assert.equal((await request("session")).statuses[0].checklist_item_id, 304);
  await request("checklist", { p_checklist_item_id: 305, p_is_done: true }, 400);
  await request("vote", { p_poll_id: 402, p_option_ids: [502, 503] });
  await request("vote", { p_poll_id: 402, p_option_ids: [501] }, 400);
  await request("register", { p_organization_id: 602, p_adults_count: 2,
    p_children_count: 1, p_under3_count: 0, p_comment: "local", p_family_id: 101 });
  assert.ok((await request("session")).registrations.some(r => r.family_id === 102 && r.comment === "local"));
  await request("respond", { p_organization_id: 602, p_response: "no" });
  assert.ok(!(await request("session")).registrations.some(r => r.family_id === 102));
  await request("respond", { p_organization_id: 601, p_response: "sí" }, 400);
  await request("get_public_class_data_with_pin", {}, 400);
  const changed = await request("changePin", { p_new_pin: "0002" });
  assert.ok(changed[0].success && !("new_pin" in changed[0]));
  assert.equal((await request("session", {}, 200, "0002")).viewer.id, 102);
  query("insert into ch_push_security_attempts(action,ip_hash,succeeded) select 'class_family_data', " +
    "(select ip_hash from ch_push_security_attempts limit 1), false from generate_series(1,120);");
  await request("session", {}, 429, "0002");
  assert.deepEqual(calls, ["check_push_rate_limit"]);
  console.log("API + PostgreSQL family flows and quota passed");
})().catch(error => { console.error(error); process.exitCode = 1; });

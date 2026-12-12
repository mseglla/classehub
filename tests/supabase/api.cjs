// Route the real Supabase JS client's RPC HTTP traffic inside the isolated network.
// No host gateway, external fetch or project environment is used.
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const project = process.argv[2];
assert.match(project, /^classehub-test-[a-f0-9]{10}$/);
const token = readFileSync(0, "utf8").trim();
process.env.SUPABASE_URL = "http://rest:3000";
process.env.SUPABASE_SERVICE_ROLE_KEY = token;
process.env.PUSH_RATE_LIMIT_SECRET = "test-only";
const calls = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, "http://rest:3000");
  assert.match(url.pathname, /^\/rest\/v1\/rpc\/[a-z_]+$/);
  assert.equal(init.method, "POST");
  const auth = new Headers(init.headers).get("authorization");
  assert.equal(auth === "Bearer " + token, true);
  calls.push(url.pathname.split("/").pop());
  const output = execFileSync("docker", [
    "exec", "-i", project + "-db-1", "curl", "--max-time", "8", "-sS", "-w", "%{http_code}",
    "-H", "Authorization: " + auth, "-H", "Content-Type: application/json",
    "--data-binary", "@-", url.origin + url.pathname.slice("/rest/v1".length) + url.search,
  ], { input: init.body, encoding: "utf8" });
  return new Response(output.slice(0,-3) || null, {
    status: Number(output.slice(-3)), headers: { "content-type": "application/json" },
  });
};
const handler = require("../../api/class-family-data");
async function request(action, input, expected, pin = "1111") {
  let response;
  calls.length = 0;
  await handler({
    method: "POST", headers: { "x-vercel-forwarded-for": "192.0.2.1" },
    body: { classId: 1, pin, action, input },
  }, {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(value) { response = { code: this.code, ...value }; },
  });
  assert.equal(response.code, expected, JSON.stringify([action, calls, response.error]));
  assert.equal(calls[0], "check_push_rate_limit");
  return response.data;
}

(async () => {
  if (process.argv[3] === "quota") {
    await request("session", {}, 429);
    assert.deepEqual(calls, ["check_push_rate_limit"]);
    return;
  }
  assert.equal((await request("session", {}, 200)).viewer.id, 101);
  await request("session", {}, 403, "3333");
  await request("checklist", { p_checklist_item_id: 3, p_is_done:true }, 400);
  await request("vote", { p_poll_id: 1, p_option_ids: [1,2] }, 200);
  await request("register", { p_organization_id: 1, p_adults_count: 2,
    p_children_count: 0, p_under3_count: 0, p_comment: "Synthetic" }, 200);
  await request("respond", { p_organization_id: 1, p_response:"no" }, 200);
  await request("respond", { p_organization_id: 3, p_response:"no" }, 400);
})().catch(err => { console.error(err); process.exitCode = 1; });

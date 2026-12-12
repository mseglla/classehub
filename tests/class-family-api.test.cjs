const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

test("family data checks a dedicated limit before the PIN RPC and fails closed", async () => {
  const calls = [];
  let decision;
  const db = {
    async rpc(name, args) {
      calls.push([name, args.p_class_id]);
      return { data: { families: [] } };
    },
  };
  const handlerModule = { exports: {} };
  const mocks = {
    "@supabase/supabase-js": { createClient: () => db },
    "./_lib/email-rate-limit": {
      async checkRequestRateLimit(client, request, action) {
        assert.equal(client, db);
        assert.equal(request.headers["x-vercel-forwarded-for"], "192.0.2.1");
        calls.push(action);
        if (decision instanceof Error) throw decision;
        return decision;
      },
    },
  };
  runInNewContext(readFileSync("api/class-family-data.js", "utf8"), {
    require(name) {
      assert.ok(Object.hasOwn(mocks, name));
      return mocks[name];
    },
    module: handlerModule,
    process: { env: {
      VERCEL: "1",
      SUPABASE_URL: "https://database.example.test",
      SUPABASE_SERVICE_ROLE_KEY: "mock",
    } },
  });
  const request = {
    method: "POST",
    headers: { "x-vercel-forwarded-for": "192.0.2.1" },
    body: { classId: 2, pin: "1234" },
  };

  for (const [result, status] of [[false, 429], [new Error("Unavailable"), 503], [true, 200]]) {
    decision = result;
    await handlerModule.exports(request, {
      setHeader(name, value) { assert.deepEqual([name, value], ["Cache-Control", "no-store"]); },
      status(code) { assert.equal(code, status); return this; },
      json() {},
    });
    const recorded = JSON.stringify(calls.splice(0));
    assert.equal(recorded, JSON.stringify(status === 200
      ? ["class_family_data", ["get_class_family_data", 2]]
      : ["class_family_data"]));
  }
});

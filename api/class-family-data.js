const { createClient } = require("@supabase/supabase-js");
const { checkRequestRateLimit } = require("./_lib/email-rate-limit");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const { classId, pin } = req.body || {};
  if (!Number.isSafeInteger(classId) || classId <= 0 ||
      typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ error: "INVALID_REQUEST" });
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || (process.env.VERCEL === "1" && !req.headers["x-vercel-forwarded-for"])) {
    return res.status(503).json({ error: "FAMILY_DATA_UNAVAILABLE" });
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const allowed = await checkRequestRateLimit(supabase, req, "class_family_data");
    if (!allowed) {
      return res.status(429).json({ error: "RATE_LIMITED" });
    }

    const { data, error } = await supabase.rpc("get_class_family_data", {
      p_class_id: classId,
      p_access_pin: pin,
    });

    if (error?.code === "42501") {
      return res.status(403).json({ error: "INVALID_FAMILY_ACCESS" });
    }
    if (error?.code === "PGRST202") {
      return res.status(501).json({ error: "FAMILY_DATA_RPC_NOT_INSTALLED" });
    }
    if (error || !data) {
      return res.status(503).json({ error: "FAMILY_DATA_UNAVAILABLE" });
    }
    return res.status(200).json({ data });
  } catch {
    return res.status(503).json({ error: "FAMILY_DATA_UNAVAILABLE" });
  }
};

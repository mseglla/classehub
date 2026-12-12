const crypto = require("node:crypto");

function getIpHash(req) {
  const secret = process.env.PUSH_RATE_LIMIT_SECRET;

  if (!secret) {
    throw new Error("MISSING_RATE_LIMIT_SECRET");
  }

  if (process.env.VERCEL === "1" && !req.headers["x-vercel-forwarded-for"]?.trim()) {
    throw new Error("MISSING_PLATFORM_IP");
  }

  const ip = String(
    req.headers["x-vercel-forwarded-for"] ||
    req.headers["x-real-ip"] ||
    req.socket?.remoteAddress ||
    "unknown"
  ).split(",")[0].trim();

  return crypto
    .createHmac("sha256", secret)
    .update(ip)
    .digest("hex");
}

async function checkRequestRateLimit(supabase, req, action) {
  const { data: allowed, error } = await supabase.rpc(
    "check_push_rate_limit",
    {
      p_action: action,
      p_ip_hash: getIpHash(req),
    }
  );

  if (error) {
    throw error;
  }

  return allowed === true;
}

// These endpoints validate a PIN too. Keep their original quotas and also
// charge the same IP budget as a family session before checking any PIN.
async function checkPinOperation(supabase, req, action) {
  return await checkRequestRateLimit(supabase, req, action) &&
    await checkRequestRateLimit(supabase, req, "class_family_data");
}

module.exports = { checkEmailRateLimit: checkRequestRateLimit, checkRequestRateLimit, checkPinOperation };

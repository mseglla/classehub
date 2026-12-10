function isVercelProduction() {
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production";
}

function isPushSandbox() {
  if (process.env.VERCEL_ENV === "production") return false;

  try {
    const current = new URL(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
    const sandbox = new URL(process.env.PUSH_SANDBOX_SUPABASE_URL);
    const production = new URL(process.env.PUSH_PRODUCTION_SUPABASE_URL);
    // Hosted Supabase origins identify separate projects. Path aliases are insufficient.
    const hostedProject = /^https:\/\/[a-z0-9]+\.supabase\.co$/;
    return hostedProject.test(sandbox.origin) && hostedProject.test(production.origin) &&
      current.origin === sandbox.origin && sandbox.origin !== production.origin;
  } catch {
    return false;
  }
}

module.exports = { isPushSandbox, isVercelProduction };

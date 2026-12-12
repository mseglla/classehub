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
    // Keep the deployed read contract until all clients have refreshed.
    const { action, input = {} } = req.body;
    if (action === undefined) return res.status(200).json({ data });

    const access = { p_class_id: classId, p_access_pin: pin };
    const denied = () => res.status(403).json({ error: "INVALID_FAMILY_ACCESS" });
    const invalid = () => res.status(400).json({ error: "INVALID_REQUEST" });
    const failed = () => res.status(503).json({ error: "FAMILY_DATA_UNAVAILABLE" });
    const contains = (rows, id) => rows.some(row => row.id === id);
    if (!input || typeof input !== "object" || Array.isArray(input)) return invalid();

    // Authorize against the active class projection, never against a client family ID.
    const family = await supabase.rpc("get_family_by_pin", access);
    if (family.error) return failed();
    if (family.data?.length !== 1) return denied();
    const viewer = data.families.find(row => row.id === family.data[0].id);
    if (!viewer) return denied();

    let result;
    switch (action) {
      case "session": {
        const status = await supabase.rpc("get_checklist_item_status_with_pin", access);
        if (status.error) return failed();
        const statuses = status.data.filter(row =>
          row.family_id === viewer.id && contains(data.checklist, row.checklist_item_id)
        ).map(({ checklist_item_id, family_id, is_done }) => ({ checklist_item_id, family_id, is_done }));
        return res.status(200).json({ data: { ...data, viewer, statuses } });
      }
      case "changePin": {
        const { p_new_pin } = input;
        if (typeof p_new_pin !== "string" || !/^\d{4}$/.test(p_new_pin)) return invalid();
        result = await supabase.rpc("change_family_access_pin", {
          p_class_id: classId, p_current_pin: pin, p_new_pin,
        });
        if (result.error) return failed();
        return res.status(200).json({ data: result.data.map(({ success, message }) => ({ success, message })) });
      }
      case "checklist": {
        const { p_checklist_item_id, p_is_done } = input;
        if (!contains(data.checklist, p_checklist_item_id) || typeof p_is_done !== "boolean") return invalid();
        result = await supabase.rpc("set_checklist_item_status_with_pin", {
          ...access, p_checklist_item_id, p_is_done,
        });
        break;
      }
      case "vote": {
        const { p_poll_id, p_option_ids } = input;
        const poll = data.polls.find(row => row.id === p_poll_id);
        if (!poll || !Array.isArray(p_option_ids) || !p_option_ids.length ||
            new Set(p_option_ids).size !== p_option_ids.length ||
            !p_option_ids.every(id => contains(poll.ch_poll_options, id))) return invalid();
        result = await supabase.rpc("vote_poll_with_pin_options", { p_poll_id, p_option_ids, p_access_pin: pin });
        break;
      }
      case "respond":
      case "register": {
        const { p_organization_id, p_response, p_adults_count, p_children_count, p_under3_count, p_comment } = input;
        if (!contains(data.organizations, p_organization_id) ||
            !data.participants.some(row => row.organization_id === p_organization_id && row.family_id === viewer.id)) {
          return invalid();
        }
        const target = { p_organization_id, p_access_pin: pin };
        if (action === "respond") {
          if (!["sí", "no"].includes(p_response)) return invalid();
          result = await supabase.rpc("respond_organization_with_pin", { ...target, p_response });
        } else {
          if (![p_adults_count, p_children_count, p_under3_count].every(n => Number.isSafeInteger(n) && n >= 0)
              || p_adults_count < 1 || typeof p_comment !== "string") return invalid();
          result = await supabase.rpc("register_organization_with_pin", {
            ...target, p_adults_count, p_children_count, p_under3_count, p_comment,
          });
        }
        break;
      }
      default: return invalid();
    }
    return result.error ? failed() : res.status(200).json({ data: true });
  } catch {
    return res.status(503).json({ error: "FAMILY_DATA_UNAVAILABLE" });
  }
};

const { isPushSandbox, isVercelProduction } = require("./_lib/push-environment");
const { automaticPushEnabled, drainPush, serverClient } = require("./_lib/automatic-push");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });

  if (!isVercelProduction() && !isPushSandbox()) {
    return res.status(403).json({ error: "ISOLATED_ENVIRONMENT_REQUIRED" });
  }

  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "UNAUTHORIZED" });

  try {
    const db = serverClient();
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: "UNAUTHORIZED" });

    const { classId, event, publicationType, closeDate, familyIds, requestId, preference, enabled } = req.body || {};
    if (!Number.isSafeInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: "INVALID_CLASS" });
    }

    if (preference !== undefined) {
      if (!["push_new_events", "push_day_before"].includes(preference) || typeof enabled !== "boolean") {
        return res.status(400).json({ error: "INVALID_PREFERENCE" });
      }
      const { data: updated, error: preferenceError } = await db.rpc("ch_set_push_preference", {
        p_user_id: user.id,
        p_class_id: classId,
        p_preference: preference,
        p_enabled: enabled,
      });
      if (preferenceError) throw new Error(preferenceError.code || "DATABASE_ERROR");
      if (!updated) return res.status(403).json({ error: "FORBIDDEN" });
      return res.status(200).json({ success: true });
    }

    if (!event || typeof event.title !== "string" || !event.title.trim() ||
        !["classe", "escola"].includes(event.event_type) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(event.start_date) ||
        !["info", "attendance", "registration"].includes(publicationType) ||
        typeof requestId !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestId) ||
        !Array.isArray(familyIds) || familyIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      return res.status(400).json({ error: "INVALID_PUBLICATION" });
    }

    const { data: eventId, error: publishError } = await db.rpc("ch_publish_event", {
      p_user_id: user.id,
      p_request_id: requestId,
      p_class_id: classId,
      p_event: event,
      p_publication_type: publicationType,
      p_close_date: closeDate || null,
      p_family_ids: familyIds,
      p_enqueue: automaticPushEnabled(),
    });
    if (publishError?.code === "42501") return res.status(403).json({ error: "FORBIDDEN" });
    if (publishError?.code === "23505") return res.status(409).json({ error: "PUBLICATION_CONFLICT" });
    if (publishError) throw new Error(publishError.code || "DATABASE_ERROR");
    if (eventId === null) return res.status(409).json({ error: "PUBLICATION_DELETED" });

    // Recovery can pick up pending deliveries if the immediate batch fails or fills up.
    try {
      await drainPush(db, eventId, 1);
    } catch (pushError) {
      console.error("Automatic push dispatch failed", { code: pushError.message });
    }
    return res.status(200).json({ eventId });
  } catch (error) {
    console.error("Event publication request failed", { code: error.message });
    return res.status(500).json({ error: "PUBLICATION_FAILED" });
  }
};

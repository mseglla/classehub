const { createClient } = require("@supabase/supabase-js");
const webpush = require("web-push");
const { isVercelProduction } = require("./push-environment");
const { isSupportedPushEndpoint } = require("./push-endpoint");

function serverClient() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function automaticPushEnabled() {
  return isVercelProduction() &&
    process.env.PUSH_AUTOMATIC_ENABLED === "true";
}

async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.code || "DATABASE_ERROR");
  return data;
}

const madridDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });

function reminderPayload(events, url, day = "Demà") {
  if (!events.length) return null;
  const lines = events.map((event) => {
    const time = event.start_time?.slice(0, 5);
    return time ? `${time} · ${event.title}` : event.title;
  });
  const title = events.length === 1 ? `${day} a ClasseHub` : `${day} · ${events.length} esdeveniments`;
  // Bound the text before sending it through push services with small payload limits.
  const body = Array.from(lines.join("\n"));
  return { title, body: body.length > 700 ? `${body.slice(0, 699).join("")}…` : body.join(""), url };
}

function eventMatchesClass(event, classId, schoolId) {
  if (event.event_type === "escola") {
    return event.class_id == null && event.school_id != null && schoolId != null &&
      String(event.school_id) === String(schoolId);
  }
  return event.class_id != null && String(event.class_id) === String(classId);
}

async function loadPayload(db, job, classInfo) {
  const url = `/classe/${encodeURIComponent(classInfo.slug)}`;
  const events = () => db.from("ch_events").select("id, title, start_time, event_type, class_id, school_id");
  const matches = (event) => eventMatchesClass(event, job.class_id, classInfo.school_id);
  if (job.event_id !== null) {
    const event = await unwrap(events().eq("id", job.event_id).maybeSingle());
    return event && matches(event) && {
      title: event.event_type === "escola" ? "Nou avís d'escola" : "Nou esdeveniment de classe",
      body: Array.from(event.title).slice(0, 700).join(""),
      url: `${url}?event=${encodeURIComponent(event.id)}`,
    };
  }

  const [classEvents, schoolEvents] = await Promise.all([
    unwrap(events().eq("class_id", job.class_id).eq("start_date", job.reminder_date)
      .order("start_time", { nullsFirst: false }).order("id")),
    classInfo.school_id == null ? [] : unwrap(events().is("class_id", null)
      .eq("event_type", "escola").eq("school_id", classInfo.school_id)
      .eq("start_date", job.reminder_date).order("start_time", { nullsFirst: false }).order("id")),
  ]);
  const scheduledEvents = [...classEvents, ...schoolEvents].filter(matches)
    .sort((a, b) => (a.start_time || "99:99").localeCompare(b.start_time || "99:99"));
  const day = job.reminder_date === madridDate.format(new Date()) ? "Avui" : "Demà";
  return reminderPayload(scheduledEvents, url, day);
}

function deliveryResult(code, attempts) {
  if (code === 404 || code === 410) return "expired";
  if (code === 429) {
    return attempts < 3 ? "pending" : "failed";
  }
  return !code || code >= 500 ? "indeterminate" : "failed";
}

async function finish(db, delivery, status, code = null) {
  const changes = { status, result_code: code, updated_at: new Date().toISOString() };
  if (status === "pending") {
    changes.next_attempt_at = new Date(Date.now() + 60_000 * delivery.attempts).toISOString();
  }
  await unwrap(db.from("ch_push_deliveries").update(changes)
    .eq("job_id", delivery.job_id).eq("subscription_id", delivery.subscription_id)
    .eq("status", "sending").eq("attempts", delivery.attempts));
}

async function sendDelivery(db, delivery, vapidDetails) {
  const job = await unwrap(db.from("ch_push_jobs").select("*")
    .eq("id", delivery.job_id).maybeSingle());
  if (!job || Date.parse(job.expires_at) <= Date.now()) return finish(db, delivery, "skipped");

  const preference = job.event_id === null ? "push_day_before" : "push_new_events";
  const classInfo = await unwrap(db.from("ch_classes").select("slug, school_id")
    .eq("id", job.class_id).eq("is_active", true).eq(preference, true).maybeSingle());
  if (!classInfo) return finish(db, delivery, "skipped");

  const payload = await loadPayload(db, job, classInfo);
  if (!payload) return finish(db, delivery, "skipped");

  const subscription = await unwrap(db.from("ch_push_subscriptions")
    .select("endpoint, p256dh, auth, updated_at, family_id").eq("id", delivery.subscription_id)
    .eq("class_id", job.class_id).eq("is_active", true).maybeSingle());
  if (!subscription || !isSupportedPushEndpoint(subscription.endpoint)) {
    return finish(db, delivery, "skipped");
  }
  const family = await unwrap(db.from("ch_families").select("is_active")
    .eq("id", subscription.family_id).eq("class_id", job.class_id).maybeSingle());
  if (!family || family.is_active === false) return finish(db, delivery, "skipped");

  let response;
  try {
    response = await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify({ ...payload, tag: `classehub-push-${job.id}` }),
      { vapidDetails, timeout: 5000, TTL: Math.max(0, Math.floor((Date.parse(job.expires_at) - Date.now()) / 1000)) }
    );
  } catch (error) {
    const code = error.statusCode || null;
    const status = deliveryResult(code, delivery.attempts);
    if (status === "expired") {
      const update = db.from("ch_push_subscriptions")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("id", delivery.subscription_id).eq("class_id", job.class_id);
      await unwrap(subscription.updated_at
        ? update.eq("updated_at", subscription.updated_at)
        : update.is("updated_at", null));
    }
    return finish(db, delivery, status, code);
  }
  await finish(db, delivery, "sent", response.statusCode);
}

async function drainPush(db, eventId = null, maxBatches = 5) {
  if (!automaticPushEnabled()) return;
  const vapidDetails = {
    subject: process.env.VAPID_SUBJECT || "mailto:classehub.app@gmail.com",
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
  if (!vapidDetails.publicKey || !vapidDetails.privateKey) throw new Error("MISSING_VAPID");

  for (let batch = 0; batch < maxBatches; batch += 1) {
    const deliveries = await unwrap(db.rpc("ch_claim_push_deliveries", {
      p_event_id: eventId, p_limit: 10,
    }));
    if (!deliveries.length) return;
    const results = await Promise.allSettled(deliveries.map((delivery) => sendDelivery(db, delivery, vapidDetails)));
    const failures = results.filter((result) => result.status === "rejected").length;
    if (failures) console.error("Automatic push delivery processing failures", { failures });
  }
}

module.exports = { automaticPushEnabled, drainPush, eventMatchesClass, reminderPayload, serverClient, unwrap };

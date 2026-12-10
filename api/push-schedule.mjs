import { handleSchedule } from "@vercel/schedules";
import push from "./_lib/automatic-push.js";

export const POST = handleSchedule(async ({ name, scheduledAt }) => {
  if (!push.automaticPushEnabled()) return;

  const db = push.serverClient();
  if (name === "push-day-before") {
    await push.unwrap(db.rpc("ch_enqueue_push_reminders", { p_scheduled_at: scheduledAt.toISOString() }));
  } else if (name === "push-recovery") {
    await push.unwrap(db.rpc("ch_maintain_push_deliveries"));
  } else {
    return;
  }
  await push.drainPush(db);
});

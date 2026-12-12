import { eventsForClass } from "./eventScope.js";

const emptyResult = { data: [], error: null };

function selectActivity(db, table, columns, key, ids, familyIds) {
  return ids.length && familyIds.length
    ? db.from(table).select(columns).in(key, ids).in("family_id", familyIds)
    : Promise.resolve(emptyResult);
}

export async function loadClassFamilyData(db, classData, pin, familyId) {
  const classId = classData.id;
  try {
    const response = await fetch("/api/class-family-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, pin }),
    });
    const result = await response.json();

    if (response.ok) return { data: result.data };
    if (response.status !== 501 || result.error !== "FAMILY_DATA_RPC_NOT_INSTALLED") {
      return { error: { code: result.error } };
    }
  } catch {
    return { error: { code: "FAMILY_DATA_UNAVAILABLE" } };
  }

  // Transition reads are only available if the protected RPC is absent.
  const [families, events, polls, organizations] = await Promise.all([
    db.rpc("get_public_families_for_class", { p_class_id: classId }),
    eventsForClass(db.from("ch_events").select("*"), classId, classData.school_id).order("start_date"),
    db.from("ch_polls").select("*, ch_poll_options(*)")
      .eq("class_id", classId).eq("is_active", true).order("close_date"),
    db.from("ch_organizations").select("*")
      .eq("class_id", classId).eq("is_active", true).order("event_date"),
  ]);
  const parentError = [families, events, polls, organizations].find((result) => result.error)?.error;
  if (parentError) return { data: null, error: parentError };

  const pollIds = (polls.data || []).map((poll) => poll.id);
  const organizationIds = (organizations.data || []).map((organization) => organization.id);

  const familyIds = (families.data || []).map((family) => family.id);
  const results = await Promise.all([
    loadEventChecklist(db, (events.data || []).map((event) => event.id)),
    selectActivity(db, "ch_poll_votes", "poll_id,family_id,option_id", "poll_id", pollIds, familyIds),
    selectActivity(db, "ch_organization_participants", "organization_id,family_id", "organization_id", organizationIds, familyIds),
    selectActivity(db, "ch_organization_responses", "organization_id,family_id,response", "organization_id", organizationIds, familyIds),
    selectActivity(db, "ch_organization_registrations",
      "id,organization_id,family_id,adults_count,children_count,under3_count,comment", "organization_id", organizationIds, familyIds),
  ]);
  const error = results.find((result) => result.error)?.error;
  if (error) return { data: null, error };

  const [checklist, votes, participants, responses, registrations] = results;
  const optionsByPoll = new Map((polls.data || []).map((poll) => [
    poll.id, new Set((poll.ch_poll_options || []).map((option) => option.id)),
  ]));

  return {
    data: {
      families: (families.data || []).map(({ id, student_name, grade_label, child_birth_date }) => ({
        id, student_name, grade_label,
        birthday_month_day: child_birth_date?.slice(-5),
      })),
      events: events.data || [],
      polls: polls.data || [],
      organizations: organizations.data || [],
      checklist: checklist.data || [],
      votes: (votes.data || []).filter((vote) => optionsByPoll.get(vote.poll_id)?.has(vote.option_id)),
      participants: participants.data || [],
      responses: responses.data || [],
      registrations: (registrations.data || []).map((row) => ({
        ...row,
        comment: row.family_id === familyId ? row.comment : null,
      })),
    },
  };
}

function loadEventChecklist(db, eventIds) {
  if (!eventIds.length) return Promise.resolve(emptyResult);

  return db.from("ch_checklist_items").select("*").in("event_id", eventIds)
    .order("event_id").order("sort_order").order("id");
}

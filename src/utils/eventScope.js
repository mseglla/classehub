export function eventsForClass(query, classId, schoolId) {
  const local = `and(class_id.eq.${Number(classId)},or(event_type.neq.escola,event_type.is.null))`;
  if (schoolId == null) return query.or(local);

  const school = String(schoolId).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return query.or(`${local},and(class_id.is.null,event_type.eq.escola,school_id.eq."${school}")`);
}

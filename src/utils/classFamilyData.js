export async function familyRequest(classId, pin, action, input) {
  try {
    const response = await fetch("/api/class-family-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, pin, action, input }),
    });
    const result = await response.json();
    if (response.ok && result?.data != null) return { data: result.data };
    return { error: { code: result?.error || "FAMILY_DATA_UNAVAILABLE" } };
  } catch {
    return { error: { code: "FAMILY_DATA_UNAVAILABLE" } };
  }
}

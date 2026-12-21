import { eventsForClass } from "../utils/eventScope";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Users } from "lucide-react";
import { supabase } from "../lib/supabase";
import { Card, SectionTitle } from "../components/LayoutComponents";
import { shortDate } from "../utils/dateHelpers";
import { typeMeta } from "../utils/eventHelpers";

const ADMIN_TABS = [
  { id: "home", label: "Inici" },
  { id: "agenda", label: "Agenda" },
  { id: "families", label: "Famílies" },
  { id: "polls", label: "Vots" },
  { id: "comms", label: "Més" },
];

export default function AdminPage({ session }) {
  const [classes, setClasses] = useState([]);
  const [adminClassPermissions, setAdminClassPermissions] = useState([]);
  const [families, setFamilies] = useState([]);
  const [familyContacts, setFamilyContacts] = useState([]);
  const [classAdoption, setClassAdoption] = useState(null);
  const [adoptionLoading, setAdoptionLoading] = useState(false);
  const [adoptionError, setAdoptionError] = useState("");

  const [adminPolls, setAdminPolls] = useState([]);
  const [adminPollVotes, setAdminPollVotes] = useState([]);
  const [adminEvents, setAdminEvents] = useState([]);
  const [adminChecklistItems, setAdminChecklistItems] = useState([]);
  const [adminOrganizations, setAdminOrganizations] = useState([]);
  const [organizationResponses, setOrganizationResponses] = useState([]);
  const [organizationRegistrations, setOrganizationRegistrations] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [showFamilyFormModal, setShowFamilyFormModal] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState("");
  const [familySaving, setFamilySaving] = useState(false);
  const [editingFamilyId, setEditingFamilyId] = useState(null);
  const [contactFormInfo, setContactFormInfo] = useState(null);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactWantsReminders, setContactWantsReminders] = useState(true);
  const [contactIsPrimary, setContactIsPrimary] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [familyDeleteInfo, setFamilyDeleteInfo] = useState(null);
  const [familyDeleting, setFamilyDeleting] = useState(false);
  const [pinUpdatingFamilyId, setPinUpdatingFamilyId] = useState(null);
  const [bulkPinGenerating, setBulkPinGenerating] = useState(false);
  const [copiedAccessFamilyId, setCopiedAccessFamilyId] = useState(null);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState("classe");
  const [publicationType, setPublicationType] = useState("info");
  const [startDate, setStartDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [closeDate, setCloseDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [eventToDelete, setEventToDelete] = useState(null);
  const [editingEventId, setEditingEventId] = useState(null);
  const [showPastEvents, setShowPastEvents] = useState(false);
  const publicationRequest = useRef(null);
  const [pushPreferenceSaving, setPushPreferenceSaving] = useState(false);
  const [detailEventId, setDetailEventId] = useState(null);
  const [showEventFormModal, setShowEventFormModal] = useState(false);
  const [showPollFormModal, setShowPollFormModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollDescription, setPollDescription] = useState("");
  const [pollCloseDate, setPollCloseDate] = useState("");
  const [pollIsImportant, setPollIsImportant] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollSaving, setPollSaving] = useState(false);
  const [pollUpdatingId, setPollUpdatingId] = useState(null);
  const [checklistFormInfo, setChecklistFormInfo] = useState(null);
  const [checklistText, setChecklistText] = useState("");
  const [checklistSaving, setChecklistSaving] = useState(false);
  const [checklistUpdatingId, setChecklistUpdatingId] = useState(null);
  const [reminderSendingOrganizationId, setReminderSendingOrganizationId] = useState(null);
  const [reminderSendingPollId, setReminderSendingPollId] = useState(null);
  const [reminderStatusMessage, setReminderStatusMessage] = useState("");
  const [activeAdminTab, setActiveAdminTab] = useState("home");

  const selectedClass = classes.find(
    (classItem) => String(classItem.id) === selectedClassId
  );

  const selectedClassPermission = adminClassPermissions.find(
    (permission) => String(permission.class_id) === selectedClassId
  );
  const selectedClassRole = selectedClassPermission?.role || "delegate";
  const canCreateSchoolEvents = selectedClassRole === "admin" && selectedClass?.school_id != null;

  async function copyPollPublicLink(poll) {
    if (!selectedClass?.slug) {
      setMessage("No s'ha pogut generar l'enllaç de la votació.");
      return;
    }

    const pollUrl = `${window.location.origin}/classe/${selectedClass.slug}?poll=${poll.id}`;

    try {
      await navigator.clipboard.writeText(pollUrl);
      setMessage("Enllaç de la votació copiat.");
    } catch (error) {
      console.error(error);
      setMessage(pollUrl);
    }
  }

  async function handleSendPollReminders(poll, mode) {
    if (!poll?.id) return;

    setMessage("");
    setReminderSendingPollId(poll.id);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Cal iniciar sessió com a admin per enviar recordatoris.");
        return;
      }

      const response = await fetch("/api/send-poll-reminders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          targetPollId: poll.id,
          mode,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        console.error(result);
        setMessage(
          `No s'han pogut enviar els recordatoris: ${
            result.message || result.error || "error desconegut"
          }`
        );
        return;
      }

      const sentFamiliesCount = result.sentFamilies ?? 0;
      const pendingFamiliesCount = result.pendingFamilies ?? 0;
      const errorCount = Array.isArray(result.errors) ? result.errors.length : 0;
      const skippedCount = result.skipped ?? 0;

      if (mode === "test") {
        setMessage(result.testMode && result.sent === 1
          ? "Prova sense PIN enviada al teu correu."
          : "No s’ha pogut confirmar l’enviament de prova.");
      } else if (pendingFamiliesCount === 0) {
        setMessage("Totes les famílies ja han votat.");
      } else if (errorCount > 0 || skippedCount > 0) {
        const details = [
          `${sentFamiliesCount} famílies amb enviaments acceptats`,
          `${errorCount} enviaments fallits`,
          `${skippedCount} contactes omesos`,
        ];

        const firstError = result.errors?.[0]?.message;
        if (firstError) {
          details.push(`Motiu: ${firstError}`);
        }

        setMessage(`Resultat dels recordatoris: ${details.join(" · ")}`);
      } else if (sentFamiliesCount === 0) {
        setMessage(
          `Hi ha ${pendingFamiliesCount} famílies pendents, però no s'ha enviat cap correu.`
        );
      } else {
        setMessage(
          `Recordatori acceptat per a ${sentFamiliesCount} ${sentFamiliesCount === 1 ? "família pendent" : "famílies pendents"} de votar.`
        );
      }
    } catch (error) {
      console.error(error);
      setMessage("No s'han pogut enviar els recordatoris.");
    } finally {
      setReminderSendingPollId(null);
    }
  }

  useEffect(() => {
    if (!canCreateSchoolEvents && eventType === "escola") {
      setEventType("classe");
      setPublicationType("info");
    }
  }, [canCreateSchoolEvents, eventType]);

  function handleSelectAdminClass(classId) {
    setSelectedClassId(classId);
    setMessage("");
    loadAdminEvents(classId);
    loadAdminActionData(classId);
    loadFamilies(classId);
    loadAdminPolls(classId);
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  const visibleAdminEvents = showPastEvents
    ? adminEvents
    : adminEvents.filter(
        (eventItem) => !eventItem.start_date || eventItem.start_date >= todayIso
      );

  const pastEventsCount = adminEvents.filter(
    (eventItem) => eventItem.start_date && eventItem.start_date < todayIso
  ).length;

  const activeFamilies = families.filter((family) => family.is_active !== false);
  const inactiveFamiliesCount = families.length - activeFamilies.length;
  const missingPinsCount = activeFamilies.filter((family) => !family.access_pin).length;

  const detailEvent = detailEventId
    ? adminEvents.find((eventItem) => eventItem.id === detailEventId)
    : null;

  async function copyOrganizationPublicLink(organization) {
    if (!selectedClass?.slug || !organization?.id) {
      setMessage("No s'ha pogut generar l'enllaç de l'acció.");
      return;
    }

    const organizationUrl = `${window.location.origin}/classe/${selectedClass.slug}?org=${organization.id}`;

    try {
      await navigator.clipboard.writeText(organizationUrl);
      setMessage("Enllaç de l'acció copiat.");
    } catch (error) {
      console.error(error);
      setMessage("No s'ha pogut copiar l'enllaç.");
    }
  }

  const detailOrganization = detailEvent
    ? adminOrganizations.find(
        (organization) => organization.event_id === detailEvent.id
      )
    : null;

  const detailResponses = detailOrganization
    ? organizationResponses.filter(
        (response) => response.organization_id === detailOrganization.id
      )
    : [];

  const detailRegistrations = detailOrganization
    ? organizationRegistrations.filter(
        (registration) =>
          registration.organization_id === detailOrganization.id
      )
    : [];

  const eventPendingDelete = eventToDelete
    ? adminEvents.find((eventItem) => eventItem.id === eventToDelete)
    : null;

  const registrationSummary = detailRegistrations.reduce(
    (summary, registration) => ({
      adults: summary.adults + (registration.adults_count || 0),
      children: summary.children + (registration.children_count || 0),
      under3: summary.under3 + (registration.under3_count || 0),
    }),
    { adults: 0, children: 0, under3: 0 }
  );

  const attendanceSummary = detailResponses.reduce(
    (summary, response) => {
      if (["yes", "sí", "si"].includes(response.response)) return { ...summary, yes: summary.yes + 1 };
      if (response.response === "no") return { ...summary, no: summary.no + 1 };
      return summary;
    },
    { yes: 0, no: 0 }
  );

  const detailResponseByFamily = new Map(
    detailResponses.map((response) => [response.family_id, response.response])
  );

  const detailAnsweredFamilyIds = new Set(
    detailResponses.map((response) => response.family_id)
  );

  if (detailOrganization?.organization_type === "registration") {
    detailRegistrations.forEach((registration) => {
      detailAnsweredFamilyIds.add(registration.family_id);
    });
  }

  const detailNotAttendingFamilies =
    detailOrganization?.organization_type === "registration"
      ? activeFamilies.filter(
          (family) => detailResponseByFamily.get(family.id) === "no"
        )
      : [];

  const detailPendingFamilies = detailOrganization
    ? activeFamilies.filter((family) => !detailAnsweredFamilyIds.has(family.id))
    : [];

  const detailAnsweredCount = detailAnsweredFamilyIds.size;

  const detailPendingCount = detailPendingFamilies.length;

  function getFamilyName(familyId) {
    return (
      families.find((family) => family.id === familyId)?.student_name ||
      "Família no trobada"
    );
  }

  function getFamilyContacts(familyId) {
    return familyContacts.filter((contact) => contact.family_id === familyId);
  }

  function formatResponse(response) {
    if (["yes", "sí", "si"].includes(response)) return "Sí";
    if (response === "no") return "No";
    if (response === "maybe") return "Potser";
    return response || "Sense resposta";
  }

  async function handleSendPendingReminders() {
    if (!detailOrganization) return;

    setMessage("");
    setReminderStatusMessage("");
    setReminderSendingOrganizationId(detailOrganization.id);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Cal iniciar sessió com a admin per enviar recordatoris.");
        return;
      }

      const response = await fetch("/api/send-reminders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          organizationId: detailOrganization.id,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        console.error(result);
        const errorMessage = `No s'han pogut enviar els recordatoris: ${
          result.message || result.error || "error desconegut"
        }`;

        setMessage(errorMessage);
        setReminderStatusMessage(errorMessage);
        return;
      }

      const { sent, sentFamilies, pendingFamilies, skipped, skippedAlreadySent, errors } = result;
      const details = [];
      if (pendingFamilies === 0) {
        details.push("No hi ha famílies participants actives pendents de respondre.");
      } else if (sent === 0) {
        details.push("No s’ha enviat cap recordatori nou.");
      } else {
        const recipients = pendingFamilies === 1
          ? "la família pendent"
          : `${sentFamilies} de les ${pendingFamilies} famílies pendents`;
        details.push(`${sent} ${sent === 1 ? "correu acceptat" : "correus acceptats"} per a ${recipients}.`);
      }
      if (pendingFamilies > 0 && result.contacts === 0) {
        details.push("Cap contacte ha activat els recordatoris.");
      }
      if (skippedAlreadySent) {
        details.push(`${skippedAlreadySent} ${skippedAlreadySent === 1 ? "contacte ja avisat" : "contactes ja avisats"}.`);
      }
      const missingAccess = skipped - skippedAlreadySent;
      if (missingAccess) {
        details.push(`${missingAccess} ${missingAccess === 1 ? "contacte" : "contactes"} sense correu o PIN.`);
      }
      if (errors.length) {
        details.push(`${errors.length} ${errors.length === 1 ? "enviament fallit" : "enviaments fallits"}.`);
      }

      const summary = details.join(" ");
      setMessage(summary);
      setReminderStatusMessage(summary);

      await loadAdminActionData(selectedClassId);
    } catch (error) {
      console.error(error);
      setMessage("No s'han pogut enviar els recordatoris.");
      setReminderStatusMessage("No s'han pogut enviar els recordatoris.");
    } finally {
      setReminderSendingOrganizationId(null);
    }
  }

  async function loadAdminEvents(classId, schoolId = classes.find(
    (item) => String(item.id) === String(classId)
  )?.school_id) {
    if (!classId) return;
  
    const { data, error } = await eventsForClass(
      supabase.from("ch_events").select("*"), classId, schoolId
    ).order("start_date");
  
    if (error) {
      console.error(error);
      setMessage("No s'han pogut carregar els esdeveniments.");
      return;
    }
  
    const loadedEvents = data || [];
    setAdminEvents(loadedEvents);

    const eventIds = loadedEvents.map((eventItem) => eventItem.id);

    if (eventIds.length === 0) {
      setAdminChecklistItems([]);
      return;
    }

    const { data: checklistData, error: checklistError } = await supabase
      .from("ch_checklist_items")
      .select("*")
      .in("event_id", eventIds)
      .order("sort_order");

    if (checklistError) {
      console.error(checklistError);
      setMessage("No s'ha pogut carregar la checklist dels esdeveniments.");
      return;
    }

    setAdminChecklistItems(checklistData || []);
  }

  function getEventChecklist(eventId) {
    return adminChecklistItems
      .filter((item) => item.event_id === eventId)
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  function resetChecklistForm() {
    setChecklistFormInfo(null);
    setChecklistText("");
    setChecklistSaving(false);
  }

  function handleStartCreateChecklistItem(eventItem) {
    setChecklistFormInfo({
      eventId: eventItem.id,
      eventTitle: eventItem.title,
      itemId: null,
    });
    setChecklistText("");
    setMessage("");
  }

  function handleStartEditChecklistItem(eventItem, item) {
    setChecklistFormInfo({
      eventId: eventItem.id,
      eventTitle: eventItem.title,
      itemId: item.id,
    });
    setChecklistText(item.text || "");
    setMessage("");
  }

  async function handleSaveChecklistItem(event) {
    event.preventDefault();

    if (!checklistFormInfo?.eventId) return;

    const cleanText = checklistText.trim();

    if (!cleanText) {
      setMessage("Cal escriure el text del punt de checklist.");
      return;
    }

    setChecklistSaving(true);
    setMessage("");

    try {
      if (checklistFormInfo.itemId) {
        const { error } = await supabase
          .from("ch_checklist_items")
          .update({ text: cleanText })
          .eq("id", checklistFormInfo.itemId);

        if (error) throw error;

        setMessage("Punt de checklist actualitzat correctament.");
      } else {
        const currentItems = getEventChecklist(checklistFormInfo.eventId);
        const nextSortOrder =
          currentItems.length > 0
            ? Math.max(...currentItems.map((item) => item.sort_order || 0)) + 1
            : 1;

        const { error } = await supabase.from("ch_checklist_items").insert({
          event_id: checklistFormInfo.eventId,
          text: cleanText,
          sort_order: nextSortOrder,
        });

        if (error) throw error;

        setMessage("Punt de checklist afegit correctament.");
      }

      resetChecklistForm();
      await loadAdminEvents(selectedClassId);
    } catch (error) {
      console.error(error);
      setMessage(`No s'ha pogut guardar el punt de checklist: ${error.message}`);
    } finally {
      setChecklistSaving(false);
    }
  }

  async function handleDeleteChecklistItem(item) {
    const confirmed = window.confirm(`Vols eliminar "${item.text}"?`);

    if (!confirmed) return;

    setChecklistUpdatingId(item.id);
    setMessage("");

    const { error } = await supabase
      .from("ch_checklist_items")
      .delete()
      .eq("id", item.id);

    setChecklistUpdatingId(null);

    if (error) {
      console.error(error);
      setMessage(`No s'ha pogut eliminar el punt de checklist: ${error.message}`);
      return;
    }

    setMessage("Punt de checklist eliminat correctament.");
    await loadAdminEvents(selectedClassId);
  }

  async function loadAdminActionData(classId) {
    if (!classId) return;

    const { data: organizationsData, error: organizationsError } = await supabase
      .from("ch_organizations")
      .select("*")
      .eq("class_id", Number(classId))
      .order("created_at", { ascending: false });

    if (organizationsError) {
      console.error(organizationsError);
      setMessage("No s'han pogut carregar les accions vinculades.");
      return;
    }

    const organizations = organizationsData || [];
    setAdminOrganizations(organizations);

    const organizationIds = organizations.map((organization) => organization.id);

    if (organizationIds.length === 0) {
      setOrganizationResponses([]);
      setOrganizationRegistrations([]);
      return;
    }

    const [responsesResult, registrationsResult] = await Promise.all([
      supabase
        .from("ch_organization_responses")
        .select("*")
        .in("organization_id", organizationIds),
      supabase
        .from("ch_organization_registrations")
        .select("*")
        .in("organization_id", organizationIds),
    ]);

    if (responsesResult.error) {
      console.error(responsesResult.error);
      setMessage("No s'han pogut carregar les respostes.");
      return;
    }

    if (registrationsResult.error) {
      console.error(registrationsResult.error);
      setMessage("No s'han pogut carregar les inscripcions.");
      return;
    }

    setOrganizationResponses(responsesResult.data || []);
    setOrganizationRegistrations(registrationsResult.data || []);
  }

  async function loadAdminPolls(classId) {
    if (!classId) return;

    const { data: pollsData, error: pollsError } = await supabase
      .from("ch_polls")
      .select("*, ch_poll_options(*)")
      .eq("class_id", Number(classId))
      .order("created_at", { ascending: false });

    if (pollsError) {
      console.error(pollsError);
      setMessage("No s'han pogut carregar les votacions.");
      return;
    }

    const loadedPolls = pollsData || [];
    setAdminPolls(
      loadedPolls.map((poll) => ({
        ...poll,
        ch_poll_options: [...(poll.ch_poll_options || [])].sort(
          (a, b) => a.sort_order - b.sort_order
        ),
      }))
    );

    const pollIds = loadedPolls.map((poll) => poll.id);

    if (pollIds.length === 0) {
      setAdminPollVotes([]);
      return;
    }

    const { data: votesData, error: votesError } = await supabase
      .from("ch_poll_votes")
      .select("*")
      .in("poll_id", pollIds);

    if (votesError) {
      console.error(votesError);
      setMessage("No s'han pogut carregar els vots.");
      return;
    }

    setAdminPollVotes(votesData || []);
  }

  function resetPollForm() {
    setShowPollFormModal(false);
    setPollQuestion("");
    setPollDescription("");
    setPollCloseDate("");
    setPollIsImportant(false);
    setPollOptions(["", ""]);
    setPollSaving(false);
  }

  function getPollVotes(pollId) {
    return adminPollVotes.filter((vote) => vote.poll_id === pollId);
  }

  function getPollOptionVotes(pollId, optionId) {
    return adminPollVotes.filter(
      (vote) => vote.poll_id === pollId && vote.option_id === optionId
    );
  }

  function getPollPendingFamilies(pollId) {
    const votedFamilyIds = new Set(
      getPollVotes(pollId).map((vote) => vote.family_id)
    );

    return activeFamilies.filter((family) => !votedFamilyIds.has(family.id));
  }

  function updatePollOption(index, value) {
    setPollOptions((currentOptions) =>
      currentOptions.map((option, optionIndex) =>
        optionIndex === index ? value : option
      )
    );
  }

  function addPollOption() {
    setPollOptions((currentOptions) => [...currentOptions, ""]);
  }

  function removePollOption(index) {
    setPollOptions((currentOptions) =>
      currentOptions.length <= 2
        ? currentOptions
        : currentOptions.filter((_, optionIndex) => optionIndex !== index)
    );
  }

  async function handleCreatePoll(event) {
    event.preventDefault();

    if (!selectedClassId) {
      setMessage("Cal seleccionar una classe abans de crear una votació.");
      return;
    }

    const cleanQuestion = pollQuestion.trim();
    const cleanOptions = pollOptions
      .map((option) => option.trim())
      .filter(Boolean);

    if (!cleanQuestion) {
      setMessage("Cal escriure la pregunta de la votació.");
      return;
    }

    if (cleanOptions.length < 2) {
      setMessage("Cal afegir com a mínim dues opcions de resposta.");
      return;
    }

    setPollSaving(true);
    setMessage("");

    const { data: pollData, error: pollError } = await supabase
      .from("ch_polls")
      .insert({
        class_id: Number(selectedClassId),
        question: cleanQuestion,
        description: pollDescription.trim() || null,
        close_date: pollCloseDate || null,
        is_active: true,
        is_important: pollIsImportant,
      })
      .select()
      .single();

    if (pollError) {
      console.error(pollError);
      setPollSaving(false);
      setMessage(`No s'ha pogut crear la votació: ${pollError.message}`);
      return;
    }

    const optionsPayload = cleanOptions.map((option, index) => ({
      poll_id: pollData.id,
      text: option,
      sort_order: index + 1,
    }));

    const { error: optionsError } = await supabase
      .from("ch_poll_options")
      .insert(optionsPayload);

    if (optionsError) {
      console.error(optionsError);
      setPollSaving(false);
      setMessage(
        `S'ha creat la votació, però no s'han pogut crear les opcions: ${optionsError.message}`
      );
      await loadAdminPolls(selectedClassId);
      return;
    }

    resetPollForm();
    setMessage("Votació creada correctament.");
    await loadAdminPolls(selectedClassId);
  }

  async function handleTogglePollActive(poll) {
    setPollUpdatingId(poll.id);
    setMessage("");

    const { error } = await supabase
      .from("ch_polls")
      .update({ is_active: !poll.is_active })
      .eq("id", poll.id);

    setPollUpdatingId(null);

    if (error) {
      console.error(error);
      setMessage(`No s'ha pogut actualitzar la votació: ${error.message}`);
      return;
    }

    setMessage(
      poll.is_active
        ? "Votació desactivada correctament."
        : "Votació activada correctament."
    );

    await loadAdminPolls(selectedClassId);
  }

  async function handleDeletePoll(poll) {
    const confirmed = window.confirm(
      `Vols eliminar la votació "${poll.question}"? També s'eliminaran els seus vots.`
    );

    if (!confirmed) return;

    setPollUpdatingId(poll.id);
    setMessage("");

    const { error: votesError } = await supabase
      .from("ch_poll_votes")
      .delete()
      .eq("poll_id", poll.id);

    if (votesError) {
      console.error(votesError);
      setPollUpdatingId(null);
      setMessage(`No s'han pogut eliminar els vots: ${votesError.message}`);
      return;
    }

    const { error: optionsError } = await supabase
      .from("ch_poll_options")
      .delete()
      .eq("poll_id", poll.id);

    if (optionsError) {
      console.error(optionsError);
      setPollUpdatingId(null);
      setMessage(`No s'han pogut eliminar les opcions: ${optionsError.message}`);
      return;
    }

    const { error: pollError } = await supabase
      .from("ch_polls")
      .delete()
      .eq("id", poll.id);

    setPollUpdatingId(null);

    if (pollError) {
      console.error(pollError);
      setMessage(`No s'ha pogut eliminar la votació: ${pollError.message}`);
      return;
    }

    setMessage("Votació eliminada correctament.");
    await loadAdminPolls(selectedClassId);
  }


  async function loadClassAdoption(classId) {
    const { data: { session: currentSession } } =
      await supabase.auth.getSession();

    if (!currentSession?.access_token) {
      throw new Error("Cal iniciar sessió de nou.");
    }

    const response = await fetch("/api/get-class-adoption", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession.access_token}`,
      },
      body: JSON.stringify({ classId: Number(classId) }),
    });

    if (!response.ok) {
      throw new Error("No s'han pogut carregar les dades d'adopció.");
    }

    return response.json();
  }

  useEffect(() => {
    if (!selectedClassId || !session?.user?.id) {
      setClassAdoption(null);
      return;
    }

    let cancelled = false;

    setAdoptionLoading(true);
    setAdoptionError("");
    setClassAdoption(null);

    loadClassAdoption(selectedClassId)
      .then((result) => {
        if (!cancelled) {
          setClassAdoption({
            ...result,
            classId: String(selectedClassId),
          });
        }
      })
      .catch((error) => {
        console.error("Class adoption error:", error);
        if (!cancelled) {
          setAdoptionError("No s'han pogut carregar les dades d'adopció.");
        }
      })
      .finally(() => {
        if (!cancelled) setAdoptionLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedClassId, session?.user?.id]);

  async function loadFamilies(classId) {
    if (!classId) return;

    const { data, error } = await supabase
      .from("ch_families")
      .select("*")
      .eq("class_id", Number(classId))
      .order("student_name");

    if (error) {
      console.error(error);
      setMessage("No s'han pogut carregar les famílies.");
      return;
    }

    const loadedFamilies = data || [];
    setFamilies(loadedFamilies);

    const familyIds = loadedFamilies.map((family) => family.id);

    if (familyIds.length === 0) {
      setFamilyContacts([]);
      return;
    }

    const { data: contactsData, error: contactsError } = await supabase
      .from("ch_family_contacts")
      .select("*")
      .in("family_id", familyIds)
      .order("is_primary", { ascending: false })
      .order("contact_name");

    if (contactsError) {
      console.error(contactsError);
      setMessage("No s'han pogut carregar els contactes email.");
      return;
    }

    setFamilyContacts(contactsData || []);
  }

  function handleStartEditFamily(family) {
    setEditingFamilyId(family.id);
    setNewFamilyName(family.student_name || "");
    setMessage("");
    setShowFamilyFormModal(true);
  }

  async function handleCreateFamily(event) {
    event.preventDefault();
    setMessage("");

    const cleanName = newFamilyName.trim();

    if (!selectedClassId) {
      setMessage("Cal seleccionar una classe abans d'afegir una família.");
      return;
    }

    if (!cleanName) {
      setMessage("Cal escriure el nom de l'infant o família.");
      return;
    }

    setFamilySaving(true);

    const { error } = editingFamilyId
      ? await supabase
          .from("ch_families")
          .update({
            student_name: cleanName,
          })
          .eq("id", editingFamilyId)
      : await supabase
          .from("ch_families")
          .insert({
            class_id: Number(selectedClassId),
            student_name: cleanName,
          });

    setFamilySaving(false);

    if (error) {
      console.error(error);

      if (error.code === "23505") {
        setMessage("Ja existeix una família amb aquest nom en aquesta classe.");
      } else {
        setMessage(`No s'ha pogut crear la família: ${error.message}`);
      }

      return;
    }

    setNewFamilyName("");
    setEditingFamilyId(null);
    setShowFamilyFormModal(false);
    setMessage(
      editingFamilyId
        ? "Família actualitzada correctament."
        : "Família afegida correctament."
    );
    await loadFamilies(selectedClassId);
  }

  async function countFamilyRows(tableName, familyId) {
    const { count, error } = await supabase
      .from(tableName)
      .select("id", { count: "exact", head: true })
      .eq("family_id", familyId);

    if (error) {
      throw error;
    }

    return count || 0;
  }

  function generateFamilyPin() {
    if (typeof window !== "undefined" && window.crypto) {
      const values = new Uint32Array(1);
      window.crypto.getRandomValues(values);
      return String(1000 + (values[0] % 9000));
    }

    return String(Math.floor(1000 + Math.random() * 9000));
  }

  async function handleCopyFamilyAccess(family) {
    if (!family.access_pin) {
      setMessage("Aquesta família encara no té PIN generat.");
      return;
    }

    const familyClass = classes.find((classItem) => classItem.id === family.class_id);
    if (!familyClass?.slug) {
      setMessage("No s'ha pogut identificar la classe de la família.");
      return;
    }

    const accessMessage = `Hola! Per accedir a ClasseHub:

https://classehub-psi.vercel.app/classe/${familyClass.slug}?pin=${encodeURIComponent(family.access_pin)}

Família: ${family.student_name}
PIN: ${family.access_pin}`;

    try {
      await navigator.clipboard.writeText(accessMessage);
      setCopiedAccessFamilyId(family.id);
      setMessage(`Missatge d'accés copiat per a ${family.student_name}.`);

      window.setTimeout(() => {
        setCopiedAccessFamilyId(null);
      }, 1800);
    } catch (error) {
      console.error(error);
      setMessage("No s'ha pogut copiar el missatge d'accés.");
    }
  }

  async function handleGenerateFamilyPin(family) {
    setMessage("");
    setPinUpdatingFamilyId(family.id);

    const newPin = generateFamilyPin();

    const { error } = await supabase
      .from("ch_families")
      .update({
        access_pin: newPin,
      })
      .eq("id", family.id);

    if (error) {
      console.error(error);
      setMessage(`No s'ha pogut actualitzar el PIN: ${error.message}`);
      setPinUpdatingFamilyId(null);
      return;
    }

    setMessage(`PIN actualitzat per a ${family.student_name}.`);
    await loadFamilies(selectedClassId);
    setPinUpdatingFamilyId(null);
  }

  async function handleGenerateMissingFamilyPins() {
    const familiesWithoutPin = activeFamilies.filter((family) => !family.access_pin);

    if (familiesWithoutPin.length === 0) {
      setMessage("Totes les famílies actives ja tenen PIN.");
      return;
    }

    setMessage("");
    setBulkPinGenerating(true);

    const usedPins = new Set(
      families
        .map((family) => family.access_pin)
        .filter(Boolean)
    );

    function generateUniquePin() {
      let pin = generateFamilyPin();
      let attempts = 0;

      while (usedPins.has(pin) && attempts < 100) {
        pin = generateFamilyPin();
        attempts += 1;
      }

      usedPins.add(pin);
      return pin;
    }

    try {
      for (const family of familiesWithoutPin) {
        const { error } = await supabase
          .from("ch_families")
          .update({
            access_pin: generateUniquePin(),
          })
          .eq("id", family.id);

        if (error) throw error;
      }

      setMessage(`S'han generat ${familiesWithoutPin.length} PINs pendents.`);
      await loadFamilies(selectedClassId);
    } catch (error) {
      console.error(error);
      setMessage(`No s'han pogut generar tots els PINs: ${error.message}`);
    } finally {
      setBulkPinGenerating(false);
    }
  }

  function resetContactForm() {
    setContactFormInfo(null);
    setContactName("");
    setContactEmail("");
    setContactWantsReminders(true);
    setContactIsPrimary(false);
  }

  function handleStartCreateContact(family) {
    setContactFormInfo({
      familyId: family.id,
      familyName: family.student_name,
      contactId: null,
    });
    setContactName("");
    setContactEmail("");
    setContactWantsReminders(true);
    setContactIsPrimary(getFamilyContacts(family.id).length === 0);
    setMessage("");
  }

  function handleStartEditContact(family, contact) {
    setContactFormInfo({
      familyId: family.id,
      familyName: family.student_name,
      contactId: contact.id,
    });
    setContactName(contact.contact_name || "");
    setContactEmail(contact.email || "");
    setContactWantsReminders(contact.wants_email_reminders !== false);
    setContactIsPrimary(contact.is_primary === true);
    setMessage("");
  }

  async function handleSaveContact(event) {
    event.preventDefault();

    if (!contactFormInfo?.familyId) return;

    const cleanEmail = contactEmail.trim().toLowerCase();
    const cleanName = contactName.trim();

    if (!cleanEmail) {
      setMessage("Cal indicar un email.");
      return;
    }

    setContactSaving(true);
    setMessage("");

    try {
      if (contactIsPrimary) {
        const { error: resetPrimaryError } = await supabase
          .from("ch_family_contacts")
          .update({ is_primary: false })
          .eq("family_id", contactFormInfo.familyId);

        if (resetPrimaryError) throw resetPrimaryError;
      }

      const payload = {
        family_id: contactFormInfo.familyId,
        contact_name: cleanName || null,
        email: cleanEmail,
        wants_email_reminders: contactWantsReminders,
        is_primary: contactIsPrimary,
        updated_at: new Date().toISOString(),
      };

      const { error } = contactFormInfo.contactId
        ? await supabase
            .from("ch_family_contacts")
            .update(payload)
            .eq("id", contactFormInfo.contactId)
        : await supabase.from("ch_family_contacts").insert(payload);

      if (error) throw error;

      setMessage(
        contactFormInfo.contactId
          ? "Contacte actualitzat correctament."
          : "Contacte afegit correctament."
      );

      resetContactForm();
      await loadFamilies(selectedClassId);
    } catch (error) {
      console.error(error);

      if (error.code === "23505") {
        setMessage("Aquest email ja existeix per aquesta família.");
      } else {
        setMessage(`No s'ha pogut guardar el contacte: ${error.message}`);
      }
    } finally {
      setContactSaving(false);
    }
  }

  async function handleDeleteContact(contact) {
    const confirmed = window.confirm(
      `Vols eliminar l'email ${contact.email}?`
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("ch_family_contacts")
      .delete()
      .eq("id", contact.id);

    if (error) {
      console.error(error);
      setMessage(`No s'ha pogut eliminar el contacte: ${error.message}`);
      return;
    }

    setMessage("Contacte eliminat correctament.");
    await loadFamilies(selectedClassId);
  }

  async function handleReactivateFamily(family) {
    setMessage("");

    const { error } = await supabase
      .from("ch_families")
      .update({
        is_active: true,
        deactivated_at: null,
      })
      .eq("id", family.id);

    if (error) {
      console.error(error);
      setMessage(`No s'ha pogut reactivar la família: ${error.message}`);
      return;
    }

    setMessage("Família reactivada correctament.");
    await loadFamilies(selectedClassId);
  }

  async function handleRequestDeleteFamily(family) {
    setMessage("");

    try {
      const [
        responsesCount,
        registrationsCount,
        votesCount,
        feedbackCount,
      ] = await Promise.all([
        countFamilyRows("ch_organization_responses", family.id),
        countFamilyRows("ch_organization_registrations", family.id),
        countFamilyRows("ch_poll_votes", family.id),
        countFamilyRows("ch_feedback", family.id),
      ]);

      const totalActivity =
        responsesCount + registrationsCount + votesCount + feedbackCount;

      setFamilyDeleteInfo({
        family,
        hasActivity: totalActivity > 0,
        counts: {
          responses: responsesCount,
          registrations: registrationsCount,
          votes: votesCount,
          feedback: feedbackCount,
        },
      });
    } catch (error) {
      console.error(error);
      setMessage("No s'ha pogut comprovar si la família té activitat associada.");
    }
  }

  async function handleConfirmDeleteFamily() {
    if (!familyDeleteInfo?.family) return;

    setFamilyDeleting(true);
    setMessage("");

    const family = familyDeleteInfo.family;

    try {
      if (familyDeleteInfo.hasActivity) {
        const { error } = await supabase
          .from("ch_families")
          .update({
            is_active: false,
            deactivated_at: new Date().toISOString(),
          })
          .eq("id", family.id);

        if (error) throw error;

        setMessage("Família desactivada correctament.");
      } else {
        const { error: participantsError } = await supabase
          .from("ch_organization_participants")
          .delete()
          .eq("family_id", family.id);

        if (participantsError) throw participantsError;

        const { error: familyError } = await supabase
          .from("ch_families")
          .delete()
          .eq("id", family.id);

        if (familyError) throw familyError;

        setMessage("Família eliminada correctament.");
      }

      setFamilyDeleteInfo(null);
      await loadFamilies(selectedClassId);
    } catch (error) {
      console.error(error);
      setMessage(`No s'ha pogut completar l'acció: ${error.message}`);
    } finally {
      setFamilyDeleting(false);
    }
  }

  async function loadFeedbacks() {
    const { data, error } = await supabase
      .from("ch_feedback")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setMessage("No s'han pogut carregar els missatges de feedback.");
      return;
    }

    setFeedbacks(data || []);
  }

  useEffect(() => {
    async function loadClasses() {
      const userId = session?.user?.id;

      if (!userId) {
        setMessage("No s'ha pogut identificar l'usuari administrador.");
        return;
      }

      const { data: permissionsData, error: permissionsError } = await supabase
        .from("ch_admin_class_permissions")
        .select("class_id, role")
        .eq("user_id", userId);

      if (permissionsError) {
        console.error(permissionsError);
        setMessage("No s'han pogut carregar els permisos de l'administrador.");
        return;
      }

      setAdminClassPermissions(permissionsData || []);

      const allowedClassIds = (permissionsData || []).map((permission) => permission.class_id);

      if (allowedClassIds.length === 0) {
        setClasses([]);
        setSelectedClassId("");
        setMessage("Aquest usuari no té cap classe assignada.");
        return;
      }

      const { data, error } = await supabase
        .from("ch_classes")
        .select("*")
        .in("id", allowedClassIds)
        .eq("is_active", true)
        .order("name")
        .order("school_year", { ascending: false });

      if (error) {
        console.error(error);
        setMessage("No s'han pogut carregar les classes.");
        return;
      }

      setClasses(data || []);

      if (data?.length) {
        setSelectedClassId(String(data[0].id));
        loadAdminEvents(data[0].id, data[0].school_id);
        loadAdminActionData(data[0].id);
        loadFamilies(data[0].id);
        loadAdminPolls(data[0].id);
        loadFeedbacks();
      }
    }

    loadClasses();
  }, [session?.user?.id]);
  function handleStartEdit(eventItem) {
    const linkedOrganization = adminOrganizations.find(
      (organization) => organization.event_id === eventItem.id
    );

    setEditingEventId(eventItem.id);
    setTitle(eventItem.title || "");
    setEventType(eventItem.event_type || "classe");
    setStartDate(eventItem.start_date || "");
    setStartTime(eventItem.start_time ? eventItem.start_time.slice(0, 5) : "");
    setLocation(eventItem.location || "");
    setDescription(eventItem.summary || eventItem.details || "");
    setPublicationType(linkedOrganization?.organization_type || "info");
    setCloseDate(linkedOrganization?.close_date || "");
    setShowEventFormModal(true);
    setMessage("Estàs editant aquest esdeveniment.");
  }

  function resetForm() {
    publicationRequest.current = null;
    setTitle("");
    setEventType("classe");
    setStartDate("");
    setStartTime("");
    setLocation("");
    setDescription("");
    setPublicationType("info");
    setCloseDate("");
    setEditingEventId(null);
    setShowEventFormModal(false);
  }

  function openClassEventForm(nextPublicationType = "info") {
    resetForm();
    setEventType("classe");
    setPublicationType(nextPublicationType);
    setMessage("");
    setShowEventFormModal(true);
  }

  function openSchoolNoticeForm() {
    resetForm();
    setEventType("escola");
    setPublicationType("info");
    setCloseDate("");
    setMessage("");
    setShowEventFormModal(true);
  }

  async function sendPublicationRequest(body) {
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    const response = await fetch("/api/event-publication", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession?.access_token || ""}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("PUBLICATION_REQUEST_FAILED");
  }

  async function updatePushPreference(preference, enabled) {
    const classId = selectedClass.id;
    setPushPreferenceSaving(true);
    setMessage("");
    try {
      await sendPublicationRequest({ classId: Number(classId), preference, enabled });
      setClasses((current) => current.map((item) =>
        item.id === classId ? { ...item, [preference]: enabled } : item
      ));
    } catch {
      setMessage("No s'ha pogut desar la preferència de notificacions.");
    } finally {
      setPushPreferenceSaving(false);
    }
  }

  async function handleCreateEvent(event) {
    event.preventDefault();
    if (saving) return;
    setMessage("");

    if (eventType === "escola" && !canCreateSchoolEvents) {
      setMessage("Cal ser administrador d’una classe vinculada a una escola per publicar-hi avisos.");
      return;
    }

    if (!title || !startDate || (eventType !== "escola" && !selectedClassId)) {
      setMessage("Cal indicar com a mínim títol, data i classe si no és un esdeveniment d’escola.");
      return;
    }

    if (eventType === "escola" && publicationType !== "info") {
      setMessage("Els esdeveniments d'escola només poden ser informatius.");
      return;
    }

    if (publicationType !== "info" && !selectedClassId) {
      setMessage("Cal seleccionar una classe per crear una confirmació o inscripció.");
      return;
    }

    if (publicationType !== "info" && activeFamilies.length === 0) {
      setMessage("No hi ha famílies actives carregades per aquesta classe.");
      return;
    }

    setSaving(true);

    const payload = {
      class_id: eventType === "escola" ? null : Number(selectedClassId),
      title,
      event_type: eventType,
      start_date: startDate,
      start_time: startTime || null,
      location,
      summary: description,
      details: description,
    };
    
    try {
      if (editingEventId) {
        const { error } = await supabase.from("ch_events").update(payload).eq("id", editingEventId);
        if (error) throw error;
      } else {
        const publication = {
          classId: Number(selectedClassId),
          event: payload,
          publicationType,
          closeDate,
          familyIds: publicationType === "info" ? [] : activeFamilies.map((family) => Number(family.id)),
        };
        const content = JSON.stringify(publication);
        if (publicationRequest.current?.content !== content) {
          publicationRequest.current = { content, id: crypto.randomUUID() };
        }
        await sendPublicationRequest({ ...publication, requestId: publicationRequest.current.id });
      }
    } catch (error) {
      setMessage(editingEventId
        ? `No s'ha pogut actualitzar l'esdeveniment: ${error.message}`
        : "No s'ha pogut confirmar la publicació. Torna-ho a provar.");
      return;
    } finally {
      setSaving(false);
    }

    resetForm();
    setMessage(
      editingEventId
        ? "Esdeveniment actualitzat correctament."
        : publicationType === "info"
          ? "Esdeveniment creat correctament."
          : "Esdeveniment i acció vinculada creats correctament."
    );
    await loadAdminEvents(selectedClassId);
    await loadAdminActionData(selectedClassId);
  }
  async function handleDeleteEvent(eventId) {
    const { error } = await supabase
      .from("ch_events")
      .delete()
      .eq("id", eventId);
  
    if (error) {
      console.error(error);
      setMessage("No s'ha pogut eliminar l'esdeveniment.");
      return;
    }
  
    setEventToDelete(null);
    setMessage("Esdeveniment eliminat correctament.");
    await loadAdminEvents(selectedClassId);
    await loadAdminActionData(selectedClassId);
  }
   
  return (
    <main className="page">
      <header className="hero admin-hero">
        <div className="hero-main">
          <div>
            <p className="eyebrow">ClasseHub Admin</p>
          </div>

          <div className="hero-badge">
            🛠️ Admin general
            {selectedClass ? ` · ${selectedClass.emoji} ${selectedClass.name}` : ""}
          </div>
        </div>
      </header>

      {classes.length > 1 && (
        <section className="admin-class-context" aria-label="Classe administrada">
          <div>
            <p>Classe administrada</p>
            <strong>
              {selectedClass
                ? `${selectedClass.emoji || ""} ${selectedClass.name}`.trim()
                : "Cap classe seleccionada"}
            </strong>
            {selectedClass?.school_year && <span>Curs {selectedClass.school_year}</span>}
          </div>

          <select
            value={selectedClassId}
            onChange={(event) => handleSelectAdminClass(event.target.value)}
            aria-label="Canviar classe administrada"
          >
            {classes.map((classItem) => (
              <option key={classItem.id} value={classItem.id}>
                {classItem.emoji ? `${classItem.emoji} ` : ""}
                {classItem.name}
                {classItem.school_year ? ` · ${classItem.school_year}` : ""}
              </option>
            ))}
          </select>
        </section>
      )}

      <nav className="admin-tabs" aria-label="Seccions de l'administració">
        {ADMIN_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={activeAdminTab === tab.id ? "active" : ""}
            onClick={() => setActiveAdminTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section className="layout">
        {activeAdminTab === "home" && (
        <Card className="span-2 admin-home-card">
          <div className="admin-home-heading">
            <p className="eyebrow">Admin de classe</p>
            <h2>
              {selectedClass
                ? `${selectedClass.emoji || ""} ${selectedClass.name}`
                : "Classe"}
            </h2>
            <p>
              {selectedClass?.school_year
                ? `Curs ${selectedClass.school_year}`
                : "Panell de gestió per a delegats"}
            </p>
          </div>

          {selectedClass && (
            <fieldset disabled={pushPreferenceSaving}>
              <legend>Notificacions push</legend>
              <div>
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={selectedClass.push_new_events === true}
                    onChange={(event) => updatePushPreference("push_new_events", event.target.checked)}
                  />
                  Avisos de nous esdeveniments
                </label>
              </div>
              <div>
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={selectedClass.push_day_before === true}
                    onChange={(event) => updatePushPreference("push_day_before", event.target.checked)}
                  />
                  Recordatoris del dia abans
                </label>
              </div>
            </fieldset>
          )}

          <div className="admin-action-panel">
            <div className="admin-action-panel-header">
              <span>Crear una acció</span>
              <small>Tria què necessites fer</small>
            </div>

            <button
              type="button"
              className="admin-action-item"
              onClick={() => openClassEventForm("info")}
            >
              <span className="admin-action-icon">i</span>
              <span>
                <strong>Informar</strong>
                <small>Comunica un avís, una data o una informació.</small>
              </span>
              <span className="admin-action-arrow">›</span>
            </button>

            <button
              type="button"
              className="admin-action-item"
              onClick={() => openClassEventForm("attendance")}
            >
              <span className="admin-action-icon">✓</span>
              <span>
                <strong>Demanar confirmació</strong>
                <small>Pregunta qui vindrà i envia recordatoris.</small>
              </span>
              <span className="admin-action-arrow">›</span>
            </button>

            <button
              type="button"
              className="admin-action-item"
              onClick={() => openClassEventForm("registration")}
            >
              <span className="admin-action-icon">+</span>
              <span>
                <strong>Crear inscripció</strong>
                <small>Recull adults, infants i comentaris.</small>
              </span>
              <span className="admin-action-arrow">›</span>
            </button>

            <button
              type="button"
              className="admin-action-item"
              onClick={() => {
                resetPollForm();
                setShowPollFormModal(true);
                setMessage("");
              }}
            >
              <span className="admin-action-icon">?</span>
              <span>
                <strong>Crear votació</strong>
                <small>Fes una consulta ràpida a les famílies.</small>
              </span>
              <span className="admin-action-arrow">›</span>
            </button>

            <button
              type="button"
              className="admin-action-item"
              onClick={() => {
                setEditingFamilyId(null);
                setNewFamilyName("");
                setMessage("");
                setShowFamilyFormModal(true);
              }}
            >
              <span className="admin-action-icon">F</span>
              <span>
                <strong>Afegir família</strong>
                <small>Crea la fitxa i després genera el PIN.</small>
              </span>
              <span className="admin-action-arrow">›</span>
            </button>
            {canCreateSchoolEvents && (
              <>
                <div className="admin-action-section-label">
                  Gestió d'escola
                </div>

                <button
                  type="button"
                  className="admin-action-item admin-action-item-school"
                  onClick={openSchoolNoticeForm}
                >
                  <span className="admin-action-icon">E</span>
                  <span>
                    <strong>Avís d'escola</strong>
                    <small>Comunica una informació visible a totes les classes.</small>
                  </span>
                  <span className="admin-action-arrow">›</span>
                </button>
              </>
            )}

          </div>

          <div className="admin-home-summary compact">
            <div>
              <span>Famílies</span>
              <strong>{activeFamilies.length}</strong>
            </div>

            <div>
              <span>Agenda</span>
              <strong>{visibleAdminEvents.length}</strong>
            </div>

            <div>
              <span>Vots</span>
              <strong>{adminPolls.filter((poll) => poll.is_active).length}</strong>
            </div>

            <div>
              <span>Bústia</span>
              <strong>{feedbacks.length}</strong>
            </div>
          </div>

          {message && <p className="admin-message">{message}</p>}
        </Card>
        )}

        {activeAdminTab === "agenda" && (
        <Card className="span-2">
          <SectionTitle
            icon={<CalendarDays size={22} />}
            title="Esdeveniments creats"
            subtitle="Revisa els esdeveniments de la classe seleccionada."
          />

          <div className="admin-list">
  <h3>Esdeveniments creats</h3>

  <div className="admin-row-actions">
    {pastEventsCount > 0 && (
      <button
        type="button"
        className="secondary-action"
        onClick={() => setShowPastEvents((currentValue) => !currentValue)}
      >
        {showPastEvents
          ? "Amagar esdeveniments passats"
          : `Mostrar esdeveniments passats (${pastEventsCount})`}
      </button>
    )}
  </div>

  {visibleAdminEvents.length === 0 ? (
    <p>
      {adminEvents.length === 0
        ? "No hi ha esdeveniments per aquesta classe."
        : "No hi ha esdeveniments futurs per aquesta classe."}
    </p>
  ) : (
    visibleAdminEvents.map((event) => {
      const linkedOrganization = adminOrganizations.find(
        (organization) => organization.event_id === event.id
      );

      const responseCount = linkedOrganization
        ? organizationResponses.filter(
            (response) => response.organization_id === linkedOrganization.id
          ).length
        : 0;

      const registrationCount = linkedOrganization
        ? organizationRegistrations.filter(
            (registration) => registration.organization_id === linkedOrganization.id
          ).length
        : 0;

      return (
      <div className="admin-row admin-event-row" key={event.id}>
        <div className="admin-event-main">
          <strong>{event.title}</strong>
          <p>
            {typeMeta[event.event_type]?.label || "Esdeveniment"} · {shortDate(event.start_date)}
            {event.start_time ? ` · ${event.start_time.slice(0, 5)}` : ""}
            {event.location ? ` · ${event.location}` : ""}
          </p>

          {linkedOrganization ? (
            <p>
              {linkedOrganization.organization_type === "registration"
                ? `🟢 Inscripció familiar · ${registrationCount} famílies inscrites`
                : `🟠 Confirmació sí/no · ${responseCount} respostes`}
              {linkedOrganization.close_date
                ? ` · límit ${shortDate(linkedOrganization.close_date)}`
                : ""}
            </p>
          ) : (
            <p>ℹ️ Només informatiu</p>
          )}

          <details className="admin-checklist-box admin-checklist-details">
            <summary>
              <span>Checklist</span>
              <strong>{getEventChecklist(event.id).length} punts</strong>
            </summary>

            <div className="admin-checklist-header">
              <strong>Checklist</strong>

              <button
                type="button"
                className="secondary-action"
                onClick={() => handleStartCreateChecklistItem(event)}
              >
                + Afegir punt
              </button>
            </div>

            {getEventChecklist(event.id).length === 0 ? (
              <p className="admin-checklist-empty">
                Cap punt afegit.
              </p>
            ) : (
              <div className="admin-checklist-list">
                {getEventChecklist(event.id).map((item) => (
                  <div className="admin-checklist-item" key={item.id}>
                    <span>{item.text}</span>

                    <div className="admin-checklist-actions">
                      <button
                        type="button"
                        className="secondary-action"
                        onClick={() => handleStartEditChecklistItem(event, item)}
                      >
                        Editar
                      </button>

                      <button
                        type="button"
                        className="secondary-action danger-text"
                        disabled={checklistUpdatingId === item.id}
                        onClick={() => handleDeleteChecklistItem(item)}
                      >
                        {checklistUpdatingId === item.id ? "Eliminant..." : "Eliminar"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </details>
        </div>

        <div className="admin-row-actions">
        {linkedOrganization && (
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              setReminderStatusMessage("");
              setDetailEventId(event.id);
            }}
          >
            Veure detall
          </button>
        )}

        {editingEventId === event.id ? (
          <span className="admin-message">En edició</span>
        ) : (
          <button
            type="button"
            className="secondary-action"
            onClick={() => handleStartEdit(event)}
          >
            Editar
          </button>
        )}
  <button
    type="button"
    className="secondary-action danger-text"
    onClick={() => setEventToDelete(event.id)}
  >
    Eliminar
  </button>
</div>
      </div>
      );
    })
  )}
</div>
        </Card>
        )}

        {activeAdminTab === "families" && (
        <Card className="span-2">
          <SectionTitle
            icon={<Users size={22} />}
            title="Famílies de la classe"
            subtitle="Llistat de famílies carregades per a la classe seleccionada."
          />

          <div className="admin-row-actions family-toolbar-actions">
            {missingPinsCount > 0 ? (
              <button
                type="button"
                className="secondary-action subtle-action"
                disabled={bulkPinGenerating}
                onClick={handleGenerateMissingFamilyPins}
              >
                {bulkPinGenerating
                  ? "Generant PINs..."
                  : `Generar ${missingPinsCount} PINs pendents`}
              </button>
            ) : (
              <span className="status-pill success-pill">PINs generats</span>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingFamilyId(null);
                setNewFamilyName("");
                setMessage("");
                setShowFamilyFormModal(true);
              }}
            >
              + Afegir família
            </button>
          </div>

          <p className="admin-message">
            {activeFamilies.length} famílies actives
            {inactiveFamiliesCount > 0
              ? ` · ${inactiveFamiliesCount} desactivades`
              : ""}
          </p>

          <div className="class-adoption-summary">
            <strong>Adopció de ClasseHub</strong>

            {adoptionLoading ? (
              <p>Carregant dades d'adopció...</p>
            ) : adoptionError ? (
              <p role="alert">{adoptionError}</p>
            ) : classAdoption?.classId === String(selectedClassId) ? (
              <div className="class-adoption-metrics">
                <div>
                  <strong>{classAdoption.totalFamilies}</strong>
                  <span>Famílies actives</span>
                </div>
                <div>
                  <strong>{classAdoption.familiesWithPwa ?? "—"}</strong>
                  <span>PWA utilitzada</span>
                </div>
                <div>
                  <strong>{classAdoption.familiesWithPush}</strong>
                  <span>Amb notificacions</span>
                </div>
              </div>
            ) : (
              <p>Encara no hi ha dades d'adopció.</p>
            )}
          </div>

          <div className="admin-list">
            {families.length === 0 ? (
              <p>No hi ha famílies carregades per aquesta classe.</p>
            ) : (
              families.map((family) => (
                <div className="admin-row family-admin-row-lean" key={family.id}>
                  <div className="family-card-content">
                    <div className="family-card-topline">
                      <div className="family-card-identity">
                        <strong>{family.student_name}</strong>

                        <span
                          className={
                            family.is_active === false
                              ? "status-pill danger-pill"
                              : "status-pill success-pill"
                          }
                        >
                          {family.is_active === false ? "Desactivada" : "Activa"}
                        </span>
                      </div>

                      {family.is_active === false && (
                        <p className="family-status-note">
                          Es manté l'historial, però no s'afegirà a noves accions.
                        </p>
                      )}
                    </div>

                    {family.is_active !== false &&
                      classAdoption?.classId === String(selectedClassId) && (() => {
                        const adoption = classAdoption.families?.find(
                          (item) => String(item.familyId) === String(family.id)
                        );
                        const devices = adoption?.pushDevices || 0;

                        return (
                          <div className="family-adoption-line">
                            <span>🔔 Notificacions</span>
                            <strong className={devices > 0 ? "family-adoption-active" : ""}>
                              {devices > 0
                                ? `Activades${devices > 1 ? ` · ${devices} dispositius` : ""}`
                                : "Sense constància"}
                            </strong>
                          </div>
                        );
                      })()}

                    {family.is_active !== false &&
                      classAdoption?.classId === String(selectedClassId) && (
                        <div className="family-adoption-line">
                          <span>📱 Aplicació</span>
                          <strong className={
                            classAdoption.families?.some(
                              (item) =>
                                String(item.familyId) === String(family.id) &&
                                item.pwaUsed
                            )
                              ? "family-adoption-active"
                              : ""
                          }>
                            {classAdoption.families?.some(
                              (item) =>
                                String(item.familyId) === String(family.id) &&
                                item.pwaUsed
                            )
                              ? "Utilitzada"
                              : "Sense constància"}
                          </strong>
                        </div>
                      )}

                    <div className="family-access-line">
                      <div className="family-pin-lean">
                        <span>PIN</span>
                        <strong>{family.access_pin || "pendent"}</strong>
                      </div>

                      {family.is_active !== false && (
                        <button
                          type="button"
                          className="secondary-action family-copy-action family-copy-action-lean"
                          disabled={!family.access_pin}
                          onClick={() => handleCopyFamilyAccess(family)}
                        >
                          {copiedAccessFamilyId === family.id
                            ? "Copiat!"
                            : "Copiar accés"}
                        </button>
                      )}
                    </div>

                    <details className="family-management-details">
                      <summary>
                        <span>Gestionar família</span>
                        <strong>
                          {getFamilyContacts(family.id).length === 0
                            ? "Sense emails"
                            : `${getFamilyContacts(family.id).length} emails`}
                        </strong>
                      </summary>

                      <div className="family-management-panel">
                        <div className="family-contacts-box family-contacts-box-lean">
                          <div className="family-contacts-header">
                            <strong>Contactes email</strong>

                            {family.is_active !== false && (
                              <button
                                type="button"
                                className="secondary-action"
                                onClick={() => handleStartCreateContact(family)}
                              >
                                + Afegir email
                              </button>
                            )}
                          </div>

                          {getFamilyContacts(family.id).length === 0 ? (
                            <p className="family-contact-empty">
                              Cap email configurat.
                            </p>
                          ) : (
                            <div className="family-contact-list">
                              {getFamilyContacts(family.id).map((contact) => (
                                <div className="family-contact-row" key={contact.id}>
                                  <div>
                                    <strong>{contact.contact_name || "Contacte"}</strong>
                                    <span>{contact.email}</span>

                                    <div className="family-contact-badges">
                                      {contact.is_primary && (
                                        <small>Principal</small>
                                      )}

                                      <small>
                                        {contact.wants_email_reminders
                                          ? "Rep recordatoris"
                                          : "Sense recordatoris"}
                                      </small>
                                    </div>
                                  </div>

                                  {family.is_active !== false && (
                                    <div className="family-contact-actions">
                                      <button
                                        type="button"
                                        className="secondary-action"
                                        onClick={() => handleStartEditContact(family, contact)}
                                      >
                                        Editar
                                      </button>

                                      <button
                                        type="button"
                                        className="secondary-action danger-text"
                                        onClick={() => handleDeleteContact(contact)}
                                      >
                                        Eliminar
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="family-management-actions">
                          <strong>Accions de gestió</strong>

                          <div className="family-management-action-row">
                            {family.is_active === false ? (
                              <button
                                type="button"
                                className="secondary-action"
                                onClick={() => handleReactivateFamily(family)}
                              >
                                Reactivar família
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="secondary-action"
                                  onClick={() => handleStartEditFamily(family)}
                                >
                                  Editar família
                                </button>

                                <button
                                  type="button"
                                  className="secondary-action"
                                  disabled={pinUpdatingFamilyId === family.id}
                                  onClick={() => handleGenerateFamilyPin(family)}
                                >
                                  {pinUpdatingFamilyId === family.id
                                    ? "Actualitzant..."
                                    : family.access_pin
                                      ? "Regenerar PIN"
                                      : "Generar PIN"}
                                </button>

                                <button
                                  type="button"
                                  className="secondary-action danger-text"
                                  onClick={() => handleRequestDeleteFamily(family)}
                                >
                                  Eliminar família
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </details>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
        )}

        {activeAdminTab === "polls" && (
        <Card className="span-2">
          <SectionTitle
            icon={<CalendarDays size={22} />}
            title="Votacions"
            subtitle="Crea consultes ràpides per a les famílies i revisa els resultats."
          />

          <div className="admin-row-actions family-toolbar-actions">
            <button
              type="button"
              className="secondary-action"
              onClick={() => {
                resetPollForm();
                setShowPollFormModal(true);
                setMessage("");
              }}
            >
              + Nova votació
            </button>
          </div>

          {message && (
            <p className="admin-message" role="status">
              {message}
            </p>
          )}

          <div className="admin-list">
            {adminPolls.length === 0 ? (
              <p>No hi ha cap votació creada per aquesta classe.</p>
            ) : (
              adminPolls.map((poll) => {
                const pollVotes = getPollVotes(poll.id);
                const pendingFamilies = getPollPendingFamilies(poll.id);

                return (
                  <div className="admin-row poll-admin-row" key={poll.id}>
                    <div>
                      <strong>{poll.question}</strong>

                      {poll.description && <p>{poll.description}</p>}

                      <p>
                        {poll.is_active ? "🟢 Activa" : "⚪ Inactiva"}
                        {poll.close_date ? ` · límit ${shortDate(poll.close_date)}` : ""}
                        {poll.is_important ? " · destacada" : ""}
                      </p>

                      <p>
                        {pollVotes.length}/{activeFamilies.length} famílies han votat
                        {pendingFamilies.length > 0
                          ? ` · ${pendingFamilies.length} pendents`
                          : " · totes han votat"}
                      </p>

                      <div className="poll-admin-results">
                        {(poll.ch_poll_options || []).map((option) => {
                          const optionVotes = getPollOptionVotes(poll.id, option.id);

                          return (
                            <div className="poll-admin-result" key={option.id}>
                              <span>{option.text}</span>
                              <strong>{optionVotes.length}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="secondary-action"
                        onClick={() => copyPollPublicLink(poll)}
                      >
                        Copiar enllaç
                      </button>

                      <button
                        type="button"
                        className="secondary-action"
                        disabled={
                          !session.user.email || !session.user.email_confirmed_at ||
                          pendingFamilies.length === 0 ||
                          reminderSendingPollId === poll.id
                        }
                        onClick={() => handleSendPollReminders(poll, "test")}
                      >
                        Enviar prova
                      </button>

                      <button
                        type="button"
                        className="secondary-action"
                        disabled={
                          pendingFamilies.length === 0 ||
                          reminderSendingPollId === poll.id
                        }
                        onClick={() => handleSendPollReminders(poll, "bulk")}
                      >
                        {reminderSendingPollId === poll.id
                          ? "Enviant..."
                          : "Enviar recordatori"}
                      </button>

                      <button
                        type="button"
                        className="secondary-action"
                        disabled={pollUpdatingId === poll.id}
                        onClick={() => handleTogglePollActive(poll)}
                      >
                        {pollUpdatingId === poll.id
                          ? "Actualitzant..."
                          : poll.is_active
                            ? "Desactivar"
                            : "Activar"}
                      </button>

                      <button
                        type="button"
                        className="secondary-action danger-text"
                        disabled={pollUpdatingId === poll.id}
                        onClick={() => handleDeletePoll(poll)}
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
        )}

        {activeAdminTab === "comms" && (
        <Card className="span-2">
          <SectionTitle
            icon={<CalendarDays size={22} />}
            title="Feedback rebut"
            subtitle="Missatges enviats per les famílies des de la part pública."
          />

          <div className="admin-list">
            {feedbacks.length === 0 ? (
              <p>No hi ha cap missatge de feedback encara.</p>
            ) : (
              feedbacks.map((feedback) => (
                <div className="admin-row" key={feedback.id}>
                  <div>
                    <strong>{feedback.feedback_type}</strong>
                    <p>{feedback.message}</p>
                    <small>Estat: {feedback.status}</small>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
        )}
      </section>

      {checklistFormInfo && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!checklistSaving) resetChecklistForm();
          }}
        >
          <article
            className="modal family-form-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              disabled={checklistSaving}
              onClick={resetChecklistForm}
            >
              Tancar
            </button>

            <p className="eyebrow">Checklist</p>
            <h2>
              {checklistFormInfo.itemId ? "Editar punt" : "Afegir punt"}
            </h2>

            <p className="modal-intro">
              Esdeveniment: <strong>{checklistFormInfo.eventTitle}</strong>
            </p>

            <form className="registration-form" onSubmit={handleSaveChecklistItem}>
              <label className="span-all">
                Text del punt
                <input
                  type="text"
                  value={checklistText}
                  onChange={(event) => setChecklistText(event.target.value)}
                  placeholder="Ex: Portar aigua, autorització signada..."
                  autoFocus
                />
              </label>

              <button className="span-all" disabled={checklistSaving}>
                {checklistSaving ? "Guardant..." : "Guardar punt"}
              </button>
            </form>
          </article>
        </div>
      )}

      {showPollFormModal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!pollSaving) resetPollForm();
          }}
        >
          <article
            className="modal admin-event-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              disabled={pollSaving}
              onClick={resetPollForm}
            >
              Tancar
            </button>

            <Card className="span-2">
              <SectionTitle
                icon={<CalendarDays size={22} />}
                title="Crear votació"
                subtitle="Fes una pregunta a les famílies i defineix les opcions de resposta."
              />

              <form className="registration-form" onSubmit={handleCreatePoll}>
                <label className="span-all">
                  Pregunta
                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(event) => setPollQuestion(event.target.value)}
                    placeholder="Ex: Quin dia us va millor?"
                    autoFocus
                  />
                </label>

                <label className="span-all">
                  Descripció
                  <input
                    type="text"
                    value={pollDescription}
                    onChange={(event) => setPollDescription(event.target.value)}
                    placeholder="Text breu opcional per donar context"
                  />
                </label>

                <label>
                  Data límit
                  <input
                    type="date"
                    value={pollCloseDate}
                    onChange={(event) => setPollCloseDate(event.target.value)}
                  />
                </label>

                <label className="span-all checkbox-row">
                  <input
                    type="checkbox"
                    checked={pollIsImportant}
                    onChange={(event) => setPollIsImportant(event.target.checked)}
                  />
                  Marcar com a important
                </label>

                <div className="span-all poll-options-editor">
                  <strong>Opcions de resposta</strong>

                  {pollOptions.map((option, index) => (
                    <div className="poll-option-editor-row" key={index}>
                      <input
                        type="text"
                        value={option}
                        onChange={(event) => updatePollOption(index, event.target.value)}
                        placeholder={`Opció ${index + 1}`}
                      />

                      <button
                        type="button"
                        className="secondary-action danger-text"
                        disabled={pollOptions.length <= 2}
                        onClick={() => removePollOption(index)}
                      >
                        Treure
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="secondary-action"
                    onClick={addPollOption}
                  >
                    + Afegir opció
                  </button>
                </div>

                <button className="span-all" disabled={pollSaving}>
                  {pollSaving ? "Guardant..." : "Crear votació"}
                </button>
              </form>
            </Card>
          </article>
        </div>
      )}

      {showEventFormModal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            resetForm();
            setMessage("");
          }}
        >
          <article
            className="modal admin-event-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => {
                resetForm();
                setMessage("");
              }}
            >
              Tancar
            </button>

        <Card className="span-2">
          <SectionTitle
            icon={<CalendarDays size={22} />}
            title={
              editingEventId
                ? eventType === "escola"
                  ? "Editar avís d'escola"
                  : "Editar esdeveniment de classe"
                : eventType === "escola"
                  ? "Crear avís d'escola"
                  : "Crear esdeveniment de classe"
            }
            subtitle={
              editingEventId
                ? "Modifica les dades de l’esdeveniment seleccionat."
                : eventType === "escola"
                  ? "Afegeix una informació visible a totes les classes."
                  : "Afegeix un nou esdeveniment per a la classe seleccionada."
            }
          />

          {editingEventId && (
            <div className="admin-message">
              ✏️ Mode edició actiu: <strong>{title || "Esdeveniment seleccionat"}</strong>
            </div>
          )}

          <form className="registration-form" onSubmit={handleCreateEvent}>
            {eventType === "escola" ? (
              <div className="admin-message span-all">
                <strong>Avís d'escola</strong>
                <br />
                Visible a totes les classes. No demana confirmació ni inscripció.
              </div>
            ) : (
              <>
                <div className="admin-message span-all">
                  <strong>Esdeveniment de classe</strong>
                  <br />
                  Visible només per {selectedClass?.name || "la classe seleccionada"}.
                </div>

                <div className="admin-message span-all">
                  <strong>
                    {publicationType === "attendance"
                      ? "Confirmació d'assistència"
                      : publicationType === "registration"
                        ? "Inscripció familiar"
                        : "Informació"}
                  </strong>
                  <br />
                  {publicationType === "info" && (
                    <span>Es crearà un esdeveniment informatiu només per aquesta classe.</span>
                  )}

                  {publicationType === "attendance" && (
                    <span>Les famílies podran confirmar si vindran o no.</span>
                  )}

                  {publicationType === "registration" && (
                    <span>Les famílies podran inscriure adults, infants i comentaris.</span>
                  )}
                </div>

                {publicationType !== "info" && (
                  <label className="span-all">
                    Data límit de resposta
                    <input
                      type="date"
                      value={closeDate}
                      onChange={(event) => setCloseDate(event.target.value)}
                    />
                  </label>
                )}
              </>
            )}

            <label>
              Data
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </label>

            <label className="span-all">
              Títol
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex: Aniversari Nil"
              />
            </label>

            <label>
              Hora
              <input
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </label>

            <label className="span-all">
              Lloc
              <input
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Ex: Parc, escola, platja..."
              />
            </label>

            <label className="span-all">
              Descripció
              <input
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Informació breu per a les famílies"
              />
            </label>
            {editingEventId && (
  <button
    type="button"
    className="secondary-action span-all"
    onClick={() => {
      resetForm();
      setMessage("");
    }}
  >
    Cancel·lar edició
  </button>
)}
            <button className="span-all" disabled={saving}>
  {saving
    ? "Guardant..."
    : editingEventId
      ? "Guardar canvis"
      : "Crear esdeveniment"}
</button>
          </form>

          {message && <p className="admin-message">{message}</p>}
        </Card>
          </article>
        </div>
      )}

      {familyDeleteInfo && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!familyDeleting) setFamilyDeleteInfo(null);
          }}
        >
          <article
            className="modal delete-confirmation-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              disabled={familyDeleting}
              onClick={() => setFamilyDeleteInfo(null)}
            >
              Tancar
            </button>

            <p className="eyebrow">
              {familyDeleteInfo.hasActivity ? "Desactivar família" : "Eliminar família"}
            </p>

            <h2>
              {familyDeleteInfo.hasActivity
                ? "Aquesta família ja té activitat"
                : "Vols eliminar aquesta família?"}
            </h2>

            <p className="modal-intro">
              <strong>{familyDeleteInfo.family.student_name}</strong>
              {familyDeleteInfo.hasActivity
                ? " té respostes, inscripcions, vots o feedback associats. Per conservar l'historial, no s'eliminarà: quedarà desactivada i no s'afegirà a noves accions."
                : " no té activitat real associada. S'eliminarà definitivament de la classe."}
            </p>

            {familyDeleteInfo.hasActivity && (
              <div className="detail-grid">
                <div>
                  <span>Confirmacions</span>
                  <strong>{familyDeleteInfo.counts.responses}</strong>
                </div>

                <div>
                  <span>Inscripcions</span>
                  <strong>{familyDeleteInfo.counts.registrations}</strong>
                </div>

                <div>
                  <span>Vots</span>
                  <strong>{familyDeleteInfo.counts.votes}</strong>
                </div>
              </div>
            )}

            <div className="delete-confirmation-actions">
              <button
                type="button"
                className="secondary-action"
                disabled={familyDeleting}
                onClick={() => setFamilyDeleteInfo(null)}
              >
                Cancel·lar
              </button>

              <button
                type="button"
                className="danger-action"
                disabled={familyDeleting}
                onClick={handleConfirmDeleteFamily}
              >
                {familyDeleting
                  ? "Processant..."
                  : familyDeleteInfo.hasActivity
                    ? "Desactivar família"
                    : "Eliminar definitivament"}
              </button>
            </div>
          </article>
        </div>
      )}

      {showFamilyFormModal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setShowFamilyFormModal(false);
            setNewFamilyName("");
            setEditingFamilyId(null);
            setMessage("");
          }}
        >
          <article
            className="modal family-form-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => {
                setShowFamilyFormModal(false);
                setNewFamilyName("");
              }}
            >
              Tancar
            </button>

            <p className="eyebrow">Famílies</p>
            <h2>{editingFamilyId ? "Editar família" : "Afegir família"}</h2>
            <p className="modal-intro">
              {editingFamilyId
                ? "Modifica el nom de la família o infant seleccionat."
                : "Confirma que la família pertany a aquesta classe. Després, a «Gestionar família», afegeix el correu verificat per a la recuperació i genera el PIN. Comparteix l’accés en privat."}
            </p>

            <form className="registration-form" onSubmit={handleCreateFamily}>
              <label className="span-all">
                Nom de l'infant o família
                <input
                  type="text"
                  value={newFamilyName}
                  onChange={(event) => setNewFamilyName(event.target.value)}
                  placeholder="Ex: Nil Segura"
                  autoFocus
                />
              </label>

              <button className="span-all" disabled={familySaving}>
                {familySaving
                  ? "Guardant..."
                  : editingFamilyId
                    ? "Guardar canvis"
                    : "Crear família"}
              </button>

              {message && <p className="admin-message span-all">{message}</p>}
            </form>
          </article>
        </div>
      )}

      {contactFormInfo && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!contactSaving) resetContactForm();
          }}
        >
          <article
            className="modal family-form-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              disabled={contactSaving}
              onClick={resetContactForm}
            >
              Tancar
            </button>

            <p className="eyebrow">Contactes email</p>
            <h2>
              {contactFormInfo.contactId ? "Editar contacte" : "Afegir contacte"}
            </h2>

            <p className="modal-intro">
              Família: <strong>{contactFormInfo.familyName}</strong>
            </p>

            <form className="registration-form" onSubmit={handleSaveContact}>
              <label className="span-all">
                Nom del contacte
                <input
                  type="text"
                  value={contactName}
                  onChange={(event) => setContactName(event.target.value)}
                  placeholder="Ex: Marc, mare, pare..."
                  autoFocus
                />
              </label>

              <label className="span-all">
                Email
                <input
                  type="email"
                  aria-describedby="contact-access-help"
                  value={contactEmail}
                  onChange={(event) => setContactEmail(event.target.value)}
                  placeholder="exemple@email.com"
                />
              </label>

              <p id="contact-access-help" className="span-all modal-intro">
                Aquesta adreça podrà recuperar l’accés a la família. Comprova que pertany a una persona autoritzada abans de desar-la.
              </p>

              <label className="span-all checkbox-row">
                <input
                  type="checkbox"
                  checked={contactWantsReminders}
                  onChange={(event) => setContactWantsReminders(event.target.checked)}
                />
                Rep recordatoris per email
              </label>

              <label className="span-all checkbox-row">
                <input
                  type="checkbox"
                  checked={contactIsPrimary}
                  onChange={(event) => setContactIsPrimary(event.target.checked)}
                />
                Contacte principal
              </label>

              <button className="span-all" disabled={contactSaving}>
                {contactSaving ? "Guardant..." : "Guardar contacte"}
              </button>
            </form>
          </article>
        </div>
      )}

      {eventPendingDelete && (
        <div className="modal-backdrop" onClick={() => setEventToDelete(null)}>
          <article
            className="modal delete-confirmation-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setEventToDelete(null)}
            >
              Tancar
            </button>

            <p className="eyebrow">Eliminar esdeveniment</p>
            <h2>Vols eliminar aquest esdeveniment?</h2>

            <p className="modal-intro">
              S'eliminarà <strong>{eventPendingDelete.title}</strong>. Aquesta acció no es podrà desfer.
            </p>

            <div className="delete-confirmation-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={() => setEventToDelete(null)}
              >
                Cancel·lar
              </button>

              <button
                type="button"
                className="danger-action"
                onClick={() => handleDeleteEvent(eventPendingDelete.id)}
              >
                Sí, eliminar
              </button>
            </div>
          </article>
        </div>
      )}

      {detailEvent && detailOrganization && (
        <div className="modal-backdrop" onClick={() => setDetailEventId(null)}>
          <article
            className="modal action-detail-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setDetailEventId(null)}
            >
              Tancar
            </button>

            <p className="eyebrow">
              {detailOrganization.organization_type === "registration"
                ? "Inscripció familiar"
                : "Confirmació sí/no"}
            </p>

            <h2>{detailEvent.title}</h2>

            <div className="action-detail-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={() => copyOrganizationPublicLink(detailOrganization)}
              >
                Copiar enllaç
              </button>
            </div>

            {reminderStatusMessage && (
              <div className="pending-reminder-status">
                {reminderStatusMessage}
              </div>
            )}

            <p className="modal-intro">
              {detailOrganization.organization_type === "registration"
                ? "Consulta quines famílies s'han inscrit i el recompte d'assistents."
                : "Consulta les respostes rebudes de les famílies."}
            </p>

            <div className="pending-reminder-box">
              <div>
                <strong>Recordatoris per a les famílies pendents</strong>
                <span>
                  Només s’avisarà les famílies participants amb PIN que encara no
                  hagin respost. S’ometran els contactes ja avisats o que no
                  hagin activat els recordatoris.
                </span>
              </div>

              <button
                type="button"
                className="secondary-action"
                onClick={handleSendPendingReminders}
                disabled={
                  detailPendingCount === 0 ||
                  reminderSendingOrganizationId === detailOrganization.id
                }
              >
                {reminderSendingOrganizationId === detailOrganization.id
                  ? "Enviant..."
                  : "Enviar recordatori per email"}
              </button>

            </div>

            <div className="detail-grid action-stats-grid">
              {detailOrganization.organization_type === "registration" ? (
                <>
                  <div>
                    <span>Respostes</span>
                    <strong>{detailAnsweredCount}</strong>
                  </div>

                  <div>
                    <span>Inscrites</span>
                    <strong>{detailRegistrations.length}</strong>
                  </div>

                  <div>
                    <span>No vindran</span>
                    <strong>{detailNotAttendingFamilies.length}</strong>
                  </div>

                  <div>
                    <span>Adults</span>
                    <strong>{registrationSummary.adults}</strong>
                  </div>

                  <div>
                    <span>Infants</span>
                    <strong>{registrationSummary.children}</strong>
                  </div>

                  <div>
                    <span>Menors de 3</span>
                    <strong>{registrationSummary.under3}</strong>
                  </div>

                  <div>
                    <span>Pendents</span>
                    <strong>{detailPendingCount}</strong>
                  </div>

                  <div>
                    <span>Data límit</span>
                    <strong>
                      {detailOrganization.close_date
                        ? shortDate(detailOrganization.close_date)
                        : "Sense límit"}
                    </strong>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <span>Sí</span>
                    <strong>{attendanceSummary.yes}</strong>
                  </div>

                  <div>
                    <span>No</span>
                    <strong>{attendanceSummary.no}</strong>
                  </div>

                  <div>
                    <span>Pendents</span>
                    <strong>{detailPendingCount}</strong>
                  </div>

                  <div>
                    <span>Data límit</span>
                    <strong>
                      {detailOrganization.close_date
                        ? shortDate(detailOrganization.close_date)
                        : "Sense límit"}
                    </strong>
                  </div>
                </>
              )}
            </div>

            {detailOrganization.organization_type === "registration" && (
              <div className="action-detail-list">
                <div className="action-detail-summary">
                  {detailRegistrations.length} famílies inscrites
                </div>

                {detailRegistrations.length === 0 ? (
                  <p className="action-detail-empty">
                    Encara no hi ha cap família inscrita.
                  </p>
                ) : (
                  detailRegistrations.map((registration) => (
                    <div className="action-detail-row" key={registration.id}>
                      <div className="action-detail-main">
                        <strong>{getFamilyName(registration.family_id)}</strong>
                        <span>
                          {registration.adults_count || 0} adults ·{" "}
                          {registration.children_count || 0} infants ·{" "}
                          {registration.under3_count || 0} menors de 3
                        </span>
                      </div>

                      {registration.comment && (
                        <p className="action-detail-comment">
                          {registration.comment}
                        </p>
                      )}
                    </div>
                  ))
                )}
                {detailNotAttendingFamilies.length > 0 && (
                  <>
                    <div className="action-detail-summary">
                      {detailNotAttendingFamilies.length} famílies no vindran
                    </div>

                    {detailNotAttendingFamilies.map((family) => (
                      <div className="action-detail-row" key={family.id}>
                        <div className="action-detail-main">
                          <strong>{family.student_name}</strong>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {detailPendingFamilies.length > 0 && (
                  <>
                    <div className="action-detail-summary">
                      {detailPendingFamilies.length} famílies pendents
                    </div>

                    {detailPendingFamilies.map((family) => (
                      <div className="action-detail-row" key={family.id}>
                        <div className="action-detail-main">
                          <strong>{family.student_name}</strong>
                          <span>Pendent de resposta</span>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {detailOrganization.organization_type === "attendance" && (
              <div className="action-detail-list">
                <div className="action-detail-summary">
                  {detailResponses.length} respostes
                </div>

                {detailResponses.length === 0 ? (
                  <p className="action-detail-empty">
                    Encara no hi ha cap resposta.
                  </p>
                ) : (
                  detailResponses.map((response) => (
                    <div className="action-detail-row" key={response.id}>
                      <div className="action-detail-main">
                        <strong>{getFamilyName(response.family_id)}</strong>
                        <span>Resposta: {formatResponse(response.response)}</span>
                      </div>

                      {response.comment && (
                        <p className="action-detail-comment">
                          {response.comment}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </article>
        </div>
      )}
    </main>
  );
}

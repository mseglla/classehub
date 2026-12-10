const agendaDateFormatter = new Intl.DateTimeFormat("ca-ES", {
  weekday: "long",
  day: "numeric",
  month: "short",
});

export function formatAgendaDate(date) {
  return agendaDateFormatter.format(new Date(`${date}T12:00:00`));
}

export function groupUpcomingEvents(events, now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const upcoming = events
    .filter((event) => new Date(`${event.start_date}T00:00:00`) >= today)
    .sort((a, b) => {
      const byDate = a.start_date.localeCompare(b.start_date);
      if (byDate) return byDate;
      if (!a.start_time || !b.start_time) {
        return Number(!a.start_time) - Number(!b.start_time);
      }
      return a.start_time.localeCompare(b.start_time);
    });

  const days = [];
  for (const event of upcoming) {
    let day = days[days.length - 1];
    if (day?.date !== event.start_date) {
      day = { date: event.start_date, events: [] };
      days.push(day);
    }
    day.events.push(event);
  }
  return days;
}

export function getInitialAgendaDays(days, eventLimit = 4) {
  let eventCount = 0;
  let dayCount = 0;
  while (dayCount < days.length && eventCount < eventLimit) {
    eventCount += days[dayCount].events.length;
    dayCount += 1;
  }
  return days.slice(0, dayCount);
}

/** The school is in Coimbatore. Servers usually run in UTC, so "today" and "now" must be read in India time. */
const TZ = 'Asia/Kolkata';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function schoolNow(at: Date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'long',
    }).formatToParts(at).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`, // YYYY-MM-DD
    month: parts.month,
    day: parts.day,
    dayName: parts.weekday,
    time: `${hour}:${parts.minute}`, // HH:MM
  };
}

export const WEEKDAYS = DAYS;

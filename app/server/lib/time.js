// Time helpers. Everything is stored in UTC; group dates are interpreted in the configured TZ.

/** Calendar date (YYYY-MM-DD) for `date` as seen in `tz`. */
export function localDate(tz, date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function offsetMs(tz, date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date).map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convert a wall-clock time in `tz` ("2026-12-01", "19:00") to a UTC Date. */
export function zonedToUtc(tz, dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes handle DST boundaries.
  let t = guess - offsetMs(tz, new Date(guess));
  t = guess - offsetMs(tz, new Date(t));
  return new Date(t);
}

/** Wall-clock parts of a UTC ISO string in tz: { date: 'YYYY-MM-DD', time: 'HH:MM' }. */
export function utcToZoned(tz, iso) {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return { date: localDate(tz, d), time };
}

/** Whole days from local date a to local date b (both YYYY-MM-DD). */
export function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Sleeps until the next Christmas morning in tz (0 on Christmas Day). */
export function sleepsToChristmas(tz, now = new Date()) {
  const today = localDate(tz, now);
  const year = Number(today.slice(0, 4));
  let xmas = `${year}-12-25`;
  if (today > xmas) xmas = `${year + 1}-12-25`;
  return { today, christmas: xmas, sleeps: daysBetween(today, xmas) };
}

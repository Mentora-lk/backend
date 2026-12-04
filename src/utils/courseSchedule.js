// `courses.schedule` is a jsonb column expected to hold a {day: string[]}
// object, but the tutor "Post Ad"/"Edit Ad" forms still submit a single
// free-text string (e.g. "Saturdays 9AM – 12PM") — a bare string like that
// isn't valid JSON on its own, so Postgres would reject the INSERT/UPDATE
// with a jsonb-cast error. Wrap it as a JSON string scalar instead so the
// write always succeeds; if the value is already valid JSON (a future
// structured {day:[times]} payload), pass it through unchanged.
// NOTE: courses created via the current free-text form will still show an
// unusable schedule to students (same underlying limitation as before) —
// a proper day/time-slot picker for tutors is a separate follow-up.
const toScheduleJsonb = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return JSON.stringify(value);
  try {
    JSON.parse(value);
    return value; // already valid JSON text
  } catch {
    return JSON.stringify(value); // wrap raw text as a JSON string scalar
  }
};

module.exports = { toScheduleJsonb };

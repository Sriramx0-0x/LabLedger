/** Calendar date helpers. Everything works on "YYYY-MM-DD" strings in UTC to avoid timezone drift. */

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const parse = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
};
export const keyOf = (d: Date) => d.toISOString().slice(0, 10);
export const monthOf = (key: string) => key.slice(0, 7); // "2026-11"
export const addMonths = (month: string, n: number) => {
  const d = parse(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return keyOf(d).slice(0, 7);
};
/** 1 = Monday … 7 = Sunday */
export const isoWeekday = (key: string) => ((parse(key).getUTCDay() + 6) % 7) + 1;

/** 6×7 grid of day keys for a month, weeks starting Monday. */
export function monthGrid(month: string) {
  const first = parse(`${month}-01`);
  const lead = (first.getUTCDay() + 6) % 7;
  const start = new Date(first.getTime() - lead * 86_400_000);
  return Array.from({ length: 42 }, (_, i) => keyOf(new Date(start.getTime() + i * 86_400_000)));
}

export function longDate(key: string) {
  return parse(key).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

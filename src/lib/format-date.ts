const TIME_ZONE = "Africa/Lagos";

const dayKey = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });

/** Short, human date for portal lists: "Today, 3:12 PM", "Yesterday, 9:04 AM", "12 Dec", "12 Dec 2025". */
export function formatWhen(value: string | null | undefined): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const now = new Date();
  const time = date.toLocaleTimeString("en-NG", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });
  if (dayKey(date) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(date) === dayKey(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${time}`;
  const sameYear = date.toLocaleDateString("en-NG", { timeZone: TIME_ZONE, year: "numeric" }) === now.toLocaleDateString("en-NG", { timeZone: TIME_ZONE, year: "numeric" });
  return date.toLocaleDateString("en-NG", { timeZone: TIME_ZONE, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

export function formatFull(value: string | null | undefined): string {
  if (!value) return "Date unavailable";
  return new Date(value).toLocaleString("en-NG", { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthYear(iso: string | null): string {
  if (!iso) return "Now";
  const [year, month] = iso.split("-");
  const index = Number(month) - 1;
  if (!year || index < 0 || index > 11) return iso;
  return `${MONTHS[index]} ${year}`;
}

export function yearSpan(start: string, end: string | null) {
  return `${start.slice(0, 4)} — ${end ? end.slice(0, 4) : "Now"}`;
}

export function certYear(iso: string | null) {
  return iso ? iso.slice(0, 4) : "Certification";
}

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function mailHref(email: string, subject?: string) {
  const safe = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safe)) return null;
  return `mailto:${safe}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
}

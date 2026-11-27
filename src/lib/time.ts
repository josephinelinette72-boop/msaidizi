export interface EatStamp {
  date: string;
  time: string;
  weekday: string;
  hour: number;
  label: string;
  slot: "morning" | "midday" | "evening";
}

export function eatStamp(date: Date): EatStamp {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(pick("hour"));
  const slot = hour < 11 ? "morning" : hour < 17 ? "midday" : "evening";
  const dateText = `${pick("year")}-${pick("month")}-${pick("day")}`;
  const time = `${pick("hour")}:${pick("minute")}`;
  return { date: dateText, time, weekday: pick("weekday"), hour, label: `${dateText} ${time} ${pick("weekday")}`, slot };
}

export function eatDateOffset(days: number, from = new Date()): string {
  const today = eatStamp(from).date;
  const [year, month, day] = today.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function ageInDays(iso: string, now = Date.now()): number {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 0;
  return Math.floor((now - parsed) / 86_400_000);
}

export function toEatIso(local: string): string | undefined {
  const [date, time] = local.split("T");
  if (!date || !time) return undefined;
  const withSeconds = time.length === 5 ? `${time}:00` : time;
  return `${date}T${withSeconds}+03:00`;
}

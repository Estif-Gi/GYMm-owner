import { DateTime } from "luxon";
import type { Gym, GymTheme } from "@gym/shared";
export type OwnerGym = Gym & { reminderLeadDays?: number; ownerPermissions?: Record<string, boolean> };
export type Row = { id?: string; _id?: any; [key: string]: any };
export const idOf = (r: Row) => String(r.id ?? r._id ?? "");
export const labelOf = (r: Row) =>
  r.profile?.displayName ??
  r.name ??
  r.title ??
  r.label ??
  r.memberNumber ??
  idOf(r);
export const defaultTheme: GymTheme = {
  primary: "#173e35",
  secondary: "#e3ece8",
  accent: "#d6ed99",
  background: "#f4f6f5",
};
export function ink(hex: string) {
  const c = hex
    .slice(1)
    .match(/.{2}/g)
    ?.map((v) => parseInt(v, 16) / 255) ?? [1, 1, 1];
  const l = c
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  return l > 0.179 ? "#000000" : "#ffffff";
}
export function themeVars(t: GymTheme) {
  return Object.fromEntries(
    Object.entries(t).flatMap(([k, v]) => [
      [`--${k}`, v],
      [`--on-${k}`, ink(v)],
    ]),
  );
}
export function money(n: number, currency = "KES") {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}
export function localTime(iso: string, zone = "UTC") {
  return DateTime.fromISO(iso).setZone(zone).toFormat("yyyy-MM-dd'T'HH:mm");
}
export function utcTime(value: string, zone: string) {
  // datetime-local may include seconds and fractional seconds, not only minutes.
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
  if (!parts) throw Error("Enter a valid date and time.");
  const d = DateTime.fromISO(value, { zone });
  if (!d.isValid) throw Error("Enter a valid date and time.");
  const expected = [Number(parts[1]), Number(parts[2]), Number(parts[3]),
    Number(parts[4]), Number(parts[5]), Number(parts[6] ?? 0),
    Number((parts[7] ?? "").padEnd(3, "0"))];
  const actual = [d.year, d.month, d.day, d.hour, d.minute, d.second, d.millisecond];
  if (actual.some((v, i) => v !== expected[i]))
    throw Error("This local time does not exist in the gym timezone.");
  if (d.getPossibleOffsets().length > 1)
    throw Error(
      "This time occurs twice due to daylight saving. Choose an unambiguous time.",
    );
  return d.toUTC().toISO()!;
}
export function sessionTimeRange(start: string, end: string, zone: string) {
  const startsAt = utcTime(start, zone);
  const endsAt = utcTime(end, zone);
  if (Date.parse(endsAt) <= Date.parse(startsAt))
    throw Error("End date and time must be after start date and time.");
  return { startsAt, endsAt };
}
export function sessionEndAfter(start: string, milliseconds: number, zone: string) {
  return DateTime.fromISO(utcTime(start, zone))
    .plus({ milliseconds }).setZone(zone).toFormat("yyyy-MM-dd'T'HH:mm:ss");
}
export function moveSessionStart(start: string, previousStart: string, previousEnd: string, zone: string) {
  let duration = 60 * 60 * 1000;
  try {
    const previous = sessionTimeRange(previousStart, previousEnd, zone);
    duration = Date.parse(previous.endsAt) - Date.parse(previous.startsAt);
  } catch { /* New or incomplete sessions start with a one-hour duration. */ }
  return sessionEndAfter(start, duration, zone);
}
export function dateLabel(iso?: string, zone = "UTC") {
  return iso
    ? DateTime.fromISO(iso).setZone(zone).toFormat("dd LLL yyyy, HH:mm")
    : "—";
}
export function validateImage(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error("Choose a PNG, JPEG or WebP image.");
  if (file.size > 5 * 1024 * 1024)
    throw Error("The image must be 5 MiB or smaller.");
}

export function ownerCanAccess(gym: OwnerGym | null, path: string) {
  const section = path.replace(/^\//, "").split("/")[0];
  const capability = ({members:"members",trainers:"staff",cashiers:"staff",assignments:"staff",payments:"payments","payment-destinations":"payments","check-in":"attendance",expiry:"reports",branding:"settings",settings:"settings",announcements:"notifications",sessions:"resources",sections:"resources",plans:"resources",catalog:"resources",workouts:"resources"} as Record<string,string>)[section];
  return !capability || gym?.ownerPermissions?.[capability] !== false;
}

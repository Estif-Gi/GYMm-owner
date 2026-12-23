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
  const f = new Intl.NumberFormat(undefined, { style: "currency", currency });
  return f.format(n / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
}
export function localTime(iso: string, zone = "UTC") {
  return DateTime.fromISO(iso).setZone(zone).toFormat("yyyy-MM-dd'T'HH:mm");
}
export function utcTime(value: string, zone: string) {
  const d = DateTime.fromISO(value, { zone });
  if (!d.isValid || d.toFormat("yyyy-MM-dd'T'HH:mm") !== value)
    throw Error("This local time does not exist in the gym timezone.");
  if (d.getPossibleOffsets().length > 1)
    throw Error(
      "This time occurs twice due to daylight saving. Choose an unambiguous time.",
    );
  return d.toUTC().toISO()!;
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

import { useState, type CSSProperties } from "react";
import { api, useRows } from "./api";
import {
  defaultTheme,
  themeVars,
  dateLabel,
  idOf,
  labelOf,
  type OwnerGym,
  type Row,
} from "./domain";
import type { GymTheme } from "@gym/shared";
import { Action, Badge, Empty, ErrorBox, Field, Heading } from "./ui";
const themeUsage: Record<string, string> = {
  primary: "Primary actions, active navigation, and chart lines and bars.",
  secondary: "Secondary actions, such as the dashboard Refresh buttons.",
  accent: "Accent buttons and highlights. Information cards and status badges stay neutral.",
  background: "The page background. Information cards remain neutral for readability.",
};
export function Branding({
  gym,
  saved,
}: {
  gym: OwnerGym;
  saved: (g: OwnerGym) => void;
}) {
  const [theme, setTheme] = useState<GymTheme>(gym.theme ?? defaultTheme),
    [message, setMessage] = useState("");
  const valid = Object.values(theme).every((v) => /^#[0-9a-f]{6}$/i.test(v));
  return (
    <>
      <Heading
        title="Branding"
        sub="Make it feel like your gym. Preview changes before saving."
      />
      <div className="two-column">
        <section className="card">
          {Object.entries(theme).map(([key, value]) => (
            <Field label={key[0].toUpperCase() + key.slice(1)} key={key}>
              <div className="color-field">
                <input
                  type="color"
                  aria-label={`${key} color picker`}
                  value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
                  onChange={(e) =>
                    setTheme({ ...theme, [key]: e.target.value })
                  }
                />
                <input
                  aria-label={`${key} HEX value`}
                  pattern="#[0-9a-fA-F]{6}"
                  maxLength={7}
                  value={value}
                  onChange={(e) =>
                    setTheme({ ...theme, [key]: e.target.value })
                  }
                />
              </div>
              <p className="fine-print">{themeUsage[key]}</p>
            </Field>
          ))}
          <Action
            className="primary"
            disabled={!valid}
            onClick={async () => {
              const t = await api.put<GymTheme>(`/gyms/${gym.id}/theme`, theme);
              saved({ ...gym, theme: t });
              setMessage("Theme saved.");
            }}
          >
            Save theme
          </Action>
          <p role="status">{message}</p>
        </section>
        <section
          className="theme-preview"
          style={themeVars(valid ? theme : defaultTheme) as CSSProperties}
        >
          <p className="eyebrow">LIVE PREVIEW</p>
          <h2>{gym.name}</h2>
          <div className="card">
            <h3>Welcome to your gym</h3>
            <p>Neutral cards keep information readable.</p>
            <svg className="theme-chart-sample" viewBox="0 0 300 80" role="img" aria-label="Chart preview in the primary color">
              <polyline points="8,68 65,40 122,52 179,15 236,28 292,8" fill="none" className="chart-series-outline" strokeWidth="5" />
              <polyline points="8,68 65,40 122,52 179,15 236,28 292,8" fill="none" stroke="currentColor" strokeWidth="3.5" />
            </svg>
            <p className="theme-usage">Charts use Primary, with a neutral outline for visibility.</p>
            <Badge>Membership active</Badge>
            <div className="actions">
              <button className="primary">Primary button</button>
              <button className="secondary">Secondary</button>
              <span className="accent-chip">Accent</span>
            </div>
          </div>
          <p>
            Text automatically switches between black and white for contrast.
          </p>
        </section>
      </div>
    </>
  );
}
export function Settings({
  gym,
  saved,
}: {
  gym: OwnerGym;
  saved: (g: OwnerGym) => void;
}) {
  const [v, setV] = useState<Row>({
      name: gym.name,
      description: gym.description ?? "",
      location: gym.location ?? "",
      timezone: gym.timezone ?? "UTC",
      openingHours: gym.openingHours ?? [],
      reminderLeadDays: gym.reminderLeadDays ?? 7,
    }),
    [message, setMessage] = useState("");
  return (
    <>
      <Heading title="Gym settings" sub="The details your members rely on." />
      <section className="card">
        {["name", "description", "location", "timezone"].map((k) => (
          <Field label={k[0].toUpperCase() + k.slice(1)} key={k}>
            <input
              value={v[k]}
              onChange={(e) => setV({ ...v, [k]: e.target.value })}
            />
          </Field>
        ))}
        <Field label="Expiry reminder lead days (0–90)">
          <input
            type="number"
            min={0}
            max={90}
            value={v.reminderLeadDays}
            onChange={(e) =>
              setV({ ...v, reminderLeadDays: Number(e.target.value) })
            }
          />
        </Field>
        <p>
          Scheduled expiry reminders require the backend jobs process to run
          regularly.
        </p>
        <h2>Working hours</h2>
        {v.openingHours.map((h: Row, i: number) => (
          <div className="hours" key={i}>
            <Field label="Day">
              <select
                value={h.day}
                onChange={(e) =>
                  setV({
                    ...v,
                    openingHours: v.openingHours.map((x: Row, j: number) =>
                      j === i ? { ...x, day: Number(e.target.value) } : x,
                    ),
                  })
                }
              >
                {[
                  "Sunday",
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                ].map((d, n) => (
                  <option value={n} key={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            {["opens", "closes"].map((k) => (
              <Field key={k} label={k}>
                <input
                  type="time"
                  value={h[k]}
                  onChange={(e) =>
                    setV({
                      ...v,
                      openingHours: v.openingHours.map((x: Row, j: number) =>
                        j === i ? { ...x, [k]: e.target.value } : x,
                      ),
                    })
                  }
                />
              </Field>
            ))}
            <button
              onClick={() =>
                setV({
                  ...v,
                  openingHours: v.openingHours.filter(
                    (_: Row, j: number) => j !== i,
                  ),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          disabled={v.openingHours.length >= 21}
          onClick={() =>
            setV({
              ...v,
              openingHours: [
                ...v.openingHours,
                { day: 1, opens: "06:00", closes: "22:00" },
              ],
            })
          }
        >
          Add hours
        </button>
        <div className="actions">
          <Action
            className="primary"
            onClick={async () => {
              const updated = await api.patch<OwnerGym>(
                `/gyms/${gym.id}/profile`,
                v,
              );
              saved(updated);
              setMessage("Gym settings saved.");
            }}
          >
            Save settings
          </Action>
        </div>
        <p role="status">{message}</p>
        <p>
          Currency: {gym.currency} · Managed by the platform when the gym is
          provisioned.
        </p>
      </section>
    </>
  );
}
export function Inbox({ gym }: { gym: OwnerGym }) {
  const list = useRows("/me/notifications");
  const rows = list.rows.filter((r) => r.gymId === gym.id);
  return (
    <>
      <Heading
        title="Inbox"
        sub="Your gym’s updates and membership expiry reminders."
      />
      <ErrorBox error={list.error} retry={list.reload} />
      {list.loading ? (
        <Empty text="Loading inbox…" />
      ) : !rows.length ? (
        <Empty text="You're all caught up. New reminders will appear here." />
      ) : (
        rows.map((r) => (
          <article className="card" key={idOf(r)}>
            <div className="row">
              <h2>{r.title}</h2>
              <Badge>{r.type}</Badge>
            </div>
            <p>{r.body}</p>
            <p>{dateLabel(r.createdAt, gym.timezone)}</p>
            {!r.readAt ? (
              <Action
                onClick={async () => {
                  await api.patch(`/me/notifications/${idOf(r)}/read`, {});
                  list.reload();
                }}
              >
                Mark read
              </Action>
            ) : (
              <span>Read</span>
            )}
          </article>
        ))
      )}
    </>
  );
}
export function Announcements({ gym }: { gym: OwnerGym }) {
  const members = useRows(`/gyms/${gym.id}/members`),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [message, setMessage] = useState("");
  return (
    <>
      <Heading
        title="Send an announcement"
        sub="Choose 1–100 active members. Messages are delivered to their in-app inbox."
      />
      <section className="card">
        <Field label="Title">
          <input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Message">
          <textarea
            value={body}
            maxLength={4000}
            rows={5}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <Field label={`Recipients (${selected.length}/100)`}>
          <select
            multiple
            value={selected}
            onChange={(e) =>
              setSelected(Array.from(e.target.selectedOptions, (x) => x.value))
            }
          >
            {members.rows
              .filter((r) => r.status === "ACTIVE")
              .map((r) => (
                <option key={idOf(r)} value={idOf(r)}>
                  {labelOf(r)}
                </option>
              ))}
          </select>
        </Field>
        <ErrorBox error={members.error} retry={members.reload} />
        <Action
          className="primary"
          disabled={
            !title.trim() ||
            !body.trim() ||
            selected.length < 1 ||
            selected.length > 100
          }
          onClick={async () => {
            const r = await api.post<Row>(`/gyms/${gym.id}/notifications`, {
              title,
              body,
              memberGymUserIds: selected,
            });
            setMessage(`Sent to ${r.recipientCount} members.`);
            setTitle("");
            setBody("");
            setSelected([]);
          }}
        >
          Send announcement
        </Action>
        <p role="status">{message}</p>
      </section>
    </>
  );
}

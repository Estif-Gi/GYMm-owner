import { useState, type FormEvent } from "react";
import type { OwnerGym, Row } from "./domain";
import { idOf, labelOf, money, dateLabel, localTime, utcTime } from "./domain";
import { api, useRows, upload, errorText } from "./api";
import {
  Action,
  AddButton,
  Badge,
  Empty,
  ErrorBox,
  Field,
  Heading,
  Modal,
} from "./ui";
type Spec = { label: string; fields: string[]; defaults: Row };
export const specs: Record<string, Spec> = {
  sections: {
    label: "Sections",
    fields: ["name", "description", "status"],
    defaults: { status: "ACTIVE" },
  },
  plans: {
    label: "Membership plans",
    fields: [
      "name",
      "description",
      "priceMinor",
      "durationUnit",
      "durationCount",
      "visibility",
      "active",
    ],
    defaults: {
      priceMinor: 0,
      durationUnit: "MONTH",
      durationCount: 1,
      visibility: "PRIVATE",
      active: true,
    },
  },
  "payment-destinations": {
    label: "Payment destinations",
    fields: ["type", "label", "bankName", "maskedReference", "active"],
    defaults: { type: "CASH", active: true },
  },
  sessions: {
    label: "Sessions",
    fields: [
      "title",
      "description",
      "startsAt",
      "endsAt",
      "sectionId",
      "trainerGymUserIds",
      "status",
    ],
    defaults: { status: "DRAFT", trainerGymUserIds: [] },
  },
  catalog: {
    label: "Merchandise",
    fields: [
      "name",
      "description",
      "priceMinor",
      "visibility",
      "active",
      "imageAssetIds",
    ],
    defaults: {
      priceMinor: 0,
      visibility: "PRIVATE",
      active: true,
      imageAssetIds: [],
    },
  },
  workouts: {
    label: "Workout guides",
    fields: ["title", "description", "steps", "visibility", "status"],
    defaults: {
      steps: [{ instructions: "" }],
      visibility: "PRIVATE",
      status: "DRAFT",
    },
  },
};
const names: Record<string, string> = {
  priceMinor: "Price in minor units",
  durationUnit: "Duration unit",
  durationCount: "Duration",
  bankName: "Bank name",
  maskedReference: "Masked reference (e.g. ****1234)",
  startsAt: "Starts at",
  endsAt: "Ends at",
  sectionId: "Section (optional)",
  trainerGymUserIds: "Trainers",
  imageAssetIds: "Product images",
};
export function ResourcePage({ gym, kind }: { gym: OwnerGym; kind: string }) {
  const spec = specs[kind],
    path = `/gyms/${gym.id}/${kind}`,
    list = useRows(path),
    [edit, setEdit] = useState<Row | null>(null);
  return (
    <>
      <Heading
        title={spec.label}
        sub={
          kind === "sessions"
            ? `Agenda · ${gym.timezone}. All sessions loaded from the API.`
            : "Manage the details that keep your gym running."
        }
        action={
          <AddButton onClick={() => setEdit({ ...spec.defaults })}>
            Create {kind === "sessions" ? "session" : "new"}
          </AddButton>
        }
      />
      <ErrorBox error={list.error} retry={list.reload} />
      {list.loading ? (
        <Empty text="Loading…" />
      ) : !list.rows.length ? (
        <Empty
          text={`No ${spec.label.toLowerCase()} yet. Create your first one.`}
        />
      ) : (
        <div className="cards">
          {[...list.rows]
            .sort((a, b) =>
              kind === "sessions"
                ? String(a.startsAt).localeCompare(b.startsAt)
                : 0,
            )
            .map((r) => (
              <article className="card" key={idOf(r)}>
                <div className="row">
                  <h2>{labelOf(r)}</h2>
                  <Badge>
                    {r.status ??
                      (r.active === false
                        ? "ARCHIVED"
                        : (r.visibility ?? r.type))}
                  </Badge>
                </div>
                {r.description && <p>{r.description}</p>}
                {r.priceMinor !== undefined && (
                  <strong className="price">
                    {money(r.priceMinor, r.currency)}
                  </strong>
                )}
                {r.startsAt && (
                  <p>
                    {dateLabel(r.startsAt, gym.timezone)} –{" "}
                    {dateLabel(r.endsAt, gym.timezone)}
                  </p>
                )}
                {r.durationCount && (
                  <p>
                    {r.durationCount} {r.durationUnit.toLowerCase()} membership
                  </p>
                )}
                {r.bankName && (
                  <p>
                    {r.bankName} · {r.maskedReference}
                  </p>
                )}
                {r.steps && (
                  <ol>
                    {r.steps.map((s: Row, i: number) => (
                      <li key={i}>{s.instructions}</li>
                    ))}
                  </ol>
                )}
                <div className="actions">
                  <button onClick={() => setEdit(r)}>Edit</button>
                  {kind === "catalog" && r.active && (
                    <Action
                      onClick={async () => {
                        await api.put(
                          `${path}/${idOf(r)}`,
                          payload(kind, { ...r, active: false }, gym),
                        );
                        list.reload();
                      }}
                    >
                      Archive
                    </Action>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
      {edit && (
        <ResourceEditor
          gym={gym}
          kind={kind}
          value={edit}
          onClose={() => setEdit(null)}
          onSave={() => {
            setEdit(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
export function payload(kind: string, value: Row, gym: OwnerGym) {
  const b: Row = {};
  for (const key of specs[kind].fields) {
    if (value[key] !== undefined && value[key] !== "") b[key] = value[key];
  }
  if (["plans", "catalog"].includes(kind)) b.currency = gym.currency;
  if (kind === "sessions") {
    b.startsAt = utcTime(value.startsAt, gym.timezone || "UTC");
    b.endsAt = utcTime(value.endsAt, gym.timezone || "UTC");
  }
  return b;
}
function ResourceEditor({
  gym,
  kind,
  value,
  onClose,
  onSave,
}: {
  gym: OwnerGym;
  kind: string;
  value: Row;
  onClose: () => void;
  onSave: () => void;
}) {
  const [v, setV] = useState<Row>(() => ({
      ...value,
      ...(kind === "sessions"
        ? {
            startsAt: value.startsAt
              ? localTime(value.startsAt, gym.timezone)
              : "",
            endsAt: value.endsAt ? localTime(value.endsAt, gym.timezone) : "",
          }
        : {}),
    })),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const trainers = useRows(`/gyms/${gym.id}/trainers`),
    sections = useRows(`/gyms/${gym.id}/sections`);
  const set = (k: string, x: unknown) => setV((s) => ({ ...s, [k]: x }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const b = payload(kind, v, gym);
      if (kind === "sessions" && b.endsAt <= b.startsAt)
        throw Error("End must be later than start.");
      if (idOf(value))
        await api.put(`/gyms/${gym.id}/${kind}/${idOf(value)}`, b);
      else await api.post(`/gyms/${gym.id}/${kind}`, b);
      onSave();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`${idOf(value) ? "Edit" : "Create"} ${specs[kind].label.toLowerCase()}`}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          {specs[kind].fields.map((k) => {
            const choices =
              k === "visibility"
                ? ["PRIVATE", "PUBLIC"]
                : k === "durationUnit"
                  ? ["DAY", "MONTH"]
                  : k === "type"
                    ? ["CASH", "BANK_ACCOUNT"]
                    : k === "status"
                      ? kind === "sessions"
                        ? ["DRAFT", "PUBLISHED", "CANCELED"]
                        : kind === "workouts"
                          ? ["DRAFT", "PUBLISHED"]
                          : ["ACTIVE", "INACTIVE"]
                      : null;
            if (k === "active")
              return (
                <Field key={k} label="Active">
                  <input
                    type="checkbox"
                    checked={v.active}
                    onChange={(e) => set(k, e.target.checked)}
                  />
                </Field>
              );
            if (k === "steps")
              return (
                <div key={k}>
                  <h3>Ordered instructions</h3>
                  {v.steps.map((s: Row, i: number) => (
                    <div className="step" key={i}>
                      <Field label={`Step ${i + 1}`}>
                        <textarea
                          required
                          maxLength={4000}
                          value={s.instructions}
                          onChange={(e) =>
                            set(
                              "steps",
                              v.steps.map((x: Row, j: number) =>
                                j === i
                                  ? { ...x, instructions: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        />
                      </Field>
                      <ImageUpload
                        gym={gym}
                        category="WORKOUT"
                        onUploaded={(id) =>
                          set(
                            "steps",
                            v.steps.map((x: Row, j: number) =>
                              j === i ? { ...x, imageAssetId: id } : x,
                            ),
                          )
                        }
                      />
                      {s.imageAssetId && (
                        <p>
                          Image attached{" "}
                          <button
                            type="button"
                            onClick={() =>
                              set(
                                "steps",
                                v.steps.map((x: Row, j: number) =>
                                  j === i
                                    ? { instructions: x.instructions }
                                    : x,
                                ),
                              )
                            }
                          >
                            Remove image
                          </button>
                        </p>
                      )}
                      <div className="actions">
                        <button
                          type="button"
                          disabled={i === 0}
                          onClick={() => {
                            const arr = [...v.steps];
                            [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
                            set("steps", arr);
                          }}
                        >
                          Move up
                        </button>
                        <button
                          type="button"
                          disabled={v.steps.length === 1}
                          onClick={() =>
                            set(
                              "steps",
                              v.steps.filter((_: Row, j: number) => i !== j),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={v.steps.length >= 100}
                    onClick={() =>
                      set("steps", [...v.steps, { instructions: "" }])
                    }
                  >
                    Add step
                  </button>
                </div>
              );
            if (k === "imageAssetIds")
              return (
                <div key={k}>
                  <h3>Images · {v.imageAssetIds.length}/10</h3>
                  {v.imageAssetIds.length < 10 && (
                    <ImageUpload
                      gym={gym}
                      category="CATALOG"
                      onUploaded={(id) => set(k, [...v.imageAssetIds, id])}
                    />
                  )}
                  <p>
                    Images are published before a public product can reference
                    them.
                  </p>
                  {v.imageAssetIds.map((id: string, i: number) => (
                    <button
                      type="button"
                      key={id}
                      onClick={() =>
                        set(
                          k,
                          v.imageAssetIds.filter((x: string) => x !== id),
                        )
                      }
                    >
                      Remove image {i + 1}
                    </button>
                  ))}
                </div>
              );
            if (k === "sectionId" || k === "trainerGymUserIds") {
              const data = k === "sectionId" ? sections : trainers;
              return (
                <Field key={k} label={names[k]}>
                  <ErrorBox error={data.error} retry={data.reload} />
                  <select
                    multiple={k === "trainerGymUserIds"}
                    value={v[k] ?? (k === "sectionId" ? "" : [])}
                    onChange={(e) =>
                      set(
                        k,
                        k === "sectionId"
                          ? e.target.value
                          : Array.from(
                              e.target.selectedOptions,
                              (x) => x.value,
                            ),
                      )
                    }
                  >
                    {k === "sectionId" && <option value="">No section</option>}
                    {data.rows
                      .filter((r) => r.status === "ACTIVE")
                      .map((r) => (
                        <option value={idOf(r)} key={idOf(r)}>
                          {labelOf(r)}
                        </option>
                      ))}
                  </select>
                </Field>
              );
            }
            return (
              <Field
                key={k}
                label={names[k] ?? k[0].toUpperCase() + k.slice(1)}
              >
                {choices ? (
                  <select value={v[k]} onChange={(e) => set(k, e.target.value)}>
                    {choices.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                ) : k === "description" ? (
                  <textarea
                    maxLength={2000}
                    value={v[k] ?? ""}
                    onChange={(e) => set(k, e.target.value)}
                  />
                ) : (
                  <input
                    required={
                      !["bankName", "maskedReference"].includes(k) ||
                      v.type === "BANK_ACCOUNT"
                    }
                    type={
                      ["priceMinor", "durationCount"].includes(k)
                        ? "number"
                        : ["startsAt", "endsAt"].includes(k)
                          ? "datetime-local"
                          : "text"
                    }
                    min={k === "durationCount" ? 1 : 0}
                    step={1}
                    max={k === "durationCount" ? 365 : undefined}
                    value={v[k] ?? ""}
                    onChange={(e) =>
                      set(
                        k,
                        ["priceMinor", "durationCount"].includes(k)
                          ? Number(e.target.value)
                          : e.target.value,
                      )
                    }
                  />
                )}
              </Field>
            );
          })}
        </fieldset>
        <ErrorBox error={error} />
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
    </Modal>
  );
}
export function ImageUpload({
  gym,
  category,
  onUploaded,
}: {
  gym: OwnerGym;
  category: "CATALOG" | "WORKOUT";
  onUploaded: (id: string) => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <Field
        label={
          busy ? "Uploading…" : "Add image (PNG, JPEG, WebP · up to 5 MiB)"
        }
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            setError("");
            try {
              const r = await upload(gym.id, f, category);
              if (category === "CATALOG")
                await api.post(`/gyms/${gym.id}/media/${idOf(r)}/publish`);
              onUploaded(idOf(r));
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
              e.target.value = "";
            }
          }}
        />
      </Field>
      <ErrorBox error={error} />
    </>
  );
}

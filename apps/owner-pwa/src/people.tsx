import { RegisterMember } from "./RegisterMember";
import { useState } from "react";
import { api, useRows } from "./api";
import { dateLabel, idOf, labelOf, type OwnerGym, type Row } from "./domain";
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
export function People({ gym, kind }: { gym: OwnerGym; kind: string }) {
  const [register, setRegister] = useState(false);
  const list = useRows(`/gyms/${gym.id}/${kind}`),
    [invite, setInvite] = useState(false),
    [login, setLogin] = useState(""),
    [pending, setPending] = useState<Row | null>(null),
    [edit, setEdit] = useState<Row | null>(null),
    [search, setSearch] = useState("");
  const rows = list.rows.filter((r) =>
    `${labelOf(r)} ${r.memberNumber ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading
        title={kind[0].toUpperCase() + kind.slice(1)}
        sub="People are at the heart of your gym."
        action={
          <><div className="actions">{kind === "members" && <AddButton onClick={() => setRegister(true)}>Register member</AddButton>}<AddButton
            onClick={() => {
              setPending(null);
              setLogin("");
              setInvite(true);
            }}
          >
            Invite{" "}
            {kind === "members"
              ? "member"
              : kind === "trainers"
                ? "trainer"
                : "cashier"}
          </AddButton></div></>
        }
      />
      <Field label="Search by name or member number">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find someone…"
        />
      </Field>
      <ErrorBox error={list.error} retry={list.reload} />
      {list.loading ? (
        <Empty text="Loading directory…" />
      ) : !rows.length ? (
        <Empty text="No matching people. Register a member or send an invitation to get started." />
      ) : (
        <div className="directory">
          {rows.map((r) => (
            <article className="person" key={idOf(r)}>
              <div className="avatar">
                {labelOf(r).slice(0, 2).toUpperCase()}
              </div>
              <div className="grow">
                <h2>{labelOf(r)}</h2>
                <p>
                  {r.memberNumber ? `#${r.memberNumber}` : kind.slice(0, -1)}{" "}
                  {r.profile?.phone && ` · ${r.profile.phone}`}
                </p>
                {r.membership && (
                  <p>
                    {r.membership.status.replaceAll("_", " ")} · Expiry{" "}
                    {dateLabel(r.membership.endAt, gym.timezone)}
                  </p>
                )}
              </div>
              <Badge>{r.status}</Badge>
              <div className="actions">
                {!r.roles.includes("OWNER") && (
                  <Action
                    onClick={async () => {
                      await api.patch(`/gyms/${gym.id}/${kind}/${idOf(r)}`, {
                        status: r.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                      });
                      list.reload();
                    }}
                  >
                    {r.status === "ACTIVE" ? "Deactivate" : "Activate"}
                  </Action>
                )}
                {kind === "trainers" && (
                  <button onClick={() => setEdit(r)}>Public profile</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {register && <RegisterMember gymId={gym.id} onClose={() => setRegister(false)} onCreated={list.reload}/>}
      {invite && (
        <Modal
          title="Invite to your gym"
          onClose={() => {
            setInvite(false);
            setPending(null);
          }}
        >
          {pending ? (
            <>
              <Badge>Pending acceptance</Badge>
              <p>Expires {dateLabel(pending.expiresAt, gym.timezone)}.</p>
              <p>Share this private invitation with <strong>{login}</strong>.</p>
              <img src={pending.invitationQrCode} alt={kind.slice(0, -1) + " invitation QR code"} width={400} height={400} style={{maxWidth:"100%",height:"auto"}}/>
              <p>Open the {kind.slice(0, -1)} app and scan this QR code or choose its saved image to accept.</p>
              <a className="button" href={pending.invitationQrCode} download={kind.slice(0, -1) + "-invitation.png"}>Save invitation QR</a>
            </>
          ) : (
            <form onSubmit={(e) => e.preventDefault()}>
              <Field label={"Recipient phone number (with country code)"}>
                <input
                  autoFocus
                  type="tel"
                  required
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                />
              </Field>
              <Action
                className="primary"
                disabled={!/^\+[1-9]\d{7,14}$/.test(login.replace(/[\s()-]/g, ""))}
                onClick={async () =>
                  setPending(
                    await api.post(`/gyms/${gym.id}/${kind}`, { login }),
                  )
                }
              >
                Create invitation
              </Action>
            </form>
          )}
        </Modal>
      )}
      {edit && (
        <TrainerEditor
          gym={gym}
          value={edit}
          close={() => setEdit(null)}
          saved={() => {
            setEdit(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
function TrainerEditor({
  gym,
  value,
  close,
  saved,
}: {
  gym: OwnerGym;
  value: Row;
  close: () => void;
  saved: () => void;
}) {
  const [name, setName] = useState(
      value.trainerProfile?.displayName ?? labelOf(value),
    ),
    [bio, setBio] = useState(value.trainerProfile?.bio ?? ""),
    [specialties, setSpecialties] = useState(
      (value.trainerProfile?.specialties ?? []).join(", "),
    ),
    [visible, setVisible] = useState(!!value.trainerVisible);
  return (
    <Modal title="Trainer public profile" onClose={close}>
      <Field label="Display name">
        <input
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Bio">
        <textarea
          value={bio}
          maxLength={2000}
          onChange={(e) => setBio(e.target.value)}
        />
      </Field>
      <Field label="Specialties (comma separated, up to 20)">
        <input
          value={specialties}
          onChange={(e) => setSpecialties(e.target.value)}
        />
      </Field>
      <Field label="Visible in public trainer directory">
        <input
          type="checkbox"
          checked={visible}
          onChange={(e) => setVisible(e.target.checked)}
        />
      </Field>
      <Action
        className="primary"
        disabled={!name.trim()}
        onClick={async () => {
          await api.put(
            `/gyms/${gym.id}/trainers/${idOf(value)}/public-profile`,
            {
              trainerProfile: {
                displayName: name,
                bio,
                specialties: specialties
                  .split(",")
                  .map((s: string) => s.trim())
                  .filter(Boolean),
              },
              trainerVisible: visible,
            },
          );
          saved();
        }}
      >
        Save profile
      </Action>
    </Modal>
  );
}
export function Assignments({ gym }: { gym: OwnerGym }) {
  const [type, setType] = useState("member"),
    [trainer, setTrainer] = useState(""),
    [target, setTarget] = useState("");
  const list = useRows(`/gyms/${gym.id}/assignments?type=${type}`),
    trainers = useRows(`/gyms/${gym.id}/trainers`),
    targets = useRows(
      `/gyms/${gym.id}/${type === "member" ? "members" : "sections"}`,
    );
  return (
    <>
      <Heading
        title="Trainer assignments"
        sub="Connect trainers with members or sections."
      />
      <div className="card">
        <Field label="Assignment type">
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setTarget("");
            }}
          >
            <option value="member">Member</option>
            <option value="section">Section</option>
          </select>
        </Field>
        <Field label="Trainer">
          <select value={trainer} onChange={(e) => setTrainer(e.target.value)}>
            <option value="">Choose trainer</option>
            {trainers.rows
              .filter((r) => r.status === "ACTIVE")
              .map((r) => (
                <option key={idOf(r)} value={idOf(r)}>
                  {labelOf(r)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={type === "member" ? "Member" : "Section"}>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose {type}</option>
            {targets.rows
              .filter((r) => r.status === "ACTIVE")
              .map((r) => (
                <option key={idOf(r)} value={idOf(r)}>
                  {labelOf(r)}
                </option>
              ))}
          </select>
        </Field>
        <ErrorBox
          error={trainers.error || targets.error}
          retry={() => {
            trainers.reload();
            targets.reload();
          }}
        />
        <Action
          className="primary"
          disabled={!trainer || !target}
          onClick={async () => {
            await api.post(`/gyms/${gym.id}/assignments`, {
              trainerGymUserId: trainer,
              [type === "member" ? "memberGymUserId" : "sectionId"]: target,
            });
            list.reload();
          }}
        >
          Assign trainer
        </Action>
      </div>
      <ErrorBox error={list.error} retry={list.reload} />
      {list.rows.map((r) => (
        <div className="card row" key={idOf(r)}>
          <span>
            {labelOf(
              trainers.rows.find((t) => idOf(t) === r.trainerGymUserId) ?? {
                id: r.trainerGymUserId,
              },
            )}{" "}
            ·{" "}
            {labelOf(
              targets.rows.find(
                (t) => idOf(t) === (r.memberGymUserId ?? r.sectionId),
              ) ?? { id: r.memberGymUserId ?? r.sectionId },
            )}
          </span>
          <Action
            onClick={async () => {
              await api.delete(`/gyms/${gym.id}/assignments/${idOf(r)}`, {
                query: { type },
              });
              list.reload();
            }}
          >
            Remove assignment
          </Action>
        </div>
      ))}
    </>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DateTime } from "luxon";
import { api, binary, upload, useRows, errorText } from "./api";
import {
  dateLabel,
  idOf,
  labelOf,
  money,
  utcTime,
  validateImage,
  type OwnerGym,
  type Row,
} from "./domain";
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
export function Payments({ gym }: { gym: OwnerGym }) {
  const list = useRows(`/gyms/${gym.id}/payments`),
    members = useRows(`/gyms/${gym.id}/members`),
    [entry, setEntry] = useState(false),
    [receipt, setReceipt] = useState(""),
    [voiding, setVoiding] = useState<Row | null>(null),
    [reason, setReason] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    if (!list.loading && !list.error) {
      console.log("Payments response:", list.rows);
    }
  }, [list.loading, list.error, list.rows]);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(
    () => () => {
      if (receipt.startsWith("blob:")) URL.revokeObjectURL(receipt);
    },
    [receipt],
  );
  return (
    <>
      <Heading
        title="Payments"
        sub="A clear view of every membership payment."
        action={
          <AddButton onClick={() => setEntry(true)}>Record payment</AddButton>
        }
      />
      <div className="tabs">
        <Link to="/plans">Plans</Link>
        <Link to="/payment-destinations">Payment destinations</Link>
        <Link to="/expiry">Membership expiry</Link>
      </div>
      <PaymentReport gym={gym} />
      <h2>Ledger</h2>
      <p>All recorded payments · newest first</p>
      <ErrorBox error={list.error} retry={list.reload} />
      {list.loading ? (
        <Empty text="Loading ledger…" />
      ) : !list.rows.length ? (
        <Empty text="No payments recorded yet." />
      ) : (
        <div className="directory">
          {[...list.rows]
            .sort((a, b) => String(b.receivedAt).localeCompare(a.receivedAt))
            .map((r) => (
              <article className="person" key={idOf(r)}>
                <div className="grow">
                  <h2>
                    {labelOf(
                      members.rows.find(
                        (m) => idOf(m) === r.memberGymUserId,
                      ) ?? { id: r.memberGymUserId },
                    )}
                  </h2>
                  <p>
                    {r.planSnapshot?.name} · {r.destinationSnapshot?.label}
                  </p>
                  <p>{dateLabel(r.receivedAt, gym.timezone)}</p>
                </div>
                <strong>{money(r.amountMinor, r.currency)}</strong>
                <Badge>{r.status}</Badge>
                <div className="actions">
                  {(r.proofUrl || r.proofAssetId) && (
                    <Action
                      onClick={async () => {
                        if (r.proofUrl) {
                          setReceipt(r.proofUrl);
                          return;
                        }
                        const r2 = await binary(
                          `/gyms/${gym.id}/media/${r.proofAssetId}`,
                        );
                        const blob = await r2.blob();
                        if (alive.current)
                          setReceipt(URL.createObjectURL(blob));
                      }}
                    >
                      View receipt
                    </Action>
                  )}
                  {r.status === "RECORDED" && (
                    <button
                      onClick={() => {
                        setReason("");
                        setVoiding(r);
                      }}
                    >
                      Void
                    </button>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
      {entry && (
        <PaymentEntry
          gym={gym}
          close={() => setEntry(false)}
          saved={() => {
            setEntry(false);
            list.reload();
          }}
        />
      )}
      {receipt && (
        <Modal title="Private payment receipt" onClose={() => setReceipt("")}>
          <img
            className="receipt"
            src={receipt}
            alt="Authenticated payment proof"
          />
        </Modal>
      )}
      {voiding && (
        <Modal title="Void payment" onClose={() => setVoiding(null)}>
          <p>
            This cancels the linked membership term. The server will reject a
            void if later renewals depend on it.
          </p>
          <Field label="Reason (required)">
            <textarea
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Action
            className="danger"
            disabled={reason.trim().length < 3}
            onClick={async () => {
              await api.post(`/gyms/${gym.id}/payments/${idOf(voiding)}/void`, {
                reason,
              });
              setVoiding(null);
              list.reload();
            }}
          >
            Void {money(voiding.amountMinor, voiding.currency)}
          </Action>
        </Modal>
      )}
    </>
  );
}
function PaymentEntry({
  gym,
  close,
  saved,
}: {
  gym: OwnerGym;
  close: () => void;
  saved: () => void;
}) {
  const members = useRows(`/gyms/${gym.id}/members`),
    plans = useRows(`/gyms/${gym.id}/plans`),
    destinations = useRows(`/gyms/${gym.id}/payment-destinations`);
  const [member, setMember] = useState(""),
    [plan, setPlan] = useState(""),
    [destination, setDestination] = useState(""),
    [reference, setReference] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [fileError, setFileError] = useState(""),
    [locked, setLocked] = useState(false);
  const intent = useRef<{ key: string; proofId?: string; body?: Row }>({
    key: crypto.randomUUID(),
  });
  const p = plans.rows.find((r) => idOf(r) === plan),
    d = destinations.rows.find((r) => idOf(r) === destination);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const choose = (f?: File) => {
    if (!f) return;
    try {
      validateImage(f);
      setFileError("");
      setFile(f);
      intent.current.proofId = undefined;
    } catch (e) {
      setFileError(errorText(e));
    }
  };
  return (
    <Modal title="Record a payment" onClose={close}>
      <p>One complete plan per payment. Amounts come from the selected plan.</p>
      <fieldset disabled={locked}>
        {[
          ["Member", member, setMember, members],
          ["Plan", plan, setPlan, plans],
          ["Destination", destination, setDestination, destinations],
        ].map(([label, value, set, list]: any) => (
          <Field key={label} label={label}>
            <select value={value} onChange={(e) => set(e.target.value)}>
              <option value="">Choose {label.toLowerCase()}</option>
              {list.rows
                .filter(
                  (r: Row) => r.active !== false && r.status !== "INACTIVE",
                )
                .map((r: Row) => (
                  <option key={idOf(r)} value={idOf(r)}>
                    {labelOf(r)}
                    {r.priceMinor !== undefined
                      ? ` · ${money(r.priceMinor, r.currency)}`
                      : ""}
                  </option>
                ))}
            </select>
            <ErrorBox error={list.error} retry={list.reload} />
          </Field>
        ))}
        {p && (
          <p className="payment-total">{money(p.priceMinor, p.currency)}</p>
        )}
        <Field label="External reference (optional)">
          <input
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </Field>
        <Field
          label={
            d?.type === "BANK_ACCOUNT"
              ? "Bank proof (required)"
              : "Payment proof (optional)"
          }
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </Field>
        <Field label="Take a proof photo">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            capture="environment"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </Field>
        <p>PNG, JPEG or WebP · maximum 5 MiB</p>
      </fieldset>
      <ErrorBox error={fileError} />
      {preview && (
        <img
          className="receipt"
          src={preview}
          alt="Selected payment proof preview"
        />
      )}
      {locked && (
        <p>
          Payment details are locked for a safe retry. Retrying uses the same
          payment key and uploaded proof. Check the ledger before closing an
          uncertain submission.
        </p>
      )}
      <Action
        className="primary"
        disabled={!member || !p || !d || (d.type === "BANK_ACCOUNT" && !file)}
        onClick={async () => {
          setLocked(true);
          if (file && !intent.current.proofId) {
            const asset = await upload(gym.id, file, "PROOF");
            intent.current.proofId = idOf(asset);
          }
          intent.current.body ??= {
            memberGymUserId: member,
            planId: plan,
            destinationId: destination,
            amountMinor: p!.priceMinor,
            ...(intent.current.proofId
              ? { proofAssetId: intent.current.proofId }
              : {}),
            ...(reference ? { externalReference: reference } : {}),
          };
          const response = await api.post(
            `/gyms/${gym.id}/payments`,
            intent.current.body,
            {
              headers: { "Idempotency-Key": intent.current.key },
            },
          );
          console.log("Payment response:", response);
          saved();
        }}
      >
        {locked ? "Retry this payment" : "Record payment"}
      </Action>
    </Modal>
  );
}
function PaymentReport({ gym }: { gym: OwnerGym }) {
  const zone = gym.timezone || "UTC";
  const [from, setFrom] = useState(
      DateTime.now()
        .setZone(zone)
        .startOf("month")
        .toFormat("yyyy-MM-dd'T'HH:mm"),
    ),
    [to, setTo] = useState(
      DateTime.now()
        .setZone(zone)
        .plus({ days: 1 })
        .startOf("day")
        .toFormat("yyyy-MM-dd'T'HH:mm"),
    ),
    [report, setReport] = useState<Row[] | null>(null),
    [range, setRange] = useState("");
  const destinations = useRows(`/gyms/${gym.id}/payment-destinations`);
  return (
    <section className="card">
      <h2>Payment totals by destination</h2>
      <p>Gym timezone: {zone}. Start inclusive, end exclusive.</p>
      <div className="form-grid">
        <Field label="From">
          <input
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To">
          <input
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      </div>
      <Action
        onClick={async () => {
          setReport(null);
          const a = utcTime(from, zone),
            b = utcTime(to, zone);
          if (a >= b) throw Error("Choose an end after the start.");
          const data = await api.get<Row[]>(
            `/gyms/${gym.id}/reports/payments`,
            { query: { from: a, to: b } },
          );
          setReport(data);
          setRange(`${from.replace("T", " ")} to ${to.replace("T", " ")}`);
        }}
      >
        Load report
      </Action>
      {report && (
        <>
          <p>
            {range} · {zone}
          </p>
          {!report.length ? (
            <p>No payments in this range.</p>
          ) : (
            report.map((r) => (
              <div className="report-row" key={r._id.destinationId}>
                <strong>
                  {labelOf(
                    destinations.rows.find(
                      (d) => idOf(d) === r._id.destinationId,
                    ) ?? { id: r._id.destinationId },
                  )}
                </strong>
                <span>Gross {money(r.grossMinor, r._id.currency)}</span>
                <span>Voided {money(r.voidedMinor, r._id.currency)}</span>
                <strong>Net {money(r.netMinor, r._id.currency)}</strong>
              </div>
            ))
          )}
        </>
      )}
    </section>
  );
}
export function Expiry({ gym }: { gym: OwnerGym }) {
  const list = useRows(`/gyms/${gym.id}/reports/expiry`),
    [filter, setFilter] = useState("ALL");
  return (
    <>
      <Heading
        title="Membership expiry"
        sub="Current membership state for every member, calculated by the server."
      />
      <Field label="Show membership state">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          {["ALL", "EXPIRING_SOON", "ACTIVE", "EXPIRED", "NO_MEMBERSHIP"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      </Field>
      <ErrorBox error={list.error} retry={list.reload} />
      {list.loading ? (
        <Empty text="Loading expiry report…" />
      ) : (
        list.rows
          .filter((r) => filter === "ALL" || r.status === filter)
          .map((r) => (
            <div className="card row" key={r.memberGymUserId}>
              <strong>Member #{r.memberNumber}</strong>
              <Badge>{r.status.replaceAll("_", " ")}</Badge>
              <span>{dateLabel(r.endAt, gym.timezone)}</span>
            </div>
          ))
      )}
    </>
  );
}

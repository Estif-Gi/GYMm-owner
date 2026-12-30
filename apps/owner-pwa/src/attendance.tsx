import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff } from "lucide-react";
import { api, errorText, useRows } from "./api";
import { dateLabel, idOf, labelOf, type OwnerGym, type Row } from "./domain";
import { Action, Badge, Empty, ErrorBox, Field, Heading } from "./ui";
export function Attendance({ gym }: { gym: OwnerGym }) {
  const [type, setType] = useState("MEMBER"),
    [subject, setSubject] = useState(""),
    [token, setToken] = useState(""),
    [result, setResult] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [camera, setCamera] = useState(false),
    [historyType, setHistoryType] = useState("TRAINER"),
    [historyPerson, setHistoryPerson] = useState(""),
    [historyDate, setHistoryDate] = useState("");
  const video = useRef<HTMLVideoElement>(null),
    controls = useRef<IScannerControls | null>(null),
    lock = useRef(false),
    alive = useRef(true),
    generation = useRef(0);
  const members = useRows(`/gyms/${gym.id}/members`),
    trainers = useRows(`/gyms/${gym.id}/trainers`),
    history = useRows(`/gyms/${gym.id}/reports/attendance`);
  const list = type === "MEMBER" ? members : trainers;
  const people = [...members.rows, ...trainers.rows];
  const personMap = new Map(people.map(person => [idOf(person), person]));
  const historyPeople = historyType === "TRAINER" ? trainers.rows
    : historyType === "MEMBER" ? members.rows : [...personMap.values()];
  const records = history.rows
    .filter(record => (historyType === "ALL" || record.subjectType === historyType)
      && (!historyPerson || record.subjectGymUserId === historyPerson)
      && (!historyDate || record.localDate === historyDate))
    .sort((a, b) => String(b.checkedInAt).localeCompare(String(a.checkedInAt)));
  function stop() {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    const stream = video.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (video.current) video.current.srcObject = null;
    setCamera(false);
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
      controls.current?.stop();
      (video.current?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((t) => t.stop());
    };
  }, []);
  async function check(body: Row) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setResult(null);
    stop();
    try {
      if (!navigator.onLine)
        throw Error("No network. Reconnect before checking in.");
      const r = await api.post<Row>(`/gyms/${gym.id}/attendance`, body);
      if (alive.current) {
        setResult(r);
        setToken("");
        history.reload();
      }
    } catch (e) {
      if (alive.current) setError(errorText(e));
    } finally {
      setTimeout(() => {
        lock.current = false;
      }, 1500);
    }
  }
  async function start() {
    setError("");
    setResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access needs HTTPS or localhost. Use manual check-in below.",
      );
      return;
    }
    setCamera(true);
    const g = ++generation.current;
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (!alive.current || g !== generation.current) return;
      const reader = new BrowserQRCodeReader();
      const c = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        video.current!,
        (r) => {
          if (r && alive.current && g === generation.current)
            void check({ qrToken: r.getText() });
        },
      );
      if (!alive.current || g !== generation.current) c.stop();
      else controls.current = c;
    } catch (e) {
      stop();
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser settings, or use manual check-in."
          : errorText(e),
      );
    }
  }
  return (
    <>
      <Heading
        title="Check-in"
        sub="A warm welcome starts here. Scan a member or trainer QR, or check in manually."
      />
      <div className="two-column">
        <section className="card">
          <h2>Scan attendance QR</h2>
          <div className="scanner">
            <video
              ref={video}
              muted
              playsInline
              aria-label="QR camera preview"
            />
            {!camera && (
              <div className="scanner-placeholder">
                <Camera size={42} />
                <p>Your camera is off</p>
                <small>QR codes expire after two minutes.</small>
              </div>
            )}
          </div>
          <div className="actions">
            {camera ? (
              <button onClick={stop}>
                <CameraOff size={18} />
                Stop camera
              </button>
            ) : (
              <button className="primary" onClick={start}>
                <Camera size={18} />
                Start camera
              </button>
            )}
          </div>
          <Field label="Paste a QR token instead">
            <textarea
              autoComplete="off"
              value={token}
              maxLength={2000}
              onChange={(e) => setToken(e.target.value)}
            />
          </Field>
          <Action
            disabled={!token.trim()}
            onClick={() => check({ qrToken: token.trim() })}
          >
            Check in with token
          </Action>
        </section>
        <section className="card">
          <h2>Manual check-in</h2>
          <Field label="Person type">
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setSubject("");
              }}
            >
              <option>MEMBER</option>
              <option>TRAINER</option>
            </select>
          </Field>
          <ErrorBox error={list.error} retry={list.reload} />
          <Field label="Person">
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              <option value="">Choose a person</option>
              {list.rows.map((r) => (
                <option key={idOf(r)} value={idOf(r)}>
                  {labelOf(r)} {r.memberNumber ? `#${r.memberNumber}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Action
            className="primary"
            disabled={!subject}
            onClick={() =>
              check({ subjectGymUserId: subject, subjectType: type })
            }
          >
            Confirm check-in
          </Action>
          <p>
            The server checks gym access and membership, and prevents duplicate
            check-ins for the gym-local day.
          </p>
        </section>
      </div>
      <ErrorBox error={error} />
      {result && (
        <section className="success" role="status">
          <h2>Checked in</h2>
          <p>
            {result.subjectType} · {dateLabel(result.checkedInAt, gym.timezone)}
          </p>
          <p>
            {result.localDate} · {result.method} · Record {idOf(result)}
          </p>
        </section>
      )}
      <section className="card attendance-history" aria-label="Attendance history">
        <div className="row">
          <div>
            <h2>Attendance history</h2>
            <p>Trainer and member check-ins · {gym.timezone || "UTC"}</p>
          </div>
          <button onClick={() => { history.reload(); members.reload(); trainers.reload(); }}>Refresh attendance</button>
        </div>
        <div className="attendance-history-filters">
          <Field label="Attendance type">
            <select value={historyType} onChange={e => { setHistoryType(e.target.value); setHistoryPerson(""); }}>
              <option value="TRAINER">Trainers</option>
              <option value="MEMBER">Members</option>
              <option value="ALL">Everyone</option>
            </select>
          </Field>
          <Field label="Attendance person">
            <select value={historyPerson} onChange={e => setHistoryPerson(e.target.value)}>
              <option value="">All {historyType === "TRAINER" ? "trainers" : historyType === "MEMBER" ? "members" : "people"}</option>
              {historyPeople.map(person => <option key={idOf(person)} value={idOf(person)}>{labelOf(person)}</option>)}
            </select>
          </Field>
          <Field label="Check-in date">
            <input type="date" value={historyDate} onChange={e => setHistoryDate(e.target.value)} />
          </Field>
          <button onClick={() => { setHistoryPerson(""); setHistoryDate(""); }}>Clear filters</button>
        </div>
        <ErrorBox error={history.error} retry={history.reload} />
        <ErrorBox error={(historyType !== "MEMBER" ? trainers.error : "") || (historyType !== "TRAINER" ? members.error : "")}
          retry={() => { members.reload(); trainers.reload(); }} />
        {history.loading ? <Empty text="Loading attendance…" /> : !history.error && <>
          <p role="status">{records.length} check-in{records.length === 1 ? "" : "s"}{historyDate ? ` on ${historyDate}` : " across all dates"}</p>
          {!records.length ? <Empty text={`No ${historyType === "TRAINER" ? "trainer " : historyType === "MEMBER" ? "member " : ""}check-ins match these filters.`} />
            : records.map(record => {
              const person = personMap.get(String(record.subjectGymUserId));
              return <article key={idOf(record)} className="activity attendance-history-record">
                <div>
                  <strong>{person ? labelOf(person) : `${record.subjectType === "TRAINER" ? "Trainer" : "Member"} (name unavailable)`}</strong>
                  <p>{record.method === "QR" ? "QR check-in" : "Manual check-in"}</p>
                </div>
                <Badge>{record.subjectType}</Badge>
                <time dateTime={record.checkedInAt}>{dateLabel(record.checkedInAt, gym.timezone)}</time>
              </article>;
            })}
        </>}
      </section>
    </>
  );
}

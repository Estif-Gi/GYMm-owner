import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff } from "lucide-react";
import { api, errorText, useRows } from "./api";
import { dateLabel, idOf, labelOf, type OwnerGym, type Row } from "./domain";
import { Action, Badge, ErrorBox, Field, Heading } from "./ui";
export function Attendance({ gym }: { gym: OwnerGym }) {
  const [type, setType] = useState("MEMBER"),
    [subject, setSubject] = useState(""),
    [token, setToken] = useState(""),
    [result, setResult] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null),
    controls = useRef<IScannerControls | null>(null),
    lock = useRef(false),
    alive = useRef(true),
    generation = useRef(0);
  const list = useRows(
      `/gyms/${gym.id}/${type === "MEMBER" ? "members" : "trainers"}`,
    ),
    history = useRows(`/gyms/${gym.id}/reports/attendance`);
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
      <h2>Attendance history</h2>
      <p>
        All gym attendance{subject ? " · filtered to the selected person" : ""}
      </p>
      <ErrorBox error={history.error} retry={history.reload} />
      {[...history.rows]
        .filter((r) => !subject || r.subjectGymUserId === subject)
        .sort((a, b) => String(b.checkedInAt).localeCompare(a.checkedInAt))
        .map((r) => (
          <article key={idOf(r)} className="card row">
            <span>
              {labelOf(
                list.rows.find((p) => idOf(p) === r.subjectGymUserId) ?? {
                  id: r.subjectGymUserId,
                },
              )}
            </span>
            <Badge>{r.subjectType}</Badge>
            <span>{dateLabel(r.checkedInAt, gym.timezone)}</span>
          </article>
        ))}
    </>
  );
}

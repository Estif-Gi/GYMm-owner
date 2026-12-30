import { Analytics } from "./Analytics";
import { InstallReminder } from "./InstallReminder";
import React, { useEffect, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useStore } from "zustand";
import { MotionConfig, motion } from "framer-motion";
import {
  Dumbbell,
  House,
  Users,
  Wallet,
  ScanLine,
  Grid2X2,
  Bell,
  LogOut,
  CalendarDays,
  Palette,
  Settings as SettingsIcon,
  Shirt,
  BookOpen,
  UserRound,
  Send,
  Layers,
  Link2,
  Clock,
  RefreshCw,
} from "lucide-react";
import { DateTime } from "luxon";
import { api, auth, allRows, useRows, errorText } from "./api";
import {
  ownerCanAccess,
  defaultTheme,
  themeVars,
  dateLabel,
  labelOf,
  idOf,
  type OwnerGym,
  type Row,
} from "./domain";
import { Action, Badge, Empty, ErrorBox, Field, Heading } from "./ui";
import { ResourcePage, specs } from "./resources";
import { SessionsCalendar } from "./SessionsCalendar";
import { useRealtimeSync } from "./realtime";
import { People, Assignments } from "./people";
import { Payments, Expiry } from "./payments";
import { Attendance } from "./attendance";
import { Branding, Settings, Inbox, Announcements } from "./settings";
import "./style.css";
const more = [
  ["trainers", "Trainers", UserRound],
  ["cashiers", "Cashiers", Wallet],
  ["sessions", "Sessions", CalendarDays],
  ["sections", "Sections", Layers],
  ["assignments", "Assignments", Link2],
  ["inbox", "Inbox", Bell],
  ["announcements", "Announcements", Send],
  ["catalog", "Merchandise", Shirt],
  ["workouts", "Workout guides", BookOpen],
  ["branding", "Branding", Palette],
  ["settings", "Settings", SettingsIcon],
  ["expiry", "Expiry report", Clock],
] as const;
const nav = [
  ["/", "Home", House],
  ["/members", "Members", Users],
  ["/payments", "Payments", Wallet],
  ["/check-in", "Check-in", ScanLine],
  ["/more", "More", Grid2X2],
] as const;
function App() {
  const session = useStore(auth),
    [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    void auth.getState().restoreSession();
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      {!online && (
        <div className="offline" role="status">
          You’re offline. Reconnect to view gym data and make changes.
        </div>
      )}
      {session.status === "idle" || session.status === "restoring" ? (
        <div className="loading-screen">
          <Dumbbell />
          <p>Restoring your session…</p>
        </div>
      ) : session.status === "authenticated" ? (
        <GymGate key={session.user!.id} userId={session.user!.id} />
      ) : (
        <Login />
      )}
    </MotionConfig>
  );
}
function Login() {
  const [login, setLogin] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="login-page">
      <section className="login-story">
        <div className="brand">
          <Dumbbell /> Gym Owner
        </div>
        <div>
          <p className="eyebrow">LESS ADMIN. MORE MOMENTUM.</p>
          <h1>
            Your gym.
            <br />
            Your people.
            <br />
            All together.
          </h1>
          <p>Stay close to your members and on top of the everyday.</p>
        </div>
        <span>Built for the rhythm of your gym.</span>
      </section>
      <main className="login-form">
        <div className="mobile-brand brand">
          <Dumbbell /> Gym Owner
        </div>
        <h1>Welcome back</h1>
        <p>Sign in to take care of your gym.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              await auth.getState().login(login, password);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Phone number (with country code)">
            <input
              required
              type="tel"
              autoComplete="username"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              required
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <ErrorBox error={error} />
          <button className="primary full" disabled={busy}>
            {busy ? "Please wait…" : "Sign in"}
          </button>
        </form>
        <p className="fine-print">
          Have a QR invitation? Scan it in the{" "}
          <a href="https://gym-member-frontend.vercel.app/invitation">member app</a>,{" "}
          <a href="https://gym-cashier.vercel.app/invitation">cashier app</a> or trainer app.
        </p>
        <p className="fine-print">
          Owner access is managed by your platform administrator.
        </p>
      </main>
    </div>
  );
}
function GymGate({ userId }: { userId: string }) {
  useRealtimeSync(userId);
  const [gyms, setGyms] = useState<OwnerGym[]>([]),
    [selected, setSelected] = useState(""),
    [gym, setGym] = useState<OwnerGym | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    setGym(null);
    setGyms([]);
    (async () => {
      const links = (await allRows("/me/gyms", c.signal)).filter(
        (r) => r.status === "ACTIVE" && r.roles.includes("OWNER"),
      );
      if (links.some((r) => !r.gymId))
        throw Error(
          "The API must include gymId in /me/gyms. Restart the backend after applying the serializer update.",
        );
      const values = await Promise.all(
        links.map((r) =>
          api.get<{ gym: OwnerGym; access: Row }>(
            `/me/gyms/${r.gymId}/bootstrap`,
            { signal: c.signal, cache: "no-store" },
          ),
        ),
      );
      if (!c.signal.aborted) {
        const active = values
          .filter(
            (v) =>
              v.access.status === "ACTIVE" && v.access.roles.includes("OWNER"),
          )
          .map((v) => v.gym);
        setGyms(active);
        setSelected(active[0]?.id ?? "");
      }
    })()
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [userId, retry]);
  useEffect(() => {
    if (!selected) return;
    const c = new AbortController();
    setGym(null);
    setError("");
    api
      .get<{ gym: OwnerGym; access: Row }>(`/me/gyms/${selected}/bootstrap`, {
        signal: c.signal,
        cache: "no-store",
      })
      .then((r) => {
        if (r.access.status !== "ACTIVE" || !r.access.roles.includes("OWNER"))
          throw Error("Active owner access is required.");
        if (!c.signal.aborted) setGym(r.gym);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [selected, retry]);
  if (loading) return <div className="loading-screen">Loading your gyms…</div>;
  if (error)
    return (
      <div className="setup">
        <h1>Couldn’t open your gym</h1>
        <ErrorBox error={error} retry={() => setRetry((v) => v + 1)} />
        <Action onClick={() => auth.getState().logout()}>Sign out</Action>
      </div>
    );
  if (!gyms.length)
    return (
      <div className="setup">
        <Dumbbell size={40} />
        <h1>Your gym is almost ready</h1>
        <p>
          This account has no active OWNER affiliation. Ask your platform
          administrator to assign you to a gym.
        </p>
        <Action onClick={() => auth.getState().logout()}>Sign out</Action>
      </div>
    );
  return (
    <div
      style={themeVars(gym?.theme ?? defaultTheme) as CSSProperties}
      className="app"
    >
      <aside className="sidebar">
        <Link className="brand" to="/">
          <Dumbbell /> Gym Owner
        </Link>
        <p className="eyebrow">WORKSPACE</p>
        <nav>
          {nav.filter(([url]) => ownerCanAccess(gym, url)).map(([url, label, Icon]) => (
            <NavLink key={url} to={url} end>
              <Icon size={20} />
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="eyebrow">MANAGE</p>
        <nav className="secondary-nav">
          {more.filter(([url]) => ownerCanAccess(gym, url)).slice(0, 6).map(([url, label, Icon]) => (
            <NavLink key={url} to={`/${url}`}>
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span>Owner workspace</span>
          <Action onClick={() => auth.getState().logout()}>
            <LogOut size={16} />
            Sign out
          </Action>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <span className="eyebrow">ACTIVE GYM</span>
            <select
              aria-label="Select gym"
              value={selected}
              onChange={(e) => {
                setGym(null);
                setSelected(e.target.value);
              }}
            >
              {gyms.map((g) => (
                <option value={g.id} key={g.id}>
                  {g.id === gym?.id ? gym.name : g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="actions">
            <Link className="icon-link" to="/inbox" aria-label="Open inbox">
              <Bell size={21} />
            </Link>
            <span className="owner-label">
              {auth.getState().user?.displayName}
            </span>
            <Action onClick={() => auth.getState().logout()}>
              <LogOut size={16} />
              <span className="sr-only">Sign out</span>
            </Action>
          </div>
        </header>
        {gym ? (
          <Workspace
            key={`${userId}:${gym.id}`}
            gym={gym}
            saved={(g) =>
              setGym((current) => (current?.id === g.id ? g : current))
            }
          />
        ) : (
          <Empty text="Opening selected gym…" />
        )}
        <nav className="bottom-nav" aria-label="Main navigation">
          {nav.filter(([url]) => ownerCanAccess(gym, url)).map(([url, label, Icon]) => (
            <NavLink key={url} to={url} end>
              <Icon size={22} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
function Workspace({
  gym,
  saved,
}: {
  gym: OwnerGym;
  saved: (g: OwnerGym) => void;
}) {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus();
  }, [location.pathname]);
  if (!ownerCanAccess(gym, location.pathname)) return <main><Heading title="Access disabled" sub="The administrator has disabled this area for gym owners."/><Link to="/">Return home</Link></main>;
  return (
    <motion.main
      key={location.pathname}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
    >
      <Routes>
        <Route path="/" element={<Home gym={gym} />} />
        {["members", "trainers", "cashiers"].map((kind) => (
          <Route
            key={kind}
            path={`/${kind}`}
            element={<People gym={gym} kind={kind} />}
          />
        ))}
        <Route path="/sessions" element={<SessionsCalendar gym={gym} />} />
        {Object.keys(specs)
          .filter((kind) => kind !== "sessions")
          .map((kind) => (
          <Route
            key={kind}
            path={`/${kind}`}
            element={<ResourcePage gym={gym} kind={kind} />}
          />
        ))}
        <Route path="/payments" element={<Payments gym={gym} />} />
        <Route path="/expiry" element={<Expiry gym={gym} />} />
        <Route path="/check-in" element={<Attendance gym={gym} />} />
        <Route path="/assignments" element={<Assignments gym={gym} />} />
        <Route
          path="/branding"
          element={<Branding gym={gym} saved={saved} />}
        />
        <Route
          path="/settings"
          element={<Settings gym={gym} saved={saved} />}
        />
        <Route path="/inbox" element={<Inbox gym={gym} />} />
        <Route path="/announcements" element={<Announcements gym={gym} />} />
        <Route
          path="/more"
          element={
            <>
              <Heading
                title="More for your gym"
                sub="Everything you need, all in one place."
              />
              <div className="more-grid">
                {more.filter(([url]) => ownerCanAccess(gym, url)).map(([url, label, Icon]) => (
                  <Link className="card more-link" key={url} to={`/${url}`}>
                    <Icon />
                    <strong>{label}</strong>
                  </Link>
                ))}
              </div>
            </>
          }
        />
        <Route
          path="*"
          element={
            <>
              <Heading title="Page not found" />
              <Link to="/">Return home</Link>
            </>
          }
        />
      </Routes>
    </motion.main>
  );
}
function Home({ gym }: { gym: OwnerGym }) {
  const [analyticsVersion, setAnalyticsVersion] = useState(0);
  const members = useRows(`/gyms/${gym.id}/members`),
    sessions = useRows(`/gyms/${gym.id}/sessions`),
    expiry = useRows(`/gyms/${gym.id}/reports/expiry`),
    attendance = useRows(`/gyms/${gym.id}/reports/attendance`);
  const today = DateTime.now()
      .setZone(gym.timezone || "UTC")
      .toISODate(),
    upcoming = expiry.rows.filter((r) => r.status === "EXPIRING_SOON"),
    agenda = sessions.rows
      .filter(
        (r) =>
          DateTime.fromISO(r.startsAt)
            .setZone(gym.timezone || "UTC")
            .toISODate() === today,
      )
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <div className="owner-dashboard">
      <Heading
        title="Dashboard"
        eyebrow={null}
        sub={`${DateTime.now()
          .setZone(gym.timezone || "UTC")
          .toFormat("ccc, dd LLL yyyy")} · ${(gym.timezone || "UTC").split("/").pop()?.replaceAll("_", " ")} time`}
        action={
          <button className="secondary"
            onClick={() => {
              setAnalyticsVersion(v => v + 1);
              members.reload();
              sessions.reload();
              expiry.reload();
              attendance.reload();
            }}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        }
      />
      <ErrorBox
        error={
          members.error || sessions.error || expiry.error || attendance.error
        }
        retry={() => {
          members.reload();
          sessions.reload();
          expiry.reload();
          attendance.reload();
        }}
      />
      <div className="stats overview-stats" aria-label="Gym overview">
        {[
          [
            "Members",
            members.loading || members.error ? "—" : members.rows.length,
            "Full gym directory",
            Users,
          ],
          [
            "Expiring soon",
            expiry.loading || expiry.error ? "—" : upcoming.length,
            `Within ${gym.reminderLeadDays ?? "configured"} lead days`,
            Clock,
          ],
          [
            "Check-ins today",
            attendance.loading || attendance.error
              ? "—"
              : attendance.rows.filter((r) => r.localDate === today).length,
            `Gym-local date · ${today}`,
            ScanLine,
          ],
        ].map(([label, count, sub, Icon]: any) => (
          <section className="stat" key={label}>
            <div className="row">
              <span>{label}</span>
              <Icon size={20} />
            </div>
            <strong>{count}</strong>
            <p>{sub}</p>
          </section>
        ))}
      </div>
      {gym.ownerPermissions?.reports !== false && <Analytics gym={gym} refreshKey={analyticsVersion} />}
      <div className="two-column dashboard-operations">
        <section className="card">
          <div className="row">
            <h2>Today’s sessions</h2>
            <Link to="/sessions">View agenda</Link>
          </div>
          {sessions.loading ? (
            <Empty text="Loading sessions…" />
          ) : !agenda.length ? (
            <Empty text="No sessions scheduled for today." />
          ) : (
            agenda.map((r) => (
              <div className="activity" key={idOf(r)}>
                <div>
                  <strong>{r.title}</strong>
                  <p>
                    {DateTime.fromISO(r.startsAt)
                      .setZone(gym.timezone)
                      .toFormat("HH:mm")}{" "}
                    –{" "}
                    {DateTime.fromISO(r.endsAt)
                      .setZone(gym.timezone)
                      .toFormat("HH:mm")}
                  </p>
                </div>
                <Badge>{r.status}</Badge>
              </div>
            ))
          )}
        </section>
        <section className="card">
          <div className="row">
            <h2>Coming up for renewal</h2>
            <Link to="/expiry">View report</Link>
          </div>
          {expiry.loading ? (
            <Empty text="Loading renewals…" />
          ) : !upcoming.length ? (
            <Empty text="No memberships expiring within the reminder window." />
          ) : (
            upcoming.slice(0, 5).map((r) => (
              <div className="activity" key={r.memberGymUserId}>
                <strong>#{r.memberNumber}</strong>
                <span>{dateLabel(r.endAt, gym.timezone)}</span>
              </div>
            ))
          )}
          {upcoming.length > 5 && (
            <p>Showing 5 of {upcoming.length} upcoming expiries.</p>
          )}
        </section>
      </div>
      <section className="card">
        <div className="row">
          <h2>Recent attendance</h2>
          <Link to="/check-in">Open check-in</Link>
        </div>
        <p>Latest five records across all dates</p>
        {[...attendance.rows]
          .sort((a, b) => String(b.checkedInAt).localeCompare(a.checkedInAt))
          .slice(0, 5)
          .map((r) => (
            <div className="activity" key={idOf(r)}>
              <span>
                {labelOf(
                  members.rows.find((m) => idOf(m) === r.subjectGymUserId) ?? {
                    id: r.subjectGymUserId,
                  },
                )}
              </span>
              <Badge>{r.subjectType}</Badge>
              <span>{dateLabel(r.checkedInAt, gym.timezone)}</span>
            </div>
          ))}
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
    <InstallReminder appName="Gym Owner" />
  </BrowserRouter>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
  });

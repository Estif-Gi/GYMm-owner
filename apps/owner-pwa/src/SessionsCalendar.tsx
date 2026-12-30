import { useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import luxonPlugin from "@fullcalendar/luxon3";
import type { DatesSetArg, EventClickArg, EventContentArg } from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import { DateTime } from "luxon";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { api, errorText, useRows } from "./api";
import { dateLabel, idOf, labelOf, type OwnerGym, type Row } from "./domain";
import { ResourceEditor, specs } from "./resources";
import { Badge, Empty, ErrorBox, Modal } from "./ui";

type CalendarView = "dayGridMonth" | "timeGridWeek" | "timeGridDay" | "listWeek";

const VIEW_OPTIONS: { id: CalendarView; label: string }[] = [
  { id: "dayGridMonth", label: "Month" },
  { id: "timeGridWeek", label: "Week" },
  { id: "timeGridDay", label: "Day" },
  { id: "listWeek", label: "Agenda" },
];

function statusStyle(status?: string) {
  if (status === "PUBLISHED") {
    return {
      className: "fc-session-published",
      label: "Published",
      dotClass: "bg-emerald-500",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (status === "CANCELED") {
    return {
      className: "fc-session-canceled",
      label: "Canceled",
      dotClass: "bg-rose-500",
      badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    };
  }
  return {
    className: "fc-session-draft",
    label: "Draft",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  };
}

function sessionUpdateBody(session: Row, statusOverride?: string) {
  const body: Row = {
    title: session.title,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    status: statusOverride ?? session.status ?? "DRAFT",
  };
  if (session.description) body.description = session.description;
  if (session.sectionId) body.sectionId = session.sectionId;
  if (Array.isArray(session.trainerGymUserIds) && session.trainerGymUserIds.length) {
    body.trainerGymUserIds = session.trainerGymUserIds;
  }
  return body;
}

export function SessionsCalendar({ gym }: { gym: OwnerGym }) {
  const zone = gym.timezone || "Africa/Addis_Ababa";
  const calendarRef = useRef<FullCalendar>(null);

  const sessions = useRows(`/gyms/${gym.id}/sessions`);
  const sections = useRows(`/gyms/${gym.id}/sections`);
  const trainers = useRows(`/gyms/${gym.id}/trainers`);

  const [view, setView] = useState<CalendarView>(() =>
    typeof window !== "undefined" && window.innerWidth < 768
      ? "listWeek"
      : "timeGridWeek",
  );
  const [dateTitle, setDateTitle] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);

  const sectionMap = useMemo(
    () => new Map(sections.rows.map((s) => [idOf(s), s.name as string])),
    [sections.rows],
  );
  const trainerMap = useMemo(
    () => new Map(trainers.rows.map((t) => [idOf(t), labelOf(t)])),
    [trainers.rows],
  );

  const events = useMemo(
    () =>
      sessions.rows.map((s) => {
        const meta = statusStyle(s.status);
        const sectionName = s.sectionId ? sectionMap.get(s.sectionId) : undefined;
        const trainerNames = Array.isArray(s.trainerGymUserIds)
          ? s.trainerGymUserIds
              .map((tid: string) => trainerMap.get(String(tid)))
              .filter(Boolean)
          : [];
        return {
          id: idOf(s),
          title: s.title,
          start: s.startsAt,
          end: s.endsAt,
          classNames: ["fc-gym-event", meta.className],
          extendedProps: {
            session: s,
            sectionName,
            trainerNames,
            statusMeta: meta,
          },
        };
      }),
    [sessions.rows, sectionMap, trainerMap],
  );

  function changeView(nextView: CalendarView) {
    setView(nextView);
    calendarRef.current?.getApi().changeView(nextView);
  }

  function handleDatesSet(arg: DatesSetArg) {
    setDateTitle(arg.view.title);
    if (arg.view.type !== view) {
      setView(arg.view.type as CalendarView);
    }
  }

  function handleEventClick(arg: EventClickArg) {
    const s = arg.event.extendedProps.session as Row | undefined;
    if (s) {
      setActionError("");
      setConfirmCancel(false);
      setSelected(s);
    }
  }

  function handleDateClick(arg: DateClickArg) {
    const clicked = DateTime.fromJSDate(arg.date, { zone });
    const startDt = arg.allDay
      ? clicked.set({ hour: 9, minute: 0, second: 0, millisecond: 0 })
      : clicked;
    const endDt = startDt.plus({ hours: 1 });
    setEditing({
      ...specs.sessions.defaults,
      startsAt: startDt.toUTC().toISO(),
      endsAt: endDt.toUTC().toISO(),
    });
  }

  async function updateStatus(session: Row, nextStatus: "PUBLISHED" | "DRAFT" | "CANCELED") {
    setActionBusy(true);
    setActionError("");
    try {
      const updated = await api.put<Row>(
        `/gyms/${gym.id}/sessions/${idOf(session)}`,
        sessionUpdateBody(session, nextStatus),
      );
      setSelected(updated);
      setConfirmCancel(false);
      sessions.reload();
    } catch (e) {
      setActionError(errorText(e));
    } finally {
      setActionBusy(false);
    }
  }

  function renderEventContent(arg: EventContentArg) {
    const meta = arg.event.extendedProps.statusMeta as ReturnType<typeof statusStyle>;
    const sectionName = arg.event.extendedProps.sectionName as string | undefined;
    return (
      <div className="flex min-w-0 flex-col gap-0.5 overflow-hidden px-1 py-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`} />
          <span className="truncate text-xs font-semibold leading-tight">
            {arg.event.title}
          </span>
        </div>
        {(arg.timeText || sectionName) && (
          <div className="flex items-center gap-1.5 truncate text-[11px] opacity-80">
            {arg.timeText && <span>{arg.timeText}</span>}
            {arg.timeText && sectionName && <span>·</span>}
            {sectionName && <span className="truncate">{sectionName}</span>}
          </div>
        )}
      </div>
    );
  }

  const selectedSection = selected?.sectionId
    ? sectionMap.get(selected.sectionId)
    : undefined;
  const selectedTrainers = Array.isArray(selected?.trainerGymUserIds)
    ? selected.trainerGymUserIds
        .map((tid: string) => trainerMap.get(String(tid)))
        .filter(Boolean)
    : [];
  const selectedMeta = statusStyle(selected?.status);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">YOUR GYM, IN GOOD HANDS</p>
          <h1>Sessions</h1>
          <p className="mb-0 text-sm text-slate-600">
            Manage and view your gym&apos;s scheduled classes ({zone}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ ...specs.sessions.defaults })}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border-0 bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700"
        >
          <Plus size={18} />
          Create session
        </button>
      </header>

      <ErrorBox error={sessions.error} retry={sessions.reload} />

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
        {/* Calendar Toolbar */}
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => calendarRef.current?.getApi().today()}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Today
            </button>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white">
              <button
                type="button"
                aria-label="Previous"
                onClick={() => calendarRef.current?.getApi().prev()}
                className="min-h-10 rounded-none rounded-l-lg border-0 border-r border-slate-200 bg-transparent px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Next"
                onClick={() => calendarRef.current?.getApi().next()}
                className="min-h-10 rounded-none rounded-r-lg border-0 bg-transparent px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <h2 className="m-0 ml-1 text-base font-bold text-slate-900 sm:text-lg">
              {dateTitle || "Schedule"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Calendar view"
              className="grid w-full grid-cols-4 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto"
            >
              {VIEW_OPTIONS.map((opt) => {
                const active = view === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => changeView(opt.id)}
                    className={`min-h-9 rounded-lg border-0 px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? "bg-orange-600 text-white shadow-xs"
                        : "bg-transparent text-slate-700 hover:bg-white/70"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status legend */}
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Published
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Draft
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Canceled
          </span>
        </div>

        {sessions.loading && !sessions.rows.length ? (
          <Empty text="Loading sessions…" />
        ) : (
          <>
            {!sessions.loading && sessions.rows.length === 0 && (
              <div className="mb-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                No sessions scheduled yet. Click <strong>Create session</strong> or tap a date on the calendar to add your first class.
              </div>
            )}
            <div className="gym-fc-wrapper overflow-x-hidden">
              <FullCalendar
                ref={calendarRef}
                plugins={[
                  dayGridPlugin,
                  timeGridPlugin,
                  listPlugin,
                  interactionPlugin,
                  luxonPlugin,
                ]}
                initialView={view}
                timeZone={zone}
                headerToolbar={false}
                events={events}
                datesSet={handleDatesSet}
                eventClick={handleEventClick}
                dateClick={handleDateClick}
                eventContent={renderEventContent}
                nowIndicator={true}
                dayMaxEvents={3}
                allDaySlot={false}
                slotMinTime="05:00:00"
                slotMaxTime="23:00:00"
                height="auto"
                noEventsContent="No sessions scheduled in this period."
              />
            </div>
          </>
        )}
      </section>

      {selected && (
        <Modal
          title={selected.title}
          onClose={() => {
            if (!actionBusy) {
              setSelected(null);
              setConfirmCancel(false);
            }
          }}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${selectedMeta.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${selectedMeta.dotClass}`} />
                {selectedMeta.label}
              </span>
              <Badge>{selectedSection || "General class"}</Badge>
            </div>

            {selected.description && (
              <p className="mb-0 text-sm text-slate-700">{selected.description}</p>
            )}

            <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Start</dt>
                  <dd className="font-medium text-slate-900">
                    {dateLabel(selected.startsAt, zone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">End</dt>
                  <dd className="font-medium text-slate-900">
                    {dateLabel(selected.endsAt, zone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Category / Section</dt>
                  <dd className="font-medium text-slate-900">
                    {selectedSection || "General class"}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Instructor</dt>
                  <dd className="font-medium text-slate-900">
                    {selectedTrainers.length
                      ? selectedTrainers.join(", ")
                      : "Unassigned"}
                  </dd>
                </div>
              </div>
              {selected.maxParticipants !== undefined && (
                <div className="flex items-start gap-2">
                  <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <dt className="text-xs font-semibold uppercase text-slate-500">Max participants</dt>
                    <dd className="font-medium text-slate-900">
                      {selected.maxParticipants}
                    </dd>
                  </div>
                </div>
              )}
              {selected.bookedCount !== undefined && (
                <div className="flex items-start gap-2">
                  <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <dt className="text-xs font-semibold uppercase text-slate-500">Bookings</dt>
                    <dd className="font-medium text-slate-900">
                      {selected.bookedCount}
                    </dd>
                  </div>
                </div>
              )}
            </dl>

            <ErrorBox error={actionError} />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    const target = selected;
                    setSelected(null);
                    setEditing(target);
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Pencil size={15} />
                  Edit
                </button>
                {selected.status !== "PUBLISHED" ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void updateStatus(selected, "PUBLISHED")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border-0 bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-700"
                  >
                    Publish
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void updateStatus(selected, "DRAFT")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Unpublish
                  </button>
                )}
              </div>

              {selected.status !== "CANCELED" &&
                (confirmCancel ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void updateStatus(selected, "CANCELED")}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border-0 bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm cancel
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setConfirmCancel(false)}
                      className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setConfirmCancel(true)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 size={15} />
                    Delete
                  </button>
                ))}
            </div>
          </div>
        </Modal>
      )}

      {editing && (
        <ResourceEditor
          gym={gym}
          kind="sessions"
          value={editing}
          onClose={() => setEditing(null)}
          onSave={() => {
            setEditing(null);
            sessions.reload();
          }}
        />
      )}
    </div>
  );
}

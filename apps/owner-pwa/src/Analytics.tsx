import { useEffect, useId, useState } from "react";
import { DateTime } from "luxon";
import { RefreshCw } from "lucide-react";
import { api, errorText } from "./api";
import type { OwnerGym } from "./domain";
import { Empty, ErrorBox } from "./ui";

type Report = {
  timezone: string; from: string; to: string; generatedAt: string;
  days: number; subjectType: string; totalCheckIns: number; uniqueVisitors: number;
  daily: { date: string; count: number }[];
  hourly: { hour: number; count: number }[];
  weekdays: { weekday: number; average: number; days: number; count: number }[];
  payments: null | { currency: string; totalMinor: number; count: number;
    daily: { date: string; amountMinor: number }[] }[];
};
type Point = { label: string; short: string; value: number };
const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });
const dateLabel = (date: string) => DateTime.fromISO(date).toFormat("dd LLL");
const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function niceMax(raw: number) {
  if (raw <= 4) return Math.max(4, Math.ceil(raw));
  const exp = 10 ** Math.floor(Math.log10(raw));
  const frac = raw / exp;
  const step = frac <= 1.2 ? 1.2 : frac <= 1.6 ? 1.6 : frac <= 2 ? 2 : frac <= 2.4 ? 2.4 : frac <= 3.2 ? 3.2 : frac <= 4 ? 4 : frac <= 6 ? 6 : frac <= 8 ? 8 : 10;
  return step * exp;
}

function smoothLinePath(coords: { x: number; y: number }[], baselineY: number) {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i - 1] ?? coords[i];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(baselineY, p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(baselineY, p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

// SVG keeps charts small, keyboard accessible, and usable without a chart runtime.
function Chart({ title, description, points, unit = "Check-ins", line = false }: {
  title: string; description: string; points: Point[]; unit?: string; line?: boolean;
}) {
  const id = useId();
  const gradId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const width = Math.max(420, points.length * 16), height = 246;
  const left = 52, right = width - 16, top = 34, bottom = 202;
  const rawMax = Math.max(0, ...points.map(p => p.value));
  const max = niceMax(rawMax);
  const step = (right - left) / Math.max(1, points.length);
  const x = (i: number) => left + step * (i + 0.5);
  const y = (value: number) => bottom - (value / max) * (bottom - top);
  const active = selected === null ? null : points[selected];
  const peak = points.reduce((best, p) => p.value > best.value ? p : best, points[0]);
  const hasActivity = points.some(p => p.value > 0);
  const coords = points.map((p, i) => ({ x: x(i), y: y(p.value) }));
  const lineD = line ? smoothLinePath(coords, bottom) : "";
  const areaD = line && coords.length
    ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${bottom} L ${coords[0].x.toFixed(1)} ${bottom} Z`
    : "";
  const labelStride = Math.max(1, Math.ceil(points.length / 7));

  return <section className="card analytics-chart" aria-labelledby={id}>
    <div className="chart-header">
      <div>
        <h3 id={id}>{title}</h3>
        <p>{description}</p>
      </div>
      <span className="chart-badge" aria-live="polite">
        {active ? `${active.label}: ${number(active.value)} ${unit}`
          : peak.value > 0 ? `Peak ${peak.short} · ${number(peak.value)}` : `0 ${unit}`}
      </span>
    </div>
    {!hasActivity && <p className="analytics-empty">No activity in this period.</p>}
    <div
      className="chart-scroll"
      role="region"
      aria-label={`${title} chart, scroll horizontally if needed`}
      tabIndex={0}
      onMouseLeave={() => setSelected(null)}
    >
      <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: points.length > 31 ? width : undefined }} role="group" aria-label={title}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map(ratio => <g key={ratio}>
          <line
            x1={left}
            x2={right}
            y1={y(max * ratio)}
            y2={y(max * ratio)}
            className={ratio === 0 ? "chart-baseline" : "chart-grid-line"}
          />
          <text x={left - 10} y={y(max * ratio) + 4} textAnchor="end" className="chart-axis-text">
            {number(max * ratio)}
          </text>
        </g>)}
        {line && areaD && <path d={areaD} fill={`url(#${gradId})`} />}
        {line && lineD && <path d={lineD} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {selected !== null && (
          <line
            x1={x(selected)}
            x2={x(selected)}
            y1={top}
            y2={bottom}
            className="chart-guide-line"
          />
        )}
        {points.map((p, i) => {
          const isSelected = selected === i;
          const isDimmed = selected !== null && !isSelected;
          const barWidth = Math.min(28, Math.max(4, step * 0.62));
          const barHeight = Math.max(0, bottom - y(p.value));
          return <g key={p.label}>
            {line ? (
              <>
                {isSelected && <circle cx={x(i)} cy={y(p.value)} r={8} fill="currentColor" fillOpacity="0.16" />}
                {(isSelected || points.length <= 31) && (
                  <circle
                    cx={x(i)}
                    cy={y(p.value)}
                    r={isSelected ? 4.5 : 2.5}
                    fill={isSelected ? "#fff" : "currentColor"}
                    stroke="currentColor"
                    strokeWidth={isSelected ? 2.5 : 0}
                  />
                )}
              </>
            ) : (
              barHeight > 0 && (
                <rect
                  x={x(i) - barWidth / 2}
                  y={y(p.value)}
                  width={barWidth}
                  height={barHeight}
                  rx={Math.min(5, barWidth / 2)}
                  fill="currentColor"
                  fillOpacity={isDimmed ? 0.35 : isSelected ? 1 : 0.85}
                  className="chart-bar"
                />
              )
            )}
            <rect
              className="chart-hit"
              x={left + step * i}
              y={top}
              width={step}
              height={bottom - top + 8}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${p.label}: ${number(p.value)} ${unit}`}
              onFocus={() => setSelected(i)}
              onMouseEnter={() => setSelected(i)}
              onClick={() => setSelected(i)}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(i); } }}
            >
              <title>{p.label}: {number(p.value)} {unit}</title>
            </rect>
            {(i % labelStride === 0 || i === points.length - 1 && points.length <= 14) && (
              <text x={x(i)} y={bottom + 22} textAnchor="middle" className="chart-axis-text">{p.short}</text>
            )}
          </g>;
        })}
        {selected !== null && active && (() => {
          const tipText = `${active.short} · ${number(active.value)}`;
          const tipW = Math.max(76, tipText.length * 7.2 + 20);
          const tipH = 24;
          const tipX = Math.max(left, Math.min(right - tipW, x(selected) - tipW / 2));
          const tipY = Math.max(4, y(active.value) - tipH - 10);
          return (
            <g className="chart-tooltip" pointerEvents="none">
              <rect x={tipX} y={tipY} width={tipW} height={tipH} rx={7} />
              <text x={tipX + tipW / 2} y={tipY + 16} textAnchor="middle">{tipText}</text>
            </g>
          );
        })()}
      </svg>
    </div>
    <div className="chart-footer">
      <p className="chart-readout" aria-live="polite">{active ? `${active.label}: ${number(active.value)} ${unit}`
        : peak.value > 0 ? `Peak: ${peak.label} · ${number(peak.value)} ${unit}` : `0 ${unit}`}</p>
      <details className="chart-details"><summary>View data table</summary><div className="chart-table"><table>
        <thead><tr><th>Period</th><th>{unit}</th></tr></thead>
        <tbody>{points.map(p => <tr key={p.label}><td>{p.label}</td><td>{number(p.value)}</td></tr>)}</tbody>
      </table></div></details>
    </div>
  </section>;
}

export function Analytics({ gym, refreshKey = 0 }: { gym: OwnerGym; refreshKey?: number }) {
  const [days, setDays] = useState("30"), [subjectType, setSubjectType] = useState("MEMBER");
  const [version, setVersion] = useState(0), [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError("");
    api.get<Report>(`/gyms/${gym.id}/reports/analytics`, {
      query: { days, subjectType }, signal: controller.signal, cache: "no-store",
    }).then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [gym.id, days, subjectType, version, refreshKey]);
  return <section className="analytics" aria-label="Gym analytics">
    {/* <div className="card analytics-summary">
    <header className="analytics-heading">
      <div><h2>Attendance & payments</h2>
        <p>Choose a period to explore your gym’s activity.</p></div>
      <div className="analytics-controls">
        <label>Period<select aria-label="Analytics period" value={days} onChange={e => setDays(e.target.value)}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
        </select></label>
        <label>Check-ins<select aria-label="Attendance type" value={subjectType} onChange={e => setSubjectType(e.target.value)}>
          <option value="MEMBER">Members</option><option value="TRAINER">Trainers</option><option value="ALL">Members and trainers</option>
        </select></label>
        <button className="secondary" onClick={() => setVersion(v => v + 1)} aria-label="Refresh analytics"><RefreshCw size={16} />Refresh</button>
      </div>
    </header>
    <ErrorBox error={error} retry={() => setVersion(v => v + 1)} />
    {!data && !error && <Empty text="Loading gym analytics…" />}
    {data && <>
      <p className="analytics-period">{dateLabel(data.from)} – {dateLabel(data.to)} · Updated {DateTime.fromISO(data.generatedAt).setZone(data.timezone).toFormat("HH:mm")} · Today so far</p>
      <div className="stats analytics-stats" aria-label="Selected period summary">
        <section className="stat"><span>Period check-ins</span><strong>{number(data.totalCheckIns)}</strong><p>For the selected attendance type</p></section>
        <section className="stat"><span>Unique visitors</span><strong>{number(data.uniqueVisitors)}</strong><p>People who checked in</p></section>
        <section className="stat"><span>Daily average</span><strong>{number(data.totalCheckIns / data.days)}</strong><p>Check-ins per calendar day</p></section>
      </div>
    </>}
    </div> */}
    {data && <div className="analytics-grid" key={`${gym.id}:${days}:${subjectType}:${version}:${refreshKey}`}>
        <Chart title="Check-ins per day" description="Daily totals for the selected period." line
          points={data.daily.map(d => ({ label: d.date, short: dateLabel(d.date), value: d.count }))} />
        <Chart title="Check-ins by time of day" description="Arrivals by hour in local gym time (24-hour clock)."
          points={data.hourly.map(d => ({ label: `${String(d.hour).padStart(2, "0")}:00–${String(d.hour).padStart(2, "0")}:59`, short: `${String(d.hour).padStart(2, "0")}:00`, value: d.count }))} />
        <Chart title="Busiest weekdays" description="Average attendance by weekday, including today so far." unit="average check-ins"
          points={data.weekdays.map(d => ({ label: weekdayNames[d.weekday - 1], short: weekdayNames[d.weekday - 1].slice(0, 3), value: d.average }))} />
        {data.payments !== null && (data.payments.length ? data.payments.map(p => <Chart key={p.currency}
          title={`Payments received · ${p.currency}`} unit={p.currency} line
          description={`${number(p.totalMinor)} ${p.currency} across ${p.count} payments. All members; voided payments excluded. Based on receipt date, not membership coverage.`}
          points={p.daily.map(d => ({ label: d.date, short: dateLabel(d.date), value: d.amountMinor }))} />)
          : <section className="card analytics-chart"><h3>Payments received</h3><Empty text="No non-void payments received in this period." /></section>)}
      </div>}
  </section>;
}

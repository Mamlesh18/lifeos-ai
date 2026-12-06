// Shared layout pieces: page header, section card, KPI tile, progress bar and ring.
import { addDays, fmtWeek } from "@/lib/dates";
import Icon, { type IconName } from "./Icon";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({
  title,
  right,
  children,
  className = "",
  pad = true,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={`card ${pad ? "p-4 sm:p-5" : ""} ${className}`}>
      {(title || right) && (
        <div className={`flex items-center justify-between gap-3 ${pad ? "mb-3" : "px-4 pt-4 pb-3 sm:px-5"}`}>
          {title && <h2 className="eyebrow">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = "accent" | "danger" | "warn" | "muted";
const TONE_BG: Record<Tone, string> = { accent: "bg-accent", danger: "bg-danger", warn: "bg-warn", muted: "bg-faint" };

export function Progress({ value, max, tone = "accent", className = "" }: { value: number; max: number; tone?: Tone; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-track ${className}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full transition-all duration-500 ${TONE_BG[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** KPI tile: label, big figure, optional goal progress and a one-line hint. */
export function Kpi({
  label,
  icon,
  value,
  unit,
  goal,
  progress,
  tone = "accent",
  hint,
  href,
}: {
  label: string;
  icon?: IconName;
  value: React.ReactNode;
  unit?: string;
  goal?: number | null;
  progress?: number; // value used for the bar when goal is set
  tone?: Tone;
  hint?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        {icon && <Icon name={icon} size={16} className="text-faint" />}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="num text-[26px] leading-none font-semibold">{value}</span>
        {unit && <span className="text-sm text-muted">{unit}</span>}
        {goal ? <span className="num text-sm text-faint">/ {goal.toLocaleString("en-IN")}</span> : null}
      </div>
      {goal ? <Progress value={progress ?? 0} max={goal} tone={tone} className="mt-3" /> : null}
      {hint && <div className="mt-2 text-xs text-muted">{hint}</div>}
    </>
  );
  return href ? (
    <a href={href} className="card block p-4 transition hover:border-faint">
      {body}
    </a>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

/** Circular progress, for the headline goal on a page. */
export function Ring({ value, max, size = 120, stroke = 10, tone = "accent", children }: { value: number; max: number; size?: number; stroke?: number; tone?: Tone; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const color = { accent: "var(--color-accent)", danger: "var(--color-danger)", warn: "var(--color-warn)", muted: "var(--color-faint)" }[tone];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** Remove button used in lists. */
export function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-faint transition hover:bg-danger-soft hover:text-danger"
    >
      <Icon name="x" size={14} />
    </button>
  );
}

/** ‹ label › switcher for weeks and months. */
export function PeriodNav({ label, onPrev, onNext, prevLabel, nextLabel }: { label: string; onPrev: () => void; onNext: () => void; prevLabel: string; nextLabel: string }) {
  return (
    <div className="flex items-center rounded-lg border border-line bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <button className="flex h-9 w-9 items-center justify-center rounded-l-lg text-muted hover:bg-hover hover:text-ink" onClick={onPrev} aria-label={prevLabel}>
        <Icon name="chevronLeft" size={16} />
      </button>
      <span className="flex h-9 items-center border-x border-line px-3 text-sm font-medium">{label}</span>
      <button className="flex h-9 w-9 items-center justify-center rounded-r-lg text-muted hover:bg-hover hover:text-ink" onClick={onNext} aria-label={nextLabel}>
        <Icon name="chevronRight" size={16} />
      </button>
    </div>
  );
}

/** Small segmented switch, e.g. Day | Week. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex h-9 items-center rounded-lg bg-track p-0.5 text-sm" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-8 rounded-md px-3 font-medium transition ${value === o.value ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Header for week views: title "This week" / "Dec 1 – 7", ‹ › week switcher and extra actions. */
export function WeekHeader({ eyebrow, week, today, onGo, children }: { eyebrow: string; week: string[]; today: string; onGo: (dayInWeek: string) => void; children?: React.ReactNode }) {
  const current = week.includes(today);
  const last = week.includes(addDays(today, -7));
  return (
    <PageHeader
      eyebrow={eyebrow}
      title={current ? "This week" : last ? "Last week" : `Week of ${fmtWeek(week[0])}`}
      subtitle={`${fmtWeek(week[0])} · Monday to Sunday`}
      actions={
        <>
          {children}
          <PeriodNav label={fmtWeek(week[0])} onPrev={() => onGo(addDays(week[0], -7))} onNext={() => onGo(addDays(week[0], 7))} prevLabel="Previous week" nextLabel="Next week" />
          {!current && <button className="btn h-9" onClick={() => onGo(today)}>This week</button>}
        </>
      }
    />
  );
}

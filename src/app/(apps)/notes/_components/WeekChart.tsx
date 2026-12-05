"use client";

import { useEffect, useRef, useState } from "react";
import { fmtRange, monthLabel, OUTCOMES, type Stats } from "@/lib/notes";

const H = 220;
const PAD = { left: 30, right: 4, top: 8, bottom: 24 };
const GAP = 2; // surface gap between stacked segments

function niceStep(peak: number) {
  return [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => s >= Math.max(1, peak) / 4) ?? 1000;
}

export default function WeekChart({
  weeks,
  stats,
  thisWeek,
  onPick,
}: {
  weeks: string[];
  stats: Stats[];
  thisWeek: string;
  onPick: (week: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const peak = Math.max(0, ...stats.map((s) => s.total));
  const step = niceStep(peak);
  const ymax = Math.max(step, Math.ceil(Math.max(1, peak) / step) * step);
  const base = H - PAD.bottom;
  const plotH = base - PAD.top;
  const slot = (W - PAD.left - PAD.right) / Math.max(1, weeks.length);
  const barW = Math.max(2, slot * 0.7);
  const y = (v: number) => (v / ymax) * plotH;

  const ticks: number[] = [];
  for (let v = 0; v <= ymax; v += step) ticks.push(v);

  const indexAt = (clientX: number) => {
    const x = clientX - box.current!.getBoundingClientRect().left;
    const i = Math.floor((x - PAD.left) / slot);
    return i >= 0 && i < weeks.length ? i : null;
  };

  const tip = hover !== null ? stats[hover] : null;
  const tipLeft = hover !== null ? PAD.left + (hover + 0.5) * slot : 0;

  return (
    <div ref={box} className="relative select-none">
      {W > 0 && (
        <svg
          width={W}
          height={H}
          className="block cursor-pointer"
          onMouseMove={(e) => setHover(indexAt(e.clientX))}
          onMouseLeave={() => setHover(null)}
          onClick={(e) => {
            const i = indexAt(e.clientX);
            if (i !== null) onPick(weeks[i]);
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={base - y(v)} y2={base - y(v)} stroke={v ? "#e9e5df" : "#cfc9c0"} />
              <text x={PAD.left - 6} y={base - y(v)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px]">
                {v}
              </text>
            </g>
          ))}
          {hover !== null && (
            <rect x={PAD.left + hover * slot} y={PAD.top} width={slot} height={plotH} fill="#f4f1ec" />
          )}
          {stats.map((st, i) => {
            const x = PAD.left + i * slot + (slot - barW) / 2;
            const segs = OUTCOMES.filter((o) => st[o.key] > 0);
            let top = base;
            return (
              <g key={weeks[i]}>
                {segs.map((o, j) => {
                  const h = y(st[o.key]);
                  const yTop = top - h;
                  const isTop = j === segs.length - 1;
                  const segH = Math.max(0, h - (j > 0 ? GAP : 0));
                  top = yTop;
                  const r = isTop ? Math.min(4, barW / 2, segH) : 0;
                  // Segment spans yTop..yTop+segH; the GAP below it separates it from the one beneath.
                  return (
                    <path
                      key={o.key}
                      fill={o.color}
                      d={`M${x},${yTop + segH} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${yTop + segH} Z`}
                    />
                  );
                })}
                {weeks[i] === thisWeek && (
                  <polygon
                    points={`${x + barW / 2},${base + 3} ${x + barW / 2 - 4},${base + 8} ${x + barW / 2 + 4},${base + 8}`}
                    className="fill-ink"
                  />
                )}
              </g>
            );
          })}
          {weeks.map((w, i) =>
            i === 0 || monthLabel(w) !== monthLabel(weeks[i - 1]) ? (
              <text key={w} x={PAD.left + i * slot} y={base + 18} className="fill-muted text-[11px]">
                {monthLabel(w)}
              </text>
            ) : null,
          )}
          {peak === 0 && (
            <text x={(PAD.left + W) / 2} y={PAD.top + plotH / 2} textAnchor="middle" className="fill-faint text-sm">
              No tasks recorded this year yet.
            </text>
          )}
        </svg>
      )}
      {tip && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-max rounded-lg border border-[#d9d3ca] bg-card px-3 py-2 text-sm shadow-sm"
          style={tipLeft + 180 > W ? { right: W - tipLeft + 12 } : { left: tipLeft + 12 }}
        >
          <div className="font-medium">Week of {fmtRange(weeks[hover], false)}</div>
          <div className="text-muted">{tip.total} tasks</div>
          {OUTCOMES.filter((o) => tip[o.key]).map((o) => (
            <div key={o.key} className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: o.color }} />
              {o.label}: {tip[o.key]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

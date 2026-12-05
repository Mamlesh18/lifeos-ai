"use client";

import { useEffect, useRef, useState } from "react";

export type Bar = { key: string; label: string; value: number; tip?: string };

const H = 200;
const PAD = { left: 40, right: 6, top: 10, bottom: 22 };

function niceStep(max: number) {
  const raw = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
}

const compact = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));

/** Single-series column chart: thin rounded columns, hover tooltip, optional goal line. */
export default function BarChart({
  bars,
  color = "#3a8f5c",
  unit = "",
  goal,
  goalLabel,
  labelEvery = 1,
  onPick,
}: {
  bars: Bar[];
  color?: string;
  unit?: string;
  goal?: number;
  goalLabel?: string;
  labelEvery?: number;
  onPick?: (key: string) => void;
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

  const peak = Math.max(0, goal ?? 0, ...bars.map((b) => b.value));
  const step = niceStep(peak);
  const ymax = Math.max(step, Math.ceil(peak / step) * step);
  const base = H - PAD.bottom;
  const plotH = base - PAD.top;
  const slot = (W - PAD.left - PAD.right) / Math.max(1, bars.length);
  const barW = Math.max(2, Math.min(28, slot * 0.65));
  const y = (v: number) => (v / ymax) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= ymax + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);

  const indexAt = (clientX: number) => {
    const i = Math.floor((clientX - box.current!.getBoundingClientRect().left - PAD.left) / slot);
    return i >= 0 && i < bars.length ? i : null;
  };
  const tipLeft = hover !== null ? PAD.left + (hover + 0.5) * slot : 0;

  return (
    <div ref={box} className="relative select-none">
      {W > 0 && (
        <svg
          width={W}
          height={H}
          className={`block ${onPick ? "cursor-pointer" : ""}`}
          onMouseMove={(e) => setHover(indexAt(e.clientX))}
          onMouseLeave={() => setHover(null)}
          onClick={(e) => {
            const i = indexAt(e.clientX);
            if (i !== null) {
              setHover(i);
              onPick?.(bars[i].key);
            }
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={base - y(v)} y2={base - y(v)} stroke={v ? "#e9e5df" : "#cfc9c0"} />
              <text x={PAD.left - 6} y={base - y(v)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px]">
                {compact(v)}
              </text>
            </g>
          ))}
          {hover !== null && <rect x={PAD.left + hover * slot} y={PAD.top} width={slot} height={plotH} fill="#f4f1ec" />}
          {bars.map((b, i) => {
            const h = y(b.value);
            if (h <= 0) return null;
            const x = PAD.left + i * slot + (slot - barW) / 2;
            const r = Math.min(4, barW / 2, h);
            const t = base - h;
            return (
              <path
                key={b.key}
                fill={color}
                d={`M${x},${base} V${t + r} Q${x},${t} ${x + r},${t} H${x + barW - r} Q${x + barW},${t} ${x + barW},${t + r} V${base} Z`}
              />
            );
          })}
          {goal !== undefined && goal > 0 && (
            <g>
              <line x1={PAD.left} x2={W - PAD.right} y1={base - y(goal)} y2={base - y(goal)} stroke="#2b2a28" strokeDasharray="4 4" strokeWidth={1} />
              {goalLabel && (
                <text x={W - PAD.right} y={base - y(goal) - 4} textAnchor="end" className="fill-muted text-[11px]">
                  {goalLabel}
                </text>
              )}
            </g>
          )}
          {bars.map((b, i) =>
            i % labelEvery === 0 ? (
              <text key={b.key} x={PAD.left + (i + 0.5) * slot} y={base + 15} textAnchor="middle" className="fill-muted text-[10px]">
                {b.label}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {hover !== null && bars[hover] && (
        <div
          className="pointer-events-none absolute top-1 z-10 w-max max-w-60 rounded-lg border border-[#d9d3ca] bg-card px-3 py-2 text-sm shadow-sm"
          style={tipLeft + 170 > W ? { right: W - tipLeft + 10 } : { left: tipLeft + 10 }}
        >
          <div className="font-medium">{bars[hover].tip ?? bars[hover].label}</div>
          <div className="text-muted">
            {bars[hover].value.toLocaleString()}
            {unit && ` ${unit}`}
          </div>
        </div>
      )}
    </div>
  );
}

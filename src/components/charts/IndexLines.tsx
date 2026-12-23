'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

type Label = {
  at: number;
  text: string;
  place: 'above' | 'below' | 'right';
  anchor?: 'start' | 'middle' | 'end';
};
export type LineSeries = {
  id: string;
  label: ReactNode;
  color: string;
  /** For a forecast, or a line the others are compared with. */
  dashed?: boolean;
  /** null leaves a gap in the line. */
  values: (number | null)[];
  /** Printed beside the hovered year, one per value. */
  readout: string[];
  labels: Label[];
};

const PAD = { top: 18, bottom: 26, left: 46 };

/**
 * One or two lines over school years, drawn at the size the card gives it so
 * the type stays 13px on a phone and on a desktop. Server-rendered at a
 * typical card size, then measured.
 */
export default function IndexLines({
  years,
  series,
  domain,
  ticks,
  yearTicks,
  right = 14,
  ariaLabel,
}: {
  years: string[];
  series: LineSeries[];
  domain: [number, number];
  ticks: { value: number; text: string }[];
  /** Indexes of the years named on the axis. */
  yearTicks: number[];
  right?: number;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 490, h: 210 });
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight) setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { w, h } = size;
  const x = (i: number) => PAD.left + (i * (w - PAD.left - right)) / (years.length - 1);
  const y = (v: number) =>
    PAD.top + ((domain[1] - v) / (domain[1] - domain[0])) * (h - PAD.top - PAD.bottom);
  const path = (values: (number | null)[]) =>
    values
      .map((v, i) =>
        v === null
          ? ''
          : `${i === 0 || values[i - 1] === null ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
      )
      .join('');

  /*
    Labels to the right of the last point can land on each other when two lines
    finish close together, so they are pushed apart, keeping their order.
  */
  const rightLabelY = new Map<string, number>();
  let previous = -Infinity;
  for (const { id, at } of series
    .flatMap((s) => s.labels.map((l) => ({ id: s.id, place: l.place, at: s.values[l.at] })))
    .filter(
      (l): l is { id: string; place: 'right'; at: number } => l.place === 'right' && l.at !== null
    )
    .sort((a, b) => b.at - a.at)) {
    previous = Math.max(y(at), previous + 16);
    rightLabelY.set(id, previous);
  }

  return (
    <div className="flex flex-1 flex-col">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <svg aria-hidden="true" className="shrink-0" width="16" height="3">
              <line
                x2="16"
                y1="1.5"
                y2="1.5"
                stroke={s.color}
                strokeWidth="3"
                strokeDasharray={s.dashed ? '4 2' : undefined}
              />
            </svg>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
      <div
        ref={box}
        className="relative min-h-[190px] flex-1"
        onPointerMove={(e) => {
          const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
          const i = Math.round(((at - PAD.left) / (w - PAD.left - right)) * (years.length - 1));
          setHover(Math.max(0, Math.min(years.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={ariaLabel}
        >
          {ticks.map((t) => (
            <g key={t.value}>
              <line x1={PAD.left} x2={w - right} y1={y(t.value)} y2={y(t.value)} stroke="#e1e0d9" />
              <text
                x={PAD.left - 7}
                y={y(t.value) + 4}
                textAnchor="end"
                fontSize="13"
                fill="#6b6963"
              >
                {t.text}
              </text>
            </g>
          ))}
          {yearTicks
            .filter(
              (i, n) => n === 0 || n === yearTicks.length - 1 || x(yearTicks[n + 1]) - x(i) > 85
            )
            .map((i) => (
              <text
                key={i}
                x={x(i)}
                y={h - 6}
                fontSize="13"
                fill="#6b6963"
                textAnchor={i === 0 ? 'start' : i === years.length - 1 ? 'end' : 'middle'}
              >
                {years[i]}
              </text>
            ))}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={h - PAD.bottom} stroke="#c3c2b7" />
          )}
          {series.map((s) => (
            <path
              key={s.id}
              d={path(s.values)}
              fill="none"
              stroke={s.color}
              strokeWidth="3"
              strokeLinejoin="round"
              strokeDasharray={s.dashed ? '5 4' : undefined}
            />
          ))}
          {series.flatMap((s) =>
            s.labels.map((l) => {
              const v = s.values[l.at];
              if (v === null) return null;
              const dy = l.place === 'above' ? -10 : l.place === 'below' ? 20 : 5;
              return (
                <g key={`${s.id}-${l.at}`}>
                  <circle
                    cx={x(l.at)}
                    cy={y(v)}
                    r="4.5"
                    fill={s.color}
                    stroke="#fcfcfb"
                    strokeWidth="2"
                  />
                  <text
                    x={x(l.at) + (l.place === 'right' ? 10 : 0)}
                    y={(l.place === 'right' ? (rightLabelY.get(s.id) ?? y(v)) : y(v)) + dy}
                    textAnchor={l.anchor ?? 'start'}
                    fontSize="13"
                    fontWeight="600"
                    fill="#0b0b0b"
                    stroke="#fcfcfb"
                    strokeWidth="3"
                    paintOrder="stroke"
                  >
                    {l.text}
                  </text>
                </g>
              );
            })
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-md bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg"
            style={x(hover) > w / 2 ? { right: w - x(hover) + 10 } : { left: x(hover) + 10 }}
          >
            <p className="font-semibold">{years[hover]}</p>
            {series.map(
              (s) =>
                s.values[hover] !== null && (
                  <p key={s.id} className="flex gap-2">
                    <span>{s.label}</span>
                    <span className="ml-auto tabular-nums">{s.readout[hover]}</span>
                  </p>
                )
            )}
          </div>
        )}
      </div>
    </div>
  );
}

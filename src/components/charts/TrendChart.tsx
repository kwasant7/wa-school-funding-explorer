'use client';

import { useState } from 'react';

type Point = { label: string; value: number | null };

const W = 340;
const H = 120;
const PAD = { top: 14, right: 52, bottom: 20, left: 8 };

/**
 * Gridline values on round numbers (1, 2 or 5 times a power of ten), at the
 * widest spacing that still puts two of them inside the plot. Lines drawn at
 * fixed fractions of the range carried labels such as "$17,106", which read as
 * two more data points rather than as a scale.
 */
function gridValues(lo: number, hi: number): number[] {
  const pow = 10 ** Math.floor(Math.log10(hi - lo));
  for (const m of [5, 2, 1, 0.5, 0.2, 0.1]) {
    const step = m * pow;
    const first = Math.ceil(lo / step);
    const last = Math.floor(hi / step);
    if (last > first) {
      return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
    }
  }
  return [];
}

/**
 * Small single-series line chart across school years. Direct end label carries
 * the latest value; hover reveals each point.
 */
export default function TrendChart({
  points,
  format,
  ariaLabel,
}: {
  points: Point[];
  format: (v: number) => string;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (values.length < 2) {
    return <p className="text-sm text-ink-muted">Not enough years of data.</p>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const lo = min - span * 0.12;
  const hi = max + span * 0.12;

  const x = (i: number) =>
    PAD.left + (i * (W - PAD.left - PAD.right)) / (points.length - 1);
  const y = (v: number) =>
    PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  // Consecutive runs of non-null points (a gap year breaks the line)
  const runs: { i: number; v: number }[][] = [];
  let run: { i: number; v: number }[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push({ i, v: p.value });
    }
  });
  if (run.length) runs.push(run);

  const lastIdx = points.map((p) => p.value).lastIndexOf(values[values.length - 1]);
  // A series that barely moves can round two gridlines to the same label.
  const gridVals = gridValues(lo, hi).filter(
    (g, i, all) => i === 0 || format(g) !== format(all[i - 1])
  );
  const active = hover !== null && points[hover].value !== null ? hover : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`${ariaLabel}: ${points
          .filter((p) => p.value !== null)
          .map((p) => `${p.label} ${format(p.value as number)}`)
          .join(', ')}`}
      >
        {gridVals.map((g) => (
          <g key={g}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(g)}
              y2={y(g)}
              stroke="#e1e0d9"
              strokeWidth="1"
            />
            <text x={W - PAD.right + 4} y={y(g) + 3} fontSize="9" fill="#898781">
              {format(g)}
            </text>
          </g>
        ))}
        {runs.map((r, ri) => (
          <polyline
            key={ri}
            points={r.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')}
            fill="none"
            stroke="#2a78d6"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {points.map(
          (p, i) =>
            p.value !== null && (
              <circle
                key={i}
                cx={x(i)}
                cy={y(p.value)}
                r={active === i ? 5 : 4}
                fill="#2a78d6"
                stroke="#fcfcfb"
                strokeWidth="2"
              />
            )
        )}
        {active === null &&
          lastIdx >= 0 &&
          points[lastIdx].value !== null &&
          (() => {
            const last = points[lastIdx].value as number;
            /*
              The label hangs to the LEFT of the final point, which is also
              where the last segment of the line is. When the series falls into
              its final year the line runs down through exactly that space and
              the number sat on top of it. Drop the label below the point in
              that case - the line has vacated the space underneath - and keep
              it above when the series rises.
            */
            const previous = points
              .slice(0, lastIdx)
              .reverse()
              .find((p) => p.value !== null);
            const falling = previous != null && (previous.value as number) > last;
            /*
              Dropping below only helps if there is room below: on a series
              that ends near the floor the clamp pulls the label back up
              against its own point. Above is the better of two bad options
              there, and the halo carries it.
            */
            const below = Math.min(y(last) + 16, H - PAD.bottom - 2);
            const labelY =
              falling && below - y(last) >= 14
                ? below
                : Math.max(y(last) - 8, PAD.top - 2);
            return (
              <text
                x={x(lastIdx)}
                y={labelY}
                fontSize="10"
                fontWeight="600"
                fill="#0b0b0b"
                textAnchor="end"
                /*
                  A halo in the card color, painted under the glyphs, so the
                  number stays readable wherever it lands - over a gridline, or
                  over the line itself on a series that zigzags at the end.
                */
                stroke="#fcfcfb"
                strokeWidth="3"
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {format(last)}
              </text>
            );
          })()}
        {points.map((p, i) => (
          <text
            key={p.label}
            x={x(i)}
            y={H - 6}
            fontSize="8.5"
            fill="#898781"
            textAnchor={i === 0 ? 'start' : 'middle'}
          >
            {p.label.slice(2)}
          </text>
        ))}
        {/* generous hover targets */}
        {points.map((p, i) => (
          <rect
            key={i}
            x={x(i) - (W - PAD.left - PAD.right) / (points.length - 1) / 2}
            y={0}
            width={(W - PAD.left - PAD.right) / (points.length - 1)}
            height={H}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {active !== null && (
        <div
          className="pointer-events-none absolute -top-1 card px-2.5 py-1.5 text-xs shadow-sm whitespace-nowrap"
          style={{
            left: `${(100 * x(active)) / W}%`,
            transform: `translateX(${active > points.length / 2 ? '-100%' : '0'})`,
          }}
        >
          <span className="text-ink-muted">{points[active].label}: </span>
          <span className="font-semibold">{format(points[active].value as number)}</span>
        </div>
      )}
    </div>
  );
}

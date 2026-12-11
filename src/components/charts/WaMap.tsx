'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { balanceYear, yearData } from '@/lib/data';
import { LATEST } from '@/lib/years';
import regionalizationJson from '@/data/regionalization.json';
import DistrictCombobox from '@/components/DistrictCombobox';
import { fmtInt, fmtMoneyFull } from '@/lib/format';
import { RESERVE_BENCHMARK_PCT, RESERVE_THIN_PCT, reserveDays } from '@/lib/reserves';

type MapFile = {
  w: number;
  h: number;
  districts: { code: string; name: string; d: string }[];
  water?: { name?: string; d: string }[];
};

// Purple -> blue ramp: purple is the least funded per student, blue the most.
// Lightness climbs with the value as well as hue, so the ordering survives
// greyscale printing and the two ends stay distinguishable for colour-blind
// readers. Deliberately not the green/red of the reserve-ratio scale, because
// low per-student funding is not automatically "bad" the way an empty reserve
// is - small rural districts sit at the top of this scale for cost reasons.
const RAMP = ['#e3d3f5', '#b98ee0', '#8a7fd6', '#4a7fd0', '#10429b'];

// Legend end-labels. Taken out of the ramp itself because the pale end of a
// map ramp is far too light to read as text on paper-white.
const RAMP_LOW_LABEL = '#7c3aed';
const RAMP_HIGH_LABEL = '#10429b';
const NO_DATA = '#e1e0d9';

/*
  One water color for the whole map. The inland lakes used to be painted a
  brighter blue than the Sound, which reads as two different kinds of water on
  a map where the difference means nothing - Lake Washington stood out beside
  Mercer Island more than any funding color did.
*/
const WATER = '#e2f3f8';

/*
  With a district open below the map, every other district is washed this far
  toward the page color so the selected one stands out. A thin outline alone
  was easy to lose: a small district like Walla Walla is a few pixels across at
  the statewide view, and a dark line vanishes against a dark fill. The fade
  keeps the pattern readable for comparison, and hovering any district shows
  its true color.
*/
const SPOTLIGHT_FADE = 0.55;
const SPOTLIGHT_TOWARD = '#fcfcfb';

/** Bounding box of a district path. The map file uses only absolute M/L/Z. */
function pathBounds(d: string) {
  const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    x0 = Math.min(x0, nums[i]);
    x1 = Math.max(x1, nums[i]);
    y0 = Math.min(y0, nums[i + 1]);
    y1 = Math.max(y1, nums[i + 1]);
  }
  return { x0, y0, x1, y1 };
}

// How far past the state extent you can zoom out (breathing room around WA)
const MAX_OUT = 1.45;

// Tooltip footprint, used to decide which side of the cursor it sits on.
const TOOLTIP_W = 190;
const TOOLTIP_H = 46;

function lerpColor(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return (
    '#' +
    pa
      .map((v, i) =>
        Math.round(v + (pb[i] - v) * t)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A map colour as text: unchanged where it already reads on paper-white (4.5:1),
 * otherwise darkened along its own hue until it does. The reds and the deep
 * green pass as they are; the amber and yellow-green in between do not.
 */
function readableTone(color: string) {
  const paper = luminance(SPOTLIGHT_TOWARD);
  for (let t = 0; t < 1; t += 0.05) {
    const c = lerpColor(color, '#0b0b0b', t);
    if ((paper + 0.05) / (luminance(c) + 0.05) >= 4.5) return c;
  }
  return '#0b0b0b';
}

function rampColor(t: number) {
  const scaled = Math.min(0.9999, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.floor(scaled);
  return lerpColor(RAMP[i], RAMP[i + 1], scaled - i);
}

/**
 * Reserve ratio uses a diverging red -> amber -> green scale anchored on values
 * that actually mean something: 0% (no cushion at all), one month of spending,
 * and the State Auditor's benchmark of 60 days (src/lib/reserves.ts). Green
 * starts at the benchmark, so a district reads as healthy only once it clears
 * the line the Auditor uses; exact values are in the tooltip.
 */
const RESERVE_STOPS: [number, string][] = [
  [-5, '#7f1d1d'], // deeply negative - insolvent
  [0, '#d03b3b'], // no cushion
  [RESERVE_THIN_PCT / 2, '#eb6834'], // about two weeks of spending
  [RESERVE_THIN_PCT, '#eda100'], // one month
  [RESERVE_BENCHMARK_PCT, '#5faa4a'], // the Auditor's 60 days
  [24.7, '#0b7a28'], // 90 days - strong reserves
];
/*
  The legend bar starts at zero. The map's scale reaches down to -5% so a
  district that has spent more than it saved still gets a colour (the darkest
  red), but on the bar that stretch was an unlabelled sixth of its width, which
  put a district with 2 days of savings well in from the left end. Anything
  below zero now sits at the bar's left end, and the legend text names the
  darkest red.
*/
const RESERVE_LEGEND_LO = 0;
const RESERVE_HI = RESERVE_STOPS[RESERVE_STOPS.length - 1][0];
const RESERVE_LEGEND_STOPS = RESERVE_STOPS.filter(([v]) => v >= RESERVE_LEGEND_LO);
/** Where a reserve ratio falls along the legend bar, in percent. */
const reserveLegendAt = (rr: number) =>
  ((rr - RESERVE_LEGEND_LO) / (RESERVE_HI - RESERVE_LEGEND_LO)) * 100;

function reserveColor(rr: number) {
  const stops = RESERVE_STOPS;
  if (rr <= stops[0][0]) return stops[0][1];
  if (rr >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [v0, c0] = stops[i];
    const [v1, c1] = stops[i + 1];
    if (rr >= v0 && rr <= v1) {
      return lerpColor(c0, c1, (rr - v0) / (v1 - v0));
    }
  }
  return stops[stops.length - 1][1];
}

/*
  Regionalization runs dark purple (1.00, the statewide base - about half the
  state) up to yellow (the +22% peak) - the plasma path, violet through
  magenta and orange. Lightness rises monotonically from near-black to
  near-white, so the ordering reads in greyscale and for every kind of color
  blindness. The scale is absolute over the LEAP range, not ranked: 1.00
  means the same thing on every map.
*/
const REGION_RAMP = ['#3b0764', '#7e03a8', '#cc4778', '#f89441', '#f5e626'];
const REGION_LOW_LABEL = '#3b0764';
// The ramp's yellow end is unreadable as text on paper-white, so the legend's
// high label darkens to amber - same reasoning as RAMP_LOW_LABEL above.
const REGION_HIGH_LABEL = '#a16207';

/*
  Factors pinned to the site's model year: LEAP Document 3 is a forward
  schedule starting 2023-24, so coloring the 2019-20 map by it would either
  gray the whole state or claim data we don't have. The legend names the year.
*/
const REGION_YEAR = regionalizationJson.years.includes(LATEST)
  ? LATEST
  : regionalizationJson.years[0];
const REGION_INDEX = regionalizationJson.years.indexOf(REGION_YEAR);
const REGION_FACTORS = new Map(
  Object.entries(
    regionalizationJson.districts as Record<string, { cis: number[] }>
  ).map(([code, d]) => [code, d.cis[REGION_INDEX]])
);
const REGION_MAX = Math.max(...Array.from(REGION_FACTORS.values()));

/**
 * Where to put a legend marker's label: over the line, or aligned to the bar's
 * end when the line is near it, so the label stays over the bar.
 */
function labelStyleAt(at: number): { left?: string; right?: string; transform?: string } {
  if (at < 25) return { left: `calc(${at}% - 2px)` };
  if (at > 75) return { right: `calc(${100 - at}% - 2px)` };
  return { left: `${at}%`, transform: 'translateX(-50%)' };
}

function regionColor(factor: number) {
  const t = (factor - 1) / (REGION_MAX - 1);
  const scaled = Math.min(0.9999, Math.max(0, t)) * (REGION_RAMP.length - 1);
  const i = Math.floor(scaled);
  return lerpColor(REGION_RAMP[i], REGION_RAMP[i + 1], scaled - i);
}

type Metric = 'perPupil' | 'reserveRatio' | 'regionalization';

/*
  Reserve ratio leads and is the default view. It is the measure with a fixed,
  published benchmark - the State Auditor's 60 days of spending - so it
  answers "is my district in trouble?" directly, whereas funding per student
  only means something once you know how big and how rural the district is.
*/
const METRICS: { id: Metric; label: string }[] = [
  { id: 'reserveRatio', label: 'Reserve ratio' },
  { id: 'perPupil', label: 'Funding per student' },
  { id: 'regionalization', label: 'Regionalization' },
];

let mapCache: MapFile | null = null;

export default function WaMap({
  year,
  onSelect,
  onClear,
  selected = null,
  pinnedOption,
}: {
  year: string;
  onSelect: (code: string) => void;
  /** Drop the selection, so the picker's clear button empties the page too. */
  onClear?: () => void;
  /**
   * The district whose profile is open below the map. It keeps a standing
   * outline so a reader scrolling through the profile can look back up and see
   * which shape on the state it belongs to.
   */
  selected?: string | null;
  /**
   * An entry at the top of the picker that is not a district - the statewide
   * profile. `selected` may hold its code: nothing is outlined on the map
   * then, and the picker rests empty on its placeholder, since the whole state
   * is what the explorer shows before any district is picked.
   */
  pinnedOption?: { code: string; name: string; note: string };
}) {
  const [map, setMap] = useState<MapFile | null>(mapCache);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [metric, setMetric] = useState<Metric>('reserveRatio');
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number; below: boolean; left: boolean } | null>(null);
  const dragged = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    if (mapCache) return;
    setLoadFailed(false);
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
    fetch(`${base}/wa-districts-map.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json();
      })
      .then((m: MapFile) => {
        mapCache = m;
        setMap(m);
      })
      /*
        A wrong BASE_PATH, a truncated file, or an offline visitor used to be
        indistinguishable from a request still in flight - the catch was
        empty, so `map` stayed null forever under a "Loading map..." message
        with no console output, no error state, and no way to retry.
      */
      .catch(() => setLoadFailed(true));
  }, [retryCount]);

  const homeView = useMemo(() => {
    if (!map) return null;
    const w = map.w * 1.08;
    const h = (w / map.w) * map.h;
    return { x: -(w - map.w) / 2, y: -(h - map.h) / 2, w, h };
  }, [map]);

  useEffect(() => {
    if (map && homeView && !view) setView(homeView);
  }, [map, homeView, view]);

  /* Within a hair of the home view - a float comparison would miss by the
     rounding a pinch leaves behind. */
  const atHome =
    !view || !homeView || Math.abs(view.w - homeView.w) < homeView.w * 0.01;

  /*
    Year-end fund balances are published later than revenue, so the newest
    year can have none. Coloring by them would gray the whole state - on the
    default view - so the reserve view shows the most recent year that has
    them, and every label for it names that year.
  */
  const reserveYear = useMemo(() => balanceYear(year), [year]);
  const { fills, info } = useMemo(() => {
    const yd = yearData(year);
    const byCode = new Map(yd.districts.map((d) => [d.code, d]));
    const reserveByCode =
      reserveYear === year
        ? null
        : new Map(yearData(reserveYear).districts.map((d) => [d.code, d.reserveRatio]));
    const sorted = [...yd.districts].sort((a, b) => a.perPupil - b.perPupil);
    const rank = new Map(sorted.map((d, i) => [d.code, i / Math.max(1, sorted.length - 1)]));
    const fills = new Map<string, string>();
    const info = new Map<
      string,
      {
        name: string;
        county: string;
        perPupil: number;
        /** Where per-student funding ranks, 0 (lowest) to 1 (highest). */
        perPupilRank: number;
        enrollment: number;
        reserveRatio: number | null;
        regionalization: number | null;
      }
    >();
    if (map) {
      for (const d of map.districts) {
        const data = byCode.get(d.code);
        if (!data) {
          fills.set(d.code, NO_DATA);
          continue;
        }
        const reserveRatio = reserveByCode
          ? reserveByCode.get(d.code) ?? null
          : data.reserveRatio;
        if (metric === 'reserveRatio') {
          // Absolute scale - zero and the 60-day benchmark carry real meaning, so
          // don't rank-normalize the way per-student funding does.
          fills.set(d.code, reserveRatio == null ? NO_DATA : reserveColor(reserveRatio));
        } else if (metric === 'regionalization') {
          const factor = REGION_FACTORS.get(d.code);
          fills.set(d.code, factor == null ? NO_DATA : regionColor(factor));
        } else {
          fills.set(d.code, rampColor(rank.get(d.code) ?? 0));
        }
        info.set(d.code, {
          name: data.name,
          county: data.county,
          perPupil: data.perPupil,
          perPupilRank: rank.get(d.code) ?? 0,
          enrollment: data.enrollment,
          reserveRatio,
          regionalization: REGION_FACTORS.get(d.code) ?? null,
        });
      }
    }
    return { fills, info };
  }, [map, year, reserveYear, metric]);

  const selectedShape = useMemo(
    () => (selected ? map?.districts.find((d) => d.code === selected) ?? null : null),
    [map, selected]
  );
  const selectedName = selectedShape
    ? info.get(selectedShape.code)?.name ?? selectedShape.name
    : null;
  const selectedReserve = selectedShape
    ? info.get(selectedShape.code)?.reserveRatio ?? null
    : null;
  /*
    The legend is drawn the way the map is. Lightening shifts how a colour
    reads, not just how strong it is - an olive green washed toward the page
    colour looks like pale yellow - so a full-strength legend beside a lightened
    map put the same value in a greener place on the bar than on the map.
  */
  const legendTone = (color: string) =>
    selectedShape ? lerpColor(color, SPOTLIGHT_TOWARD, SPOTLIGHT_FADE) : color;
  /*
    The open district's actual savings, drawn as a line on the bar with
    "Actual: 2 days" above it, against the black goal line with "Goal: 60 days"
    below - actual against goal, the pairing a budget report uses. Near either
    end the label is aligned to that end so it stays over the bar.

    Line and label take the colour the district is painted on the map. They
    used to be red whatever the value, and red on this scale means little or no
    savings - so a district at 99 days, well past the goal, read as a warning.
  */
  const reserveActual = (() => {
    if (selectedReserve == null || !selectedName) return null;
    const at = Math.min(100, Math.max(0, reserveLegendAt(selectedReserve)));
    // A negative balance is shown as the days of spending it is short by, e.g.
    // Prescott at -20.2% reads "Actual: −74 days".
    const days = Math.abs(reserveDays(selectedReserve));
    const inRed = selectedReserve < 0;
    const count = inRed ? Math.max(1, days) : days;
    const unit = count === 1 ? 'day' : 'days';
    const text = inRed ? `Actual: −${count} ${unit}` :`Actual: ${count} ${unit}`;
    const spoken = inRed
      ? `Actual: in the red by ${count} ${unit} of spending.`
      : `Actual: ${count} ${unit} of savings.`;
    const color = readableTone(reserveColor(selectedReserve));
    return { at, text, spoken, color, labelStyle: labelStyleAt(at) };
  })();

  /*
    The open district's funding per student, drawn as a line on the bar at its
    rank (the bar is ranked, like the map) with the dollar amount above it.
  */
  const fundingActual = (() => {
    const d = selectedShape ? info.get(selectedShape.code) : null;
    if (!d) return null;
    const at = d.perPupilRank * 100;
    return { at, text: `${fmtMoneyFull(d.perPupil)} per student`, labelStyle: labelStyleAt(at) };
  })();

  /*
    The open district's regionalization factor, drawn as a line on the bar
    where the map colours it, with the factor and its uplift above, e.g.
    Skykomish "1.18× (+18%)".
  */
  const regionActual = (() => {
    const f = selectedShape ? info.get(selectedShape.code)?.regionalization : null;
    if (f == null) return null;
    const at = Math.min(100, Math.max(0, ((f - 1) / (REGION_MAX - 1)) * 100));
    const uplift = Math.round((f - 1) * 100);
    const text = uplift > 0 ? `${f.toFixed(2)}× (+${uplift}%)` : `${f.toFixed(2)}×`;
    return { at, text, labelStyle: labelStyleAt(at) };
  })();

  const fadedFills = useMemo(() => {
    const faded = new Map<string, string>();
    fills.forEach((fill, code) =>
      faded.set(code, lerpColor(fill, SPOTLIGHT_TOWARD, SPOTLIGHT_FADE))
    );
    return faded;
  }, [fills]);

  const selectedBounds = useMemo(
    () => (selectedShape ? pathBounds(selectedShape.d) : null),
    [selectedShape]
  );

  // Flat district list for the searchable picker
  const comboDistricts = useMemo(
    () => [
      ...(pinnedOption
        ? [
            {
              code: pinnedOption.code,
              name: pinnedOption.name,
              county: '',
              pinnedNote: pinnedOption.note,
            },
          ]
        : []),
      ...yearData(year).districts.map((d) => ({ code: d.code, name: d.name, county: d.county })),
    ],
    [year, pinnedOption]
  );

  function clampView(v: { x: number; y: number; w: number; h: number }) {
    if (!map) return v;
    const w = Math.min(Math.max(v.w, map.w / 40), map.w * MAX_OUT);
    const h = (w / map.w) * map.h;
    // When the view is wider/taller than the map, center the state instead of
    // letting it drift into a corner. Otherwise clamp so you can't pan the
    // map entirely off-screen.
    const x =
      w >= map.w ? (map.w - w) / 2 : Math.min(Math.max(v.x, -w * 0.35), map.w - w * 0.65);
    const y =
      h >= map.h ? (map.h - h) / 2 : Math.min(Math.max(v.y, -h * 0.35), map.h - h * 0.65);
    return { x, y, w, h };
  }

  function zoomAt(clientX: number, clientY: number, factor: number) {
    const v = viewRef.current;
    const svg = svgRef.current;
    if (!v || !svg) return;
    const rect = svg.getBoundingClientRect();
    const p = {
      x: v.x + ((clientX - rect.left) / rect.width) * v.w,
      y: v.y + ((clientY - rect.top) / rect.height) * v.h,
    };
    const w = v.w / factor;
    const h = v.h / factor;
    setView(
      clampView({
        x: p.x - ((p.x - v.x) / v.w) * w,
        y: p.y - ((p.y - v.y) / v.h) * h,
        w,
        h,
      })
    );
  }

  // Native wheel listener so we can preventDefault ONLY for pinch/Ctrl+scroll.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // regular scroll -> page scrolls
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.pow(1.01, -e.deltaY)); // faster wheel zoom
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, view === null]);

  function zoomCenter(factor: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  /**
   * The tooltip trails the cursor closely and sits below-right of it by
   * default. It used to be a wide card centred above the pointer, which
   * covered the district immediately north of the one being inspected -
   * exactly the comparison a reader is usually making. It flips to the other
   * side only when it would run off an edge.
   */
  function updateHoverPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    setHoverPoint({
      x,
      y,
      below: y < rect.height - TOOLTIP_H - 16,
      left: x > rect.width - TOOLTIP_W - 16,
    });
  }

  if (loadFailed) {
    return (
      <div className="h-64 flex flex-col items-center justify-center gap-2 text-sm text-ink-secondary">
        <p>The map couldn&apos;t load.</p>
        <button
          type="button"
          onClick={() => setRetryCount((n) => n + 1)}
          className="font-semibold text-accent hover:underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!map || !view) {
    /*
      Holds the loaded map's footprint rather than collapsing to a short box,
      so the district profile rendered below doesn't get shoved down the page
      the moment the JSON lands. The ratio is the state extent's, restated as
      a constant because the real figures arrive with the file we're waiting
      on; being a few pixels off costs nothing here.
    */
    return (
      <div
        className="flex w-full items-center justify-center rounded-lg bg-[#e2f3f8] text-sm text-ink-muted"
        style={{ aspectRatio: '980 / 630' }}
      >
        Loading map…
      </div>
    );
  }

  /*
    Where the selected district's name tag sits, as a share of the visible map.
    It points at the district's top edge and flips below the district when that
    edge is too near the top of the view for the tag to fit above it.
  */
  let tag: { x: number; y: number; below: boolean } | null = null;
  if (selectedBounds) {
    const x = (((selectedBounds.x0 + selectedBounds.x1) / 2 - view.x) / view.w) * 100;
    const top = ((selectedBounds.y0 - view.y) / view.h) * 100;
    const below = top < 12;
    const y = below ? ((selectedBounds.y1 - view.y) / view.h) * 100 : top;
    if (x >= 0 && x <= 100 && y >= 0 && y <= 100) tag = { x, y, below };
  }

  return (
    <div className="relative select-none">
      {/* Searchable picker: jump straight to a district's page */}
      <div className="mb-3">
        {/*
          selectedName is passed so the field names the district that is
          outlined on the map. Without it the picker sat on its placeholder
          while a district was plainly selected below, which reads as the
          selection not having taken.
        */}
        <DistrictCombobox
          districts={comboDistricts}
          onPick={onSelect}
          onClear={onClear}
          selectedName={selectedName ?? undefined}
        />
        <span className="mt-1 block text-sm text-ink-muted">
          …or click your district on the map.
        </span>
      </div>

      {/* Metric selector: what the map colors represent */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-secondary">Color the map by</span>
        <div className="inline-flex rounded-lg border border-line overflow-hidden divide-x divide-line">
          {METRICS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMetric(m.id)}
              aria-pressed={metric === m.id}
              className={`px-3.5 py-2 text-sm font-medium transition-colors ${
                metric === m.id
                  ? 'bg-accent text-white'
                  : 'bg-surface text-ink-secondary hover:bg-accent-wash'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          className="w-full rounded-lg"
          /*
            At the home view the whole state is on screen and there is nothing
            to pan to, so the page keeps vertical scrolling and a swipe over
            the map scrolls past it as any visitor expects. Zoomed in, the map
            takes the gesture - otherwise a one-finger drag north or south is
            swallowed by page scroll and the map cannot be moved at all. The
            reset button returns both the view and the scrolling.
          */
          style={{
            touchAction: atHome ? 'pan-y' : 'none',
            aspectRatio: `${map.w} / ${map.h}`,
            backgroundColor: WATER,
          }}
          role="img"
          aria-label={`Map of Washington school districts, colored by ${
            metric === 'perPupil'
              ? `funding per student in ${year}`
              : metric === 'regionalization'
                ? `salary regionalization factor for ${REGION_YEAR}`
                : `reserve ratio in ${reserveYear}`
          }.${
            selectedName ? ` ${selectedName} is outlined.` : ''
          } Click a district to open its profile below the map.`}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            dragged.current = false;
          }}
          onPointerMove={(e) => {
            const pts = pointers.current;
            const prev = pts.get(e.pointerId);
            if (!prev) return;
            if (pts.size === 2) {
              const [a, b] = Array.from(pts.values());
              const before = Math.hypot(a.x - b.x, a.y - b.y);
              pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const [a2, b2] = Array.from(pts.values());
              const after = Math.hypot(a2.x - b2.x, a2.y - b2.y);
              if (before > 0) {
                dragged.current = true;
                zoomAt((a2.x + b2.x) / 2, (a2.y + b2.y) / 2, after / before);
              }
            } else if (pts.size === 1) {
              const dx = e.clientX - prev.x;
              const dy = e.clientY - prev.y;
              /*
                A finger is shakier than a mouse, so a tap that wobbles a
                couple of pixels must still count as a tap and open the
                district - only a real drag suppresses the click.
              */
              const slop = e.pointerType === 'mouse' ? 2 : 8;
              if (Math.abs(dx) + Math.abs(dy) > slop) dragged.current = true;
              const rect = svgRef.current!.getBoundingClientRect();
              setView((v) =>
                v
                  ? clampView({
                      ...v,
                      x: v.x - (dx / rect.width) * v.w,
                      y: v.y - (dy / rect.height) * v.h,
                    })
                  : v
              );
              pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
          }}
          onPointerUp={(e) => pointers.current.delete(e.pointerId)}
          onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
          onDoubleClick={(e) => zoomAt(e.clientX, e.clientY, 2.5)}
        >
          {/*
            District geometry arrives already clipped to land:
            fetch-boundaries.mjs intersects each jurisdictional OSPI polygon
            (which runs miles into Puget Sound and Lake Washington) with the
            state shoreline at build time. That is what keeps the Sound and
            the San Juan channels water-colored here, and it is why the
            stroked outlines below follow the coast - no render-time clipPath
            could do that, because clipping a stroke deletes it wherever the
            boundary crosses water instead of bending it along the shore.
          */}
          <g>
            {map.districts.map((d) => (
              <path
                key={d.code}
                d={d.d}
                fill={
                  (selected && d.code !== selected && d.code !== hovered
                    ? fadedFills.get(d.code)
                    : fills.get(d.code)) ?? NO_DATA
                }
                stroke="#fcfcfb"
                strokeWidth={0.7}
                vectorEffect="non-scaling-stroke"
                style={{ cursor: 'pointer' }}
                aria-label={
                  info.has(d.code)
                    ? `${info.get(d.code)!.name}, ${info.get(d.code)!.county} County`
                    : d.name
                }
                onMouseEnter={(e) => {
                  setHovered(d.code);
                  updateHoverPoint(e.clientX, e.clientY);
                }}
                onMouseMove={(e) => {
                  if (!dragged.current) updateHoverPoint(e.clientX, e.clientY);
                }}
                onMouseLeave={() => {
                  setHovered((h) => (h === d.code ? null : h));
                  setHoverPoint(null);
                }}
                onClick={() => {
                  if (dragged.current) return;
                  onSelect(d.code);
                }}
              />
            ))}
          </g>
          <g pointerEvents="none" aria-hidden="true">
            {(map.water ?? []).map((water, index) => (
              <path key={index} d={water.d} fill={WATER} />
            ))}
          </g>
          {/*
            The hovered district's highlight, redrawn on top of every other
            path. Each district used to carry its own conditional stroke, so a
            neighbor sharing a border and painted later in the list drew its
            own thin light edge right over part of the highlight - the
            outline looked broken or partial depending on which side of the
            shared border it was on. A single overlay painted last is never
            interrupted by paint order.

            Because the geometry itself is clipped to land, this outline hugs
            the shoreline: Vashon Island's traces the island's coast rather
            than a loop of open water, and a multi-island district draws one
            closed ring per island.
          */}
          {/*
            The selected district's standing outline.
            Hovering the selected district keeps this outline and skips
            the hover one rather than stacking two lines of different weights
            on the same border - this is the heavier of the two, so dropping
            back to the hover line would read as the selection being lost.

            Two strokes, not one: the fills underneath run from near-white
            (#e3d3f5, the pale end of the funding ramp) to near-black
            (#7f1d1d, an insolvent district), so no single colour reads on all
            of them. A white casing under a dark line is the standard
            cartographic answer - the pair is legible over anything.
          */}
          {selectedShape && (
            <g pointerEvents="none">
              <path
                d={selectedShape.d}
                fill="none"
                stroke="#fcfcfb"
                strokeWidth={6}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={selectedShape.d}
                fill="none"
                stroke="#0b0b0b"
                strokeWidth={2.8}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
          {hovered && hovered !== selected && (
            <path
              d={map.districts.find((d) => d.code === hovered)?.d}
              fill="none"
              stroke="#104281"
              strokeWidth={1.6}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
        </svg>

        {/*
          The selected district's name tag, pinned to it in screen space so it
          stays the same size at any zoom. It carries the short place name -
          the full one is in the picker above - so it clears the zoom buttons
          on a phone. Shifting the tag by the same share of its own width as
          the anchor sits across the map keeps it inside the frame at either
          edge while the pointer stays on the district.
        */}
        {tag && selectedName && (
          <div
            className="pointer-events-none absolute"
            style={{ left: `${tag.x}%`, top: `${tag.y}%` }}
            aria-hidden="true"
          >
            <svg
              width="12"
              height="7"
              viewBox="0 0 12 7"
              className={`absolute -translate-x-1/2 ${tag.below ? 'top-0 rotate-180' : 'bottom-0'}`}
            >
              <path d="M0 0H12L6 7Z" fill="#0b0b0b" />
            </svg>
            <span
              className={`absolute left-0 block whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-semibold leading-tight text-white shadow-md ${
                tag.below ? 'top-[6px]' : 'bottom-[6px]'
              }`}
              style={{ transform: `translateX(-${tag.x}%)` }}
              data-no-translate
            >
              {selectedName
                .replace(/ School District.*$/, '')
                .replace(/ Public Schools$/, '')}
            </span>
          </div>
        )}

        {/* hover tooltip - compact, tucked beside the cursor */}
        {hovered && hoverPoint && (
          <div
            className="pointer-events-none absolute z-10 rounded-md border border-line bg-surface px-2 py-1.5 shadow-md"
            style={{
              left: hoverPoint.x,
              top: hoverPoint.y,
              width: TOOLTIP_W,
              transform: `translate(${hoverPoint.left ? 'calc(-100% - 14px)' : '14px'}, ${
                hoverPoint.below ? '10px' : 'calc(-100% - 10px)'
              })`,
            }}
          >
            <p className="truncate text-xs font-semibold leading-tight" data-no-translate>
              {info.get(hovered)?.name ??
                map.districts.find((district) => district.code === hovered)?.name}
            </p>
            {info.get(hovered) ? (() => {
              const d = info.get(hovered)!;
              const perFte = <span key="perFte">{fmtMoneyFull(d.perPupil)}/FTE</span>;
              const reserve = (
                <span key="reserve">
                  {d.reserveRatio == null ? (
                    <span className="text-ink-muted">reserve n/a</span>
                  ) : (
                    <span
                      className={
                        d.reserveRatio < 0
                          ? 'text-critical'
                          : d.reserveRatio < RESERVE_BENCHMARK_PCT
                            ? 'text-amber-600'
                            : 'text-good'
                      }
                    >
                      {d.reserveRatio.toFixed(1)}% reserve
                      {reserveYear !== year && ` (${reserveYear})`}
                    </span>
                  )}
                </span>
              );
              const region = (
                <span key="region">
                  {d.regionalization == null
                    ? 'regionalization n/a'
                    : `${d.regionalization.toFixed(2)}× regionalization`}
                </span>
              );
              // Whichever metric the map is currently colored by leads the
              // tooltip - a reader hovering the reserve-ratio view wants that
              // number first, not funding per student.
              const [first, second] =
                metric === 'reserveRatio'
                  ? [reserve, perFte]
                  : metric === 'regionalization'
                    ? [region, perFte]
                    : [perFte, reserve];
              return (
                <p className="mt-0.5 text-[11px] leading-tight text-ink-secondary tabular-nums">
                  {first} · {second}
                </p>
              );
            })() : (
              <p className="mt-0.5 text-[11px] text-ink-muted">No data for {year}</p>
            )}
          </div>
        )}

        {/* zoom controls */}
        <div className="absolute top-2 right-2 flex flex-col gap-1.5">
          {[
            ['+', () => zoomCenter(2), 'Zoom in'],
            ['−', () => zoomCenter(0.5), 'Zoom out'],
            ['⟲', () => { if (homeView) setView(homeView); }, 'Reset view'],
          ].map(([label, fn, title]) => (
            <button
              key={label as string}
              type="button"
              onClick={fn as () => void}
              title={title as string}
              /*
                The visible glyph ("+", "−", "⟲") wins over `title` when a
                screen reader computes this button's accessible name, so
                VoiceOver announced nothing useful. aria-label overrides that
                with the same text already in `title`.
              */
              aria-label={title as string}
              className="w-10 h-10 card flex items-center justify-center text-lg font-semibold text-ink-secondary hover:border-accent hover:text-accent"
            >
              <span aria-hidden="true">{label as string}</span>
            </button>
          ))}
        </div>
      </div>

      {/* legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
        {metric === 'perPupil' ? (
          <>
            <span className="font-medium text-ink">Funding per student ({year}):</span>
            <span className="flex items-center gap-2">
              <span className="font-medium" style={{ color: RAMP_LOW_LABEL }}>
                lower
              </span>
              <span
                className={`relative inline-block h-3 w-40 rounded-sm md:w-56 ${
                  fundingActual ? 'mt-7 mb-2' : ''
                }`}
                aria-hidden
              >
                <span
                  className="absolute inset-0 rounded-sm"
                  style={{ background: `linear-gradient(to right, ${RAMP.map(legendTone).join(', ')})` }}
                />
                {fundingActual && (
                  <>
                    <span
                      className="absolute -top-2 -bottom-2 w-[3px] -translate-x-1/2 rounded-sm bg-ink"
                      style={{ left: `${fundingActual.at}%` }}
                    />
                    <span
                      className="absolute bottom-full mb-2.5 whitespace-nowrap text-[13px] font-bold leading-none text-ink"
                      style={fundingActual.labelStyle}
                    >
                      {fundingActual.text}
                    </span>
                  </>
                )}
              </span>
              <span className="font-medium" style={{ color: RAMP_HIGH_LABEL }}>
                higher
              </span>
            </span>
            <span className="text-ink-muted">
              | ranked against every district, not an absolute scale
            </span>
            {fundingActual && (
              <span className="sr-only">
                <span data-no-translate>{selectedName}</span>: {fundingActual.text}.
              </span>
            )}
          </>
        ) : metric === 'regionalization' ? (
          <>
            <span className="font-medium text-ink">
              Regionalization ({REGION_YEAR}):
            </span>
            <span className="flex items-center gap-2">
              <span className="font-medium" style={{ color: REGION_LOW_LABEL }}>
                1.00× base
              </span>
              <span
                className={`relative inline-block h-3 w-40 rounded-sm md:w-56 ${
                  regionActual ? 'mt-7 mb-2' : ''
                }`}
                aria-hidden
              >
                <span
                  className="absolute inset-0 rounded-sm"
                  style={{
                    background: `linear-gradient(to right, ${REGION_RAMP.map(legendTone).join(', ')})`,
                  }}
                />
                {regionActual && (
                  <>
                    <span
                      className="absolute -top-2 -bottom-2 w-[3px] -translate-x-1/2 rounded-sm bg-ink"
                      style={{ left: `${regionActual.at}%` }}
                    />
                    <span
                      className="absolute bottom-full mb-2.5 whitespace-nowrap text-[13px] font-bold leading-none text-ink"
                      style={regionActual.labelStyle}
                    >
                      {regionActual.text}
                    </span>
                  </>
                )}
              </span>
              <span className="font-medium" style={{ color: REGION_HIGH_LABEL }}>
                {REGION_MAX.toFixed(2)}×
              </span>
            </span>
            <span className="text-ink-muted">
              | certificated salary allocations, scaled for local hiring costs
            </span>
            {regionActual && (
              <span className="sr-only">
                <span data-no-translate>{selectedName}</span>: {regionActual.text}.
              </span>
            )}
          </>
        ) : (
          <>
            {/* What the bar measures, and for which district. */}
            <span className="flex flex-col leading-snug">
              <span className="text-[15px] font-semibold text-ink">
                Savings, in days of spending
              </span>
              <span className="text-[13px] text-ink-muted">
                {selectedName ? (
                  <>
                    <span data-no-translate>{selectedName}</span>, {reserveYear}
                  </>
                ) : (
                  reserveYear
                )}
                {reserveYear !== year && (
                  <span> · latest year with published fund balances</span>
                )}
              </span>
            </span>
            {/*
              Two lines and nothing else: the open district's actual savings,
              in its map colour and labelled above the bar; black is the goal,
              labelled below, so the two labels never collide even when a
              district sits near the goal. The colours carry the rest - red is
              little or none, green is plenty.
            */}
            <span
              className={`relative mb-9 inline-block h-[18px] w-64 rounded-[5px] md:w-[440px] ${
                reserveActual ? 'mt-9' : 'mt-3'
              }`}
              aria-hidden
            >
              <span
                className="absolute inset-0 rounded-[5px]"
                style={{
                  background: `linear-gradient(to right, ${RESERVE_LEGEND_STOPS.map(
                    ([v, c]) => `${legendTone(c)} ${reserveLegendAt(v)}%`
                  ).join(', ')})`,
                }}
              />
              {/* Goal: the State Auditor's 60-day benchmark. */}
              <span
                className="absolute -top-3 -bottom-3 w-[3px] -translate-x-1/2 rounded-sm bg-ink"
                style={{ left: `${reserveLegendAt(RESERVE_BENCHMARK_PCT)}%` }}
              />
              <span
                className="absolute top-full mt-4 -translate-x-1/2 whitespace-nowrap text-[15px] font-bold leading-none text-ink"
                style={{ left: `${reserveLegendAt(RESERVE_BENCHMARK_PCT)}%` }}
              >
                Goal: 60 days
              </span>
              {/* Actual: the open district's own savings. */}
              {reserveActual && (
                <>
                  <span
                    className="absolute -top-3 -bottom-3 w-[3px] -translate-x-1/2 rounded-sm"
                    style={{ left: `${reserveActual.at}%`, backgroundColor: reserveActual.color }}
                  />
                  <span
                    className="absolute bottom-full mb-4 whitespace-nowrap text-[15px] font-bold leading-none"
                    style={{ ...reserveActual.labelStyle, color: reserveActual.color }}
                  >
                    {reserveActual.text}
                  </span>
                </>
              )}
            </span>
            {/* The same, for a screen reader, since the bar itself is hidden. */}
            <span className="sr-only">
              {reserveActual ? `${reserveActual.spoken} ` : ''}
              Goal: 60 days of spending, the State Auditor&apos;s recommended minimum.
            </span>
          </>
        )}
      </div>
    </div>
  );
}

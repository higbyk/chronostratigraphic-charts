/**
 * The side-by-side chart. Columns are chosen by data SHAPE — intervals, points, curve — never by
 * scheme name, so a new zonation or isotope record is a new column definition, not new drawing code.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { dataset, nameOf, type Snapshot } from "./data.ts";
import type { Display } from "./tween.ts";

export type ColumnDef =
  | { id: string; label: string; short?: string; sub?: string; type: "intervals"; scheme: string; rank?: string; style?: "polarity"; showAges?: boolean; weight: number }
  | { id: string; label: string; short?: string; sub?: string; type: "points"; kinds: string[]; scheme?: string; includeSchemes?: string[]; weight: number }
  | { id: string; label: string; short?: string; unit: string; type: "curve"; series: string; reversed?: boolean; weight: number };

export type Selection = { kind: "unit" | "horizon" | "series"; id: string } | null;
export interface View { from: number; to: number }

export const DOMAIN = { min: 20, max: 70 };
const MIN_SPAN = 0.02, MAX_SPAN = 50;

export function clampView(v: View): View {
  let span = Math.min(MAX_SPAN, Math.max(MIN_SPAN, v.to - v.from));
  let from = v.from;
  if (from < DOMAIN.min) from = DOMAIN.min;
  if (from + span > DOMAIN.max) from = DOMAIN.max - span;
  span = Math.min(span, DOMAIN.max - DOMAIN.min);
  return { from, to: from + span };
}

/**
 * Fit a unit's name into a column: full name if it fits; else abbreviate genus names the way
 * stratigraphers do ("Lower Lygistepollenites balmei" → "Lower L. balmei"); else cut with an ellipsis.
 */
export function fitLabel(name: string, width: number): string {
  const max = Math.max(2, Math.floor((width - 8) / 6.2));
  if (name.length <= max) return name;
  const abbreviated = name.replace(/\b([A-Z])[a-z]+(?= [a-z]{3,})/g, "$1.");
  if (abbreviated.length <= max) return abbreviated;
  return abbreviated.slice(0, max - 1).trimEnd() + "…";
}

function ticks(from: number, to: number, target: number): { values: number[]; digits: number } {
  const raw = (to - from) / Math.max(2, target);
  const steps = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10];
  const step = steps.find((s) => s >= raw) ?? 10;
  const values: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to + 1e-9; v += step) values.push(Math.round(v / step) * step);
  return { values, digits: Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)) };
}

interface Props {
  snap: Snapshot;
  display: Display;
  compare?: Snapshot;
  view: View;
  onView: (v: View) => void;
  columns: ColumnDef[];
  selection: Selection;
  onSelect: (s: Selection) => void;
}

const HEAD = 46, FOOT = 30, AXIS = 52, GAP = 8, RIGHT = 12;

export function Chart({ snap, display, compare, view, onView, columns, selection, onSelect }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(320, e.contentRect.width), h: Math.max(360, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotTop = HEAD, plotH = size.h - HEAD - FOOT;
  const y = (ma: number) => plotTop + ((ma - view.from) / (view.to - view.from)) * plotH;
  const maAt = (py: number) => view.from + ((py - plotTop) / plotH) * (view.to - view.from);

  // Column geometry from weights.
  const layout = useMemo(() => {
    const avail = size.w - AXIS - RIGHT - GAP * (columns.length - 1);
    const total = columns.reduce((s, c) => s + c.weight, 0);
    let x = AXIS;
    return columns.map((c) => {
      const w = Math.max(40, (avail * c.weight) / total);
      const out = { c, x, w };
      x += w + GAP;
      return out;
    });
  }, [columns, size.w]);

  // ---- zoom and pan (wheel, drag, pinch) ----
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<{ pointers: Map<number, number>; startView: View; startY: number; startDist: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const v = viewRef.current, span = v.to - v.from;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd + scroll, or a trackpad pinch (browsers report it with ctrlKey): zoom around the cursor.
        const at = v.from + ((e.clientY - rect.top - plotTop) / plotH) * span;
        const f = Math.exp(dy * 0.0025);
        onView(clampView({ from: at - (at - v.from) * f, to: at + (v.to - at) * f }));
      } else {
        // Plain scroll moves through time: down = older.
        const shift = (dy / plotH) * span;
        onView(clampView({ from: v.from + shift, to: v.to + shift }));
      }
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [onView, plotTop, plotH]);

  const localY = (e: { clientY: number }) => e.clientY - (svgRef.current?.getBoundingClientRect().top ?? 0);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") { const py = localY(e); setHover(py >= plotTop && py <= plotTop + plotH ? maAt(py) : null); }
    const d = drag.current ?? { pointers: new Map(), startView: view, startY: 0, startDist: 0, moved: false };
    d.pointers.set(e.pointerId, localY(e));
    d.startView = view;
    const ys = [...d.pointers.values()];
    d.startY = ys.reduce((a, b) => a + b, 0) / ys.length;
    d.startDist = ys.length > 1 ? Math.abs(ys[0] - ys[1]) : 0;
    d.moved = false;
    drag.current = d;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const py = localY(e);
    const d = drag.current;
    if (!d || !d.pointers.has(e.pointerId)) {
      setHover(py >= plotTop && py <= plotTop + plotH ? maAt(py) : null);
      return;
    }
    d.pointers.set(e.pointerId, py);
    const ys = [...d.pointers.values()];
    const mid = ys.reduce((a, b) => a + b, 0) / ys.length;
    if (!d.moved && Math.abs(mid - d.startY) < 4 && ys.length < 2) return;
    if (!d.moved) { d.moved = true; svgRef.current?.setPointerCapture(e.pointerId); }
    const sv = d.startView, span = sv.to - sv.from;
    if (ys.length > 1 && d.startDist > 10) {
      const k = d.startDist / Math.max(10, Math.abs(ys[0] - ys[1]));
      const at = sv.from + ((d.startY - plotTop) / plotH) * span;
      const shift = ((mid - d.startY) / plotH) * span * k;
      onView(clampView({ from: at - (at - sv.from) * k - shift, to: at + (sv.to - at) * k - shift }));
    } else {
      const shift = ((mid - d.startY) / plotH) * span;
      onView(clampView({ from: sv.from - shift, to: sv.to - shift }));
    }
    setHover(null);
  };
  const endPointer = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.pointers.delete(e.pointerId);
    if (d.moved) { justDragged.current = true; setTimeout(() => (justDragged.current = false), 0); }
    if (d.pointers.size === 0) drag.current = null;
    else { d.startView = viewRef.current; d.startY = [...d.pointers.values()][0]; d.startDist = 0; }
  };
  const pick = (s: Selection) => () => { if (!justDragged.current) onSelect(s); };
  const keyPick = (s: Selection) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(s); }
  };

  const tk = ticks(view.from, view.to, plotH / 56);
  // How a curve was placed on this age model, for its column header: shifted by one tie, or not converted at all.
  const curveMark = (id: string): { glyph: string; note: string } | null => {
    const sv = snap.series.get(id);
    if (!sv || sv.warnings.length === 0) return null;
    if (sv.why.startsWith("shown on native ages")) return { glyph: "≠", note: "not converted (no tie points under this setting); shown on its own published ages" };
    if (sv.warnings.some((w) => w.startsWith("single tie point"))) return { glyph: "≈", note: "shifted onto this age model using a single tie point" };
    return { glyph: "≈", note: sv.warnings.join("; ") };
  };
  const selected = (kind: string, id: string) => selection?.kind === kind && selection.id === id;
  const visible = (a?: number, b?: number) => a !== undefined && b !== undefined && b > view.from && a < view.to;

  const columnBodies: ReactNode[] = layout.map(({ c, x, w }, ci) => {
    const clip = `clip-col-${ci}`;
    const body: ReactNode[] = [];
    if (c.type === "intervals") {
      const units = dataset.units.filter((u) => u.scheme === c.scheme && (!c.rank || u.rank === c.rank));
      const anyResolved = units.some((u) => { const r = snap.units.get(u.id); return r?.base.ma !== undefined && r?.top.ma !== undefined; });
      for (const u of units) {
        const { base, top } = display.unit(u.id);
        if (!visible(top, base)) continue;
        const y0 = y(top!), y1 = y(base!), h = Math.max(1, y1 - y0);
        const visH = Math.min(y1, plotTop + plotH) - Math.max(y0, plotTop);
        const pol = u.attributes?.polarity;
        const fill = c.style === "polarity" ? (pol === "N" ? "var(--pol-normal)" : "var(--pol-reversed)") : (u.display?.color ?? "var(--data-blank)");
        const ink = c.style === "polarity" && pol === "N" ? "var(--pol-reversed)" : "var(--on-data)";
        const sel = selected("unit", u.id);
        const s = { kind: "unit", id: u.id } as const;
        body.push(
          <g key={u.id} className="unit" role="button" tabIndex={0} aria-label={`${u.name}, ${base!.toFixed(2)} to ${top!.toFixed(2)} Ma`} onClick={pick(s)} onKeyDown={keyPick(s)}>
            <rect x={x} y={y0} width={w} height={h} fill={fill} className={sel ? "unit-rect selected" : "unit-rect"} />
            {visH >= 16 && <text x={x + w / 2} y={Math.max(y0, plotTop) / 2 + Math.min(y1, plotTop + plotH) / 2 + 4} textAnchor="middle" fill={ink} className="unit-label">{fitLabel(u.name, w)}</text>}
            <title>{`${u.name}: ${base!.toFixed(2)}–${top!.toFixed(2)} Ma`}</title>
            {c.showAges && visH >= 50 && y1 <= plotTop + plotH && <text x={x + w - 5} y={y1 - 5} textAnchor="end" fill={ink} className="unit-age">{base!.toFixed(2)}</text>}
          </g>,
        );
      }
      if (compare && c.scheme === "scheme:ics") {
        for (const u of units) {
          const r = compare.units.get(u.id);
          if (r?.base.ma === undefined || r.base.ma < view.from || r.base.ma > view.to) continue;
          body.push(<line key={`cmp-${u.id}`} x1={x} x2={x + w} y1={y(r.base.ma)} y2={y(r.base.ma)} className="compare-line" />);
        }
      }
      if (!anyResolved) {
        body.push(
          <text key="none" x={x + w / 2} y={plotTop + 22} textAnchor="middle" className="column-note">
            <tspan x={x + w / 2}>Not in this</tspan><tspan x={x + w / 2} dy={15}>age model</tspan>
          </text>,
        );
      }
    } else if (c.type === "points") {
      const pts = dataset.horizons
        // A scheme's own datum column shows its horizons; the general column shows unscoped ones plus any it lists.
        .filter((h) => (c.scheme ? h.scheme === c.scheme : c.kinds.includes(h.kind) && (!h.scheme || (c.includeSchemes ?? []).includes(h.scheme))))
        .map((h) => ({ h, ma: display.horizon(h.id) }))
        .filter((p): p is { h: typeof p.h; ma: number } => p.ma !== undefined && p.ma >= view.from && p.ma <= view.to)
        .sort((a, b) => a.ma - b.ma);
      let last = -Infinity;
      const placed = pts.map((p) => { const py = y(p.ma); const ly = Math.max(py, last + 16); last = ly; return { ...p, py, ly }; });
      // If labels ran off the bottom, push the stack back up.
      const overflow = last - (plotTop + plotH - 6);
      if (overflow > 0) {
        let next = plotTop + plotH - 6;
        for (let i = placed.length - 1; i >= 0; i--) { placed[i].ly = Math.min(placed[i].ly, next); next = placed[i].ly - 16; }
      }
      for (const p of placed) {
        // Decision 2: ages re-aged from another published scale carry a visible "≈"; a single tie point is flagged.
        const r = snap.horizons.get(p.h.id);
        const converted = r?.trace.some((t) => t.what.startsWith("re-aged")) ?? false;
        const singleTie = r?.warnings.some((w) => w.startsWith("single tie point")) ?? false;
        const pinned = r?.pinnedTo !== undefined;
        const sel = selected("horizon", p.h.id);
        const s = { kind: "horizon", id: p.h.id } as const;
        const label = p.h.bioevent
          ? <><tspan>{p.h.bioevent.event === "base" ? "Base " : "Top "}</tspan><tspan fontStyle="italic">{p.h.bioevent.taxon}</tspan></>
          : <tspan>{p.h.name}</tspan>;
        body.push(
          <g key={p.h.id} className={sel ? "datum selected" : "datum"} role="button" tabIndex={0} aria-label={`${p.h.name}, ${p.ma.toFixed(2)} Ma`} onClick={pick(s)} onKeyDown={keyPick(s)}>
            <rect x={x} y={p.ly - 9} width={w} height={16} className="hit" />
            <line x1={x} x2={x + 14} y1={p.py} y2={p.py} className="datum-tick" />
            <path d={`M${x + 14} ${p.py}L${x + 20} ${p.ly}`} className="datum-leader" />
            <text x={x + 24} y={p.ly + 4} className="datum-label">{label}<tspan className={singleTie ? "datum-age weak" : "datum-age"} dx={6}>{pinned ? "=" : converted ? "≈" : ""}{p.ma.toFixed(2)}</tspan></text>
            {converted && <title>{pinned ? `Pinned: the source puts it exactly at the ${nameOf(r!.pinnedTo!).replace(/^Base of /, "base of ")}, so it takes that age` : singleTie ? "Converted from another published scale using a single tie point" : "Converted from another published scale through tie points"}</title>}
          </g>,
        );
      }
    } else {
      const pts = display.series(c.series);
      const vals = pts.map((p) => p[1]);
      const lo = Math.floor(Math.min(...vals) * 2) / 2, hi = Math.ceil(Math.max(...vals) * 2) / 2;
      const sx = (v: number) => (c.reversed ? x + w - 6 - ((v - lo) / (hi - lo)) * (w - 12) : x + 6 + ((v - lo) / (hi - lo)) * (w - 12));
      // Decimate to min/max per pixel row; break the line across real sampling gaps (> 50 kyr).
      const inView = pts.filter(([t]) => t >= view.from - 0.05 && t <= view.to + 0.05).sort((a, b) => a[0] - b[0]);
      const segments: [number, number][][] = [];
      let seg: [number, number][] = [], row = NaN, lo2: [number, number] | null = null, hi2: [number, number] | null = null, prevT = -Infinity;
      const flush = () => {
        if (lo2 && hi2) seg.push(...(lo2 === hi2 ? [lo2] : lo2[0] <= hi2[0] ? [lo2, hi2] : [hi2, lo2]));
        lo2 = hi2 = null;
      };
      for (const p of inView) {
        const r = Math.floor(y(p[0]));
        if (p[0] - prevT > 0.05) { flush(); if (seg.length) segments.push(seg); seg = []; row = r; }
        if (r !== row) { flush(); row = r; }
        if (!lo2 || p[1] < lo2[1]) lo2 = p;
        if (!hi2 || p[1] > hi2[1]) hi2 = p;
        prevT = p[0];
      }
      flush();
      if (seg.length) segments.push(seg);
      const d = segments.map((sg) => sg.map(([t, v], i) => `${i ? "L" : "M"}${sx(v).toFixed(1)} ${y(t).toFixed(1)}`).join("")).join("");
      const sel = selected("series", c.series);
      const s = { kind: "series", id: c.series } as const;
      body.push(
        <g key="curve" className={sel ? "curve selected" : "curve"} role="button" tabIndex={0} aria-label={`${nameOf(c.series)}: how it is placed in time`} onClick={pick(s)} onKeyDown={keyPick(s)}>
          <rect x={x} y={plotTop} width={w} height={plotH} className="hit" />
          <path d={d} className="curve-line" />
        </g>,
      );
      if (hover !== null && hover >= view.from && hover <= view.to) {
        // Value at the hovered age: linear between the two nearest samples, or "no samples" across a gap.
        let i = 0, j = inView.length - 1;
        while (j - i > 1) { const m = (i + j) >> 1; if (inView[m][0] <= hover) i = m; else j = m; }
        const a = inView[i], b = inView[j];
        const hy = y(hover);
        if (a && b && a[0] <= hover && b[0] >= hover && b[0] - a[0] <= 0.05) {
          const v = a[0] === b[0] ? a[1] : a[1] + ((hover - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
          const px = sx(v), right = px < x + w / 2;
          const label = `${v.toFixed(2)}‰`;
          body.push(
            <g key="readout" className="readout" pointerEvents="none">
              <circle cx={px} cy={hy} r={3.5} />
              <rect x={right ? px + 6 : px - 6 - label.length * 7} y={hy - 18} width={label.length * 7} height={15} rx={3} />
              <text x={right ? px + 9 : px - 9} y={hy - 7} textAnchor={right ? "start" : "end"}>{label}</text>
            </g>,
          );
        } else {
          body.push(<text key="readout" x={x + w / 2} y={hy - 6} textAnchor="middle" className="readout-gap" pointerEvents="none">no samples</text>);
        }
      }
      for (const v of [lo, (lo + hi) / 2, hi]) {
        body.push(<text key={`ax-${v}`} x={sx(v)} y={plotTop + plotH + 18} textAnchor="middle" className="axis-label">{v}</text>);
      }
    }
    return (
      <g key={c.id}>
        <defs><clipPath id={clip}><rect x={x} y={plotTop} width={w} height={plotH} /></clipPath></defs>
        <rect x={x} y={plotTop} width={w} height={plotH} className={c.type === "intervals" ? "column-bg nodata" : "column-bg"} />
        <g clipPath={`url(#${clip})`}>{body}</g>
        <rect x={x} y={plotTop} width={w} height={plotH} className="column-frame" />
        <defs><clipPath id={`${clip}-head`}><rect x={x} y={0} width={w} height={HEAD} /></clipPath></defs>
        <text x={x} y={HEAD - 24} className="column-head" clipPath={`url(#${clip}-head)`}>
          {c.short && c.label.length * 7 > w ? c.short : c.label}
          {c.type === "curve" && curveMark(c.series) && <tspan className="weak" dx={4}>{curveMark(c.series)!.glyph}</tspan>}
          <title>{c.type === "curve" && curveMark(c.series) ? `${c.label}: ${curveMark(c.series)!.note}` : c.label}</title>
        </text>
        {c.type === "curve" && <text x={x} y={HEAD - 9} className="column-sub">{c.unit}{c.reversed ? ", reversed" : ""}</text>}
        {c.type !== "curve" && c.sub && <text x={x} y={HEAD - 9} className="column-sub" clipPath={`url(#${clip}-head)`}>{c.sub}<title>{c.sub}</title></text>}
      </g>
    );
  });

  return (
    <div className="chart-wrap" ref={wrap}>
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        className="chart"
        role="group"
        aria-label={`Columns from ${view.from.toFixed(2)} to ${view.to.toFixed(2)} Ma. Scroll or drag to move through time; Ctrl or Command and scroll, or pinch, to zoom.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={(e) => { if (!drag.current) setHover(null); else endPointer(e); }}
      >
        <defs>
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" className="hatch-line" />
          </pattern>
        </defs>
        <g className="grid">
          {tk.values.map((v) => <line key={v} x1={AXIS} x2={size.w - RIGHT} y1={y(v)} y2={y(v)} />)}
        </g>
        {columnBodies}
        <g className="axis">
          <text x={AXIS - 10} y={HEAD - 24} textAnchor="end" className="column-head">Ma</text>
          {tk.values.map((v) => (
            <text key={v} x={AXIS - 10} y={y(v) + 4} textAnchor="end" className="axis-label">{v.toFixed(tk.digits)}</text>
          ))}
        </g>
        {hover !== null && (
          <g className="hover" pointerEvents="none">
            <line x1={AXIS} x2={size.w - RIGHT} y1={y(hover)} y2={y(hover)} />
            <rect x={2} y={y(hover) - 10} width={AXIS - 6} height={20} rx={3} />
            <text x={AXIS - 10} y={y(hover) + 4} textAnchor="end">{hover.toFixed(tk.digits + 2)}</text>
          </g>
        )}
      </svg>
    </div>
  );
}

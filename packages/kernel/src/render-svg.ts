/**
 * Minimal side-by-side column renderer — proof that one resolver feeds every column type.
 * Column types are chosen by data SHAPE (intervals, points, curve), never by scheme name.
 */
import type { Kernel, Resolved } from "./resolve.ts";
import type { Horizon, Unit } from "./model.ts";

export interface ChartSpec {
  model: string;
  region: string;
  from: number; // young edge, Ma
  to: number; // old edge, Ma
  title: string;
  columns: (
    | { type: "intervals"; scheme: string; label: string; rank?: string; colorBy?: "display" | "polarity" }
    | { type: "points"; horizons: string[]; label: string }
    | { type: "curve"; series: string; label: string; min: number; max: number }
  )[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function renderChart(k: Kernel, spec: ChartSpec): string {
  const top = 70, height = 880, left = 64;
  const widths = { intervals: 92, points: 290, curve: 230 };
  const y = (ma: number) => top + ((ma - spec.from) / (spec.to - spec.from)) * height;
  const opts = { model: spec.model, region: spec.region };
  const parts: string[] = [];
  let x = left;
  const notes: string[] = [];

  for (const col of spec.columns) {
    const w = widths[col.type];
    parts.push(`<text x="${x + w / 2}" y="${top - 14}" text-anchor="middle" font-weight="600">${esc(col.label)}</text>`);
    // Grey = no data in this column for this interval (never let a gap read as a value).
    parts.push(`<rect x="${x}" y="${top}" width="${w}" height="${height}" fill="${col.type === "intervals" ? "#ececec" : "none"}" stroke="#999"/>`);
    if (col.type === "intervals") {
      for (const u of k.ds.units.filter((u: Unit) => u.scheme === col.scheme && (!col.rank || u.rank === col.rank))) {
        const r = k.resolveUnit(u.id, opts);
        if (r.base.ma === undefined || r.top.ma === undefined) continue;
        const y0 = y(Math.max(r.top.ma, spec.from)), y1 = y(Math.min(r.base.ma, spec.to));
        if (y1 <= y0) continue;
        const pol = u.attributes?.polarity;
        const fill = col.colorBy === "polarity" ? (pol === "N" ? "#111" : "#fff") : (u.display?.color ?? "#fff");
        const ink = col.colorBy === "polarity" && pol === "N" ? "#fff" : "#111";
        parts.push(`<rect x="${x}" y="${y0}" width="${w}" height="${y1 - y0}" fill="${fill}" stroke="#555" stroke-width="0.6"><title>${esc(u.name)}: ${r.base.ma.toFixed(3)}–${r.top.ma.toFixed(3)} Ma</title></rect>`);
        if (y1 - y0 > 14) parts.push(`<text x="${x + w / 2}" y="${(y0 + y1) / 2 + 4}" text-anchor="middle" fill="${ink}">${esc(u.name)}</text>`);
      }
    } else if (col.type === "points") {
      const placed: { yy: number; label: string; ma: number }[] = [];
      for (const h of col.horizons) {
        const r: Resolved = k.resolve(h, opts);
        if (r.ma === undefined || r.ma < spec.from || r.ma > spec.to) continue;
        placed.push({ yy: y(r.ma), label: k.get<Horizon>(h).name, ma: r.ma });
      }
      placed.sort((a, b) => a.yy - b.yy);
      let last = -Infinity;
      for (const p of placed) {
        const ly = Math.max(p.yy, last + 15);
        last = ly;
        parts.push(`<line x1="${x}" x2="${x + 16}" y1="${p.yy}" y2="${p.yy}" stroke="#c0392b" stroke-width="2"/>`);
        parts.push(`<line x1="${x + 16}" x2="${x + 22}" y1="${p.yy}" y2="${ly}" stroke="#c0392b" stroke-width="0.8"/>`);
        parts.push(`<text x="${x + 25}" y="${ly + 4}" font-size="11">${esc(p.label)} · ${p.ma.toFixed(2)}</text>`);
      }
    } else {
      const s = k.resolveSeries(col.series, opts);
      if (s.warnings.length) notes.push(`${col.label}: ${s.why}; ${s.warnings.join("; ")}`);
      const sx = (v: number) => x + 8 + ((v - col.min) / (col.max - col.min)) * (w - 16);
      const pts = s.points.filter(([t]) => t >= spec.from && t <= spec.to).sort((a, b) => a[0] - b[0]);
      // Break the line across sampling gaps (> 0.05 Myr) rather than drawing data that doesn't exist.
      const d = pts.map(([t, v], i) => `${i && t - pts[i - 1][0] <= 0.05 ? "L" : "M"}${sx(v).toFixed(1)} ${y(t).toFixed(1)}`).join("");
      parts.push(`<path d="${d}" fill="none" stroke="#1f5fa8" stroke-width="0.8"/>`);
      for (const v of [col.min, (col.min + col.max) / 2, col.max]) {
        parts.push(`<text x="${sx(v)}" y="${top + height + 16}" text-anchor="middle" font-size="11">${v}</text>`);
      }
    }
    x += w + 10;
  }
  // Age axis.
  for (let ma = Math.ceil(spec.from); ma <= spec.to; ma++) {
    parts.push(`<line x1="${left - 6}" x2="${left}" y1="${y(ma)}" y2="${y(ma)}" stroke="#333"/>`);
    parts.push(`<text x="${left - 9}" y="${y(ma) + 4}" text-anchor="end" font-size="11">${ma}</text>`);
  }
  parts.push(`<text x="${left - 40}" y="${top - 14}" font-size="11">Ma</text>`);
  notes.push("Grey = no data loaded for that interval. Hover any block for its resolved ages.");
  const W = x + 10, H = top + height + 40 + notes.length * 16;
  notes.forEach((n, i) => parts.push(`<text x="${left}" y="${top + height + 36 + i * 16}" font-size="11" fill="#555">${esc(n)}</text>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif" font-size="12">
<rect width="100%" height="100%" fill="#fff"/>
<text x="${left}" y="28" font-size="16" font-weight="600">${esc(spec.title)}</text>
${parts.join("\n")}
</svg>`;
}

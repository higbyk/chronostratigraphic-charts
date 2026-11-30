/**
 * Loads the dataset into the kernel and computes "snapshots": everything the chart needs,
 * resolved under one (age model, region) pair. Snapshots are cached; switching back is free.
 */
import raw from "../../../data/paleogene.json";
import { Kernel, type Dataset, type Horizon, type Resolved, type Source, type TieMode, type Unit } from "@chrono/kernel";

export const dataset = raw as unknown as Dataset;
export const kernel = new Kernel(dataset);

const nameById = new Map<string, string>();
for (const x of [...dataset.horizons, ...dataset.units, ...dataset.frames, ...dataset.models, ...dataset.schemes, ...dataset.regions, ...dataset.series]) {
  nameById.set(x.id, x.name);
}
export const nameOf = (id: string) => nameById.get(id) ?? id;
export const sourceOf = (id: string) => dataset.sources.find((s) => s.id === id) as Source | undefined;
export const horizonOf = (id: string) => dataset.horizons.find((h) => h.id === id) as Horizon | undefined;
export const unitOf = (id: string) => dataset.units.find((u) => u.id === id) as Unit | undefined;

/** Replace ids inside kernel trace text with readable names. */
const idPattern = /\b(?:ics|gpts|pf|chemo|frame|model|region|cal|series):[A-Za-z0-9_.\-]+/g;
export const humanize = (text: string) => text.replace(idPattern, (id) => nameById.get(id) ?? id);

/** Models offered in the picker (the "as published" model only serves the Pleistocene regional demo). */
export const pickerModels = dataset.models.filter((m) => m.id !== "model:as-published");

export interface SeriesView { points: [number, number][]; why: string; warnings: string[] }
export interface GsspRow { horizon: string; chart?: number; implied?: number; impliedPm?: number; marker: string }
export interface Snapshot {
  key: string;
  units: Map<string, { base: Resolved; top: Resolved }>;
  horizons: Map<string, Resolved>;
  series: Map<string, SeriesView>;
  violations: { constraint: string; message: string }[];
  gssp: GsspRow[];
}

const cache = new Map<string, Snapshot>();

export function snapshot(model: string, region: string, ties: TieMode = "all"): Snapshot {
  const key = `${model}|${region}|${ties}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const opts = { model, region, ties };
  const units = new Map(dataset.units.map((u) => [u.id, { base: kernel.resolve(u.base, opts), top: kernel.resolve(u.top, opts) }]));
  const horizons = new Map(dataset.horizons.map((h) => [h.id, kernel.resolve(h.id, opts)]));
  const series = new Map(dataset.series.map((s) => [s.id, kernel.resolveSeries(s.id, opts)]));
  const gssp: GsspRow[] = [];
  for (const c of dataset.calibrations.filter((c) => c.source === "src:ics-gssp")) {
    const ev = kernel.evidence(c.horizon, opts).find((e) => e.calibration === c.id);
    if (!ev || ev.ma === undefined) continue;
    gssp.push({ horizon: c.horizon, chart: horizons.get(c.horizon)?.ma, implied: ev.ma, impliedPm: ev.pm, marker: c.note ?? "" });
  }
  gssp.sort((a, b) => (b.chart ?? 0) - (a.chart ?? 0));
  const snap: Snapshot = { key, units, horizons, series, violations: kernel.checkConstraints(opts), gssp };
  cache.set(key, snap);
  return snap;
}

/** A horizon's age under every model in the picker — the "same boundary, every scale" view. */
export function acrossModels(horizon: string, region: string, ties: TieMode = "all") {
  return pickerModels.map((m) => ({ model: m, r: kernel.resolve(horizon, { model: m.id, region, ties }) }));
}

export const fmtMa = (x: number | undefined, digits = 3) => (x === undefined ? "—" : x.toFixed(digits));

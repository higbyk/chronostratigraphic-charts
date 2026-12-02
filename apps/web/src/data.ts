/**
 * Loads datasets into the kernel and computes "snapshots": everything the chart needs, resolved under
 * one (age model, region, tie mode). Snapshots are cached; switching back is free.
 *
 * The Paleogene dataset is bundled. Extension datasets (the Geoscience Australia import) are fetched on
 * demand and merged; `dataset` and `kernel` are live bindings that change when one loads.
 */
import raw from "../../../data/paleogene.json";
import { Kernel, mergeDatasets, type AgeModel, type Dataset, type Horizon, type Resolved, type Scheme, type Source, type TieMode, type Unit } from "@chrono/kernel";

const base = raw as unknown as Dataset;
export let dataset: Dataset = base;
export let kernel = new Kernel(dataset);

const byId = new Map<string, { id: string; name?: string }>();
const index = () => {
  byId.clear();
  for (const list of [dataset.horizons, dataset.units, dataset.frames, dataset.models, dataset.schemes, dataset.regions, dataset.series, dataset.sources]) {
    for (const x of list) byId.set(x.id, x as { id: string; name?: string });
  }
};
index();

export const nameOf = (id: string) => byId.get(id)?.name ?? id;
export const sourceOf = (id: string) => byId.get(id) as Source | undefined;
export const horizonOf = (id: string) => byId.get(id) as Horizon | undefined;
export const unitOf = (id: string) => byId.get(id) as Unit | undefined;
export const schemeOf = (id: string | undefined) => (id ? (byId.get(id) as Scheme | undefined) : undefined);

/** Replace ids inside kernel trace text with readable names. */
const idPattern = /\b(?:ics|gpts|pf|chemo|frame|model|region|cal|series|scheme|ga):[A-Za-z0-9_.\-/~']+/g;
export const humanize = (text: string) => text.replace(idPattern, (id) => byId.get(id)?.name ?? id);

/** Models offered in the picker (the "as published" model only serves the Pleistocene regional demo). */
export const pickerModels = (): AgeModel[] => dataset.models.filter((m) => m.id !== "model:as-published");

// ---------------------------------------------------------------- extensions
export interface Extension { id: string; label: string; size: string; url: () => Promise<{ default: unknown }> }
export const EXTENSIONS: Extension[] = [
  { id: "ga", label: "Australia (Geoscience Australia)", size: "1.3 MB", url: () => import("../../../data/ga-australia.json") },
];
const loaded = new Set<string>();
export const isLoaded = (id: string) => loaded.has(id);
export const loadedKey = () => [...loaded].sort().join(",");

export async function loadExtension(id: string) {
  if (loaded.has(id)) return;
  const ext = EXTENSIONS.find((e) => e.id === id);
  if (!ext) throw new Error(`unknown extension ${id}`);
  const mod = await ext.url();
  dataset = mergeDatasets(dataset, mod.default as Dataset);
  kernel = new Kernel(dataset);
  loaded.add(id);
  index();
  cache.clear();
}

/** Schemes from loaded extensions, for the column picker. */
export const extensionSchemes = () => dataset.schemes.filter((s) => !base.schemes.some((b) => b.id === s.id));

// ---------------------------------------------------------------- regions
/**
 * A regional zonation is resolved in its own region, unless the reader picked a region inside it
 * (then the narrower choice wins). A column for Australia therefore still shows when the chart's
 * region is "Low latitudes", and asking for the Gippsland Basin picks Gippsland calibrations.
 */
export function regionForScheme(schemeId: string | undefined, selected: string): string {
  const s = schemeOf(schemeId);
  if (!s) return selected;
  return kernel.regionChain(selected).includes(s.region) ? selected : s.region;
}

// ---------------------------------------------------------------- snapshots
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
  const key = `${model}|${region}|${ties}|${loadedKey()}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const opts = { model, region, ties };
  const at = (schemeId?: string) => ({ ...opts, region: regionForScheme(schemeId, region) });
  const units = new Map(dataset.units.map((u) => [u.id, { base: kernel.resolve(u.base, at(u.scheme)), top: kernel.resolve(u.top, at(u.scheme)) }]));
  const horizons = new Map(dataset.horizons.map((h) => [h.id, kernel.resolve(h.id, at(h.scheme))]));
  const series = new Map(dataset.series.map((s) => [s.id, kernel.resolveSeries(s.id, at(s.scheme))]));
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
  const r = regionForScheme(horizonOf(horizon)?.scheme, region);
  return pickerModels().map((m) => ({ model: m, r: kernel.resolve(horizon, { model: m.id, region: r, ties }) }));
}

export const fmtMa = (x: number | undefined, digits = 3) => (x === undefined ? "—" : x.toFixed(digits));

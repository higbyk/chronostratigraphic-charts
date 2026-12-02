/**
 * Age resolution: turns calibrations into ages under a chosen AgeModel and region.
 *
 * Order of evidence for a horizon H under model M, region R:
 *   1. An anchor for H in one of M's frames (first frame wins).
 *   2. Calibrations of H whose region is R or an ancestor of R (nearest region first,
 *      then M.prefer source order, then status). The first that evaluates wins; the
 *      rest are kept as `alternatives` so disagreement stays visible.
 *   3. If H has only calibrations in regions *below* R (e.g. asking "global" for a
 *      diachronous datum), no single age is invented: each regional age is returned
 *      as an alternative, with a warning.
 *
 * Ages published in a frame that is not part of M are converted through tie points:
 * horizons that have an age in that frame AND can be resolved under M. Zero ties → not
 * converted; one tie → constant offset; two or more → piecewise-linear between ties.
 *
 * Uncertainty (± values, treated as 1σ-like half-widths) is propagated with simple
 * rules: linear interpolation of endpoint ±, quadrature for independent terms. Good
 * enough to show; a production kernel would do Monte Carlo.
 */
import type { AgeModel, Anchor, Calibration, Dataset, Frame, Id, Position, Series } from "./model.ts";

export interface Step {
  what: string; // human-readable explanation of one link in the chain
  source?: Id;
}

export interface Resolved {
  horizon: Id;
  ma?: number;
  pm?: number;
  region: Id;
  trace: Step[];
  warnings: string[];
  alternatives: Resolved[];
  /** Set when a converted age lands exactly on a tie point: the horizon takes that tie's age and has no independent calibration in this model. */
  pinnedTo?: Id;
}

/**
 * Which horizons may serve as tie points when converting between frames.
 * "all": any horizon a frame dates (reversals, plus boundaries and events the authors placed).
 * "reversals": polarity reversals only — the classic within-chron interpolation.
 */
export type TieMode = "all" | "reversals";

export interface ResolveOptions {
  model: Id;
  region?: Id; // default "region:global"
  ties?: TieMode; // default "all"
}

interface Ctx {
  model: AgeModel;
  region: Id;
  stack: Set<Id>; // cycle guard
  blockFrames: Set<Id>; // frames we may not convert from (guards tie-point recursion)
  ties: TieMode;
}

export class Kernel {
  readonly ds: Dataset;
  private byId = new Map<Id, unknown>();
  private calsByHorizon = new Map<Id, Calibration[]>();
  private frameCache = new Map<Id, Map<Id, Anchor>>();

  constructor(ds: Dataset) {
    this.ds = ds;
    const all = [
      ...ds.sources, ...ds.regions, ...ds.schemes, ...ds.units, ...ds.horizons,
      ...ds.calibrations, ...ds.frames, ...ds.models, ...ds.series, ...ds.constraints,
    ];
    for (const x of all) {
      if (this.byId.has(x.id)) throw new Error(`duplicate id ${x.id}`);
      this.byId.set(x.id, x);
    }
    const add = (c: Calibration) => {
      const list = this.calsByHorizon.get(c.horizon) ?? [];
      list.push(c);
      this.calsByHorizon.set(c.horizon, list);
    };
    for (const c of ds.calibrations) {
      add(c);
      // "Coeval" is symmetric: if A is at the level of B, B is at the level of A.
      if (c.position.kind === "coeval") {
        add({ ...c, id: `${c.id}~reverse`, horizon: c.position.ref, position: { kind: "coeval", ref: c.horizon } });
      }
    }
    this.validate();
  }

  get<T>(id: Id): T {
    const x = this.byId.get(id);
    if (!x) throw new Error(`unknown id ${id}`);
    return x as T;
  }

  /** Referential integrity + provenance: every reference resolves, every assertion has a source. */
  private validate(): void {
    const ds = this.ds;
    const need = (id: Id | undefined, where: string) => {
      if (id !== undefined && !this.byId.has(id)) throw new Error(`${where}: unknown reference ${id}`);
    };
    for (const u of ds.units) { need(u.scheme, u.id); need(u.parent, u.id); need(u.base, u.id); need(u.top, u.id); }
    for (const c of ds.calibrations) {
      need(c.horizon, c.id); need(c.region, c.id); need(c.source, c.id);
      const p = c.position;
      if (p.kind === "age") need(p.frame, c.id);
      if (p.kind === "between") { need(p.older, c.id); need(p.younger, c.id); }
      if (p.kind === "offset" || p.kind === "coeval") need(p.ref, c.id);
    }
    for (const f of ds.frames) { need(f.extends, f.id); for (const a of f.anchors) { need(a.horizon, f.id); need(a.source, f.id); } }
    for (const m of ds.models) { for (const f of m.frames) need(f, m.id); for (const s of m.prefer ?? []) need(s, m.id); }
    for (const s of ds.series) { need(s.frame, s.id); need(s.source, s.id); need(s.region, s.id); need(s.scheme, s.id); }
    for (const h of ds.horizons) need(h.scheme, h.id);
    for (const k of ds.constraints) { need(k.a, k.id); need(k.b, k.id); need(k.source, k.id); }
    for (const r of ds.regions) need(r.parent, r.id);
    for (const s of ds.schemes) { need(s.source, s.id); need(s.region, s.id); }
    for (const u of ds.units) {
      const sch = this.get<{ attributes?: Record<string, string> }>(u.scheme);
      for (const [k, v] of Object.entries(u.attributes ?? {})) {
        const t = sch.attributes?.[k];
        if (!t) throw new Error(`${u.id}: attribute ${k} not declared by scheme ${u.scheme}`);
        if (typeof v !== t) throw new Error(`${u.id}: attribute ${k} should be ${t}`);
      }
    }
  }

  /** Region chain from the region itself up to global. */
  regionChain(id: Id): Id[] {
    const out: Id[] = [];
    let r: Id | undefined = id;
    while (r) { out.push(r); r = this.get<{ parent?: Id }>(r).parent; }
    return out;
  }

  /** Anchors of a frame, including inherited ones (child entries win). */
  frameAnchors(frameId: Id): Map<Id, Anchor> {
    const hit = this.frameCache.get(frameId);
    if (hit) return hit;
    const f = this.get<Frame>(frameId);
    const out = new Map<Id, Anchor>(f.extends ? this.frameAnchors(f.extends) : []);
    for (const a of f.anchors) out.set(a.horizon, a);
    this.frameCache.set(frameId, out);
    return out;
  }

  private modelAnchor(model: AgeModel, h: Id): { a: Anchor; frame: Id } | undefined {
    for (const f of model.frames) {
      const a = this.frameAnchors(f).get(h);
      if (a) return { a, frame: f };
    }
    return undefined;
  }

  resolve(h: Id, opts: ResolveOptions): Resolved {
    return this.resolveIn(h, this.ctx(opts));
  }

  private ctx(opts: ResolveOptions, stack: Id[] = []): Ctx {
    return { model: this.get<AgeModel>(opts.model), region: opts.region ?? "region:global", stack: new Set(stack), blockFrames: new Set(), ties: opts.ties ?? "all" };
  }

  private resolveIn(h: Id, ctx: Ctx): Resolved {
    const out: Resolved = { horizon: h, region: ctx.region, trace: [], warnings: [], alternatives: [] };
    if (ctx.stack.has(h)) { out.warnings.push(`cycle detected at ${h}`); return out; }
    ctx.stack.add(h);
    try {
      // 1. Anchor in the model.
      const anc = this.modelAnchor(ctx.model, h);
      if (anc) {
        out.ma = anc.a.ma; out.pm = anc.a.pm;
        out.trace.push({ what: `${h} = ${anc.a.ma} Ma (anchor in ${anc.frame})`, source: anc.a.source });
        return out;
      }
      // 2. Calibrations in the requested region or its ancestors.
      const cals = this.calsByHorizon.get(h) ?? [];
      const chain = this.regionChain(ctx.region);
      const prefer = ctx.model.prefer ?? [];
      const rank = (c: Calibration) => [
        chain.indexOf(c.region),
        prefer.includes(c.source) ? prefer.indexOf(c.source) : prefer.length,
        c.status === "accepted" ? 0 : c.status === "provisional" ? 1 : 2,
      ];
      const usable = cals.filter((c) => chain.includes(c.region)).sort((a, b) => {
        const ra = rank(a), rb = rank(b);
        for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
        return 0;
      });
      for (const c of usable) {
        const r = this.evaluate(c, ctx);
        if (r.ma === undefined) { out.warnings.push(...r.warnings); continue; }
        if (out.ma === undefined) {
          out.ma = r.ma; out.pm = r.pm; out.trace = r.trace; out.pinnedTo = r.pinnedTo; out.warnings.push(...r.warnings);
        } else {
          out.alternatives.push(r);
        }
      }
      if (out.ma !== undefined) return out;

      // 3. Only regional calibrations below the requested region: report them, invent nothing.
      const below = cals.filter((c) => !chain.includes(c.region) && this.regionChain(c.region).includes(ctx.region));
      if (below.length) {
        for (const c of below) out.alternatives.push(this.evaluate(c, { ...ctx, region: c.region }));
        const ages = out.alternatives.filter((a) => a.ma !== undefined).map((a) => a.ma as number);
        const spread = ages.length > 1 ? Math.max(...ages) - Math.min(...ages) : 0;
        out.warnings.push(
          `no ${ctx.region} age for ${h}: ${below.length} regional calibration(s)` +
            (spread ? `, spread ${spread.toFixed(2)} Myr (diachronous)` : "") + "; choose a region",
        );
      } else if (!cals.length) {
        out.warnings.push(`no anchor or calibration for ${h} under ${ctx.model.id}`);
      }
      return out;
    } finally {
      ctx.stack.delete(h);
    }
  }

  private evaluate(c: Calibration, ctx: Ctx): Resolved {
    const out: Resolved = { horizon: c.horizon, region: c.region, trace: [], warnings: [], alternatives: [] };
    const p: Position = c.position;
    const sub = (h: Id) => this.resolveIn(h, { ...ctx, region: c.region === "region:global" ? ctx.region : c.region });
    if (p.kind === "age") {
      if (ctx.model.frames.includes(p.frame)) {
        out.ma = p.ma; out.pm = p.pm;
        out.trace.push({ what: `${c.horizon} = ${p.ma} Ma as published in ${p.frame}`, source: c.source });
        return out;
      }
      const conv = this.convert(p.ma, p.frame, ctx);
      if (conv.ma === undefined) {
        out.warnings.push(`${c.id}: ${p.ma} Ma in ${p.frame} cannot be converted to ${ctx.model.id} (${conv.why})`);
        return out;
      }
      out.ma = conv.ma;
      out.pm = p.pm !== undefined ? p.pm * conv.slope : undefined;
      out.pinnedTo = conv.pinnedTo;
      out.trace.push({ what: `${c.horizon} = ${p.ma} Ma in ${p.frame}`, source: c.source });
      out.trace.push({ what: `re-aged to ${round(conv.ma)} Ma: ${conv.why}` });
      out.warnings.push(...conv.warnings);
      return out;
    }
    if (p.kind === "between") {
      const a = sub(p.older), b = sub(p.younger);
      if (a.ma === undefined || b.ma === undefined) { out.warnings.push(`${c.id}: reference not resolvable`, ...a.warnings, ...b.warnings); return out; }
      out.ma = a.ma - p.fraction * (a.ma - b.ma);
      out.pm = quad(lerp(a.pm ?? 0, b.pm ?? 0, p.fraction), p.pm ?? 0);
      out.trace.push(...a.trace, ...b.trace, {
        what: `${c.horizon} at ${p.fraction} of the way from ${p.older} to ${p.younger} → ${round(out.ma)} Ma`, source: c.source,
      });
      out.warnings.push(...a.warnings, ...b.warnings);
      return out;
    }
    if (p.kind === "offset") {
      const r = sub(p.ref);
      if (r.ma === undefined) { out.warnings.push(`${c.id}: reference not resolvable`, ...r.warnings); return out; }
      out.ma = r.ma - p.myr;
      out.pm = quad(r.pm ?? 0, p.pm ?? 0);
      out.trace.push(...r.trace, { what: `${c.horizon} is ${Math.abs(p.myr)} Myr ${p.myr > 0 ? "above" : "below"} ${p.ref} → ${round(out.ma)} Ma`, source: c.source });
      out.warnings.push(...r.warnings);
      return out;
    }
    // coeval
    const r = sub(p.ref);
    if (r.ma === undefined) { out.warnings.push(`${c.id}: reference not resolvable`, ...r.warnings); return out; }
    out.ma = r.ma; out.pm = r.pm;
    out.trace.push(...r.trace, { what: `${c.horizon} is coeval with ${p.ref}`, source: c.source });
    out.warnings.push(...r.warnings);
    return out;
  }

  /** Tie points between a foreign frame and the model: horizons aged in both. */
  private ties(frameId: Id, ctx: Ctx): Tie[] {
    const inner: Ctx = { ...ctx, stack: new Set(ctx.stack), blockFrames: new Set([...ctx.blockFrames, frameId]) };
    const out: Tie[] = [];
    for (const [h, a] of this.frameAnchors(frameId)) {
      if (ctx.ties === "reversals" && this.get<{ kind: string }>(h).kind !== "reversal") continue;
      const r = this.resolveIn(h, inner);
      if (r.ma !== undefined) out.push({ from: a.ma, to: r.ma, horizon: h });
    }
    return out.sort((x, y) => x.from - y.from);
  }

  private convert(ma: number, frameId: Id, ctx: Ctx): Conversion {
    if (ctx.blockFrames.has(frameId)) return { slope: 1, why: "conversion blocked to avoid recursion", warnings: [] };
    return convertWithTies(ma, this.ties(frameId, ctx), frameId, ctx.model.id);
  }

  /**
   * What the calibrations alone imply for a horizon, ignoring any anchor the model has for it.
   * Comparing this with `resolve` shows where a chart's stated age and its own evidence disagree.
   */
  evidence(h: Id, opts: ResolveOptions): (Resolved & { calibration: Id })[] {
    const ctx = this.ctx(opts, [h]);
    const chain = this.regionChain(ctx.region);
    return (this.calsByHorizon.get(h) ?? [])
      .filter((c) => chain.includes(c.region))
      .map((c) => ({ ...this.evaluate(c, ctx), calibration: c.id }));
  }

  /** Base and top of a unit. */
  resolveUnit(unitId: Id, opts: ResolveOptions): { unit: Id; base: Resolved; top: Resolved } {
    const u = this.get<{ base: Id; top: Id }>(unitId);
    return { unit: unitId, base: this.resolve(u.base, opts), top: this.resolve(u.top, opts) };
  }

  /** A curve re-aged into the model's time. */
  resolveSeries(seriesId: Id, opts: ResolveOptions): { points: [number, number][]; why: string; warnings: string[] } {
    const s = this.get<Series>(seriesId);
    const model = this.get<AgeModel>(opts.model);
    if (model.frames.includes(s.frame)) return { points: s.points, why: `native frame ${s.frame} is part of the model`, warnings: [] };
    const ctx = this.ctx(opts);
    const warnings = new Set<string>();
    let why = "";
    const pts: [number, number][] = [];
    const ties = this.ties(s.frame, ctx); // once per series, not per point
    for (const [x, y] of s.points) {
      const c = convertWithTies(x, ties, s.frame, model.id);
      if (c.ma === undefined) return { points: s.points, why: `shown on native ages: ${c.why}`, warnings: [c.why] };
      c.warnings.forEach((w) => warnings.add(w.replace(/^[\d.]+ Ma lies/, "some points lie")));
      why = c.why;
      pts.push([c.ma, y]);
    }
    return { points: pts, why, warnings: [...warnings] };
  }

  /** Check every constraint under a model; return the violations. */
  checkConstraints(opts: ResolveOptions): { constraint: Id; message: string }[] {
    const out: { constraint: Id; message: string }[] = [];
    for (const k of this.ds.constraints) {
      const a = this.resolve(k.a, opts), b = this.resolve(k.b, opts);
      if (a.ma === undefined || b.ma === undefined) continue;
      const bad = k.kind === "not-older-than" ? a.ma > b.ma + 1e-9 : a.ma < b.ma - 1e-9;
      if (bad) {
        out.push({
          constraint: k.id,
          message: `${k.a} (${round(a.ma)} Ma) is ${k.kind === "not-older-than" ? "older" : "younger"} than ${k.b} (${round(b.ma)} Ma) by ${round(Math.abs(a.ma - b.ma))} Myr — ${k.note}`,
        });
      }
    }
    // Implicit rule for every unit: its base is older than its top.
    for (const u of this.ds.units) {
      const b = this.resolve(u.base, opts), t = this.resolve(u.top, opts);
      if (b.ma !== undefined && t.ma !== undefined && b.ma <= t.ma) {
        out.push({ constraint: `unit-order:${u.id}`, message: `${u.id}: base (${round(b.ma)} Ma) is not older than top (${round(t.ma)} Ma)` });
      }
    }
    return out;
  }
}

interface Tie { from: number; to: number; horizon: Id }
interface Conversion { ma?: number; slope: number; why: string; warnings: string[]; pinnedTo?: Id }

/** Map an age from a foreign frame into the model using tie points (see file header). */
function convertWithTies(ma: number, t: Tie[], frameId: Id, modelId: Id): Conversion {
  const warnings: string[] = [];
  if (t.length === 0) return { slope: 1, why: `no tie points between ${frameId} and ${modelId}`, warnings };
  // Exactly on a tie point: the horizon is equated with it, not independently placed.
  const at = t.find((x) => Math.abs(x.from - ma) < 1e-9);
  if (at) {
    return { ma: at.to, slope: 1, why: `pinned to ${at.horizon}: in ${frameId} it sits exactly at that horizon, so it takes that horizon's age and has no independent calibration in ${modelId}`, warnings, pinnedTo: at.horizon };
  }
  if (t.length === 1) {
    const d = t[0].to - t[0].from;
    warnings.push(`single tie point (${t[0].horizon}); applied a constant ${d >= 0 ? "+" : ""}${round(d)} Myr shift`);
    return { ma: ma + d, slope: 1, why: `offset via ${t[0].horizon}`, warnings };
  }
  for (let i = 1; i < t.length; i++) {
    if (t[i].to <= t[i - 1].to) warnings.push(`tie points ${t[i - 1].horizon} and ${t[i].horizon} are out of order in ${modelId}`);
  }
  let i = t.findIndex((x) => x.from >= ma);
  if (i === -1 || (i === 0 && t[0].from !== ma)) {
    const end = i === -1 ? t[t.length - 1] : t[0];
    warnings.push(`${ma} Ma lies outside the tie points of ${frameId}; extrapolated with the shift at ${end.horizon}`);
    return { ma: ma + (end.to - end.from), slope: 1, why: `extrapolated beyond ${end.horizon}`, warnings };
  }
  if (i === 0) i = 1;
  const lo = t[i - 1], hi = t[i];
  const f = (ma - lo.from) / (hi.from - lo.from);
  const slope = (hi.to - lo.to) / (hi.from - lo.from);
  return { ma: lo.to + f * (hi.to - lo.to), slope, why: `linear between ties ${lo.horizon} and ${hi.horizon} (${round(f)} of the way)`, warnings };
}

export const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const quad = (...xs: number[]) => {
  const s = Math.sqrt(xs.reduce((t, x) => t + x * x, 0));
  return s === 0 ? undefined : s;
};

/**
 * TimeScale Creator datapack importer (plain-text datapacks only).
 *
 * A datapack is a tab-separated text file (layout per TimeScale Creator's "file_format_guide.txt"):
 *   - header properties: "format version:<TAB>1.3", "age units:<TAB>Ma", "date:", "SetTop:" …
 *   - parent–child lines:  "Parent<TAB>:<TAB>Child 1<TAB>Child 2[<TAB>options…]"
 *   - column blocks:       "Name<TAB>type<TAB>[width]<TAB>[r/g/b]<TAB>[notitle]<TAB>[on|off]<TAB>[popup]",
 *     then entry lines that start with a TAB, ending at a blank line.
 *
 * Entry layouts:
 *   block   <TAB>LABEL<TAB>AGE[<TAB>linestyle<TAB>popup]        an entry's AGE is its BASE; its top is the
 *                                                               previous entry's age; "TOP" starts a new run
 *   chron   <TAB>POLARITY<TAB>[LABEL]<TAB>AGE[<TAB>popup]       same base/top rule; series lines
 *   facies  <TAB>LITHOLOGY<TAB>[LABEL]<TAB>AGE[<TAB>popup]      ("NAME<TAB>PRIMARY…") start a new series
 *   event   FAD | LAD | EVENTS sub-headers, then <TAB>LABEL<TAB>AGE[<TAB>linestyle<TAB>popup]
 *   range   <TAB>LABEL<TAB>AGE<TAB>[abundance]                  several lines per taxon
 *   point   <TAB>AGE<TAB>VALUE
 *
 * Mapping into the kernel (calibrations, not ages): every imported column becomes a Scheme; boundaries and
 * events become Horizons (tagged with their scheme) calibrated at their age in the datapack's own frame;
 * block/chron/facies entries become Units (facies series become Group units with the formations inside);
 * range columns give a base and a top bioevent per taxon; point columns become Series. Sequence, trend,
 * transect, freehand, blank and overlay columns are skipped and counted in the report.
 *
 * Written from the published file layout; it shares no code with TimeScale Creator. Encrypted datapacks
 * are not supported, by design.
 */
import type { Anchor, Calibration, Dataset, Frame, Horizon, Region, Scheme, Series, Source, Unit } from "@chrono/kernel";

export interface ImportOptions {
  /** Namespace for every id created, e.g. "ga". */
  ns: string;
  /** The source record every assertion will cite. */
  source: Source;
  /** The datapack's frame (its age model). `extends` inherits anchors from a frame the kernel knows. */
  frame: { id: string; name: string; extends?: string };
  /**
   * Build the frame's anchors from one of the datapack's own block columns (usually its stage column),
   * so imported ages convert to other age models through boundaries the kernel already has.
   * `labels` maps an entry label in that column to a kernel horizon id for that entry's base.
   */
  anchorsFrom?: { column: string; labels: Record<string, string> };
  /** Region for columns that name no narrower one. */
  region: { id: string; name: string; parent: string };
  /** Only import columns under these top-level groups (by exact name). Default: everything. */
  includeRoots?: string[];
  /** Only import columns with at least one age inside [young, old] Ma. */
  window?: [number, number];
  /** With `window`: also drop units, events and boundaries that lie wholly outside it. */
  trim?: boolean;
  release: { id: string; title: string; version: string; issued: string };
  /** Also add an age model that reads ages exactly as the datapack publishes them. */
  model?: { id: string; name: string };
}

export interface ImportReport {
  properties: Record<string, string>;
  columns: Record<string, number>;
  imported: Record<string, number>;
  skipped: Record<string, number>;
  trimmed: number;
  outsideRoots: number;
  outsideWindow: number;
  anchors: number;
  counts: { schemes: number; units: number; horizons: number; calibrations: number; series: number; regions: number };
  minAge: number;
  maxAge: number;
  warnings: string[];
}

interface Entry { cells: string[]; series: number; sub: string | null; lineNo: number }
interface ColumnBlock { name: string; type: string; color?: string; popup?: string; entries: Entry[]; series: { name: string; popup: string }[]; lineNo: number }

const KNOWN_TYPES = new Set(["block", "chron", "chron-only", "facies", "event", "range", "point", "sequence", "trend", "transect", "freehand", "blank"]);
const SKIP_TYPES = new Set(["sequence", "trend", "transect", "freehand", "blank"]);
const isType = (s: string | undefined) => !!s && (KNOWN_TYPES.has(s.trim().toLowerCase()) || /overlay/i.test(s));
const BIO_WORDS = /zon|biostrat|palyn|spore|pollen|dinofl|dinocyst|foram|nanno|radiolar|conodont|ammon|graptol|ostrac|diatom|acritarch|chitinozo|brachiopod|trilobit|fossil|datum/i;

const slug = (s: string) => s.normalize("NFKD").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 80) || "unnamed";
const clean = (s: string | undefined) => (s ?? "").replace(/^"|"$/g, "").replace(/""/g, '"').replace(/\s+/g, " ").trim();
const num = (s: string | undefined) => (s !== undefined && s.trim() !== "" && !Number.isNaN(Number(s)) ? Number(s) : undefined);
const rgbToHex = (rgb?: string) => {
  const m = rgb?.trim().match(/^(\d{1,3})\/(\d{1,3})\/(\d{1,3})$/);
  return m ? `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}` : undefined;
};
/** Popups are HTML; keep plain text only. */
const plain = (s: string | undefined) => clean(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** Split the file into header properties, parent–child links and column blocks. */
export function parseDatapack(text: string) {
  const properties: Record<string, string> = {};
  const parents = new Map<string, string>(); // child → parent
  const blocks: ColumnBlock[] = [];
  const warnings: string[] = [];
  let cur: ColumnBlock | null = null;
  let sub: string | null = null;
  const close = () => { if (cur) blocks.push(cur); cur = null; sub = null; };

  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { close(); return; }
    const cells = line.split("\t");
    const head = cells[0]?.trim() ?? "";

    if (!cur && /:$/.test(head) && cells.length >= 2 && !line.includes("\t:\t")) {
      properties[head.slice(0, -1).toLowerCase()] = clean(cells[1]);
      return;
    }
    if (line.includes("\t:\t")) {
      close();
      const parent = clean(line.split("\t:\t")[0]);
      for (const child of (line.split("\t:\t")[1] ?? "").split("\t").map(clean)) {
        // Children end where column options begin (a width, a colour, on/off, notitle or a popup).
        if (!child || num(child) !== undefined || rgbToHex(child) || /^(on|off|notitle)$/i.test(child)) break;
        parents.set(child, parent);
      }
      return;
    }
    if (cur) {
      const c: ColumnBlock = cur;
      // Columns we never import (freehand drawings, transects, overlays…) carry their own sub-syntax: swallow it.
      if ((SKIP_TYPES.has(c.type) || /overlay/.test(c.type)) && !(head && isType(cells[1]))) return;
      const seriesCol = c.type === "facies" || c.type.startsWith("chron");
      // Series header inside a chron/facies column: "NAME<TAB>PRIMARY…", or a blank name with PRIMARY.
      if (seriesCol && ((head && !isType(cells[1])) || (!head && /^(primary|secondary|default)$/i.test(cells[1]?.trim() ?? "")))) {
        c.series.push({ name: head, popup: plain(cells[4]) });
        return;
      }
      if (!head) { c.entries.push({ cells, series: c.series.length - 1, sub, lineNo: idx + 1 }); return; }
      if (c.type === "event" && /^(FAD|LAD|EVENTS?)$/i.test(head) && !isType(cells[1])) { sub = head.toUpperCase(); return; }
      // A point column's display line ("nopoints<TAB>line<TAB>…") carries no data.
      if (c.type === "point" && !isType(cells[1])) return;
    }
    if (head && isType(cells[1])) {
      close();
      cur = { name: clean(cells[0]), type: clean(cells[1]).toLowerCase(), color: rgbToHex(cells[3]), popup: plain(cells[6]), entries: [], series: [], lineNo: idx + 1 };
      return;
    }
    warnings.push(`line ${idx + 1}: not understood, skipped`);
  });
  close();
  return { properties, parents, blocks, warnings };
}

/** Convert a parsed datapack into a kernel Dataset extension, with a report of what was and wasn't imported. */
export function importDatapack(text: string, o: ImportOptions): { dataset: Dataset; report: ImportReport } {
  const { properties, parents, blocks, warnings } = parseDatapack(text);
  const report: ImportReport = {
    properties, columns: {}, imported: {}, skipped: {}, trimmed: 0, outsideRoots: 0, outsideWindow: 0, anchors: 0, warnings,
    counts: { schemes: 0, units: 0, horizons: 0, calibrations: 0, series: 0, regions: 0 }, minAge: Infinity, maxAge: -Infinity,
  };
  if (properties["age units"] && !/^ma$/i.test(properties["age units"])) warnings.push(`age units are "${properties["age units"]}", not Ma; ages imported unchanged`);

  const pathOf = (name: string) => { const p: string[] = []; let c = parents.get(name); while (c && !p.includes(c)) { p.unshift(c); c = parents.get(c); } return p; };
  const regions = new Map<string, Region>([[o.region.id, { id: o.region.id, name: o.region.name, parent: o.region.parent }]]);
  const schemes: Scheme[] = [], units: Unit[] = [], series: Series[] = [];
  const horizons = new Map<string, Horizon>();
  const calibrations: Calibration[] = [];
  const used = new Set<string>();
  const uniq = (id: string) => { let x = id, n = 2; while (used.has(x)) x = `${id}~${n++}`; used.add(x); return x; };

  /**
   * Basins named on a column's path become nested regions below the default region
   * (e.g. Australia → Bonaparte Basin → Vulcan Sub-basin). The innermost one is the column's region.
   */
  const BASIN = /((?:[A-Z][\w'’.\-]*\s+)*?[A-Z][\w'’.\-]*\s+(?:Sub-basin|Basin))\b/;
  const QUALIFIER = /^(?:General|Overall|Offshore|Onshore|Northern|Southern|Eastern|Western|Central|Greater|High-resolution|The)\s+/;
  const regionFor = (name: string) => {
    let parent = o.region.id;
    for (const part of [...pathOf(name), name]) {
      const m = part.replace(/\s*\(.*$/, "").match(BASIN);
      if (!m) continue;
      let label = m[1].trim();
      while (QUALIFIER.test(label)) label = label.replace(QUALIFIER, "");
      label = label.replace(/(?<!-)\bbasin\b/, "Basin").replace(/Sub-Basin\b/, "Sub-basin");
      const id = `region:${o.ns}-${slug(label).toLowerCase()}`;
      if (id === parent) continue;
      if (!regions.has(id)) regions.set(id, { id, name: label, parent });
      parent = id;
    }
    return parent;
  };
  const kindFor = (name: string, type: string) => {
    if (type.startsWith("chron")) return "magnetostratigraphic";
    if (type === "facies") return "lithostratigraphic";
    const text = [...pathOf(name), name].join(" / ");
    if (BIO_WORDS.test(text)) return "biostratigraphic";
    if (/lithostrat|formation|group/i.test(text)) return "lithostratigraphic";
    return type === "event" ? "events" : "other";
  };
  const agesOf = (b: ColumnBlock) => b.entries.map((e) => num(b.type === "point" ? e.cells[1] : b.type === "facies" || b.type.startsWith("chron") ? e.cells[3] : e.cells[2])).filter((x): x is number => x !== undefined);

  // Frame anchors from the datapack's own stage column, before any filtering.
  const anchors: Anchor[] = [];
  if (o.anchorsFrom) {
    const col = blocks.find((b) => b.name === o.anchorsFrom!.column && b.type === "block");
    if (!col) warnings.push(`anchor column "${o.anchorsFrom.column}" not found`);
    for (const e of col?.entries ?? []) {
      const h = o.anchorsFrom.labels[clean(e.cells[1])];
      const ma = num(e.cells[2]);
      if (h && ma !== undefined) anchors.push({ horizon: h, ma, source: o.source.id });
    }
    report.anchors = anchors.length;
  }

  for (const b of blocks) {
    report.columns[b.type] = (report.columns[b.type] ?? 0) + 1;
    const path = pathOf(b.name);
    if (o.includeRoots && !o.includeRoots.includes(path[0] ?? b.name)) { report.outsideRoots++; continue; }
    if (SKIP_TYPES.has(b.type) || /overlay/.test(b.type)) { report.skipped[b.type] = (report.skipped[b.type] ?? 0) + 1; continue; }
    if (o.window && !agesOf(b).some((a) => a >= o.window![0] && a <= o.window![1])) { report.outsideWindow++; continue; }

    report.imported[b.type] = (report.imported[b.type] ?? 0) + 1;
    const col = slug(b.name);
    const region = regionFor(b.name);
    const isChron = b.type.startsWith("chron"), isFacies = b.type === "facies";
    const schemeId = uniq(`scheme:${o.ns}:${col}`);
    const scheme: Scheme = {
      id: schemeId, name: b.name, kind: kindFor(b.name, b.type),
      ranks: isFacies ? ["Group", "Unit"] : isChron ? ["Chron"] : b.type === "block" ? ["Interval"] : [],
      region, source: o.source.id,
      attributes: isChron ? { polarity: "string" } : isFacies ? { lithology: "string" } : {},
    };
    if (path.length) scheme.path = path;
    const notes = [b.popup, ...b.series.map((x) => x.popup)].filter(Boolean).join(" ").slice(0, 1200);
    if (notes) scheme.notes = notes;
    schemes.push(scheme);
    const calibrate = (horizon: string, ma: number, note?: string) => {
      calibrations.push({ id: uniq(`cal:${horizon}`), horizon, region, source: o.source.id, status: "accepted", position: { kind: "age", ma, frame: o.frame.id }, ...(note ? { note } : {}) });
      report.minAge = Math.min(report.minAge, ma);
      report.maxAge = Math.max(report.maxAge, ma);
    };

    if (b.type === "block" || isChron || isFacies) {
      // Entries: block "<TAB>label<TAB>age", chron/facies "<TAB>tag<TAB>label<TAB>age".
      const rows = b.entries.map((e) => {
        const [c1, c2] = [clean(e.cells[1]), clean(e.cells[2])];
        return b.type === "block"
          ? { label: c1, tag: "", ma: num(e.cells[2]), series: e.series, lineNo: e.lineNo }
          : { label: c2 || (isFacies && !/^top$/i.test(c1) ? c1 : ""), tag: c1, ma: num(e.cells[3]), series: e.series, lineNo: e.lineNo };
      });
      const isTopRow = (r: { label: string; tag: string }) => /^top$/i.test(r.label) || /^top$/i.test(r.tag);
      let prev: string | null = null, prevSeries = -2;
      let group: Unit | null = null;
      const groups: Unit[] = [];
      rows.forEach((r, i) => {
        if (r.ma === undefined) { warnings.push(`${b.name}, line ${r.lineNo}: no valid age, skipped`); return; }
        if (r.series !== prevSeries) {
          // A new series starting with TOP begins a fresh run; one without TOP continues from the last boundary.
          // A named facies series is a lithostratigraphic group holding the formations that follow.
          if (isTopRow(r)) prev = null;
          prevSeries = r.series; group = null;
          const s = b.series[r.series];
          if (isFacies && s?.name) {
            group = { id: uniq(`${o.ns}:${col}/${slug(s.name)}`), scheme: schemeId, name: s.name, rank: "Group", base: "", top: prev ?? "" };
            groups.push(group);
          }
        }
        const top = isTopRow(r);
        const hid = `${o.ns}:${col}/b${i}`;
        const next = rows.slice(i + 1).find((x) => x.series === r.series && x.ma !== undefined && !isTopRow(x));
        horizons.set(hid, { id: hid, name: top ? `Top of ${next?.label || next?.tag || "interval"}` : `Base of ${r.label || r.tag || "unnamed interval"}`, kind: "boundary", scheme: schemeId });
        calibrate(hid, r.ma);
        const g = group as Unit | null;
        if (g) { if (!g.top) g.top = hid; g.base = hid; }
        if (prev && !top && !/^(gap|no data)$/i.test(r.label || r.tag)) {
          const u: Unit = { id: uniq(`${o.ns}:${col}/${slug(r.label || r.tag)}`), scheme: schemeId, name: r.label || r.tag, rank: isFacies ? "Unit" : isChron ? "Chron" : "Interval", base: hid, top: prev };
          if (g) u.parent = g.id;
          if (isChron) u.attributes = { polarity: /^n/i.test(r.tag) ? "N" : /^r/i.test(r.tag) ? "R" : "U" };
          if (isFacies && r.tag) u.attributes = { lithology: r.tag };
          if (b.color && !isChron && b.color !== "#ffffff") u.display = { color: b.color };
          units.push(u);
        }
        prev = hid;
      });
      // Keep only groups with a real extent; children of dropped groups lose their parent.
      for (const g of groups) {
        if (g.base && g.top && g.base !== g.top) units.push(g);
        else for (const u of units) if (u.parent === g.id) delete u.parent;
      }
      continue;
    }

    if (b.type === "event") {
      for (const e of b.entries) {
        const label = clean(e.cells[1]), ma = num(e.cells[2]);
        if (!label || ma === undefined) { warnings.push(`${b.name}, line ${e.lineNo}: no label or age, skipped`); continue; }
        const st = e.sub ?? "EVENTS", bio = st === "FAD" || st === "LAD";
        const hid = uniq(`${o.ns}:${col}/${bio ? (st === "FAD" ? "B" : "T") : "E"}-${slug(label)}`);
        horizons.set(hid, bio
          ? { id: hid, name: `${st === "FAD" ? "Base" : "Top"} of ${label}`, kind: "bioevent", bioevent: { taxon: label, event: st === "FAD" ? "base" : "top" }, scheme: schemeId }
          : { id: hid, name: label, kind: "event", scheme: schemeId });
        calibrate(hid, ma, plain(e.cells[4]) || undefined);
      }
      continue;
    }

    if (b.type === "range") {
      const byTaxon = new Map<string, number[]>();
      for (const e of b.entries) {
        const label = clean(e.cells[1]), ma = num(e.cells[2]);
        if (label && ma !== undefined) byTaxon.set(label, [...(byTaxon.get(label) ?? []), ma]);
      }
      for (const [taxon, list] of byTaxon) {
        for (const [ev, ma] of [["base", Math.max(...list)], ["top", Math.min(...list)]] as const) {
          const hid = uniq(`${o.ns}:${col}/${ev === "base" ? "B" : "T"}-${slug(taxon)}`);
          horizons.set(hid, { id: hid, name: `${ev === "base" ? "Base" : "Top"} of ${taxon}`, kind: "bioevent", bioevent: { taxon, event: ev }, scheme: schemeId });
          calibrate(hid, ma);
        }
      }
      continue;
    }

    if (b.type === "point") {
      const pts = b.entries.map((e) => [num(e.cells[1]), num(e.cells[2])]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined);
      if (pts.length) {
        series.push({ id: uniq(`series:${o.ns}:${col}`), name: b.name, variable: b.name, unit: "", region, source: o.source.id, frame: o.frame.id, points: pts.sort((x, y) => x[0] - y[0]), scheme: schemeId });
        for (const [t] of pts) { report.minAge = Math.min(report.minAge, t); report.maxAge = Math.max(report.maxAge, t); }
      }
      continue;
    }
    report.skipped[b.type] = (report.skipped[b.type] ?? 0) + 1;
  }

  // Trim to the window: keep units overlapping it (with their boundaries) and events inside it.
  if (o.window && o.trim) {
    const [young, old] = o.window;
    const ageOf = new Map(calibrations.map((c) => [c.horizon, c.position.kind === "age" ? c.position.ma : NaN]));
    const keepUnits = units.filter((u) => (ageOf.get(u.top) ?? Infinity) <= old && (ageOf.get(u.base) ?? -Infinity) >= young);
    const keepH = new Set(keepUnits.flatMap((u) => [u.base, u.top]));
    for (const h of horizons.values()) { const a = ageOf.get(h.id); if (h.kind !== "boundary" && a !== undefined && a >= young && a <= old) keepH.add(h.id); }
    report.trimmed = units.length - keepUnits.length + horizons.size - keepH.size;
    const kept = new Set(keepUnits.map((u) => u.id));
    units.splice(0, units.length, ...keepUnits.map((u) => { if (u.parent && !kept.has(u.parent)) { const { parent: _drop, ...rest } = u; void _drop; return rest; } return u; }));
    for (const id of [...horizons.keys()]) if (!keepH.has(id)) horizons.delete(id);
    calibrations.splice(0, calibrations.length, ...calibrations.filter((c) => keepH.has(c.horizon)));
    report.minAge = Math.min(...calibrations.map((c) => (c.position.kind === "age" ? c.position.ma : Infinity)));
    report.maxAge = Math.max(...calibrations.map((c) => (c.position.kind === "age" ? c.position.ma : -Infinity)));
  }

  // Schemes that ended up empty are dropped, with any region only they used.
  const usedSchemes = new Set<string>([...units.map((u) => u.scheme), ...[...horizons.values()].map((h) => h.scheme ?? ""), ...series.map((s) => s.scheme ?? "")]);
  const keptSchemes = schemes.filter((s) => usedSchemes.has(s.id));
  const needed = new Set<string>([o.region.id]);
  for (const sch of keptSchemes) { let r: string | undefined = sch.region; while (r && !needed.has(r)) { needed.add(r); r = regions.get(r)?.parent; } }
  const keptRegions = [...regions.values()].filter((r) => needed.has(r.id));

  const frame: Frame = { id: o.frame.id, name: o.frame.name, anchors, ...(o.frame.extends ? { extends: o.frame.extends } : {}) };
  const dataset: Dataset = {
    release: { ...o.release, sources: [o.source.id] },
    sources: [o.source], regions: keptRegions, schemes: keptSchemes, units, horizons: [...horizons.values()], calibrations,
    frames: [frame], models: o.model ? [{ id: o.model.id, name: o.model.name, frames: [o.frame.id] }] : [], series, constraints: [],
  };
  report.counts = { schemes: keptSchemes.length, units: units.length, horizons: horizons.size, calibrations: calibrations.length, series: series.length, regions: keptRegions.length };
  return { dataset, report };
}

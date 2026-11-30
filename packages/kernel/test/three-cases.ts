/**
 * Proof that the kernel handles three deliberately different kinds of data:
 *   1. A hierarchy of intervals (ICS Paleogene stages) under several chart versions,
 *      cross-checked against the GSSPs' own correlation events.
 *   2. Point datums calibrated in another published frame (CK95) and in different
 *      regions (a diachronous datum).
 *   3. A continuous curve (CENOGRID δ13C / δ18O) re-aged into a chosen chart.
 *
 * Run: node test/three-cases.ts   (Node ≥ 22.18 strips TypeScript types natively)
 */
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Kernel, round } from "../src/resolve.ts";
import type { Dataset } from "../src/model.ts";

const ds: Dataset = JSON.parse(readFileSync(new URL("../../../data/paleogene.json", import.meta.url), "utf8"));
const k = new Kernel(ds);
const report: string[] = [];
const log = (s = "") => { console.log(s); report.push(s); };
const fmt = (x?: number, d = 3) => (x === undefined ? "—" : x.toFixed(d));
const STAGES = ["Danian", "Selandian", "Thanetian", "Ypresian", "Lutetian", "Bartonian", "Priabonian", "Rupelian", "Chattian"];

// ============================================================ CASE 1
log("# Case 1 — interval hierarchy under five ICS chart versions");
const versions = ["2004", "2012", "2016-12", "2020", "2026-06"];
log(`| Stage | ${versions.join(" | ")} |`);
log(`| --- |${versions.map(() => " ---: |").join("")}`);
const baseAges: Record<string, Record<string, number>> = {};
for (const s of STAGES) {
  const row = versions.map((v) => {
    const r = k.resolve(`ics:base-${s}`, { model: `model:ics-${v}` });
    assert.ok(r.ma !== undefined, `base ${s} under ${v}`);
    (baseAges[s] ??= {})[v] = r.ma!;
    return r.pm ? `${r.ma} ± ${r.pm}` : `${r.ma}`;
  });
  log(`| base ${s} | ${row.join(" | ")} |`);
}
// Hierarchy: epochs share horizons with their first/last stages, so they can never disagree.
for (const v of versions) {
  const eo = k.resolveUnit("ics:Eocene", { model: `model:ics-${v}` });
  assert.equal(eo.base.ma, baseAges["Ypresian"][v]);
  assert.equal(eo.top.ma, baseAges["Rupelian"][v]);
  assert.deepEqual(k.checkConstraints({ model: `model:ics-${v}` }).filter((x) => x.constraint.startsWith("unit-order:ics")), []);
}
assert.equal(baseAges["Lutetian"]["2004"], 48.6);
assert.equal(baseAges["Lutetian"]["2026-06"], 48.07);
log("\nEpoch bounds equal their stages' bounds in every version (shared horizons); no unit is upside-down.");

log("\n## GSSP evidence vs chart ages");
log("Each GSSP's correlation event (ICS data) is resolved through the GTS2012 GPTS and compared with the chart.");
const gsspCheck = (model: string) => {
  log(`\nModel: ${model}`);
  log("| Boundary | Chart (Ma) | Implied by GSSP marker (Ma) | Difference (Myr) | Marker |");
  log("| --- | ---: | ---: | ---: | --- |");
  const out: Record<string, number> = {};
  for (const s of ["Selandian", "Thanetian", "Lutetian", "Bartonian", "Rupelian", "Aquitanian"]) {
    const chart = k.resolve(`ics:base-${s}`, { model, region: "region:low-latitude" });
    for (const e of k.evidence(`ics:base-${s}`, { model, region: "region:low-latitude" })) {
      if (e.ma === undefined) continue;
      const cal = ds.calibrations.find((c) => c.id === e.calibration)!;
      const d = chart.ma! - e.ma;
      out[s] = d;
      log(`| base ${s} | ${chart.ma} | ${fmt(e.ma)}${e.pm ? ` ± ${fmt(e.pm)}` : ""} | ${d >= 0 ? "+" : ""}${fmt(d)} | ${cal.note?.slice(0, 80)} |`);
    }
  }
  return out;
};
const dGts = gsspCheck("model:gts2012");
const dMix = gsspCheck("model:mixed-2026-gpts2012");
// GTS2012 is nearly self-consistent: every implied age within 0.2 Myr of the 2012 chart (charts round to 0.1).
for (const [s, d] of Object.entries(dGts)) assert.ok(Math.abs(d) <= 0.2, `GTS2012 ${s} off by ${d}`);
// The deliberately mixed model drifts at the Rupelian (Hantkenina via CK95) — or wherever charts moved.
log(`\nLargest |difference|: GTS2012 ${fmt(Math.max(...Object.values(dGts).map(Math.abs)))} Myr; mixed ${fmt(Math.max(...Object.values(dMix).map(Math.abs)))} Myr.`);

// ============================================================ CASE 2
log("\n# Case 2 — point datums: foreign frame and regional calibration");
log("\n## 2a. Wade et al. 2011 datums (published on CK95) re-aged into GTS2012");
const datums = ["P5", "E1", "E2", "E3", "E4", "O1"];
const runDatums = (label: string, data: Dataset) => {
  const kk = new Kernel(data);
  log(`\n${label}`);
  log("| Zone base | Datum | CK95 age (Ma) | GTS2012 age (Ma) | How |");
  log("| --- | --- | ---: | ---: | --- |");
  for (const z of datums) {
    const cal = data.calibrations.find((c) => c.id === `cal:wade2011:${z}`)!;
    const r = kk.resolve(cal.horizon, { model: "model:gts2012", region: "region:low-latitude" });
    const how = r.trace.at(-1)!.what.replace(/^re-aged to [\d.]+ Ma: /, "");
    const pub = cal.position.kind === "age" ? cal.position.ma : NaN;
    log(`| ${z} | ${kk.get<{ name: string }>(cal.horizon).name} | ${pub} | ${fmt(r.ma)} | ${how} |`);
  }
  const v = kk.checkConstraints({ model: "model:gts2012", region: "region:low-latitude" });
  log(v.length ? `\nViolations:\n${v.map((x) => `- ${x.message}`).join("\n")}` : "\nNo constraint violations.");
  return { kk, v };
};
// Run 1: CK95 reversals only (drop Wade's own epoch-boundary rows from the frame).
const reversalsOnly: Dataset = structuredClone(ds);
reversalsOnly.frames.find((f) => f.id === "frame:wade2011")!.anchors = [];
const r1 = runDatums("Run 1 — tie points are the CK95 reversals only:", reversalsOnly);
assert.equal(r1.v.length, 1, "expected the E1 violation");
assert.match(r1.v[0].message, /older than ics:base-Ypresian/);
// Run 2: the full frame, including Wade's own P/E (55.5) and E/O (33.7) rows.
const r2 = runDatums("Run 2 — add Wade et al.'s own P/E and E/O placements as tie points:", ds);
assert.equal(r2.v.length, 0);
const e1 = r2.kk.resolve("pf:B-Acarinina_sibaiyaensis", { model: "model:gts2012", region: "region:low-latitude" });
assert.equal(round(e1.ma!), 56);
const o1 = r2.kk.resolve("pf:T-Hantkenina_alabamensis", { model: "model:gts2012", region: "region:low-latitude" });
assert.equal(round(o1.ma!), 33.9);
assert.equal(e1.pinnedTo, "ics:base-Ypresian", "base E1 should be reported as pinned to base Ypresian");
// The same comparison through the API: reversals-only tie points reproduce run 1 without editing the data.
const viaOption = k.checkConstraints({ model: "model:gts2012", region: "region:low-latitude", ties: "reversals" });
assert.equal(viaOption.length, 1);
assert.match(viaOption[0].message, /older than ics:base-Ypresian/);
log("\nWith ties: \"reversals\", the API reproduces run 1's violation; by default base E1 is reported as pinned to base Ypresian.");
log("\nTrace for base E1 in run 2:");
for (const s of e1.trace) log(`- ${s.what}${s.source ? ` [${s.source}]` : ""}`);

log("\n## 2b. A diachronous datum: base of Globorotalia truncatulinoides");
log("| Requested region | Age (Ma) | Resolution |");
log("| --- | ---: | --- |");
const gt = "pf:B-Globorotalia_truncatulinoides";
const regional: Record<string, number | undefined> = {};
for (const region of ["region:north-atlantic", "region:atlantic", "region:sw-pacific", "region:pacific", "region:global"]) {
  const r = k.resolve(gt, { model: "model:as-published", region });
  regional[region] = r.ma;
  const alts = r.alternatives.map((a) => `${a.region.replace("region:", "")} ${a.ma}`).join(", ");
  const how = r.ma !== undefined ? `from ${ds.calibrations.find((c) => c.region !== region && r.trace.some((t) => t.source === c.source) && c.horizon === gt)?.region.replace("region:", "") ?? region.replace("region:", "")} calibration` : `no single age; alternatives: ${alts}. ${r.warnings.at(-1)}`;
  log(`| ${region.replace("region:", "")} | ${fmt(r.ma, 1)} | ${how} |`);
}
assert.equal(regional["region:north-atlantic"], 1.9);
assert.equal(regional["region:sw-pacific"], 2.4);
assert.equal(regional["region:global"], undefined);

// ============================================================ CASE 3
log("\n# Case 3 — a continuous curve: CENOGRID benthic δ13C");
const cie = k.resolve("chemo:CIE-PETM", { model: "model:cenogrid" });
log(`\nCIE onset in CENOGRID's own time: ${cie.ma} ± ${cie.pm} Ma (${ds.calibrations.find((c) => c.id === "cal:cenogrid:cie")!.note})`);
const minAround = (pts: [number, number][], lo: number, hi: number) =>
  pts.filter(([x]) => x >= lo && x <= hi).reduce((m, p) => (p[1] < m[1] ? p : m), [0, Infinity] as [number, number]);
log("| Model | Curve placed by | PETM δ13C minimum at (Ma) | Base Ypresian in model (Ma) |");
log("| --- | --- | ---: | ---: |");
const shifted: Record<string, number> = {};
for (const m of ["model:cenogrid", "model:ics-2026-06", "model:ics-2020", "model:ics-2004"]) {
  const s = k.resolveSeries("series:cenogrid-d13c", { model: m });
  const [x] = minAround(s.points, 55.0, 57.0);
  shifted[m] = x;
  const by = ds.models.find((mm) => mm.id === m)!.frames.includes("frame:cenogrid") ? "native ages" : s.why;
  const base = k.resolve("ics:base-Ypresian", { model: m });
  log(`| ${m.replace("model:", "")} | ${by} | ${fmt(x)} | ${fmt(base.ma)} |`);
}
const d2026 = shifted["model:ics-2026-06"] - shifted["model:cenogrid"];
assert.equal(round(d2026), round(56.0 - cie.ma!));
assert.equal(round(shifted["model:ics-2004"] - shifted["model:cenogrid"]), round(55.8 - cie.ma!));
const s26 = k.resolveSeries("series:cenogrid-d13c", { model: "model:ics-2026-06" });
log(`\nWarnings carried with the re-aged curve: ${s26.warnings.join("; ")}`);
log("The whole curve moves with the chart: the PETM always sits at that chart's base Ypresian, because the GSSP is defined at the CIE.");

if (process.argv.includes("--report")) writeFileSync(new URL("../../../docs/proof-report.md", import.meta.url), report.join("\n") + "\n");
console.log("\nAll assertions passed.");

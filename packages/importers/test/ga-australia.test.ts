/**
 * Integration check on the real Geoscience Australia import (data/ga-australia.json):
 * it merges cleanly with the Paleogene dataset, every imported horizon resolves under the newest
 * ICS chart in its own region, and a known zone boundary converts through the datapack's own
 * stage boundaries.
 *
 * Run: node packages/importers/test/ga-australia.test.ts
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Kernel, mergeDatasets, type Dataset } from "@chrono/kernel";

const load = (f: string): Dataset => JSON.parse(readFileSync(new URL(`../../../data/${f}`, import.meta.url), "utf8"));
const ga = load("ga-australia.json");
const k = new Kernel(mergeDatasets(load("paleogene.json"), ga)); // throws on duplicate ids or dangling references

// Provenance: one source, CC BY 4.0, cited by every calibration.
assert.equal(ga.sources.length, 1);
assert.equal(ga.sources[0].license, "CC-BY-4.0");
assert.ok(ga.calibrations.every((c) => c.source === ga.sources[0].id));
// Frame anchors come from the datapack's own stage column (GTS2016 as used by TimeScale Creator 7.0).
const anchors = new Map(ga.frames[0].anchors.map((a) => [a.horizon, a.ma]));
assert.equal(anchors.size, 10);
assert.equal(anchors.get("ics:base-Ypresian"), 55.96);
assert.equal(anchors.get("ics:base-Thanetian"), 59.24);

// Every imported horizon resolves under ICS 2026/06 in its scheme's region.
const regionOf = new Map(ga.schemes.map((s) => [s.id, s.region]));
let resolved = 0;
for (const h of ga.horizons) {
  const r = k.resolve(h.id, { model: "model:ics-2026-06", region: regionOf.get(h.scheme!)! });
  assert.ok(r.ma !== undefined, `${h.id} did not resolve: ${r.warnings.join("; ")}`);
  resolved++;
}

// Known boundary: top of Upper Lygistepollenites balmei is 56.15 Ma in the datapack. Under the 2026/06
// chart it moves with the stage boundaries around it (base Ypresian 55.96 → 56.00, base Thanetian 59.24 → 59.24).
const zone = ga.units.find((u) => u.name === "Upper Lygistepollenites balmei")!;
const region = regionOf.get(zone.scheme)!;
assert.equal(k.resolve(zone.top, { model: "model:ga-gts2016", region }).ma, 56.15);
const moved = k.resolve(zone.top, { model: "model:ics-2026-06", region }).ma!;
assert.ok(Math.abs(moved - (56.0 + ((56.15 - 55.96) / (59.24 - 55.96)) * (59.24 - 56.0))) < 1e-9, `got ${moved}`);

console.log(`Geoscience Australia import: all assertions passed (${ga.schemes.length} columns, ${resolved} horizons resolved under ICS 2026/06).`);

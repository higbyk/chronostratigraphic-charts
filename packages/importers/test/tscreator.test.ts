/**
 * Importer tests on a synthetic datapack (test/fixtures/synthetic-datapack.txt — invented names and ages,
 * not real data), then an integration check: merged into the Paleogene dataset, imported ages convert
 * to another age model through the stage boundaries of the frame the datapack extends.
 *
 * Run: node packages/importers/test/tscreator.test.ts
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Kernel, mergeDatasets, type Dataset } from "@chrono/kernel";
import { importDatapack, parseDatapack, type ImportOptions } from "../src/tscreator.ts";

const text = readFileSync(new URL("./fixtures/synthetic-datapack.txt", import.meta.url), "utf8");
const options: ImportOptions = {
  ns: "syn",
  source: { id: "src:synthetic", citation: "Synthetic test datapack", license: "CC0-1.0" },
  frame: { id: "frame:synthetic", name: "Synthetic datapack frame", extends: "frame:ics-2012" },
  region: { id: "region:synthetic", name: "Synthetic region", parent: "region:global" },
  release: { id: "release:synthetic", title: "Synthetic", version: "0.0.1", issued: "2026-12-01" },
};

// ---- parsing
const parsed = parseDatapack(text);
assert.equal(parsed.properties["format version"], "1.5");
assert.equal(parsed.parents.get("Example Spore-Pollen Zones"), "Example Basin Zones");
assert.equal(parsed.parents.get("Example Basin Zones"), "Example Region");
assert.deepEqual(parsed.blocks.map((b) => b.type), ["block", "event", "range", "chron", "point", "sequence", "facies"]);

// ---- import
const { dataset, report } = importDatapack(text, options);
const unit = (name: string) => dataset.units.find((u) => u.name === name)!;
const ageOf = (h: string) => { const c = dataset.calibrations.find((c) => c.horizon === h)!; return c.position.kind === "age" ? c.position.ma : NaN; };

// Block: an entry's age is its base; its top is the previous entry's age.
assert.equal(ageOf(unit("Zone Alpha").top), 50);
assert.equal(ageOf(unit("Zone Alpha").base), 52.5);
assert.equal(ageOf(unit("Zone Beta").top), 52.5);
assert.equal(ageOf(unit("Zone Gamma").base), 58.25);
assert.equal(unit("Zone Alpha").display?.color, "#c8dc96");
// A TOP line mid-column starts a new run: Zone Delta's top is 60, and nothing spans 58.25–60.
assert.equal(ageOf(unit("Zone Delta").top), 60);
assert.equal(dataset.units.filter((u) => u.scheme === unit("Zone Alpha").scheme).length, 4);
// Facies: a named series is a Group holding its formations; a blank series without TOP continues below it.
const red = unit("Red Sandstone"), basalt = unit("Black Basalt"), alpha = unit("Alpha Group");
assert.equal(red.attributes?.lithology, "Sandstone");
assert.equal(red.parent, alpha.id);
assert.deepEqual([ageOf(alpha.top), ageOf(alpha.base)], [50, 52]);
assert.deepEqual([ageOf(basalt.top), ageOf(basalt.base)], [52, 53]);
assert.equal(basalt.parent, undefined);
assert.equal(dataset.schemes.find((s) => s.id === red.scheme)?.kind, "lithostratigraphic");
// A column under a "... Basin" parent gets a basin region; biozones are recognised from the path.
const scheme = dataset.schemes.find((s) => s.name === "Example Spore-Pollen Zones")!;
assert.equal(scheme.region, "region:syn-example_basin");
assert.equal(scheme.kind, "biostratigraphic");
// Events: FAD/LAD become base/top bioevents.
const fad = dataset.horizons.find((h) => h.bioevent?.taxon === "Taxon one")!;
assert.equal(fad.bioevent?.event, "base");
assert.equal(ageOf(fad.id), 54.1);
assert.equal(dataset.horizons.find((h) => h.bioevent?.taxon === "Taxon two")!.bioevent?.event, "top");
assert.equal(dataset.horizons.find((h) => h.name === "Ash bed X")!.kind, "event");
// Range: base = oldest age listed, top = youngest.
const range = dataset.horizons.filter((h) => h.bioevent?.taxon === "Taxon three");
assert.deepEqual(range.map((h) => [h.bioevent!.event, ageOf(h.id)]).sort(), [["base", 57.5], ["top", 53]]);
// Chron: polarity attribute.
assert.equal(unit("C1n").attributes?.polarity, "N");
assert.equal(unit("C1r").attributes?.polarity, "R");
// Point column → series; sequence column skipped and reported.
assert.equal(dataset.series[0].points.length, 2);
assert.equal(report.skipped.sequence, 1);
assert.equal(report.minAge, 50);
assert.equal(report.maxAge, 61);

// ---- integration with the Paleogene dataset
const base: Dataset = JSON.parse(readFileSync(new URL("../../../data/paleogene.json", import.meta.url), "utf8"));
const k = new Kernel(mergeDatasets(base, dataset)); // validates ids and references
// Published in the datapack frame, which extends the 2012 chart: as published under ICS 2012…
const beta = unit("Zone Beta");
assert.equal(k.resolve(beta.base, { model: "model:ics-2012", region: scheme.region }).ma, 55);
// …and converted to the 2026/06 chart through the stage boundaries (base Lutetian 47.8→48.07, base Ypresian 56.0→56.0).
const r = k.resolve(beta.base, { model: "model:ics-2026-06", region: scheme.region });
assert.ok(Math.abs(r.ma! - (48.07 + ((55 - 47.8) / (56 - 47.8)) * (56 - 48.07))) < 1e-9, `got ${r.ma}`);
assert.ok(r.trace.some((s) => s.what.startsWith("re-aged")));

console.log(`TimeScale Creator importer: all assertions passed (${report.counts.units} units, ${report.counts.horizons} horizons from the synthetic datapack).`);

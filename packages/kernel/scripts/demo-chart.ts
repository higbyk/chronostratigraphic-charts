/** Render the proof-of-concept chart: one resolver, four column types, one age model. */
import { readFileSync, writeFileSync } from "node:fs";
import { Kernel } from "../src/resolve.ts";
import { renderChart } from "../src/render-svg.ts";

const k = new Kernel(JSON.parse(readFileSync(new URL("../../../data/paleogene.json", import.meta.url), "utf8")));
const datums = k.ds.horizons.filter((h) => h.kind === "bioevent" && !h.id.includes("truncatulinoides")).map((h) => h.id);
const svg = renderChart(k, {
  model: "model:gts2012", region: "region:low-latitude", from: 53, to: 62.5,
  title: "Paleocene–Eocene, resolved under GTS2012 (ICS chart 2012 + GTS2012 GPTS)",
  columns: [
    { type: "intervals", scheme: "scheme:ics", rank: "Epoch", label: "Epoch" },
    { type: "intervals", scheme: "scheme:ics", rank: "Age", label: "Stage" },
    { type: "intervals", scheme: "scheme:gpts", label: "Polarity", colorBy: "polarity" },
    { type: "intervals", scheme: "scheme:wade2011", label: "Foram zone" },
    { type: "points", horizons: [...datums, "chemo:CIE-PETM"], label: "Datums (Ma)" },
    { type: "curve", series: "series:cenogrid-d13c", label: "Benthic δ13C (‰)", min: -2.5, max: 2.5 },
  ],
});
writeFileSync(new URL("../../../docs/paleocene-eocene-gts2012.svg", import.meta.url), svg);
console.log("wrote docs/paleocene-eocene-gts2012.svg");

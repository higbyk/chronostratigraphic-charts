/**
 * Import a plain-text TimeScale Creator datapack into a kernel dataset.
 *
 *   node packages/importers/src/cli.ts <datapack.txt> --config <import-config.json> --out <dataset.json> [--report <report.md>]
 *
 * The config supplies everything the datapack itself doesn't say: the namespace, the source record
 * (citation and licence), the datapack's age-model frame and the default region. See
 * data/build/ga-australia.import.json for an example.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { importDatapack, type ImportOptions } from "./tscreator.ts";

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const configPath = opt("--config"), out = opt("--out"), reportPath = opt("--report");
if (!file || !configPath || !out) {
  console.error("usage: cli.ts <datapack.txt> --config <config.json> --out <dataset.json> [--report <report.md>]");
  process.exit(2);
}

// Datapacks are often Windows-1252; fall back to it when the bytes aren't valid UTF-8.
const bytes = readFileSync(file);
let text: string;
try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
if (/^PK\u0003\u0004/.test(text) || text.slice(0, 2000).split("").filter((c) => c < " " && !"\t\r\n".includes(c)).length > 20) {
  console.error(`${file} does not look like a plain-text datapack (it may be zipped or encrypted). Only plain-text datapacks are supported.`);
  process.exit(1);
}

const config = JSON.parse(readFileSync(configPath, "utf8")) as ImportOptions;
const { dataset, report } = importDatapack(text, config);
writeFileSync(out, JSON.stringify(dataset));

const lines = [
  `# Import report: ${config.release.title}`,
  "",
  `Source file: \`${file.split("/").pop()}\``,
  "",
  "| Datapack property | Value |", "| --- | --- |",
  ...Object.entries(report.properties).map(([k, v]) => `| ${k} | ${v} |`),
  "",
  "| Imported | Count |", "| --- | ---: |",
  ...Object.entries(report.counts).map(([k, v]) => `| ${k} | ${v} |`),
  "",
  `Age range: ${report.minAge} to ${report.maxAge} Ma (in the datapack's own frame, \`${config.frame.id}\`).`,
  "",
  `Columns outside the selected groups: ${report.outsideRoots}. Columns with nothing inside the age window: ${report.outsideWindow}.` +
    (report.trimmed ? ` Units and horizons trimmed as wholly outside the window: ${report.trimmed}.` : "") +
    ` Frame anchors taken from the datapack's own stage column: ${report.anchors}.`,
  "",
  "| Column type | In datapack | Imported | Not importable |", "| --- | ---: | ---: | ---: |",
  ...Object.entries(report.columns).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} | ${report.imported[k] ?? 0} | ${report.skipped[k] ?? 0} |`),
  "",
  `Warnings: ${report.warnings.length}`,
  ...report.warnings.slice(0, 50).map((w) => `- ${w}`),
  ...(report.warnings.length > 50 ? [`- … and ${report.warnings.length - 50} more`] : []),
  "",
];
if (reportPath) writeFileSync(reportPath, lines.join("\n"));
console.log(lines.slice(0, 40).join("\n"));

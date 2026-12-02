# Chronostratigraphic charts

Interactive chronostratigraphic charts in which every age is calculated from sourced calibrations,
under the age model you choose. Stages, polarity chrons, biozones, datums and isotope curves sit side
by side; select any of them to see exactly where its age comes from.

This is a proof of concept covering the Paleogene, built on open data (ICS chart data, the GTS2012 and
CK95 polarity scales, Wade et al. 2011 planktic foraminiferal zones, CENOGRID isotopes, and Geoscience
Australia's zonations and basin lithostratigraphy).

![Paleocene–Eocene columns resolved under GTS2012](docs/paleocene-eocene-gts2012.png)

## What it does

- **Switch age models** (ICS charts 2004 to 2026/06, GTS2012, CENOGRID tuned time; the default pairs the 2026/06 chart with the GTS2012 polarity scale and says so) and watch every boundary, datum and curve slide to its new age.
- **Select anything** to see its age, uncertainty, the chain of calibrations and sources behind it, competing calibrations, and the same horizon under every other age model.
- **Check the chart against itself**: each GSSP's defining marker is resolved independently and compared with the age the chart states, and stated rules (such as "Zone E1 is Eocene") are checked under every model.
- **Respect regions**: diachronous datums return regional ages rather than an invented global one.
- **Add Australian columns**: 276 Geoscience Australia zonations and basin lithostratigraphies, loaded on demand from the Columns menu, each converted through its own datapack's stage boundaries.
- **Share a view**: the URL holds the age model, region, time range, columns and selection.

## Layout

| Path | What |
| --- | --- |
| [`packages/kernel`](packages/kernel) | The data model and resolver. No dependencies; runs in Node and the browser |
| [`packages/importers`](packages/importers) | Importers for external formats; first, TimeScale Creator datapacks (plain text) |
| [`apps/web`](apps/web) | The interactive chart (Vite, React, TypeScript) |
| [`data`](data) | The dataset, its build script, and sources and licences |
| [`docs`](docs) | [Data model](docs/data-model.md), [decisions](docs/decisions.md) and the [proof report](docs/proof-report.md) |

## Develop

Requires Node 22.18 or later.

```sh
npm install
npm run dev        # the web app at http://localhost:5173
npm test           # the kernel's three-case proof on real data
npm run check      # type-check, test and build
```

## Status and next steps

- [x] Calibration-first kernel with tie-point conversion, regional fallback and consistency checks
- [x] Paleogene dataset from open sources
- [x] Web demo: zoomable columns, age model and region switching, traces, GSSP and consistency checks
- [ ] A nannofossil zonation and Wade et al. 2011 astronomical ages, to show competing calibrations
- [ ] Verify the two secondary sources (CK95 via Wikipedia; Macrostrat's C6Cn.2n value)
- [x] TimeScale Creator datapack importer, and Geoscience Australia's Australian zonations and basin lithostratigraphy
- [ ] Import sea-level sequences and point curves from datapacks
- [ ] Depth-based positions for sections and cores, and aligning several sections against each other (after the first release)
- [ ] Researcher feedback on how regions should be defined

## Licence

- **Code** is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). Anyone may use, modify and share it, including commercially, but modified versions that are distributed or offered to users over a network must make their source available under the same licence, and copyright notices must be kept.
- **Project-authored data and documentation** (the dataset's structure and encodings, derived values, and the files in `docs/`) are licensed under [CC BY 4.0](data/LICENSE).
- **Third-party data** inside the dataset keeps its original licence; see [`data/README.md`](data/README.md).

Copyright © 2026 Kevin Higby and contributors.

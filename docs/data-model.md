# Data model (v0.1)

The kernel stores **calibrations, not ages**. Every stage, chron, zone, datum and curve point is
placed relative to something: a published age in a named frame, another horizon, a fixed offset,
or "at the level of" another horizon. The ages you see are **resolved** when you read them, under
the age model you pick, with a trace of every step and source.

Switch from one ICS chart version to another and every column recalculates. That one idea covers
comparing versions, converting ages, tracing provenance, handling regional diachrony, and adding
new kinds of data without changing the core.

## Principles

In priority order; when two conflict, the higher one wins.

1. **Provenance on every fact.** No assertion exists without a source.
2. **Store the calibration, compute the age.**
3. **Nothing is overwritten.** Data ships in immutable, versioned releases; any chart is reproducible from a release plus an age model.
4. **Disagreement is data.** Competing calibrations sit side by side; the age model chooses between them.
5. **Region is explicit.** Every calibration names its region. "Global" is a region, not a default.
6. **Uncertainty is first-class.** Optional on input, carried through every calculation.
7. **The core doesn't know about chrons.** It knows intervals, points and curves. "Stage", "chron" and "zone" are vocabulary defined by schemes.
8. **Link, don't copy.** Taxa, rock units and boundary definitions point to ICS, Mikrotax, PBDB and Macrostrat identifiers.

## Entities

Defined in [`packages/kernel/src/model.ts`](../packages/kernel/src/model.ts).

| Entity | What it is | Key fields | Example |
| --- | --- | --- | --- |
| Source | A citable origin, required on every assertion | citation, DOI/URL, licence | Wade et al. 2011 |
| Release | An immutable bundle of everything below | version, sources | `release:poc-paleogene-0.1` |
| Scheme | A classification system | kind, ranks, region, attribute types | ICS chart; GTS2012 GPTS; Wade et al. 2011 zones |
| Unit | A named interval | scheme, rank, parent, base horizon, top horizon | Ypresian (Age, parent Eocene) |
| Horizon | A point in the rock record | kind, bioevent (taxon, base/top), GSSP | Base of Ypresian |
| Calibration | One sourced claim about where a horizon sits | position, region, source, status | Base Thanetian is coeval with base of Chron C26n |
| Frame | One published scale's horizon ages | anchors (horizon, age, ±, source), extends | ICS chart 2004; CK95; CENOGRID tuned time |
| AgeModel | A recipe for resolving ages | ordered frames, preferred sources | GTS2012 = ICS chart 2012 + GTS2012 GPTS |
| Series | A curve along time | variable, unit, frame, points | CENOGRID benthic δ13C |
| Region | A nested scope | parent | SW Pacific 20–35°S → Pacific → global |
| Constraint | A rule that must hold under any model | kind, two horizons, source | Base of Zone E1 is not older than base Eocene |

A frame is what one publication said ("CK95 puts the base of C24r at 55.904 Ma"). An age model is
a reader's choice of which frames to trust, in what order.

Positions come in four kinds:

- **age**: a number as published, in a named frame
- **between**: a fraction of the way from one horizon to another ("middle of Chron C21r")
- **offset**: a fixed duration above or below a horizon ("30 precession cycles above the top of C27n")
- **coeval**: at the level of another horizon (a GSSP placed at the carbon isotope excursion)

## Resolution

Implemented in [`packages/kernel/src/resolve.ts`](../packages/kernel/src/resolve.ts). A query is
always *(horizon, age model, region)*; the answer is an age, an uncertainty, a trace, warnings and
any competing answers.

1. **Anchor.** If one of the model's frames gives the horizon an age, use it (first frame wins).
2. **Calibrations.** Otherwise rank the horizon's calibrations by nearest region, then the model's preferred sources, then status. The first that resolves wins; the rest are returned as alternatives.
3. **Regional only.** If the only calibrations are in narrower regions, return each regional age with a warning. Never invent an average.
4. **Recurse.** "Between", "offset" and "coeval" resolve their references first, with a cycle guard. "Coeval" works both ways.

**Converting between frames.** An age published in a frame outside the model goes through tie
points: horizons with an age in that frame that can also be resolved under the model. No ties → not
converted, and the reader is told why. One tie → constant shift, with a warning. Two or more →
linear interpolation between the nearest ties. An age that falls exactly on a tie point is
reported as **pinned** to that horizon (`Resolved.pinnedTo`): it takes the horizon's age and has no
independent calibration in the model. The `ties` option chooses which horizons may serve as tie
points: `"all"` (default) or `"reversals"` (classic within-chron interpolation only).

**Uncertainty** is propagated by simple rules (interpolated endpoint ±, quadrature with the
calibration's own ±). A production version should use Monte Carlo sampling.

**Consistency checks** evaluate explicit constraints and an implicit one (every unit's base is older
than its top) under any model, and list violations with the numbers that caused them.

## Extensibility

- **New schemes are data.** A nannofossil zonation, ammonite zones, regional stages or marine isotope stages are a Scheme plus Units and Horizons.
- **Columns are chosen by shape, not scheme.** Intervals, points and curves; range charts are a fourth renderer derived from paired base/top bioevents.
- **New calibration methods are new position kinds**: `depth` (with age–depth models), `cycles` (orbital cycle counts), `distribution` (probabilistic ages). Each needs one evaluator.
- **Importers are adapters**: ICS chart RDF (done), TimeScale Creator datapacks (done, `packages/importers`), Macrostrat and PBDB APIs, PANGAEA, CSV templates. An imported dataset is merged with `mergeDatasets`; its ages stay in the source's own frame, anchored to boundaries the kernel already knows.
- **Regional columns resolve in their own region.** A scheme's horizons are resolved in the scheme's region unless the reader chose a narrower region inside it, so an Australian zonation shows whatever region the chart is set to.
- **Identifiers are stable and namespaced** (`ics:Ypresian`, `gpts:base-C24r`). A correction creates a new release; it never changes what an old identifier meant in an old release.

## Proof

[`packages/kernel/test/three-cases.ts`](../packages/kernel/test/three-cases.ts) runs the model
against three deliberately different cases on real data: an interval hierarchy under five ICS chart
versions with a GSSP cross-check; CK95-calibrated foraminiferal datums re-aged into GTS2012, plus a
diachronous datum resolved by region; and the CENOGRID δ13C curve re-aged into any chart. Run
`npm run report -w packages/kernel` to regenerate [`proof-report.md`](proof-report.md).

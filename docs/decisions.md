# Decisions

Settled questions from the data model review, with the reasoning, so later contributors know why
things are the way they are. Newest first within each date.

## 2026-11-30

### 1. Default age model: ICS 2026/06 boundaries + GTS2012 polarity, labelled as mixed

The newest ICS chart is the right default for stage boundaries. The polarity scale and datum
calibrations that match it come from GTS2020 (Gradstein et al. 2020, Elsevier), whose compiled tables
are not openly licensed. Until there is a partnership with the Geologic TimeScale Foundation, the
default pairs the 2026/06 chart with the newest openly available polarity scale (GTS2012, via
Macrostrat) and the interface names it as mixed. The GSSP cross-check makes the resulting
inconsistencies visible rather than hiding them.

Caching GTS2020 tables once does not change this: the restriction is on redistributing the
compilation, and a web app sends its data to every reader. Individual published ages can be cited;
the open route to most calibrations is the original papers GTS2020 compiles, plus whatever ICS and
the Foundation publish openly.

### 2. Automatic conversion: always convert, always show it

Ages published on another scale are re-aged through tie points by default. Any converted age is
shown with "≈"; one resting on a single tie point is also shown in red. The inspector gives the full
trace. Readers should never mistake a converted age for a published one. An age that lands exactly
on a tie point is shown with "=" and called pinned. Readers can switch tie points between
"reversals plus boundaries the authors placed" (default) and "polarity reversals only", which shows
how sensitive converted ages are to that choice (for example, base E1 moves from 56.00 to 56.61 Ma
under GTS2012 and conflicts with the base of the Eocene).

### 3. Uncertainty: simple rules now

± values are propagated by linear interpolation and quadrature, which is easy to explain. The data
model will later hold full distributions so that Monte Carlo propagation can be added without a
format change.

### 4. Contributions: reviewed main release plus a labelled community channel

Every calibration needs a source. Reviewed contributions go into the main release; unreviewed ones
go into a community channel that is clearly labelled and off by default.

### 5. Regions: named hierarchy now, latitude band optional

Regions stay a named hierarchy (global → ocean → basin → site), with an optional paleolatitude band
field because diachrony is often latitudinal. **Open:** gather researcher feedback, and compare with
how TimeScale Creator handles regional zonations, before going further.

### 6. Depth-based positions: the first major feature after release

Sections and cores with depth positions, simple linear age–depth models to start, and the ability to
align several sections against each other. A motivating case: correlating hominin-bearing sequences
such as Koobi Fora and Olduvai Gorge through dated tuffs, which maps directly onto the model (tuffs
as horizons with radioisotopic calibrations, coeval calibrations between sections).

### 7. Contributed data licence: CC BY 4.0

Matches ICS, Macrostrat and PANGAEA, and gives contributors credit.

### Licence

Code: AGPL-3.0-or-later, so the project stays free to use and modify while modified versions offered
to users must share their source. Project-authored data and documentation: CC BY 4.0.

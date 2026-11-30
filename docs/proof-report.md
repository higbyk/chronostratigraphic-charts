# Case 1 — interval hierarchy under five ICS chart versions
| Stage | 2004 | 2012 | 2016-12 | 2020 | 2026-06 |
| --- | ---: | ---: | ---: | ---: | ---: |
| base Danian | 65.5 ± 0.3 | 66 | 66 | 66 | 66 |
| base Selandian | 61.1 | 61.6 | 61.6 | 61.6 | 61.66 |
| base Thanetian | 58.7 ± 0.2 | 59.2 | 59.2 | 59.2 | 59.24 |
| base Ypresian | 55.8 ± 0.2 | 56 | 56 | 56 | 56 |
| base Lutetian | 48.6 ± 0.2 | 47.8 | 47.8 | 47.8 | 48.07 |
| base Bartonian | 40.4 ± 0.2 | 41.3 | 41.2 | 41.2 | 41.03 |
| base Priabonian | 37.2 ± 0.1 | 38 | 37.8 | 37.8 | 37.71 |
| base Rupelian | 33.9 ± 0.1 | 33.9 | 33.9 | 33.9 | 33.9 |
| base Chattian | 28.4 ± 0.1 | 28.1 | 28.1 | 27.82 | 27.3 |

Epoch bounds equal their stages' bounds in every version (shared horizons); no unit is upside-down.

## GSSP evidence vs chart ages
Each GSSP's correlation event (ICS data) is resolved through the GTS2012 GPTS and compared with the chart.

Model: model:gts2012
| Boundary | Chart (Ma) | Implied by GSSP marker (Ma) | Difference (Myr) | Marker |
| --- | ---: | ---: | ---: | --- |
| base Selandian | 61.6 | 61.591 ± 0.020 | +0.009 | Onset of a carbon isotope shift and sea-level drop, 30 precession cycles (~630 k |
| base Thanetian | 59.2 | 59.237 | -0.037 | Magnetic Base of Chron C26n |
| base Lutetian | 47.8 | 47.957 | -0.157 | LO of calcareous nannofossil Blackites inflatus (CP12a/b boundary); middle of po |
| base Bartonian | 41.3 | 41.154 | +0.146 | provisional: base of magnetic polarity chronozone C18r |
| base Rupelian | 33.9 | 33.886 | +0.014 | Foraminifer LAD Hantkenina and ribrohantkenina |
| base Aquitanian | 23.03 | 23.040 | -0.010 | Magnetic Base of Chron C6Cn.2n planktonic foraminifer FAD of Paragloborotalia ku |

Model: model:mixed-2026-gpts2012
| Boundary | Chart (Ma) | Implied by GSSP marker (Ma) | Difference (Myr) | Marker |
| --- | ---: | ---: | ---: | --- |
| base Selandian | 61.66 | 61.591 ± 0.020 | +0.069 | Onset of a carbon isotope shift and sea-level drop, 30 precession cycles (~630 k |
| base Thanetian | 59.24 | 59.237 | +0.003 | Magnetic Base of Chron C26n |
| base Lutetian | 48.07 | 47.957 | +0.113 | LO of calcareous nannofossil Blackites inflatus (CP12a/b boundary); middle of po |
| base Bartonian | 41.03 | 41.154 | -0.124 | provisional: base of magnetic polarity chronozone C18r |
| base Rupelian | 33.9 | 33.886 | +0.014 | Foraminifer LAD Hantkenina and ribrohantkenina |
| base Aquitanian | 23.04 | 23.040 | +0.000 | Magnetic Base of Chron C6Cn.2n planktonic foraminifer FAD of Paragloborotalia ku |

Largest |difference|: GTS2012 0.157 Myr; mixed 0.124 Myr.

# Case 2 — point datums: foreign frame and regional calibration

## 2a. Wade et al. 2011 datums (published on CK95) re-aged into GTS2012

Run 1 — tie points are the CK95 reversals only:
| Zone base | Datum | CK95 age (Ma) | GTS2012 age (Ma) | How |
| --- | --- | ---: | ---: | --- |
| P5 | Top of Globanomalina pseudomenardii | 55.9 | 57.096 | linear between ties gpts:base-C24n.3n and gpts:base-C24r (0.998 of the way) |
| E1 | Base of Acarinina sibaiyaensis | 55.5 | 56.608 | linear between ties gpts:base-C24n.3n and gpts:base-C24r (0.842 of the way) |
| E2 | Base of Pseudohastigerina wilcoxensis | 55.4 | 56.486 | linear between ties gpts:base-C24n.3n and gpts:base-C24r (0.803 of the way) |
| E3 | Top of Morozovella velascoensis | 54.5 | 55.389 | linear between ties gpts:base-C24n.3n and gpts:base-C24r (0.451 of the way) |
| E4 | Base of Morozovella formosa | 54 | 54.779 | linear between ties gpts:base-C24n.3n and gpts:base-C24r (0.255 of the way) |
| O1 | Top of Hantkenina alabamensis | 33.7 | 33.886 | linear between ties gpts:base-C13n and gpts:base-C13r (0.14 of the way) |

Violations:
- pf:B-Acarinina_sibaiyaensis (56.608 Ma) is older than ics:base-Ypresian (56 Ma) by 0.608 Myr — Zone E1 is an Eocene zone, so its base cannot predate the base of the Eocene

Run 2 — add Wade et al.'s own P/E and E/O placements as tie points:
| Zone base | Datum | CK95 age (Ma) | GTS2012 age (Ma) | How |
| --- | --- | ---: | ---: | --- |
| P5 | Top of Globanomalina pseudomenardii | 55.9 | 57.090 | linear between ties ics:base-Ypresian and gpts:base-C24r (0.99 of the way) |
| E1 | Base of Acarinina sibaiyaensis | 55.5 | 56.000 | pinned to ics:base-Ypresian: in frame:wade2011 it sits exactly at that horizon, so it takes that horizon's age and has no independent calibration in model:gts2012 |
| E2 | Base of Pseudohastigerina wilcoxensis | 55.4 | 55.906 | linear between ties gpts:base-C24n.3n and ics:base-Ypresian (0.954 of the way) |
| E3 | Top of Morozovella velascoensis | 54.5 | 55.063 | linear between ties gpts:base-C24n.3n and ics:base-Ypresian (0.536 of the way) |
| E4 | Base of Morozovella formosa | 54 | 54.595 | linear between ties gpts:base-C24n.3n and ics:base-Ypresian (0.303 of the way) |
| O1 | Top of Hantkenina alabamensis | 33.7 | 33.900 | pinned to ics:base-Rupelian: in frame:wade2011 it sits exactly at that horizon, so it takes that horizon's age and has no independent calibration in model:gts2012 |

No constraint violations.

With ties: "reversals", the API reproduces run 1's violation; by default base E1 is reported as pinned to base Ypresian.

Trace for base E1 in run 2:
- pf:B-Acarinina_sibaiyaensis = 55.5 Ma in frame:wade2011 [src:wade2011]
- re-aged to 56 Ma: pinned to ics:base-Ypresian: in frame:wade2011 it sits exactly at that horizon, so it takes that horizon's age and has no independent calibration in model:gts2012

## 2b. A diachronous datum: base of Globorotalia truncatulinoides
| Requested region | Age (Ma) | Resolution |
| --- | ---: | --- |
| north-atlantic | 1.9 | from atlantic calibration |
| atlantic | 1.9 | from atlantic calibration |
| sw-pacific | 2.4 | from sw-pacific calibration |
| pacific | — | no single age; alternatives: sw-pacific 2.4. no region:pacific age for pf:B-Globorotalia_truncatulinoides: 1 regional calibration(s); choose a region |
| global | — | no single age; alternatives: sw-pacific 2.4, atlantic 1.9. no region:global age for pf:B-Globorotalia_truncatulinoides: 2 regional calibration(s), spread 0.50 Myr (diachronous); choose a region |

# Case 3 — a continuous curve: CENOGRID benthic δ13C

CIE onset in CENOGRID's own time: 55.898 ± 0.034 Ma (Bracketed in CENOGRID benthic d13C between the oldest excursion sample (55.864636 Ma) and the next older sample (55.931648 Ma); midpoint +- half-gap.)
| Model | Curve placed by | PETM δ13C minimum at (Ma) | Base Ypresian in model (Ma) |
| --- | --- | ---: | ---: |
| cenogrid | native ages | 55.834 | 55.898 |
| ics-2026-06 | offset via chemo:CIE-PETM | 55.936 | 56.000 |
| ics-2020 | offset via chemo:CIE-PETM | 55.936 | 56.000 |
| ics-2004 | offset via chemo:CIE-PETM | 55.736 | 55.800 |

Warnings carried with the re-aged curve: single tie point (chemo:CIE-PETM); applied a constant +0.102 Myr shift
The whole curve moves with the chart: the PETM always sits at that chart's base Ypresian, because the GSSP is defined at the CIE.

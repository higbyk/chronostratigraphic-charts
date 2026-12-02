/**
 * Chronostratigraphy kernel — core data model (v0.1).
 *
 * The one idea: the kernel stores CALIBRATIONS, not ages. A horizon (a point in the
 * rock record) is placed relative to something — an age in a published frame, a
 * position between two other horizons, an offset from one, or "same level as" one.
 * Ages are RESOLVED at read time under an AgeModel the reader chooses.
 *
 * The core knows three shapes only — intervals (Unit), points (Horizon) and curves
 * (Series). "Stage", "chron", "zone" are vocabulary that a Scheme defines.
 *
 * Every assertion carries a Source. Nothing is overwritten: data ships in Releases.
 */

/** Namespaced, stable identifier, e.g. "ics:Ypresian", "gpts:base-C24r". */
export type Id = string;

/** A citable origin for an assertion. Required on everything. */
export interface Source {
  id: Id;
  /** Short label for display, e.g. "Wade et al. 2011". */
  short?: string;
  citation: string;
  doi?: string;
  url?: string;
  /** SPDX-style licence of the data as we received it, e.g. "CC-BY-4.0", "CC0-1.0". */
  license: string;
  /** How the value reached us when it is not first-hand (e.g. "via Macrostrat API"). */
  via?: string;
  notes?: string;
}

/** An immutable, versioned bundle of assertions. Charts are reproducible from (release, age model). */
export interface Release {
  id: Id;
  title: string;
  version: string;
  issued: string; // ISO date
  sources: Id[];
}

/** Geographic or environmental scope. Hierarchical: a request for a child falls back to its parents. */
export interface Region {
  id: Id;
  name: string;
  parent?: Id; // undefined only for "region:global"
  /** Optional paleolatitude band in degrees [south, north]; diachrony is often latitudinal (decision 5). */
  latitudeBand?: [number, number];
}

/** A classification system: ICS chronostratigraphy, a GPTS, a biozonation, a regional stage scheme. */
export interface Scheme {
  id: Id;
  name: string;
  /** Open vocabulary, not a code branch: "chronostratigraphic", "magnetostratigraphic", "biostratigraphic", ... */
  kind: string;
  /** Rank vocabulary, coarsest first: ["Period","Epoch","Age"] or ["Chron","Subchron"]. */
  ranks: string[];
  region: Id;
  source: Id;
  /** Scheme-specific attributes that units may carry, with their types. Validated, never hard-coded. */
  attributes?: Record<string, "string" | "number" | "boolean">;
  /** Where the scheme sits in its source's grouping, outermost first (e.g. a datapack's column tree). */
  path?: string[];
  /** Free-text notes from the source, such as the references behind a zonation. */
  notes?: string;
}

/** A named interval in a scheme, bounded by two horizons. */
export interface Unit {
  id: Id;
  scheme: Id;
  name: string;
  rank: string;
  parent?: Id;
  base: Id; // Horizon id (older bound)
  top: Id; // Horizon id (younger bound)
  attributes?: Record<string, string | number | boolean>;
  links?: ExternalLink[];
  display?: { color?: string };
}

/** A point in the stratigraphic record: a boundary, a bioevent, a reversal, an isotope event... */
export interface Horizon {
  id: Id;
  name: string;
  /** Open vocabulary: "boundary", "bioevent", "reversal", "chemo-event", ... */
  kind: string;
  /** For bioevents: base (first occurrence) or top (last occurrence) of a taxon. */
  bioevent?: { taxon: string; event: "base" | "top" | "base-common" | "top-common"; taxonLink?: ExternalLink };
  /** For boundaries with a GSSP: where it is and what marks it. */
  gssp?: { locality: string; level?: string; ratified: boolean; source: Id };
  links?: ExternalLink[];
  /** The scheme that defines this horizon, when it belongs to one (a zonation's datum list, a column). */
  scheme?: Id;
}

export interface ExternalLink {
  system: string; // "ics", "mikrotax", "pbdb", "macrostrat", "wikidata"
  id: string;
  url?: string;
}

/** Where a calibration places a horizon. */
export type Position =
  /** An age as published, in a named frame (the age model the authors used). */
  | { kind: "age"; ma: number; pm?: number; frame: Id }
  /** Between two horizons; fraction 0 = at the older one, 1 = at the younger one. */
  | { kind: "between"; older: Id; younger: Id; fraction: number; pm?: number }
  /** A fixed duration above (younger, myr > 0) or below (older, myr < 0) another horizon. */
  | { kind: "offset"; ref: Id; myr: number; pm?: number }
  /** At the same level as another horizon (e.g. a GSSP placed at an event). */
  | { kind: "coeval"; ref: Id };

/** One sourced assertion about where a horizon sits. Many may exist per horizon; they never overwrite. */
export interface Calibration {
  id: Id;
  horizon: Id;
  position: Position;
  region: Id;
  source: Id;
  status: "accepted" | "provisional" | "disputed";
  note?: string;
}

/** A frame: a named set of horizon ages from one published scale (a chart version, a GPTS, a tuned record). */
export interface Frame {
  id: Id;
  name: string;
  /** Frames can extend others; entries here win over the parent's. */
  extends?: Id;
  anchors: Anchor[];
}

export interface Anchor {
  horizon: Id;
  ma: number;
  pm?: number;
  source: Id;
}

/** A recipe for turning calibrations into ages. Frames listed first win when two anchor the same horizon. */
export interface AgeModel {
  id: Id;
  name: string;
  frames: Id[];
  /** Preferred sources when several calibrations compete, best first. */
  prefer?: Id[];
}

/** A continuous measured variable along time (or depth), e.g. benthic δ18O. */
export interface Series {
  id: Id;
  name: string;
  variable: string;
  unit: string;
  region: Id;
  source: Id;
  /** The frame the x values were published in. */
  frame: Id;
  /** [age in frame (Ma), value] pairs, youngest first. */
  points: [number, number][];
  /** The scheme (column) the series came from, if any. */
  scheme?: Id;
}

/** A rule the data must obey, checked under any age model. Violations are reported, never hidden. */
export interface Constraint {
  id: Id;
  kind: "not-older-than" | "not-younger-than";
  a: Id; // horizon
  b: Id; // horizon
  source: Id;
  note: string;
}

/** Everything the kernel holds. In production this is a database; here, JSON files. */
export interface Dataset {
  release: Release;
  sources: Source[];
  regions: Region[];
  schemes: Scheme[];
  units: Unit[];
  horizons: Horizon[];
  calibrations: Calibration[];
  frames: Frame[];
  models: AgeModel[];
  series: Series[];
  constraints: Constraint[];
}

/**
 * Combine a base dataset with extension datasets (e.g. an imported regional datapack).
 * Arrays are concatenated; the Kernel constructor then rejects duplicate ids and dangling references.
 */
export function mergeDatasets(base: Dataset, ...extras: Dataset[]): Dataset {
  const out: Dataset = structuredClone(base);
  for (const x of extras) {
    out.release = { ...out.release, sources: [...out.release.sources, ...x.release.sources] };
    for (const key of ["sources", "regions", "schemes", "units", "horizons", "calibrations", "frames", "models", "series", "constraints"] as const) {
      (out[key] as unknown[]).push(...(x[key] as unknown[]));
    }
  }
  return out;
}

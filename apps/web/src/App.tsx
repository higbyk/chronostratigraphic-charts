import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chart, clampView, type ColumnDef, type Selection, type View } from "./Chart.tsx";
import { Inspector } from "./Inspector.tsx";
import { dataset, pickerModels, snapshot } from "./data.ts";
import { useTweenedSnapshot } from "./tween.ts";
import type { TieMode } from "@chrono/kernel";

const COLUMNS: ColumnDef[] = [
  { id: "epoch", label: "Epoch", type: "intervals", scheme: "scheme:ics", rank: "Epoch", weight: 0.8 },
  { id: "stage", label: "Stage", type: "intervals", scheme: "scheme:ics", rank: "Age", showAges: true, weight: 1.1 },
  { id: "polarity", label: "Polarity", short: "Pol.", type: "intervals", scheme: "scheme:gpts", style: "polarity", weight: 0.8 },
  { id: "zones", label: "Foram zones", short: "Zones", type: "intervals", scheme: "scheme:wade2011", weight: 0.8 },
  { id: "datums", label: "Datums", type: "points", kinds: ["bioevent", "chemo-event"], weight: 2.8 },
  { id: "d13c", label: "Benthic δ13C", short: "δ13C", unit: "‰ VPDB", type: "curve", series: "series:cenogrid-d13c", weight: 1.1 },
  { id: "d18o", label: "Benthic δ18O", short: "δ18O", unit: "‰ VPDB", type: "curve", series: "series:cenogrid-d18o", reversed: true, weight: 1.1 },
];

const PRESETS: { label: string; view: View }[] = [
  { label: "Paleogene", view: { from: 22.5, to: 67 } },
  { label: "Paleocene", view: { from: 55.3, to: 66.7 } },
  { label: "PETM", view: { from: 55.55, to: 56.35 } },
  { label: "Eocene", view: { from: 33.3, to: 56.7 } },
  { label: "Eocene–Oligocene", view: { from: 32.8, to: 35.4 } },
  { label: "Oligocene", view: { from: 22.5, to: 34.4 } },
];

const NARROW = "(max-width: 760px)";
/** Decision 1 (docs/decisions.md): newest ICS boundaries + the newest open polarity scale, labelled as mixed. */
const DEFAULT_MODEL = "model:mixed-2026-gpts2012";
const strip = (id: string, prefix: string) => id.replace(`${prefix}:`, "");

/** Everything that defines the current view lives in the URL, so any view can be shared as a link. */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const sel = p.get("sel");
  const [kind, ...rest] = sel ? sel.split(":") : [];
  return {
    model: p.get("model") ? `model:${p.get("model")}` : DEFAULT_MODEL,
    region: p.get("region") ? `region:${p.get("region")}` : "region:low-latitude",
    compare: p.get("compare") ? `model:${p.get("compare")}` : "",
    view: p.get("from") && p.get("to") ? clampView({ from: Number(p.get("from")), to: Number(p.get("to")) }) : PRESETS[0].view,
    selection: kind && rest.length ? ({ kind, id: rest.join(":") } as Selection) : null,
    hidden: p.get("hide")?.split(",").filter(Boolean) ?? null,
    ties: (p.get("ties") === "reversals" ? "reversals" : "all") as TieMode,
  };
}

export function App() {
  const initial = useMemo(readHash, []);
  const [model, setModel] = useState(initial.model);
  const [region, setRegion] = useState(initial.region);
  const [compare, setCompare] = useState(initial.compare);
  const [view, setView] = useState<View>(initial.view);
  const [selection, setSelection] = useState<Selection>(initial.selection);
  const [hidden, setHidden] = useState<string[]>(() => initial.hidden ?? (matchMedia(NARROW).matches ? ["epoch", "d18o"] : []));
  const [sheetOpen, setSheetOpen] = useState(Boolean(initial.selection));
  const [ties, setTies] = useState<TieMode>(initial.ties);

  const snap = useMemo(() => snapshot(model, region, ties), [model, region, ties]);
  const compareSnap = useMemo(() => (compare ? snapshot(compare, region, ties) : undefined), [compare, region, ties]);
  const display = useTweenedSnapshot(snap);
  const columns = COLUMNS.filter((c) => !hidden.includes(c.id));

  useEffect(() => {
    const p = new URLSearchParams();
    p.set("model", strip(model, "model"));
    p.set("region", strip(region, "region"));
    if (compare) p.set("compare", strip(compare, "model"));
    p.set("from", view.from.toFixed(3));
    p.set("to", view.to.toFixed(3));
    if (selection) p.set("sel", `${selection.kind}:${selection.id}`);
    if (hidden.length) p.set("hide", hidden.join(","));
    if (ties !== "all") p.set("ties", ties);
    history.replaceState(null, "", `#${p.toString()}`);
  }, [model, region, compare, view, selection, hidden, ties]);

  // Smoothly move the view for presets and zoom buttons (drag and wheel update it directly).
  const anim = useRef(0);
  const goTo = useCallback((target: View) => {
    cancelAnimationFrame(anim.current);
    const start = performance.now();
    const from = { ...viewRef.current };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setView(clampView(target));
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 380), k = 1 - (1 - t) ** 3;
      setView(clampView({ from: from.from + (target.from - from.from) * k, to: from.to + (target.to - from.to) * k }));
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  const viewRef = useRef(view);
  viewRef.current = view;
  const onView = useCallback((v: View) => { cancelAnimationFrame(anim.current); setView(v); }, []);
  const zoom = (f: number) => {
    const mid = (view.from + view.to) / 2, half = ((view.to - view.from) / 2) * f;
    goTo({ from: mid - half, to: mid + half });
  };
  const select = (s: Selection) => { setSelection(s); setSheetOpen(Boolean(s) || sheetOpen); };

  const depth = (id: string): number => { const r = dataset.regions.find((x) => x.id === id); return r?.parent ? 1 + depth(r.parent) : 0; };

  return (
    <div className="app">
      <header className="toolbar">
        <div className="title">
          <h1>Paleogene time scale</h1>
          <p>Every age here is calculated from sourced calibrations, under the age model you choose. Select anything to see how.</p>
        </div>
        <div className="controls">
          <label>
            <span>Age model</span>
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {pickerModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label>
            <span>Region</span>
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              {dataset.regions.map((r) => <option key={r.id} value={r.id}>{"  ".repeat(depth(r.id))}{r.name}</option>)}
            </select>
          </label>
          <label>
            <span>Compare stage bases with{compare ? " (dashed)" : ""}</span>
            <select value={compare} onChange={(e) => setCompare(e.target.value)}>
              <option value="">Nothing</option>
              {pickerModels.filter((m) => m.id !== model).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        </div>
      </header>

      <nav className="rangebar" aria-label="Time range">
        <div className="presets">
          {PRESETS.map((p) => {
            const on = Math.abs(p.view.from - view.from) < 0.01 && Math.abs(p.view.to - view.to) < 0.01;
            return <button key={p.label} className={on ? "on" : undefined} aria-pressed={on} onClick={() => goTo(p.view)}>{p.label}</button>;
          })}
        </div>
        <div className="tools">
          <button onClick={() => zoom(0.5)} aria-label="Zoom in">+</button>
          <button onClick={() => zoom(2)} aria-label="Zoom out">−</button>
          <details className="columns-menu">
            <summary>Columns</summary>
            <div className="menu">
              {COLUMNS.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={!hidden.includes(c.id)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== c.id) : [...hidden, c.id])} />
                  {c.label}
                </label>
              ))}
            </div>
          </details>
          <button className="sheet-toggle" onClick={() => setSheetOpen(!sheetOpen)} aria-expanded={sheetOpen}>
            {sheetOpen ? "Hide details" : selection ? "Details" : "Checks"}
          </button>
        </div>
      </nav>

      <main className="workspace">
        <Chart
          snap={snap}
          display={display}
          compare={compareSnap}
          view={view}
          onView={onView}
          columns={columns}
          selection={selection}
          onSelect={select}
        />
        <aside className={sheetOpen ? "inspector open" : "inspector"} aria-label="Details">
          <Inspector snap={snap} model={model} region={region} ties={ties} onTies={setTies} selection={selection} onSelect={select} />
          <footer className="about">
            Proof of concept on open data: ICS chart data (CC BY 4.0), GTS2012 and CK95 polarity scales, Wade et al. 2011 zones, CENOGRID isotopes.
            Code under AGPL-3.0; project data under CC BY 4.0.{" "}
            <a href="https://github.com/higbyk/chronostratigraphic-charts" target="_blank" rel="noreferrer">Code, data and sources</a>
          </footer>
        </aside>
      </main>
    </div>
  );
}

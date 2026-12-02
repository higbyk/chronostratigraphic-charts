/**
 * The "why" panel: for anything selected, the resolved age, its uncertainty, every step and source
 * that produced it, competing answers, and the same item under every other age model.
 * With nothing selected it shows the checks for the current age model.
 */
import type { ReactNode } from "react";
import type { Resolved, Step, TieMode } from "@chrono/kernel";
import { acrossModels, dataset, fmtMa, horizonOf, humanize, nameOf, schemeOf, sourceOf, unitOf, type Snapshot } from "./data.ts";
import type { Selection } from "./Chart.tsx";

interface Props {
  snap: Snapshot;
  model: string;
  region: string;
  ties: TieMode;
  onTies: (t: TieMode) => void;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function SourceLink({ id }: { id: string }) {
  const s = sourceOf(id);
  if (!s) return null;
  const href = s.doi ? `https://doi.org/${s.doi}` : s.url;
  const label = s.short ?? s.citation;
  return href ? <a href={href} target="_blank" rel="noreferrer" title={s.citation}>{label}</a> : <span title={s.citation}>{label}</span>;
}

function Trace({ steps }: { steps: Step[] }) {
  return (
    <ol className="trace">
      {steps.map((s, i) => (
        <li key={i}>
          {capitalize(humanize(s.what))}
          {s.source && <> <span className="trace-src">(<SourceLink id={s.source} />)</span></>}
        </li>
      ))}
    </ol>
  );
}

function Age({ r, label }: { r: Resolved; label?: ReactNode }) {
  return (
    <div className="age-block">
      {label && <h4>{label}</h4>}
      {r.ma !== undefined ? (
        <p className="age"><span className="age-value">{fmtMa(r.ma)}</span> Ma{r.pm !== undefined && <span className="age-pm"> ± {fmtMa(r.pm)}</span>}</p>
      ) : (
        <p className="age missing">No age under this model and region</p>
      )}
      {r.pinnedTo && (
        <p className="pinned">
          Pinned to the {nameOf(r.pinnedTo).replace(/^Base of /, "base of ")}. The source places this horizon exactly there, so it takes that age
          and has no independent calibration under this age model.
        </p>
      )}
      {r.trace.length > 0 && <Trace steps={r.trace} />}
      {r.warnings.map((w, i) => <p key={i} className="warning">{humanize(w)}</p>)}
      {r.alternatives.length > 0 && (
        <div className="alternatives">
          <h5>{r.ma === undefined ? "Regional ages" : "Other calibrations"}</h5>
          <ul>
            {r.alternatives.map((a, i) => (
              <li key={i}>
                {fmtMa(a.ma)} Ma, {nameOf(a.region)}
                {a.trace.at(-1)?.source && <> (<SourceLink id={a.trace.at(-1)!.source!} />)</>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AcrossModels({ horizon, region, model, ties }: { horizon: string; region: string; model: string; ties: TieMode }) {
  const rows = acrossModels(horizon, region, ties).filter((x) => x.r.ma !== undefined);
  if (rows.length < 2) return null;
  return (
    <details className="across">
      <summary>Same horizon in every age model</summary>
      <table>
        <tbody>
          {rows.map(({ model: m, r }) => (
            <tr key={m.id} className={m.id === model ? "current" : undefined}>
              <td>{m.name}</td>
              <td className="num">{fmtMa(r.ma)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Where a column comes from: its path in the source, its notes (often the references), and the source. */
function SchemeAbout({ id }: { id: string }) {
  const s = schemeOf(id);
  if (!s || (!s.notes && !s.path)) return null;
  return (
    <details className="across">
      <summary>About this column</summary>
      {s.path && <p className="meta">{[...s.path, s.name].join(" › ")}</p>}
      {s.notes && <p className="notes">{s.notes}</p>}
      <p className="meta">Source: <SourceLink id={s.source} /></p>
    </details>
  );
}

function Checks({ snap, model, ties, onTies, onSelect }: { snap: Snapshot; model: string; ties: TieMode; onTies: Props["onTies"]; onSelect: Props["onSelect"] }) {
  return (
    <>
      <h2>Checks under {nameOf(model)}</h2>
      <p className="hint">Select a boundary, zone, datum or curve to see where its age comes from.</p>
      <p className="hint">
        An age marked ≈ was converted from another published scale through tie points; red means only one tie point was available.
        An age marked = is pinned: the source puts it exactly at a tie point, so it takes that point's age.
        A curve marked ≠ could not be converted and is shown on its own published ages.
      </p>
      <label className="setting">
        <span>Tie points for converted ages</span>
        <select value={ties} onChange={(e) => onTies(e.target.value as TieMode)}>
          <option value="all">Reversals, plus boundaries the authors placed</option>
          <option value="reversals">Polarity reversals only</option>
        </select>
      </label>
      <h3>Consistency</h3>
      {snap.violations.length === 0 ? (
        <p className="ok">No conflicts. Every zone and stage is the right way up, and every stated rule holds.</p>
      ) : (
        <ul className="violations">
          {snap.violations.map((v) => <li key={v.constraint}>{humanize(v.message)}</li>)}
        </ul>
      )}
      <h3>GSSP markers against the chart</h3>
      {snap.gssp.length === 0 ? (
        <p className="hint">This age model can't place any GSSP marker independently. Try GTS2012, which includes a polarity scale.</p>
      ) : (
        <>
          <p className="hint">Each boundary's defining marker, resolved independently, compared with the age the chart states.</p>
          <table className="gssp">
            <thead><tr><th>Base of</th><th className="num">Chart</th><th className="num">Marker</th><th className="num">Diff.</th></tr></thead>
            <tbody>
              {snap.gssp.map((g) => {
                const d = g.chart !== undefined && g.implied !== undefined ? g.chart - g.implied : undefined;
                return (
                  <tr key={g.horizon} onClick={() => onSelect({ kind: "horizon", id: g.horizon })} title={g.marker}>
                    <td><button className="link" onClick={() => onSelect({ kind: "horizon", id: g.horizon })}>{nameOf(g.horizon).replace("Base of ", "")}</button></td>
                    <td className="num">{fmtMa(g.chart, 2)}</td>
                    <td className="num">{fmtMa(g.implied, 3)}</td>
                    <td className={d !== undefined && Math.abs(d) >= 0.1 ? "num flag" : "num"}>{d === undefined ? "—" : `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(3)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hint">Differences of 0.1 Myr or more are highlighted. Charts round to 0.01–0.1 Myr.</p>
        </>
      )}
    </>
  );
}

export function Inspector({ snap, model, region, ties, onTies, selection, onSelect }: Props) {
  // A selection from a shared link may point at data that hasn't loaded yet: show the checks meanwhile.
  const known = selection && (selection.kind === "unit" ? unitOf(selection.id) : selection.kind === "horizon" ? horizonOf(selection.id) : dataset.series.find((x) => x.id === selection.id));
  if (!selection || !known) return <Checks snap={snap} model={model} ties={ties} onTies={onTies} onSelect={onSelect} />;
  const back = <button className="back" onClick={() => onSelect(null)}>Back to checks</button>;

  if (selection.kind === "unit") {
    const u = unitOf(selection.id)!;
    const r = snap.units.get(u.id)!;
    const scheme = schemeOf(u.scheme)!;
    const parent = u.parent ? unitOf(u.parent) : undefined;
    const gssp = horizonOf(u.base)?.gssp;
    return (
      <>
        {back}
        <h2>{u.name}</h2>
        <p className="meta">
          {u.rank === "Unit" ? "Unit" : u.rank} in {scheme.name}
          {parent && <>, within <button className="link" onClick={() => onSelect({ kind: "unit", id: parent.id })}>{parent.name}</button></>}
          {u.attributes?.polarity ? `, ${u.attributes.polarity === "N" ? "normal" : "reversed"} polarity` : ""}
          {u.attributes?.lithology ? `. Lithology: ${String(u.attributes.lithology).toLowerCase()}` : ""}
          {scheme.region !== "region:global" && <>. Region: {nameOf(scheme.region)}</>}
        </p>
        {gssp && (
          <p className="gssp-note">
            {gssp.ratified ? "Base defined by a ratified GSSP" : "Base GSSP not yet ratified"}: {gssp.locality.replace(/,(?=\S)/g, ", ").replace(/\.$/, "")}{gssp.level ? `, ${gssp.level.replace(/\.$/, "")}` : ""}.
          </p>
        )}
        <Age r={r.base} label={<button className="link" onClick={() => onSelect({ kind: "horizon", id: u.base })}>{nameOf(u.base)}</button>} />
        <Age r={r.top} label={<button className="link" onClick={() => onSelect({ kind: "horizon", id: u.top })}>{nameOf(u.top)}</button>} />
        {r.base.ma !== undefined && r.top.ma !== undefined && <p className="meta">Duration {(r.base.ma - r.top.ma).toFixed(3)} Myr</p>}
        <AcrossModels horizon={u.base} region={region} model={model} ties={ties} />
        <SchemeAbout id={u.scheme} />
      </>
    );
  }

  if (selection.kind === "horizon") {
    const h = horizonOf(selection.id)!;
    const r = snap.horizons.get(h.id)!;
    const link = h.bioevent?.taxonLink;
    const cals = dataset.calibrations.filter((c) => c.horizon === h.id);
    return (
      <>
        {back}
        <h2>{h.bioevent ? <>{h.bioevent.event === "base" ? "Base of " : "Top of "}<i>{h.bioevent.taxon}</i></> : h.name}</h2>
        <p className="meta">
          {h.kind === "bioevent" ? (h.bioevent?.event === "base" ? "First occurrence" : "Last occurrence") : h.kind === "chemo-event" ? "Isotope event" : h.kind === "reversal" ? "Polarity reversal" : "Boundary"}
          {link?.url && <>. <a href={link.url} target="_blank" rel="noreferrer">See the taxon on Mikrotax</a></>}
        </p>
        {h.gssp && <p className="gssp-note">{h.gssp.ratified ? "Ratified GSSP" : "GSSP not ratified"}: {h.gssp.locality}.</p>}
        <Age r={r} />
        {cals.length > 0 && (
          <div className="calibrations">
            <h5>Stored calibrations</h5>
            <ul>{cals.map((c) => <li key={c.id}>{c.note ? humanize(c.note) : humanize(c.id)} (<SourceLink id={c.source} />)</li>)}</ul>
          </div>
        )}
        <AcrossModels horizon={h.id} region={region} model={model} ties={ties} />
        {h.scheme && <SchemeAbout id={h.scheme} />}
      </>
    );
  }

  const s = dataset.series.find((x) => x.id === selection.id)!;
  const v = snap.series.get(s.id)!;
  return (
    <>
      {back}
      <h2>{s.name}</h2>
      <p className="meta">{s.points.length.toLocaleString("en-US")} samples, {s.unit} (<SourceLink id={s.source} />)</p>
      <h4>How it is placed in time</h4>
      <p>Published in {nameOf(s.frame)}. {humanize(v.why.charAt(0).toUpperCase() + v.why.slice(1))}.</p>
      {v.warnings.map((w, i) => <p key={i} className="warning">{humanize(w)}</p>)}
      <p className="hint">The Ypresian GSSP is defined at the onset of this carbon isotope excursion, so every chart's base Ypresian becomes a tie point for the curve.</p>
    </>
  );
}

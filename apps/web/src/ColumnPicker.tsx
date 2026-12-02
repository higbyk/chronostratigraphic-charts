/**
 * The Columns menu: built-in columns on or off, plus columns from extension datasets
 * (loaded on demand), grouped by where they sit in their source and searchable.
 */
import { useMemo, useState } from "react";
import { EXTENSIONS, extensionSchemes, isLoaded, loadExtension, nameOf } from "./data.ts";
import type { ColumnDef } from "./Chart.tsx";

/** Shown first after loading the Australian data: one palynology zonation, one dinocyst zonation, one basin. */
const SUGGESTED = ["Aus spore-pollen zones (HMP'87; Partridge'06)", "Australian dinocyst zones (Partridge '06)", "Latrobe Valley Lithostratigraphy"];

interface Props {
  builtIn: ColumnDef[];
  hidden: string[];
  onHidden: (h: string[]) => void;
  extra: string[];
  onExtra: (e: string[]) => void;
  onLoaded: () => void;
}

export function ColumnPicker({ builtIn, hidden, onHidden, extra, onExtra, onLoaded }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = new Map<string, { id: string; name: string; region: string }[]>();
    for (const s of extensionSchemes()) {
      const where = [s.name, ...(s.path ?? []), nameOf(s.region)].join(" ").toLowerCase();
      if (q && !where.includes(q)) continue;
      const group = s.path?.[1] ?? s.path?.[0] ?? "Other";
      out.set(group, [...(out.get(group) ?? []), { id: s.id, name: s.name, region: nameOf(s.region) }]);
    }
    return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, busy, extra.length]);

  const load = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await loadExtension(id);
      const suggested = extensionSchemes().filter((s) => SUGGESTED.includes(s.name)).map((s) => s.id);
      onExtra([...new Set([...extra, ...suggested])]);
      onLoaded();
    } catch (e) {
      setError(`Couldn't load the data: ${(e as Error).message}. Check your connection and try again.`);
    } finally {
      setBusy(null);
    }
  };
  const toggle = (id: string, on: boolean) => onExtra(on ? [...extra, id] : extra.filter((x) => x !== id));

  return (
    <details className="columns-menu">
      <summary>Columns{extra.length ? ` (+${extra.length})` : ""}</summary>
      <div className="menu">
        {builtIn.map((c) => (
          <label key={c.id}>
            <input type="checkbox" checked={!hidden.includes(c.id)} onChange={(e) => onHidden(e.target.checked ? hidden.filter((h) => h !== c.id) : [...hidden, c.id])} />
            {c.label}
          </label>
        ))}
        {EXTENSIONS.map((x) => (
          <section key={x.id} className="extension">
            <h4>{x.label}</h4>
            {!isLoaded(x.id) ? (
              <>
                <p className="hint">Zonations and basin lithostratigraphy for the Paleogene, imported from Geoscience Australia's datapack (CC BY 4.0).</p>
                <button className="load" onClick={() => load(x.id)} disabled={busy === x.id}>{busy === x.id ? "Loading…" : `Add Australian columns (${x.size})`}</button>
                {error && <p className="error">{error}</p>}
              </>
            ) : (
              <>
                <input className="search" type="search" placeholder="Search zonations, basins, formations" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search Australian columns" />
                <div className="ext-list">
                  {groups.length === 0 && <p className="hint">No columns match "{query}".</p>}
                  {groups.map(([group, items]) => (
                    <div key={group} className="ext-group">
                      <h5>{group}</h5>
                      {items.map((it) => (
                        <label key={it.id} title={`${it.name} (${it.region})`}>
                          <input type="checkbox" checked={extra.includes(it.id)} onChange={(e) => toggle(it.id, e.target.checked)} />
                          <span>{it.name}{it.region !== "Australia" && <span className="region"> {it.region}</span>}</span>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        ))}
      </div>
    </details>
  );
}

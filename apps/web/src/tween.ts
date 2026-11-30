/**
 * When the age model changes, every boundary, datum and curve point slides from its old age to its
 * new one. The motion answers the reader's action and shows exactly what moved. Reduced motion → instant.
 */
import { useEffect, useRef, useState } from "react";
import type { Snapshot } from "./data.ts";

interface Values {
  nums: Map<string, number | undefined>;
  series: Map<string, [number, number][]>;
}

export interface Display {
  unit(id: string): { base?: number; top?: number };
  horizon(id: string): number | undefined;
  series(id: string): [number, number][];
  moving: boolean;
}

const DURATION = 650;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function valuesOf(s: Snapshot): Values {
  const nums = new Map<string, number | undefined>();
  for (const [id, u] of s.units) { nums.set(`u:${id}:b`, u.base.ma); nums.set(`u:${id}:t`, u.top.ma); }
  for (const [id, h] of s.horizons) nums.set(`h:${id}`, h.ma);
  return { nums, series: new Map([...s.series].map(([id, v]) => [id, v.points])) };
}

function mix(from: Values, to: Values, k: number): Values {
  if (k >= 1) return to;
  const nums = new Map<string, number | undefined>();
  for (const [key, b] of to.nums) {
    const a = from.nums.get(key);
    nums.set(key, a === undefined || b === undefined ? b : a + (b - a) * k);
  }
  const series = new Map<string, [number, number][]>();
  for (const [id, b] of to.series) {
    const a = from.series.get(id);
    series.set(id, !a || a.length !== b.length ? b : b.map(([x, y], i) => [a[i][0] + (x - a[i][0]) * k, y]));
  }
  return { nums, series };
}

export function useTweenedSnapshot(snap: Snapshot): Display {
  const fromRef = useRef<Values | null>(null);
  const toRef = useRef<Values>(valuesOf(snap));
  const keyRef = useRef(snap.key);
  const [k, setK] = useState(1);
  const kRef = useRef(1);

  if (keyRef.current !== snap.key) {
    // Freeze wherever we are now (even mid-slide) and slide from there to the new model.
    fromRef.current = mix(fromRef.current ?? toRef.current, toRef.current, ease(kRef.current));
    toRef.current = valuesOf(snap);
    keyRef.current = snap.key;
    kRef.current = reduceMotion() ? 1 : 0;
  }

  useEffect(() => {
    if (kRef.current >= 1) { setK(1); return; }
    let raf = 0;
    const start = performance.now() - kRef.current * DURATION;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      kRef.current = t;
      setK(t);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [snap.key]);

  const v = fromRef.current && k < 1 ? mix(fromRef.current, toRef.current, ease(kRef.current)) : toRef.current;
  return {
    unit: (id) => ({ base: v.nums.get(`u:${id}:b`), top: v.nums.get(`u:${id}:t`) }),
    horizon: (id) => v.nums.get(`h:${id}`),
    series: (id) => v.series.get(id) ?? [],
    moving: kRef.current < 1,
  };
}

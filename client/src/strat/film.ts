import { useEffect, useRef, useState, type RefObject } from 'react';
import type { StratFilm } from '../../../shared/strat/room.ts';

/** Fetches a picture in full before it is shown, so what is on screen never blinks while the next one loads. */
async function whole(url: string, stop: AbortSignal): Promise<string | null> {
  try {
    const r = await fetch(url, { signal: stop });
    return r.ok && !stop.aborted ? URL.createObjectURL(await r.blob()) : null;
  } catch {
    return null;
  }
}

interface Row {
  from: string;
  src: string;
  /** the tiles this copy shows: a tile won since then waits for the next copy */
  tiles: Set<number>;
}
/** The rows of the moving board that have arrived. */
export function useFilm(film: StratFilm | null, size: number): Map<number, Row> {
  const [rows, setRows] = useState(new Map<number, Row>());
  const now = useRef(rows);
  const key = film ? Object.values(film.rows).join() : '';
  useEffect(() => {
    const stop = new AbortController();
    const put = (y: number, row: Row | null) => {
      const old = now.current.get(y);
      if (old) setTimeout(() => URL.revokeObjectURL(old.src), 1000);
      const next = new Map(now.current);
      if (row) next.set(y, row);
      else next.delete(y);
      now.current = next;
      setRows(next);
    };
    for (const y of now.current.keys()) if (!film?.rows[y]) put(y, null);
    for (const [k, from] of Object.entries(film?.rows ?? {})) {
      const y = Number(k);
      if (now.current.get(y)?.from === from) continue;
      const tiles = new Set(film!.tiles.filter((at) => Math.floor(at / size) === y));
      void whole(from, stop.signal).then((src) => {
        if (src && stop.signal.aborted) URL.revokeObjectURL(src);
        else if (src) put(y, { from, src, tiles });
      });
    }
    return () => stop.abort();
    // the addresses change whenever what they show does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size]);
  useEffect(
    () => () => {
      for (const r of now.current.values()) URL.revokeObjectURL(r.src);
      now.current = new Map();
    },
    [],
  );
  return rows;
}

/** Steps every moving tile to the same frame, off the same clock. Someone who asked for less motion keeps the first frame. */
export function usePlay(film: StratFilm | null, board: RefObject<HTMLElement | null>) {
  const [frames, ms] = [film?.frames ?? 0, film?.ms ?? 0];
  useEffect(() => {
    if (!frames || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      const y = `${((Math.floor(Date.now() / ms) % frames) / (frames - 1)) * 100}%`;
      for (const el of board.current?.querySelectorAll<HTMLElement>('.st-film') ?? []) el.style.backgroundPositionY = y;
    }, ms);
    return () => clearInterval(t);
  }, [frames, ms, board]);
}

/** The still picture until the moving one has arrived in full. */
export function useMovie(still: string, movie: string | null): string {
  const [ready, setReady] = useState<{ from: string; src: string } | null>(null);
  useEffect(() => {
    if (!movie) return;
    const stop = new AbortController();
    let src: string | null = null;
    void whole(movie, stop.signal).then((got) => {
      src = got;
      if (got && stop.signal.aborted) URL.revokeObjectURL(got);
      else if (got) setReady({ from: movie, src: got });
    });
    return () => {
      stop.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [movie]);
  return movie && ready?.from === movie ? ready.src : still;
}

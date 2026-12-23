import { useEffect, useRef, useState, type RefObject } from 'react';
import type { StratFilm } from '../../../shared/strat/room.ts';

/** Fetches and decodes a picture in full before it is shown, so what is on screen never blinks while the next one loads. */
async function whole(url: string, stop: AbortSignal): Promise<string | null> {
  for (let tries = 0; tries < 4 && !stop.aborted; tries++) {
    if (tries) await new Promise((r) => setTimeout(r, 800 * tries));
    try {
      const r = await fetch(url, { signal: stop });
      // busy: worth another go. Anything else won't change by asking again.
      if (r.status === 429 || r.status >= 500) continue;
      if (!r.ok) return null;
      const src = URL.createObjectURL(await r.blob());
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => null);
      return src;
    } catch {
      /* the connection dropped, or a newer picture has taken over */
    }
  }
  return null;
}

interface Still {
  src: string;
  /** the tiles this copy shows, or null for all of them. One won since then waits for the next copy. */
  tiles: Set<number> | null;
}
/** The newest picture that has arrived. The one before it stays up until then. `open` is what it will show, or null for everything. */
export function useStill(url: string | null, open: number[] | null): Still | null {
  const [still, setStill] = useState<Still | null>(null);
  const now = useRef<{ copy: Still | null; asked: number; shown: number }>({ copy: null, asked: 0, shown: 0 });
  useEffect(() => {
    const s = now.current;
    const mine = ++s.asked;
    const put = (copy: Still | null) => {
      const old = s.copy;
      s.shown = mine;
      s.copy = copy;
      setStill(copy);
      if (old) setTimeout(() => URL.revokeObjectURL(old.src), 1000);
    };
    if (!url) return put(null);
    const tiles = open && new Set(open);
    // older ones are let finish, so a quick run of moves still shows each step as it lands
    void whole(url, new AbortController().signal).then((src) => {
      if (src && mine > s.shown) put({ src, tiles });
      else if (src) URL.revokeObjectURL(src);
    });
    // `open` changes only together with the address
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => {
    const s = now.current;
    return () => {
      s.shown = Infinity;
      if (s.copy) URL.revokeObjectURL(s.copy.src);
      s.copy = null;
    };
  }, []);
  return still;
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

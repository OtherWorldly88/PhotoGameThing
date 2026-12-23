import { useEffect, useRef, useState, type RefObject } from 'react';
import type { StratFilm, StratPack, StratPrize } from '../../../shared/strat/room.ts';

/** A picture in memory, decoded in full before it is shown, so what is on screen never blinks. */
async function ready(image: Blob): Promise<string> {
  const src = URL.createObjectURL(image);
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => null);
  return src;
}
async function whole(url: string, stop: AbortSignal): Promise<string | null> {
  const got = await fetched(url, stop);
  return got && ready(got);
}
async function fetched(url: string, stop: AbortSignal): Promise<Blob | null> {
  for (let tries = 0; tries < 4 && !stop.aborted; tries++) {
    if (tries) await new Promise((r) => setTimeout(r, 800 * tries));
    try {
      const r = await fetch(url, { signal: stop });
      // busy: worth another go. Anything else won't change by asking again.
      if (r.status === 429 || r.status >= 500) continue;
      if (!r.ok) return null;
      return await r.blob();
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

/** Browsers only unlock things on a secure page. Without that, everything is fetched the plain way when it is needed. */
const canOpen = !!globalThis.crypto?.subtle;
async function unlock(sealed: BufferSource, key: string, kind = 0): Promise<ArrayBuffer> {
  const nonce = new Uint8Array(12);
  nonce[0] = kind;
  const k = await crypto.subtle.importKey('raw', Uint8Array.from(atob(key), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, sealed);
}

/** The board's tiles that have been unlocked, from a locked copy fetched in the background. Null until the first ones are ready. */
export function usePack(pack: StratPack | null, size: number): Map<number, string> | null {
  const [open, setOpen] = useState<{ url: string; tiles: Map<number, string> } | null>(null);
  const [got, setGot] = useState<{ url: string; bytes: Uint8Array<ArrayBuffer> } | null>(null);
  const done = useRef(new Map<number, string>());
  const url = (canOpen && pack?.url) || null;
  useEffect(() => {
    if (!url) return;
    const stop = new AbortController();
    void fetched(url, stop.signal).then(async (b) => {
      if (!b) return;
      const bytes = new Uint8Array(await b.arrayBuffer());
      if (!stop.signal.aborted) setGot({ url, bytes });
    });
    return () => {
      stop.abort();
      for (const src of done.current.values()) URL.revokeObjectURL(src);
      done.current = new Map();
      setOpen(null);
      setGot(null);
    };
  }, [url]);
  const keys = pack ? Object.keys(pack.keys).join() : '';
  useEffect(() => {
    if (!pack || !got || got.url !== url) return;
    let on = true;
    const long = got.bytes.length / (size * size);
    const mine = done.current;
    const fresh = Object.entries(pack.keys).filter(([at]) => !mine.has(Number(at)));
    void Promise.all(
      fresh.map(async ([k, key]) => {
        const at = Number(k);
        const plain = await unlock(got.bytes.subarray(at * long, (at + 1) * long), key);
        const src = await ready(new Blob([plain.slice(4, 4 + new DataView(plain).getUint32(0))], { type: 'image/webp' }));
        if (done.current === mine && !mine.has(at)) mine.set(at, src);
        else URL.revokeObjectURL(src);
      }),
    ).then(
      () => on && setOpen({ url: got.url, tiles: new Map(mine) }),
      () => null, // the plain picture stays in use
    );
    return () => void (on = false);
    // the keys change whenever the tiles they open do
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [got, keys, size, url]);
  return open && open.url === url ? open.tiles : null;
}

/** Fetches every won photo, locked, one after another in the background. */
export function useVault(prize: StratPrize[]): Map<string, ArrayBuffer> {
  const vault = useRef(new Map<string, ArrayBuffer>());
  const urls = [...prize.map((p) => p.sealed.still), ...prize.flatMap((p) => p.sealed.movie ?? [])].join();
  useEffect(() => {
    if (!canOpen || !urls) return;
    const stop = new AbortController();
    void (async () => {
      for (const url of urls.split(',')) {
        if (vault.current.has(url)) continue;
        const b = await fetched(url, stop.signal);
        if (stop.signal.aborted) return;
        if (b) vault.current.set(url, await b.arrayBuffer());
      }
    })();
    return () => stop.abort();
  }, [urls]);
  return vault.current;
}
/** One photo that has just been opened: from the vault if it is there already, or else fetched now. */
export function useOpened(vault: Map<string, ArrayBuffer>, sealed: string | null, plain: string | null, key: string | null, kind: 0 | 1): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!plain) return;
    const stop = new AbortController();
    let mine: string | null = null;
    void (async () => {
      const locked = sealed && key ? vault.get(sealed) : undefined;
      const open = locked && (await unlock(locked, key!, kind).catch(() => null));
      mine = open ? await ready(new Blob([open], { type: 'image/webp' })) : await whole(plain, stop.signal);
      if (!mine) return;
      if (stop.signal.aborted) URL.revokeObjectURL(mine);
      else setSrc(mine);
    })();
    return () => {
      stop.abort();
      if (mine) URL.revokeObjectURL(mine);
    };
  }, [vault, sealed, plain, key, kind]);
  return src;
}

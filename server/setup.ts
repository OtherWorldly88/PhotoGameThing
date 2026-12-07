// Builds the default house for a photo count, following the doc's scaling table.
import { DEFAULT_TIERS, type GameMode, type RoomSetup, type Settings } from '../shared/types.ts';

// Rooms with photos per floor (1..6) and empty rooms per floor (1..5), by photo count (guess).
const SCALING: Record<number, { full: number[]; empty: number[] }> = {
  6: { full: [1, 1, 1, 1, 1, 1], empty: [1, 1, 1, 1, 1] },
  7: { full: [2, 1, 1, 1, 1, 1], empty: [1, 1, 1, 1, 1] },
  8: { full: [2, 2, 1, 1, 1, 1], empty: [1, 1, 1, 1, 1] },
  9: { full: [2, 2, 2, 1, 1, 1], empty: [1, 1, 1, 1, 1] },
  10: { full: [3, 2, 2, 1, 1, 1], empty: [2, 1, 1, 1, 1] },
  11: { full: [3, 2, 2, 2, 1, 1], empty: [2, 1, 1, 1, 1] },
  12: { full: [3, 3, 2, 2, 1, 1], empty: [2, 2, 1, 1, 1] },
};

const NAMES: string[][] = [
  ['Study', 'Kitchen', 'Lounge', 'Cupboard', 'Conservatory', 'Parlour'],
  ['Library', 'Music room', 'Gym', 'Billiard room', 'Pantry', 'Den'],
  ['Guest bedroom', 'Bathroom', 'Sewing room', 'Laundry', 'Wine nook'],
  ['Dressing room', 'Balcony', 'Linen closet', 'Powder room', 'Reading nook'],
  ['Sun room', 'Attic nook', 'Hidden loft', 'Starlit study'],
  ['Master bedroom', 'Walk-in closet', 'Ensuite', 'Boudoir', 'Vanity'],
];
const PLATES: string[][] = [
  ['Working late', 'Apron on', 'Night in', 'Coat check', 'Among the ferns', 'Tea for two'],
  ['Reading in bed', 'Encore', 'After the run', 'Your shot', 'Midnight snack', 'Slow jazz'],
  ['Lazy Sunday', 'Steamed up mirror', 'Loose threads', 'Spin cycle', 'One more glass'],
  ['Mid change', 'Morning air', 'Fresh sheets', 'Just a touch', 'Turn the page'],
  ['Nothing to hide', 'Come find me', 'Up in the rafters', 'Golden hour'],
  ['Worth the climb', 'Hanging by a thread', 'Steamy', 'Velvet and lace', 'Lipstick on the mirror'],
];

let counter = 0;
const rid = () => `r${(++counter).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export const DEFAULT_TIER_PHOTOS = [3, 3, 2, 2, 1, 1];
/** Lite default: one photo per floor and two in the master bedroom. With a door in every doorway that is 17 doors. */
export const LITE_TIER_PHOTOS = [1, 1, 1, 1, 1, 2];
/** Doors on each floor, ground floor first: more doors the higher you climb. */
export const DOORS_PER_FLOOR = [3, 3, 4, 4, 5, 5];

/** Painted doorways on floors 1 to 5 of the house picture. The quick-party house puts a door in every one. */
export const LITE_DOORWAYS = [3, 3, 3, 4, 3];

/** One floor per tier, sized by how many photos the host put in that tier: 1 or 2 photos a room, plus empty rooms with gags. */
export function buildHouseFromTiers(tierPhotos: number[]): RoomSetup[] {
  const rooms: RoomSetup[] = [];
  for (let f = 1; f <= 6; f++) {
    const k = Math.max(0, Math.min(10, Math.round(tierPhotos[f - 1] ?? 0)));
    const names = f === 6 ? NAMES[5] : shuffle([...NAMES[f - 1]]); // a fresh set of names each time the house is built
    const plates = PLATES[f - 1];
    if (f === 6) {
      // the master bedroom holds the whole top tier and sits in the middle, between empty decoy doors
      const doors = DOORS_PER_FLOOR[5];
      const decoys = Array.from({ length: doors - 1 }, (_, i) => ({ id: rid(), floor: 6, name: names[1 + (i % (names.length - 1))], plate: plates[1 + (i % (plates.length - 1))], photos: 0, gag: 'random' as const }));
      const mid = Math.floor(doors / 2);
      rooms.push(...decoys.slice(0, mid), { id: rid(), floor: 6, name: names[0], plate: plates[0], photos: k, gag: 'random' }, ...decoys.slice(mid));
      continue;
    }
    const full = Math.ceil(k / 2);
    const empty = Math.max(1, DOORS_PER_FLOOR[f - 1] - full);
    const counts = Array.from({ length: full }, (_, i) => (i < k - full ? 2 : 1));
    const order = shuffle([...counts, ...Array(empty).fill(0)]);
    order.forEach((photos, i) => {
      rooms.push({ id: rid(), floor: f, name: names[i % names.length], plate: plates[i % plates.length], photos, gag: 'random' });
    });
  }
  return rooms;
}

/**
 * Lite house. Each photo sits whole behind its own door, except on floors 4 and 5, where the first photo is cut in half and
 * the halves hide behind two doors on that floor. Empty doors fill the floor's other painted doorways, so peeking matters.
 * The master bedroom sits alone on top with the whole top tier.
 */
export function buildLiteHouse(tierPhotos: number[]): RoomSetup[] {
  const rooms: RoomSetup[] = [];
  for (let f = 1; f <= 6; f++) {
    const k = Math.max(0, Math.min(10, Math.round(tierPhotos[f - 1] ?? 0)));
    if (!k) continue;
    const names = f === 6 ? NAMES[5] : shuffle([...NAMES[f - 1]]); // a fresh set of names each time the house is built
    const plates = PLATES[f - 1];
    if (f === 6) {
      rooms.push({ id: rid(), floor: 6, name: names[0], plate: plates[0], photos: k, gag: 'random' });
      continue;
    }
    const floorRooms: RoomSetup[] = [];
    let left = k;
    if (f >= 4) {
      const group = rid();
      for (let i = 0; i < 2; i++) floorRooms.push({ id: rid(), floor: f, name: '', plate: '', photos: 1, gag: 'random', piece: { group, idx: i, of: 2 } });
      left--;
    }
    for (; left > 0; left--) floorRooms.push({ id: rid(), floor: f, name: '', plate: '', photos: 1, gag: 'random' });
    // empty doors fill the rest of the floor's painted doorways, so no arch stands bare (always at least one)
    const empties = Math.max(1, LITE_DOORWAYS[f - 1] - floorRooms.length);
    for (let i = 0; i < empties; i++) floorRooms.push({ id: rid(), floor: f, name: '', plate: '', photos: 0, gag: 'random' });
    shuffle(floorRooms).forEach((r, i) => rooms.push({ ...r, name: names[i % names.length], plate: plates[i % plates.length] }));
  }
  return rooms;
}

export function houseFor(mode: GameMode, tierPhotos: number[]) {
  return mode === 'lite' ? buildLiteHouse(tierPhotos) : buildHouseFromTiers(tierPhotos);
}

export function buildHouse(photoCount: number): RoomSetup[] {
  const n = Math.max(6, Math.min(25, Math.round(photoCount)));
  const plan = SCALING[Math.min(n, 12)];
  const rooms: RoomSetup[] = [];
  for (let f = 1; f <= 6; f++) {
    const full = plan.full[f - 1];
    const empty = f < 6 ? plan.empty[f - 1] : 0;
    const names = f === 6 ? NAMES[5] : shuffle([...NAMES[f - 1]]);
    const plates = PLATES[f - 1];
    const order = shuffle(Array.from({ length: full + empty }, (_, i) => i < full));
    order.forEach((hasPhotos, i) => {
      rooms.push({
        id: rid(),
        floor: f,
        name: names[i % names.length],
        plate: plates[i % plates.length],
        photos: hasPhotos ? 1 : 0,
        gag: 'random',
      });
    });
  }
  // Sets of 13+ photos: extra photos go into existing rooms (1 to 3 per room), lower floors first.
  let extra = n - rooms.filter((r) => r.photos > 0).length;
  for (let pass = 0; pass < 2 && extra > 0; pass++) {
    for (const r of rooms) {
      if (extra <= 0) break;
      if (r.photos > 0 && r.photos < 3 && r.floor < 6) {
        r.photos++;
        extra--;
      }
    }
  }
  return rooms;
}

export function defaultSettings(): Settings {
  return {
    photoCount: LITE_TIER_PHOTOS.reduce((a, b) => a + b, 0),
    tierPhotos: [...LITE_TIER_PHOTOS],
    tiers: [...DEFAULT_TIERS],
    rooms: buildLiteHouse(LITE_TIER_PHOTOS),
    speed: 'fast',
    rating: 'Placeholder photos only (prototype)',
    events: false,
    keysPerDay: 1,
    mode: 'lite',
  };
}

export function validateRooms(rooms: RoomSetup[], mode: GameMode = 'advanced'): string | null {
  if (!rooms.some((r) => r.photos > 0)) return 'Add at least one photo.';
  for (let f = 1; f <= 6; f++) {
    const n = rooms.filter((r) => r.floor === f).length;
    if ((n < 1 && mode === 'advanced') || n > 8) return `Floor ${f} needs 1 to 8 doors.`;
  }
  if (rooms.some((r) => r.photos < 0 || r.photos > 10)) return 'A room holds 0 to 10 photos.';
  return null;
}

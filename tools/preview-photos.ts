// Writes sample placeholder photos, a fogged piece and a teaser to a folder, to check how they look.
// npx tsx tools/preview-photos.ts <out-folder>
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { teaserImage, viewImage } from '../server/photos.ts';

const out = process.argv[2] ?? '.';
for (const t of [1, 2, 3, 4, 5, 6]) await writeFile(join(out, `tier${t}.png`), await sharp(await viewImage({ kind: 'fake', tier: t, variant: 0 }, { watermark: 'Ana · ABCD' })).png().toBuffer());
await writeFile(join(out, 'piece.png'), await sharp(await viewImage({ kind: 'fake', tier: 4, variant: 1 }, { watermark: 'Ana · ABCD', pieces: { of: 2, shown: [0] } })).png().toBuffer());
for (const l of [0, 3]) await writeFile(join(out, `teaser${l}.png`), await sharp(await teaserImage({ kind: 'fake', tier: 4, variant: 1 }, 0.25, l)).png().toBuffer());
console.log('written to', out);

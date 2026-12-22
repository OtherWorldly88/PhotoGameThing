import { bodySquare, figure } from '../../../shared/figure.ts';

/** The code holder's live preview of the silhouette their Body letters make. */
export function Figure({ letters }: { letters: (string | null)[] }) {
  const { paths, box } = figure(letters);
  return (
    <svg className="cc-figure" viewBox={box.join(' ')} role="img" aria-label="Silhouette of your Body code">
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** The picture inside one square of the Body chart. */
export function SquarePicture({ grid, letter }: { grid: number; letter: string }) {
  const { paths, box } = bodySquare(grid, letter);
  return (
    <svg className="cc-pic" viewBox={box.join(' ')} aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

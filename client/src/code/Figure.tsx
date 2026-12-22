import { figure } from '../../../shared/figure.ts';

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

import { colOf, rowOf } from '../../../shared/code.ts';
import { figure } from '../../../shared/figure.ts';
import { breastProfile, squareArt, type ArtChart } from './chartArt.ts';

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

/** The colour picture inside one square of a chart, as on the chart page. */
export function SquareArtPicture({ chart, grid, letter }: { chart: ArtChart; grid: number; letter: string }) {
  const { box, layers, labels } = squareArt(chart, grid, rowOf(letter), colOf(letter));
  return (
    <svg className="cc-art" viewBox={box} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {layers.map((l, i) => (
        <path key={i} d={l.d} fill={l.fill} fillOpacity={l.fillOpacity} stroke={l.stroke} strokeWidth={l.strokeWidth} strokeDasharray={l.dash} />
      ))}
      {labels.map((t) => (
        <text key={t.text} x={t.x} y={t.y} textAnchor="end" fontSize={t.size} fontWeight={700} fill="#1b2a30">
          {t.text}
        </text>
      ))}
    </svg>
  );
}

/** A breast shape from the side, for its row heading. */
export function BreastProfile({ row }: { row: number }) {
  const { outline, nipple } = breastProfile(row);
  return (
    <svg className="cc-profile" viewBox="0 0 46 72" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={outline} fill="#f3d3c0" stroke="#1b2a30" strokeWidth={1.8} />
      <path d={nipple} fill="#a5533f" stroke="#74332a" strokeWidth={1} />
    </svg>
  );
}

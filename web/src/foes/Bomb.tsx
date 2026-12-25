import css from './foe.module.css';
import type { Point } from './fracture';
import { Edge, Fire, Iron, Pit, Shade } from './kit';

// What one of them is holding, in the same iron and by the same light. It is
// drawn on a sheet of its own, a hundred by a hundred, feet at the bottom.

// From the neck outwards: the end of it is what burns first.
const FUSE: Point[] = [[61, 28], [66, 16], [56, 4], [66, -10], [84, -10], [97, 2], [98, 18]];
const LONG = FUSE.slice(1).map((p, i) => Math.hypot(p[0] - FUSE[i]![0], p[1] - FUSE[i]![1]));
const WHOLE = LONG.reduce((sum, one) => sum + one, 0);

// Where the spark is with this much of the fuse left, 0..1.
export function ember(left: number): Point {
	let on = Math.min(1, Math.max(0, left)) * WHOLE;
	for (const [i, long] of LONG.entries()) {
		if (on > long && i + 1 < LONG.length) {
			on -= long;
			continue;
		}
		const [a, b] = [FUSE[i]!, FUSE[i + 1]!];
		const t = Math.min(1, on / long);
		return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	}
	return FUSE[0]!;
}

export const LAST = 10; // Seconds from which it is in a hurry.
// Beats a second: a slow one that quickens, and never enough to strobe.
export const haste = (seconds: number) => (seconds > LAST ? 0.6 : 1.1 + 1.7 * (1 - Math.max(0, seconds) / LAST));

const line = `M${FUSE.map(([x, y]) => `${x} ${y}`).join('L')}`;

// What moves is written from outside, on the svg: --left, --sx, --sy, --hot
// and data-lit.
export const Bomb = ({ className }: { className?: string }) => (
	<svg viewBox="0 0 100 100" className={[css.foe, css.bomb, className].filter(Boolean).join(' ')} aria-hidden>
		<path className={css.fuseBack} d={line} />
		<path className={css.fuse} d={line} pathLength={1} />
		<g className={css.shell}>
			<Shade d="M48 33L54 22L69 25L70 38z" />
			<Edge d="M48 33L54 22L69 25L68 30L55 28z" />
			<Iron d="M38 32H62L82 48L86 68L76 88L58 97H40L22 88L12 68L18 48z" />
			<Edge d="M38 32H62L58 38H42L28 50L22 68L12 68L18 48z" />
			<Shade d="M82 48L86 68L76 88L58 97H40L30 92L54 88L70 78L76 62z" />
			<Pit d="M49 44L69 55V77L49 88L29 77V55z" />
			<Fire d="M49 50L64 58V74L49 82L34 74V58z" />
			<Pit d="M45 56H53L51.5 69H46.5zM46 72H52V77H46z" />
		</g>
		{/* It is not letting go. */}
		<Iron d="M-4 76L4 58L16 54L27 60L25 67L14 65L20 72L17 79L10 76L14 85L8 90L-2 88z" />
		<Edge d="M-4 76L4 58L16 54L13 60L5 65z" />
		<Shade d="M102 76L94 58L82 54L71 60L73 67L84 65L78 72L81 79L88 76L84 85L90 90L100 88z" />
		<Edge d="M102 76L94 58L82 54L85 60L93 65z" />
		<g className={css.ignite}>
			<path className={css.flare} d="M0-13L3-4L12-5L5 1L9 10L0 5L-9 10L-5 1L-12-5L-3-4z" />
			<path className={css.point} d="M0-6L2-2L6 0L2 2L0 6L-2 2L-6 0L-2-2z" />
		</g>
	</svg>
);

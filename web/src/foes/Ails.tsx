import { memo, type CSSProperties } from 'react';
import { casting } from './cast';
import css from './foe.module.css';
import { area, lot, margin, type Point, type Ring, text, within } from './fracture';
import { type Layer, relief } from './Broken';

// What hangs on a foe for a while: fire on it, cracks in it, steam off it.
// All of it is laid out on the iron it was found on, and moves with it.

interface Perch {
	at: Point;
	size: number;
}
interface Crack {
	pit: string;
	core: string;
}

export const FLAMES = 16;

const top = (all: Layer[], at: Point) => all.findLast(({ ring, kind }) => kind !== 'line' && within(at, ring));
const kept = <T,>(make: (foe: string, index: number, phase: number) => T) => {
	const known = new Map<string, T>();
	return (foe: string, index: number, phase: number): T => {
		const key = `${foe} ${index} ${phase}`;
		let made = known.get(key);
		if (!made) known.set(key, (made = make(foe, index, phase)));
		return made;
	};
};

// Along every upper edge that can be seen, as far apart as they will go.
export const perches = kept((foe, index, phase): Perch[] => {
	const all = relief(foe, casting(foe), index, phase);
	const eyes = all.filter(({ kind }) => kind === 'eye');
	const spots: Perch[] = [];
	for (const one of all) {
		if (one.kind !== 'iron' || area(one.ring) < 90) continue;
		one.ring.forEach((a, i) => {
			const b = one.ring[(i + 1) % one.ring.length]!;
			const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
			for (let d = 3; d < long; d += 7) {
				const at: Point = [a[0] + ((b[0] - a[0]) * d) / long, a[1] + ((b[1] - a[1]) * d) / long];
				if (within([at[0], at[1] - 2], one.ring) || top(all, [at[0], at[1] + 2]) !== one) continue;
				if (eyes.some(({ ring }) => within([at[0], at[1] - 8], ring) || margin(at, ring) < 11)) continue;
				spots.push({ at, size: top(all, [at[0], at[1] - 5]) ? 0.78 : 1.15 });
			}
		});
	}
	const out: Perch[] = [];
	while (out.length < FLAMES && spots.length) {
		let best = 0;
		let most = -1;
		spots.forEach((one, i) => {
			const far = out.length ? Math.min(...out.map(({ at }) => Math.hypot(at[0] - one.at[0], at[1] - one.at[1]))) : 200 - one.at[1];
			if (far * one.size > most) [most, best] = [far * one.size, i];
		});
		out.push(...spots.splice(best, 1));
	}
	return out;
});

// One side of a cell: crooked, widest in the middle.
function split(path: Point[], wide: number): string {
	const [left, right]: [Ring, Ring] = [[], []];
	path.forEach((p, i) => {
		const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		const w = wide * (0.45 + 0.55 * Math.sin((i / (path.length - 1)) * Math.PI));
		const [x, y] = [(-(b[1] - a[1]) / long) * w, ((b[0] - a[0]) / long) * w];
		left.push([p[0] + x, p[1] + y]);
		right.unshift([p[0] - x, p[1] - y]);
	});
	return text([...left, ...right]);
}

// The whole body goes at once, in cells, straight across whatever is bolted to
// whatever: a wound breaks one plate. From the heart of it outwards.
export const cracks = kept((foe, index, phase): Crack[] => {
	const all = relief(foe, casting(foe), index, phase);
	const eyes = all.filter(({ kind }) => kind === 'eye');
	const iron = (at: Point) => top(all, at)?.kind === 'iron' && !eyes.some(({ ring }) => margin(at, ring) < 4);
	const random = lot(`${foe} crack`, index);
	const seeds: Point[] = [];
	for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) seeds.push([(x + 0.1 + random() * 0.8) * 34 - 2, (y + 0.1 + random() * 0.8) * 34 - 2]);
	const out: { far: number; crack: Crack }[] = [];
	seeds.forEach((a, i) => seeds.slice(i + 1).forEach((b) => {
		// Where it is as far to the one as to the other, and further to the rest.
		const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const way: Point = [a[1] - b[1], b[0] - a[0]];
		let [from, to] = [-9, 9];
		for (const c of seeds) {
			if (c === a || c === b) continue;
			// |mid + way t - a|² < |mid + way t - c|²
			const slope = 2 * (way[0] * (c[0] - a[0]) + way[1] * (c[1] - a[1]));
			const rest = (mid[0] - c[0]) ** 2 + (mid[1] - c[1]) ** 2 - (mid[0] - a[0]) ** 2 - (mid[1] - a[1]) ** 2;
			if (slope > 0) to = Math.min(to, rest / slope);
			else if (slope < 0) from = Math.max(from, rest / slope);
			else if (rest < 0) return;
		}
		const long = (to - from) * Math.hypot(...way);
		if (!(long > 4) || long > 90) return;
		const n = Math.max(2, Math.round(long / 6));
		let run: Point[] = [];
		const end = () => {
			if (run.length > 1) {
				const [x, y] = run[run.length >> 1]!;
				out.push({ far: Math.hypot(x - 100, y - 112), crack: { pit: split(run, 2.7), core: split(run, 1.15) } });
			}
			run = [];
		};
		for (let k = 0; k <= n; k++) {
			const t = from + ((to - from) * k) / n;
			const off = k % n ? ((random() - 0.5) * 7) / Math.hypot(...way) : 0;
			const at: Point = [mid[0] + way[0] * t - way[1] * off, mid[1] + way[1] * t + way[0] * off];
			if (iron(at)) run.push(at);
			else end();
		}
		end();
	}));
	return out.sort((a, b) => a.far - b.far).map(({ crack }) => crack);
});

// Three tongues and what is left when the outer ones are taken off.
const TONGUE = ['M-9 3L-12 -9L-7 -15L-6 -27L-1 -17L3 -38L6 -19L11 -24L10 -6L7 3z', 'M-6 3L-8 -7L-3 -11L-2 -19L1 -11L4 -25L6 -10L6 3z', 'M-3 3L-4 -4L0 -6L2 -14L4 -5L3 3z'];
const PUFF = 'M-7 2L-9 -4L-3 -9L4 -8L9 -3L7 3L0 6z';
const lag = (i: number) => ({ '--lag': `${-((i * 0.37) % 1).toFixed(2)}s` }) as CSSProperties;

interface AilsProps {
	foe: string;
	index: number;
	phase: number;
	burn: number; // Each 0..1.
	crack: number;
	rage: boolean;
	lick: number; // Turns over with every bite of the fire.
}

export const Ails = memo(function Ails({ foe, index, phase, burn, crack, rage, lick }: AilsProps) {
	const lit = burn > 0 ? perches(foe, index, phase).slice(0, Math.ceil(3 + burn * (FLAMES - 3))) : [];
	const all = crack > 0 ? cracks(foe, index, phase) : [];
	const open = all.slice(0, Math.ceil(all.length * Math.min(1, crack * 1.2)));
	const big = 0.5 + burn * 0.75;
	return (
		<>
			{open.length > 0 && (
				<g className={css.cracks} style={{ '--crack': crack } as CSSProperties}>
					<path className={css.crackPit} d={open.map(({ pit }) => pit).join('')} />
					<path className={css.crackCore} d={open.map(({ core }) => core).join('')} />
				</g>
			)}
			{lit.length > 0 && (
				<g className={css.flames} data-lick={lick ? 1 + (lick % 2) : undefined}>
					{lit.map(({ at: [x, y], size }, i) => (
						<g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${((i % 2 ? -1 : 1) * big * size).toFixed(2)} ${(big * size).toFixed(2)})`}>
							<g className={css.tongue} style={lag(i)}>
								{TONGUE.map((d, layer) => <path key={layer} d={d} />)}
							</g>
						</g>
					))}
				</g>
			)}
			{rage && (
				<g className={css.steam}>
					{perches(foe, index, phase).slice(0, 5).map(({ at: [x, y] }, i) => (
						<g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
							<path d={PUFF} style={{ ...lag(i), '--out': `${x < 100 ? -16 : 16}px` } as CSSProperties} />
						</g>
					))}
				</g>
			)}
		</>
	);
});

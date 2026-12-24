// How a plate breaks. Nothing here draws a crack: a plate is cut from one
// edge to another into plates that are really smaller, and the lesser one
// swings open on the far end of the cut. What shows between them is behind.

export type Point = [number, number];
export type Ring = Point[];

export interface Cut {
	plate: Ring; // As it was.
	path: Point[]; // From the mouth, on one edge, to the hinge, on another.
	loose: Ring; // What swings. The rest of the plate stays where it is.
	fixed: Ring;
	degrees: number; // How far it swings, wide open.
	slip: Point; // And how far it slides, so that the hinge gives as well.
	wide: number; // The mouth, wide open. Nothing, for a plate knocked askew in one piece.
}

const EPS = 1e-6;
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function area(ring: Ring): number {
	let sum = 0;
	for (let i = 0; i < ring.length; i++) sum += cross(ring[i]!, ring[(i + 1) % ring.length]!);
	return Math.abs(sum) / 2;
}

export function within(at: Point, ring: Ring): boolean {
	let odd = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [ax, ay] = ring[i]!;
		const [bx, by] = ring[j]!;
		if (ay > at[1] !== by > at[1] && at[0] < ((bx - ax) * (at[1] - ay)) / (by - ay) + ax) odd = !odd;
	}
	return odd;
}

// How far a point is from the ring's edge.
export function margin(at: Point, ring: Ring): number {
	let least = Infinity;
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i]!;
		const along = sub(ring[(i + 1) % ring.length]!, a);
		const long = along[0] ** 2 + along[1] ** 2;
		const t = long < EPS ? 0 : Math.min(1, Math.max(0, ((at[0] - a[0]) * along[0] + (at[1] - a[1]) * along[1]) / long));
		least = Math.min(least, dist(at, [a[0] + along[0] * t, a[1] + along[1] * t]));
	}
	return least;
}

// A point that is inside for certain, near the middle of the largest room.
export function heart(ring: Ring): Point {
	const xs = ring.map((p) => p[0]);
	const ys = ring.map((p) => p[1]);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	let best: Point = ring[0]!;
	let room = -1;
	for (let i = 1; i < 8; i++)
		for (let j = 1; j < 8; j++) {
			const at: Point = [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * j) / 8];
			if (!within(at, ring)) continue;
			const free = margin(at, ring);
			if (free > room) [best, room] = [at, free];
		}
	return best;
}

// How thick a plate is: the biggest coin that lies on it.
export const thickness = (ring: Ring) => 2 * margin(heart(ring), ring);

// A gap narrower than this reads as a line drawn on, and one wider than a
// quarter of its plate leaves nothing but splinters.
const GAP = 6;
export const splits = (ring: Ring) => thickness(ring) >= GAP * 4;

// What a plate too thin to break does instead: it comes off its rivets.
export function askew(plate: Ring, random: () => number): Cut {
	const side = random() < 0.5 ? -1 : 1;
	return {
		plate, path: [heart(plate)], loose: plate, fixed: [], wide: 0,
		degrees: side * (4 + random() * 3), slip: [side * (1.5 + random() * 1.5), 2 + random() * 2],
	};
}

// Where along ab, and where along cd, the two meet.
function meet(a: Point, b: Point, c: Point, d: Point): [number, number] | null {
	const r = sub(b, a);
	const s = sub(d, c);
	const turn = cross(r, s);
	if (Math.abs(turn) < EPS) return null;
	const t = cross(sub(c, a), s) / turn;
	const u = cross(sub(c, a), r) / turn;
	return t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS ? null : [t, u];
}

// Whether the straight way from a to b stays inside, though its ends may be
// on the edge itself.
function open(a: Point, b: Point, ring: Ring): boolean {
	const long = dist(a, b);
	if (long < EPS) return true;
	for (let i = 0; i < ring.length; i++) {
		const hit = meet(a, b, ring[i]!, ring[(i + 1) % ring.length]!);
		if (hit && hit[0] * long > 0.01 && (1 - hit[0]) * long > 0.01) return false;
	}
	return [0.03, 0.5, 0.97].every((t) => within(mix(a, b, t), ring));
}

function tidy(ring: Ring): Ring {
	return ring.filter((p, i) => dist(p, ring[(i + ring.length - 1) % ring.length]!) > 0.01);
}

interface Mark {
	at: Point;
	edge: number;
	part: number; // How far along that edge.
}

// Two plates from one, along a way that starts and ends on its edge.
function halve(ring: Ring, from: Mark, to: Mark, inner: Point[]): [Ring, Ring] {
	const walk = (a: Mark, b: Mark): Ring => {
		const out: Ring = [a.at];
		const n = ring.length;
		let steps = (b.edge - a.edge + n) % n;
		if (steps === 0 && b.part < a.part) steps = n;
		for (let i = 1; i <= steps; i++) out.push(ring[(a.edge + i) % n]!);
		out.push(b.at);
		return out;
	};
	return [tidy([...walk(from, to), ...[...inner].reverse()]), tidy([...walk(to, from), ...inner])];
}

// The same number for the same foe and wound, for ever.
export function lot(name: string, n: number): () => number {
	let seed = 2166136261 ^ (n * 7919);
	for (const letter of name) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
	return () => {
		seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5;
		const mixed = Math.imul(seed ^ (seed >>> 13), 3266489917);
		return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
	};
}

export interface Around {
	spare?: Ring[]; // Eyes and mouths: a cut goes round them if it can.
	covered?(at: Point): boolean; // Whether other iron lies there, so that a mouth would not show.
}

const LEAST = 45; // Smaller than this is a crumb, not a piece.

// The way a plate gives when it is struck at `spot`.
export function fracture(plate: Ring, spot: Point, random: () => number, { spare = [], covered }: Around = {}): Cut | null {
	const whole = area(plate);
	if (plate.length < 3 || whole < LEAST * 2.5) return null;
	let through = spot;
	if (!within(spot, plate)) through = heart(plate);
	const middle = heart(plate);
	// Struck at the very rim, the force still goes in.
	for (let i = 0; i < 6 && margin(through, plate) < 5; i++) through = mix(through, middle, 0.3);
	if (!within(through, plate)) through = middle;

	const marks: Mark[] = [];
	plate.forEach((a, edge) => {
		const b = plate[(edge + 1) % plate.length]!;
		const n = Math.max(1, Math.ceil(dist(a, b) / 12));
		for (let i = 0; i < n; i++) marks.push({ at: mix(a, b, i / n), edge, part: i / n });
	});
	// Shoelace sums up to each mark, so that a pair's two areas cost nothing.
	const sums = [0];
	plate.forEach((a, i) => sums.push(sums[i]! + cross(a, plate[(i + 1) % plate.length]!)));
	const upTo = (m: Mark) => sums[m.edge]! + cross(plate[m.edge]!, m.at);
	const total = sums[plate.length]!;
	const cost = new Map<Mark, number>();
	const seen = marks.filter(({ at }) => dist(at, through) > 5 && open(through, at, plate));

	for (const mark of seen) {
		let score = 0;
		// Along an edge, all that comes away is a needle.
		const next = plate[(mark.edge + 1) % plate.length]!;
		const last = mark.part ? plate[mark.edge]! : plate[(mark.edge + plate.length - 1) % plate.length]!;
		const into = sub(through, mark.at);
		const lean = Math.max(...[next, last].map((to) => {
			const side = sub(to, mark.at);
			return (side[0] * into[0] + side[1] * into[1]) / (dist(to, mark.at) * dist(through, mark.at));
		}));
		if (lean > 0.82) score += 2.4;
		for (const one of spare)
			if (one.some((c, i) => meet(mark.at, through, c, one[(i + 1) % one.length]!))) score += 1.4;
		cost.set(mark, score);
	}

	let best: { score: number; from: Mark; to: Mark } | null = null;
	for (const from of seen) {
		const luck = random() * 0.35;
		const hidden = covered ? covered(mix(from.at, through, -3.5 / dist(from.at, through))) : false;
		for (const to of seen) {
			const [a, b] = [dist(from.at, through), dist(to.at, through)];
			const [p, q] = [sub(from.at, through), sub(to.at, through)];
			const straight = -(p[0] * q[0] + p[1] * q[1]) / (a * b);
			if (straight < 0.25) continue;
			const round = to.edge + to.part < from.edge + from.part ? total : 0;
			const back = round + upTo(to) - upTo(from) + cross(to.at, through) + cross(through, from.at);
			const one = Math.abs(back) / 2;
			const less = Math.min(one, Math.abs(total - back) / 2);
			if (less < LEAST) continue;
			let score = Math.abs(less / whole - 0.3) * 3 + (1 - straight) * 0.5 + luck;
			if (a + b < 26) score += (26 - a - b) * 0.06;
			if (hidden) score += 1.1;
			if (from.part === 0) score -= 0.12; // Iron goes at its corners.
			score += cost.get(from)! + cost.get(to)!;
			if (!best || score < best.score) best = { score, from, to };
		}
	}
	if (!best) return null;

	// Iron does not break in a straight line, nor twice in the same crooked one.
	const { from, to } = best;
	const kink = (a: Point, b: Point, side: number): Point[] => {
		const long = dist(a, b);
		if (long < 11) return [];
		for (let off = long * (0.13 + random() * 0.13) * side; Math.abs(off) > 0.8; off /= 2) {
			const at = mix(a, b, 0.4 + random() * 0.25);
			const bent: Point = [at[0] - ((b[1] - a[1]) / long) * off, at[1] + ((b[0] - a[0]) / long) * off];
			if (within(bent, plate) && open(a, bent, plate) && open(bent, b, plate)) return [bent];
		}
		return [];
	};
	const side = random() < 0.5 ? 1 : -1;
	const inner = [...kink(from.at, through, side), through, ...kink(through, to.at, -side)];
	let rings = halve(plate, from, to, inner);
	let path = [from.at, ...inner, to.at];
	if (Math.abs(area(rings[0]) + area(rings[1]) - whole) > whole * 0.002) {
		rings = halve(plate, from, to, [through]);
		path = [from.at, through, to.at];
	}
	const [loose, fixed] = area(rings[0]) <= area(rings[1]) ? rings : [rings[1], rings[0]];

	const long = dist(from.at, to.at);
	const wide = Math.min(14, 6 + long * 0.16, Math.max(GAP, thickness(plate) / 4));
	const away = heart(loose);
	const along: Point = [(to.at[0] - from.at[0]) / long, (to.at[1] - from.at[1]) / long];
	const hand = Math.sign(cross(along, sub(away, from.at))) || 1;
	// Out from what stays, and a little down the cut.
	const slip: Point = [-along[1] * hand * 1.5 + along[0] * -0.9, along[0] * hand * 1.5 + along[1] * -0.9];
	const degrees = (Math.atan2(wide - 1.5, long) * 180 * -hand) / Math.PI;
	return { plate, path, loose, fixed, degrees, slip, wide };
}

// The same cut through another plate lying on, or beside, the first.
export function sever(plate: Ring, path: Point[]): Ring[] {
	const first = mix(path[1]!, path[0]!, 1 + 3 / Math.max(3, dist(path[0]!, path[1]!)));
	const n = path.length;
	const last = mix(path[n - 2]!, path[n - 1]!, 1 + 3 / Math.max(3, dist(path[n - 2]!, path[n - 1]!)));
	const way = [first, ...path.slice(1, -1), last];
	const hits: (Mark & { along: number })[] = [];
	for (let i = 0; i + 1 < way.length; i++)
		for (let edge = 0; edge < plate.length; edge++) {
			const a = plate[edge]!;
			const b = plate[(edge + 1) % plate.length]!;
			const hit = meet(way[i]!, way[i + 1]!, a, b);
			if (hit) hits.push({ along: i + hit[0], at: mix(a, b, hit[1]), edge, part: hit[1] });
		}
	hits.sort((a, b) => a.along - b.along);
	for (let i = 0; i + 1 < hits.length; i++) {
		const [from, to] = [hits[i]!, hits[i + 1]!];
		if (dist(from.at, to.at) < 0.5) continue;
		const inner = way.filter((_, at) => at > from.along + EPS && at < to.along - EPS);
		const steps = [from.at, ...inner, to.at];
		if (!steps.slice(1).every((b, at) => within(mix(steps[at]!, b, 0.5), plate))) continue;
		const [one, two] = halve(plate, from, to, inner);
		const whole = area(plate);
		if (Math.abs(area(one) + area(two) - whole) > whole * 0.004) continue;
		if (Math.min(area(one), area(two)) < 2) continue;
		return [...sever(one, path), ...sever(two, path)];
	}
	return [plate];
}

// The dark behind a cut, as wide as the cut can open. It stops short of the
// mouth: there the outline itself has to be broken.
export function depth({ plate, path, loose, wide }: Cut, part: number, from = 0.16): Ring {
	const long = path.slice(1).map((b, i) => dist(path[i]!, b));
	const total = long.reduce((sum, one) => sum + one, 0);
	const near: Point[] = [];
	const far: Point[] = [];
	const middle = heart(loose);
	let gone = 0;
	path.forEach((at, i) => {
		const t = gone / total;
		gone += long[i] ?? 0;
		const before = path[Math.max(0, i - 1)]!;
		const after = path[Math.min(path.length - 1, i + 1)]!;
		const span = dist(before, after) || 1;
		const normal: Point = [-(after[1] - before[1]) / span, (after[0] - before[0]) / span];
		const hand = Math.sign(cross(sub(after, before), sub(middle, before))) || 1;
		const base = i === 0 ? mix(at, path[1]!, Math.min(0.8, (from * total) / long[0]!)) : at;
		// It thins to nothing at the hinge, or it would stick out behind.
		let w = wide * (1 - t) * part;
		// Nor may it show outside what the plate used to cover.
		while (w > 0.3 && !within([base[0] + normal[0] * (w + 1) * hand, base[1] + normal[1] * (w + 1) * hand], plate)) w *= 0.7;
		near.push(base);
		far.push([base[0] + normal[0] * w * hand, base[1] + normal[1] * w * hand]);
	});
	return [...near, ...far.reverse()];
}

// The corner the loose piece loses at the mouth in the end.
export function chip(loose: Ring, path: Point[], size: number): Ring | null {
	const mouth = path[0]!;
	const at = loose.findIndex((p) => dist(p, mouth) < 0.02);
	if (at < 0) return null;
	const n = loose.length;
	const short = (to: Point) => mix(mouth, to, Math.min(0.75, size / Math.max(1, dist(mouth, to))));
	const [a, b] = [short(loose[(at + n - 1) % n]!), short(loose[(at + 1) % n]!)];
	const out = [...loose.slice(0, at), a, b, ...loose.slice(at + 1)];
	const lost = area(loose) - area(out);
	return lost > 2 && lost < area(loose) * 0.45 ? out : null;
}

// --- Between a path's text and its corners. -----------------------------------

export function rings(d: string): Ring[] {
	const out: Ring[] = [];
	let ring: Ring = [];
	let at: Point = [0, 0];
	let start: Point = at;
	let handle: Point | null = null;
	const close = () => {
		if (ring.length > 2) out.push(tidy(ring));
		ring = [];
	};
	for (const [, letter, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
		const code = letter!.toUpperCase();
		const near = letter !== code;
		const n = (rest!.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number);
		const to = (i: number): Point => (near ? [at[0] + n[i]!, at[1] + n[i + 1]!] : [n[i]!, n[i + 1]!]);
		if (code === 'Z') {
			close();
			at = start;
		} else if (code === 'M' || code === 'L') {
			for (let i = 0; i < n.length; i += 2) {
				at = to(i);
				if (code === 'M' && i === 0) {
					close();
					start = at;
				}
				ring.push(at);
			}
		} else if (code === 'H' || code === 'V') {
			for (const one of n) {
				const [x, y] = at;
				at = code === 'H' ? [near ? x + one : one, y] : [x, near ? y + one : one];
				ring.push(at);
			}
		} else if (code === 'C' || code === 'S') {
			const each = code === 'C' ? 6 : 4;
			for (let i = 0; i < n.length; i += each) {
				const p = at;
				const q: Point = code === 'C' ? to(i) : handle ? [2 * p[0] - handle[0], 2 * p[1] - handle[1]] : p;
				const r = to(i + each - 4);
				const s = to(i + each - 2);
				for (let k = 1; k <= 8; k++) {
					const t = k / 8;
					const u = 1 - t;
					const [a, b, c, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
					ring.push([a * p[0] + b * q[0] + c * r[0] + e * s[0], a * p[1] + b * q[1] + c * r[1] + e * s[1]]);
				}
				handle = r;
				at = s;
			}
			continue;
		} else throw new Error(`fracture: ${letter} in ${d}`);
		handle = null;
	}
	close();
	return out;
}

const short = (n: number) => String(Math.round(n * 100) / 100);
export const text = (ring: Ring) => `M${ring.map((p) => `${short(p[0])} ${short(p[1])}`).join('L')}z`;

// --- Transforms, as SVG writes them. --------------------------------------------

export type Matrix = [number, number, number, number, number, number];
export const SAME: Matrix = [1, 0, 0, 1, 0, 0];
export const times = (m: Matrix, n: Matrix): Matrix => [
	m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function inverse([a, b, c, d, e, f]: Matrix): Matrix {
	const det = a * d - b * c;
	return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export function matrix(from: string | undefined): Matrix {
	let out = SAME;
	for (const [, name, inside] of (from ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
		const [a = 0, b, c] = (inside!.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number);
		if (name === 'translate') out = times(out, [1, 0, 0, 1, a, b ?? 0]);
		else if (name === 'scale') out = times(out, [a, 0, 0, b ?? a, 0, 0]);
		else if (name === 'rotate') {
			const [s, k] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
			const [x, y] = [b ?? 0, c ?? 0];
			out = times(out, times([1, 0, 0, 1, x, y], times([k, s, -s, k, 0, 0], [1, 0, 0, 1, -x, -y])));
		} else throw new Error(`fracture: ${name}`);
	}
	return out;
}

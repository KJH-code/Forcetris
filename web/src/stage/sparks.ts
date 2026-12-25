import { INK, type Ink } from './ink';
import { diamond } from './shapes';
import type { Rect } from './types';

const MAX = 1400;
const FIELDS = 13;
// Field offsets inside one live spark.
const X = 0, Y = 1, VX = 2, VY = 3, AGE = 4, LIFE = 5, SIZE = 6, LOOK = 7, DRAG = 8, FALL = 9, TURN = 10, HEAT0 = 11, SHY = 12;

export const LOOK_SPARK = 0;
export const LOOK_EMBER = 1;
export const LOOK_CHIP = 2;
export const LOOK_SOOT = 3;
export const LOOK_COOL = 4;
export const LOOK_ALARM = 5;
export const LOOK_COAL = 6;

const BOLT_MAX = 40;
const TAIL = 12;

export interface Bolt {
	live: boolean;
	age: number; // Negative while it waits its turn.
	span: number;
	x0: number;
	y0: number;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	size: number;
	look: number;
	land: number; // What to do on arrival: an index the stage understands, -1 for nothing.
	foe: number;
}

const UPRIGHT = Math.PI / 2;

const HOT = [INK.ember, INK.flame, INK.straw, INK.white];
const PAINT: Record<number, readonly number[]> = {
	[LOOK_SPARK]: HOT,
	[LOOK_COOL]: [INK.quench, INK.quench, INK.frost, INK.white],
	[LOOK_ALARM]: [INK.blood, INK.alarm, INK.alarm, INK.white],
};

export class Sparks {
	readonly bolts: Bolt[] = [];
	private readonly live = new Float32Array((MAX + 1) * FIELDS);
	private readonly px = new Float32Array(TAIL + 1);
	private readonly py = new Float32Array(TAIL + 1);
	private count = 0;
	private seed = 0x2f6e2b1;
	amount = 1;
	shy = false; // What is thrown now is lost to sight behind whatever is `kept`.
	kept: Rect[] = [];
	onLand: (bolt: Bolt, x: number, y: number) => void = () => {};

	constructor() {
		for (let i = 0; i < BOLT_MAX; i++) {
			this.bolts.push({ live: false, age: 0, span: 1, x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, size: 1, look: 0, land: -1, foe: 0 });
		}
	}

	// A private generator, so a frozen lab picture comes out the same twice.
	random(): number {
		this.seed = (this.seed + 0x6d2b79f5) | 0;
		let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}
	between(a: number, b: number): number {
		return a + (b - a) * this.random();
	}

	add(look: number, x: number, y: number, vx: number, vy: number, life: number, size: number, drag: number, fall: number, heat = 1): void {
		if (this.count >= MAX) return;
		const o = this.count++ * FIELDS;
		const { live } = this;
		live[o + X] = x;
		live[o + Y] = y;
		live[o + VX] = vx;
		live[o + VY] = vy;
		live[o + AGE] = 0;
		live[o + LIFE] = life;
		live[o + SIZE] = size;
		live[o + LOOK] = look;
		live[o + DRAG] = drag;
		live[o + FALL] = fall;
		live[o + TURN] = this.random() * 6.28;
		live[o + HEAT0] = heat;
		live[o + SHY] = this.shy ? 1 : 0;
	}

	// A spray around one direction. `spread` is half the cone, in radians.
	burst(look: number, count: number, x: number, y: number, angle: number, spread: number, speed: number, life: number, size: number, fall = 900, drag = 2.2): void {
		const n = Math.ceil(count * this.amount);
		for (let i = 0; i < n; i++) {
			const a = angle + (this.random() + this.random() - 1) * spread;
			const v = speed * (0.25 + 0.95 * this.random() * this.random() + 0.2 * this.random());
			this.add(look, x, y, Math.cos(a) * v, Math.sin(a) * v, life * this.between(0.45, 1.15), size * this.between(0.55, 1.25), drag, fall, this.between(0.75, 1));
		}
	}

	bolt(look: number, x0: number, y0: number, x2: number, y2: number, bend: number, span: number, delay: number, size: number, land: number, foe: number): void {
		for (const b of this.bolts) {
			if (b.live) continue;
			const dx = x2 - x0;
			const dy = y2 - y0;
			b.live = true;
			b.age = -delay;
			b.span = span;
			b.x0 = x0;
			b.y0 = y0;
			b.x1 = x0 + dx * 0.36 - dy * bend;
			b.y1 = y0 + dy * 0.36 + dx * bend;
			b.x2 = x2;
			b.y2 = y2;
			b.size = size;
			b.look = look;
			b.land = land;
			b.foe = foe;
			return;
		}
	}

	// Moves everything and lays it down in ink. Nothing glows and nothing
	// fades: a splinter gets smaller and drops through four colours.
	step(dt: number, ink: Ink): void {
		const { live } = this;
		for (let i = 0; i < this.count; ) {
			const o = i * FIELDS;
			const age = live[o + AGE]! + dt;
			const life = live[o + LIFE]!;
			if (age >= life) {
				this.count--;
				live.copyWithin(o, this.count * FIELDS, (this.count + 1) * FIELDS);
				continue;
			}
			i++;
			live[o + AGE] = age;
			const keep = Math.exp(-live[o + DRAG]! * dt);
			const vx = live[o + VX]! * keep;
			const vy = live[o + VY]! * keep + live[o + FALL]! * dt;
			live[o + VX] = vx;
			live[o + VY] = vy;
			const x = (live[o + X]! += vx * dt);
			const y = (live[o + Y]! += vy * dt);
			const size = live[o + SIZE]!;
			if (live[o + SHY] && this.behind(x, y, size)) continue;
			const left = 1 - age / life;
			const look = live[o + LOOK]!;
			const tone = Math.min(3, (left * live[o + HEAT0]! * 4) | 0);
			const own = live[o + TURN]!;
			if (look === LOOK_SPARK || look === LOOK_COOL || look === LOOK_ALARM) {
				const speed = Math.hypot(vx, vy);
				const s = size * Math.min(1, 0.35 + left);
				const long = Math.max(s * 1.1, Math.min(s * 5, speed * 0.016));
				diamond(ink, x, y, long, s * 0.62, Math.atan2(vy, vx), PAINT[look]![tone]!);
			} else if (look === LOOK_EMBER) {
				live[o + VX] = vx + Math.sin(age * 2.3 + own * 3) * 26 * dt;
				const s = size * 1.7 * Math.min(1, left * 4, age * 6);
				diamond(ink, x, y, s, s * 0.62, UPRIGHT, PAINT[LOOK_SPARK]![tone]!);
			} else {
				// A bit of plate, with a lit half and a dark half.
				const turn = own + age * (own - 3.1) * 5;
				const s = size * 0.62 * Math.min(1, left * 3);
				const hot = look === LOOK_CHIP && left > 0.55;
				ink.frame(x, y, s, s * (0.55 + 0.45 * Math.abs(Math.cos(turn * 0.8))), turn);
				ink.at(-1, 0.1).at(-0.2, -1).at(0.9, -0.45).fill(hot ? INK.flame : INK.edge);
				ink.at(-1, 0.1).at(0.9, -0.45).at(0.7, 0.7).at(-0.45, 0.9).fill(hot ? INK.ember : look === LOOK_SOOT ? INK.soot7 : INK.shade);
				ink.home();
			}
		}
	}

	private behind(x: number, y: number, r: number): boolean {
		for (const k of this.kept) if (x > k.x - r && x < k.x + k.w + r && y > k.y - r && y < k.y + k.h + r) return true;
		return false;
	}

	throw(dt: number, ink: Ink): void {
		for (const b of this.bolts) if (b.live) this.fly(b, dt, ink);
	}

	// A bar of iron, white at the point, with a flat tail that follows its
	// curve down to nothing.
	private fly(b: Bolt, dt: number, ink: Ink): void {
		const was = b.age;
		b.age += dt;
		if (b.age <= 0) return;
		if (b.age >= b.span) {
			b.live = false;
			this.onLand(b, b.x2, b.y2);
			return;
		}
		const paint = PAINT[b.look] ?? PAINT[LOOK_SPARK]!;
		for (let i = TAIL; i >= 0; i--) this.along(b, b.age - i * 0.0105, i);
		const { px, py } = this;
		for (let pass = 0; pass < 2; pass++) {
			const wide = b.size * (pass ? 0.5 : 1.05);
			const from = pass ? Math.round(TAIL * 0.55) : TAIL;
			for (let i = from; i >= 0; i--) {
				const j = Math.max(0, i - 1);
				const dx = px[j]! - px[Math.min(TAIL, j + 1)]!;
				const dy = py[j]! - py[Math.min(TAIL, j + 1)]!;
				const long = Math.hypot(dx, dy) || 1;
				const w = wide * (1 - i / from);
				ink.at(px[i]! - (dy / long) * w, py[i]! + (dx / long) * w).at(px[i]! + (dy / long) * w, py[i]! - (dx / long) * w);
			}
			ink.fillStrip(paint[pass]!);
		}
		const vx = px[0]! - px[1]!;
		const vy = py[0]! - py[1]!;
		const turn = Math.atan2(vy, vx);
		diamond(ink, px[0]!, py[0]!, b.size * 3.1, b.size * 1.35, turn, paint[1]!);
		diamond(ink, px[0]! + Math.cos(turn) * b.size * 0.5, py[0]! + Math.sin(turn) * b.size * 0.5, b.size * 2.1, b.size * 0.8, turn, paint[3]!);
		// Shed at a steady rate whatever the frame rate is.
		const shed = Math.floor(b.age * 34 * this.amount) - Math.floor(Math.max(0, was) * 34 * this.amount);
		for (let n = 0; n < shed; n++) {
			this.add(b.look, px[0]!, py[0]!, (vx / 0.0105) * 0.16 + this.between(-90, 90), (vy / 0.0105) * 0.16 + this.between(-90, 90), this.between(0.15, 0.4), b.size * this.between(0.35, 0.7), 2.5, 620, 0.85);
		}
	}

	private along(b: Bolt, age: number, i: number): void {
		// Slow off the board, then it snaps: the ease is what makes it a throw.
		const k = Math.max(0, age) / b.span;
		const t = k * k * (0.55 + 0.45 * k);
		const u = 1 - t;
		this.px[i] = u * u * b.x0 + 2 * u * t * b.x1 + t * t * b.x2;
		this.py[i] = u * u * b.y0 + 2 * u * t * b.y1 + t * t * b.y2;
	}

	clear(): void {
		this.count = 0;
		for (const b of this.bolts) b.live = false;
	}
}

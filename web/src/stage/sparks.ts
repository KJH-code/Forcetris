import { Particle, ParticleContainer, Rectangle, Texture } from 'pixi.js';
import { HEAT } from './palette';

const HOT_MAX = 1400;
const COLD_MAX = 420;
const FIELDS = 12;
// Field offsets inside one live spark.
const X = 0, Y = 1, VX = 2, VY = 3, AGE = 4, LIFE = 5, SIZE = 6, LOOK = 7, DRAG = 8, FALL = 9, TURN = 10, HEAT0 = 11;

export const LOOK_SPARK = 0;
export const LOOK_EMBER = 1;
export const LOOK_CHIP = 2;
export const LOOK_SMOKE = 3;
export const LOOK_COOL = 4;
export const LOOK_ALARM = 5;
export const LOOK_COAL = 6;

const BOLT_MAX = 40;
const TAIL = 14;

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

const bgr = (hex: number) => ((hex & 255) << 16) | (hex & 0xff00) | (hex >> 16);
const mix = (a: number, b: number, k: number) => {
	const c = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
	return (c(16) << 16) | (c(8) << 8) | c(0);
};
function gradient(stops: [number, number][]): Uint32Array {
	const out = new Uint32Array(64);
	for (let i = 0; i < 64; i++) {
		const t = i / 63;
		let at = 0;
		while (at < stops.length - 2 && t > stops[at + 1]![0]) at++;
		const [t0, c0] = stops[at]!;
		const [t1, c1] = stops[at + 1]!;
		out[i] = bgr(mix(c0, c1, Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))));
	}
	return out;
}
const HOT = gradient([[0, HEAT.blood], [0.25, HEAT.ember], [0.55, HEAT.flame], [0.8, HEAT.straw], [1, HEAT.whiteHot]]);
const COOL = gradient([[0, 0x0d5a68], [0.5, HEAT.quench], [1, HEAT.frost]]);
const RED = gradient([[0, 0x5a0616], [0.45, HEAT.alarm], [0.9, 0xff7d8e], [1, HEAT.whiteHot]]);
const CHIP = gradient([[0, HEAT.soot700], [0.45, HEAT.soot600], [0.7, HEAT.ember], [1, HEAT.straw]]);
const COAL = gradient([[0, HEAT.soot700], [0.8, HEAT.soot600], [1, HEAT.ash500]]);

function bake(): Texture {
	const canvas = document.createElement('canvas');
	canvas.width = 256;
	canvas.height = 192;
	const c = canvas.getContext('2d')!;
	const radial = (x: number, y: number, r: number, stops: [number, number][]) => {
		const g = c.createRadialGradient(x, y, 0, x, y, r);
		for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
		c.fillStyle = g;
		c.fillRect(x - r, y - r, r * 2, r * 2);
	};
	// Streak: a thin hot needle, brighter towards its head.
	const image = c.createImageData(128, 16);
	for (let y = 0; y < 16; y++) {
		for (let x = 0; x < 128; x++) {
			const u = x / 127;
			const v = Math.abs((y - 7.5) / 7.5);
			const wide = 0.25 + 0.75 * u;
			const head = u > 0.93 ? (1 - u) / 0.07 : 1;
			const a = Math.pow(Math.max(0, 1 - v / wide), 1.7) * Math.pow(u, 1.5) * head;
			const o = (y * 128 + x) * 4;
			image.data[o] = image.data[o + 1] = image.data[o + 2] = 255;
			image.data[o + 3] = a * 255;
		}
	}
	c.putImageData(image, 0, 0);
	radial(24, 48, 22, [[0, 1], [0.22, 0.95], [0.4, 0.35], [0.7, 0.08], [1, 0]]);
	// Squared falloff: stacked translucent boxes band, this does not.
	const glow: [number, number][] = [];
	for (let i = 0; i <= 10; i++) glow.push([i / 10, Math.pow(1 - i / 10, 2.6)]);
	radial(192, 64, 62, glow);
	c.fillStyle = '#fff';
	c.beginPath();
	c.moveTo(4, 82);
	c.lineTo(24, 76);
	c.lineTo(38, 92);
	c.lineTo(28, 108);
	c.lineTo(9, 102);
	c.closePath();
	c.fill();
	for (let i = 0; i < 9; i++) {
		const a = (i / 9) * Math.PI * 2;
		radial(88 + Math.cos(a) * 15, 96 + Math.sin(a) * 13, 24, [[0, 0.32], [0.5, 0.15], [1, 0]]);
	}
	return Texture.from(canvas);
}

export class Sparks {
	readonly hot: ParticleContainer;
	readonly cold: ParticleContainer;
	readonly bolts: Bolt[] = [];
	private readonly sheet: Texture;
	private readonly streak: Texture;
	private readonly dot: Texture;
	private readonly glow: Texture;
	private readonly chip: Texture;
	private readonly puff: Texture;
	private readonly hotBits: Particle[] = [];
	private readonly coldBits: Particle[] = [];
	private readonly live = new Float32Array((HOT_MAX + COLD_MAX) * FIELDS);
	private count = 0;
	private hotAt = 0;
	private coldAt = 0;
	private hotWas = 0;
	private coldWas = 0;
	private seed = 0x2f6e2b1;
	amount = 1;
	onLand: (bolt: Bolt, x: number, y: number) => void = () => {};

	constructor() {
		this.sheet = bake();
		const cut = (x: number, y: number, w: number, h: number) =>
			new Texture({ source: this.sheet.source, frame: new Rectangle(x, y, w, h) });
		this.streak = cut(0, 0, 128, 16);
		this.dot = cut(2, 26, 44, 44);
		this.glow = cut(130, 2, 124, 124);
		this.chip = cut(2, 74, 38, 36);
		this.puff = cut(46, 52, 84, 88);
		const make = (count: number, into: Particle[], first: Texture) => {
			for (let i = 0; i < count; i++) {
				into.push(new Particle({ texture: first, anchorX: 0.5, anchorY: 0.5, scaleX: 0, scaleY: 0 }));
			}
			return new ParticleContainer({
				texture: this.sheet,
				particles: into,
				dynamicProperties: { position: true, vertex: true, rotation: true, color: true, uvs: true },
			});
		};
		this.hot = make(HOT_MAX, this.hotBits, this.dot);
		this.hot.blendMode = 'add';
		this.cold = make(COLD_MAX, this.coldBits, this.chip);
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

	get busy(): boolean {
		return this.hotWas > 0;
	}

	add(look: number, x: number, y: number, vx: number, vy: number, life: number, size: number, drag: number, fall: number, heat = 1): void {
		if (this.count >= HOT_MAX + COLD_MAX - 1) return;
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

	private put(hot: boolean, texture: Texture, x: number, y: number, sx: number, sy: number, turn: number, color: number, alpha: number): void {
		const max = hot ? HOT_MAX : COLD_MAX;
		const at = hot ? this.hotAt : this.coldAt;
		if (at >= max) return;
		const p = (hot ? this.hotBits : this.coldBits)[at]!;
		if (hot) this.hotAt++;
		else this.coldAt++;
		p.texture = texture;
		p.x = x;
		p.y = y;
		p.scaleX = sx;
		p.scaleY = sy;
		p.rotation = turn;
		p.color = (((alpha < 0 ? 0 : alpha > 1 ? 255 : alpha * 255) << 24) | color) >>> 0;
	}

	// A soft light, good for this frame only.
	stamp(x: number, y: number, radius: number, heat: number, alpha: number): void {
		const s = (radius * 2) / 124;
		this.put(true, this.glow, x, y, s, s, 0, HOT[Math.min(63, Math.max(0, (heat * 63) | 0))]!, alpha);
	}

	step(dt: number): void {
		this.hotAt = this.coldAt = 0;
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
			const left = 1 - age / life;
			const look = live[o + LOOK]!;
			const tone = Math.min(63, (left * live[o + HEAT0]! * 63) | 0);
			if (look === LOOK_SPARK || look === LOOK_COOL || look === LOOK_ALARM) {
				const ramp = look === LOOK_SPARK ? HOT : look === LOOK_COOL ? COOL : RED;
				const speed = Math.hypot(vx, vy);
				const long = Math.max(size * 1.8, Math.min(size * 16, speed * 0.034));
				this.put(true, this.streak, x, y, long / 128, (size * (0.55 + 0.45 * left)) / 12, Math.atan2(vy, vx), ramp[tone]!, Math.min(1, left * 2.4));
			} else if (look === LOOK_EMBER) {
				const flicker = 0.7 + 0.3 * Math.sin(age * 13 + live[o + TURN]! * 7);
				const s = (size * 2) / 44;
				live[o + VX] = vx + Math.sin(age * 2.3 + live[o + TURN]! * 3) * 26 * dt;
				this.put(true, this.dot, x, y, s, s, 0, HOT[tone]!, Math.min(1, left * 3) * Math.min(1, age * 5) * flicker);
			} else if (look === LOOK_SMOKE) {
				const s = (size * (1 + 1.6 * (age / life))) / 84;
				this.put(false, this.puff, x, y, s, s, live[o + TURN]! + age * 0.5, bgr(HEAT.soot700), 0.62 * left * Math.min(1, age * 9));
			} else {
				const spin = live[o + TURN]! + age * (live[o + TURN]! - 3.1) * 5;
				const s = size / 36;
				this.put(false, this.chip, x, y, s, s * (0.45 + 0.55 * Math.abs(Math.cos(spin * 0.8))), spin, (look === LOOK_COAL ? COAL : CHIP)[tone]!, Math.min(1, left * 4));
			}
		}
		for (const b of this.bolts) if (b.live) this.fly(b, dt);
	}

	private fly(b: Bolt, dt: number): void {
		const was = b.age;
		b.age += dt;
		if (b.age <= 0) return;
		const ramp = b.look === LOOK_COOL ? COOL : b.look === LOOK_ALARM ? RED : HOT;
		if (b.age >= b.span) {
			b.live = false;
			this.onLand(b, b.x2, b.y2);
			return;
		}
		// Slow off the board, then it snaps: the ease is what makes it a throw.
		let px = 0;
		let py = 0;
		for (let i = TAIL; i >= 0; i--) {
			const k = Math.max(0, b.age - i * 0.0085) / b.span;
			const t = k * k * (0.55 + 0.45 * k);
			const u = 1 - t;
			const x = u * u * b.x0 + 2 * u * t * b.x1 + t * t * b.x2;
			const y = u * u * b.y0 + 2 * u * t * b.y1 + t * t * b.y2;
			if (i < TAIL) {
				const dx = x - px;
				const dy = y - py;
				const long = Math.hypot(dx, dy);
				const near = 1 - i / TAIL;
				if (long > 0.2) {
					this.put(true, this.streak, (x + px) / 2, (y + py) / 2, (long * 2.1 + b.size) / 128, (b.size * (0.18 + 0.82 * near * near)) / 9, Math.atan2(dy, dx), ramp[(18 + 45 * near) | 0]!, 0.25 + 0.75 * near);
				}
				if (i === 0) {
					const s = (b.size * 1.5) / 44;
					this.put(true, this.dot, x, y, s * 1.5, s * 1.5, 0, ramp[63]!, 1);
					const g = (b.size * 9) / 124;
					this.put(true, this.glow, x, y, g, g, 0, ramp[30]!, 0.42);
					// Shed at a steady rate whatever the frame rate is.
					const shed = Math.floor(b.age * 70 * this.amount) - Math.floor(Math.max(0, was) * 70 * this.amount);
					for (let n = 0; n < shed; n++) {
						this.add(b.look, x, y, (dx / 0.0085) * 0.16 + this.between(-70, 70), (dy / 0.0085) * 0.16 + this.between(-70, 70), this.between(0.15, 0.42), b.size * this.between(0.25, 0.5), 2.5, 520, 0.85);
					}
				}
			}
			px = x;
			py = y;
		}
	}

	// Hide what the last frame used and this one did not.
	finish(): void {
		for (let i = this.hotAt; i < this.hotWas; i++) this.hotBits[i]!.scaleX = this.hotBits[i]!.scaleY = 0;
		for (let i = this.coldAt; i < this.coldWas; i++) this.coldBits[i]!.scaleX = this.coldBits[i]!.scaleY = 0;
		this.hotWas = this.hotAt;
		this.coldWas = this.coldAt;
		this.hot.visible = this.hotAt > 0;
		this.cold.visible = this.coldAt > 0;
	}

	clear(): void {
		this.count = 0;
		for (const b of this.bolts) b.live = false;
	}

	destroy(): void {
		this.hot.destroy();
		this.cold.destroy();
	}

	release(): void {
		this.sheet.destroy(true);
	}
}

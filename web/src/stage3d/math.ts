export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
	const t = clamp((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};
// Frame-rate independent easing toward a value.
export const chase = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

// Seeded, so that ?t= draws the same picture every time.
export class Dice {
	constructor(private s = 1) {}
	next(): number {
		this.s = (this.s + 0x6d2b79f5) | 0;
		let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}
	span(a: number, b: number): number {
		return a + (b - a) * this.next();
	}
	// Centred on zero.
	jit(r: number): number {
		return (this.next() * 2 - 1) * r;
	}
}

export class Spring {
	v = 0;
	constructor(public w: number, public z: number, public x = 0, public to = x) {}
	step(dt: number): number {
		// In short steps: a stiff one taken through a long picture flies apart.
		const n = Math.ceil(dt * 60 - 0.05);
		for (let i = 0; i < n; i++) {
			this.v += ((this.to - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * (dt / n);
			this.x += (this.v * dt) / n;
		}
		return this.x;
	}
	set(x: number): void {
		this.x = this.to = x;
		this.v = 0;
	}
}

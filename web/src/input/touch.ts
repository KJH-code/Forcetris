export interface TouchHands {
	step(direction: -1 | 1): void; // One column.
	tap(x: number, y: number): void;
	soft(on: boolean): void;
	hard(): void;
	hold(): void;
}

// Distances in CSS pixels, times in ms, speeds in pixels per ms.
export const TOUCH = {
	slop: 12, // Under this a finger has not moved.
	tap: 280, // A press longer than this was not a tap.
	first: 0.5, // Columns of travel before a step the way the finger is going...
	back: 0.72, // ...and against it, so a trembling thumb does not flicker.
	soft: 1.1, // Columns of slow downward drag that open the soft drop.
	softAfter: 90, // A flick is over by about now; a drag is not.
	flick: 38, // How far a flick has to travel in its last moments...
	flickTime: 110, // ...which are these.
	flickSpeed: 0.7,
	softSpeed: 1.2, // The same out of a soft drop, where a quick lift is common.
	flickLean: 1.9, // How many times taller than wide it has to be.
	recent: 50, // What counts as "now" when asking which way a finger goes.
} as const;

interface Sample {
	t: number;
	x: number;
	y: number;
}
interface Finger {
	x0: number;
	y0: number;
	t0: number;
	x: number;
	y: number;
	mark: number; // Where column zero is.
	drop: number; // Where the downward drag is measured from.
	column: number;
	last: -1 | 0 | 1;
	moved: boolean;
	alone: boolean; // No other finger has been down with it.
	soft: boolean;
	trail: Sample[];
}

// A thumb on glass, read as a game pad. Every pointer is followed on its
// own, so one thumb can slide while the other taps.
export class Touch {
	private readonly fingers = new Map<number, Finger>();

	// `pitch` is how far a finger goes for one column.
	constructor(
		private readonly hands: TouchHands,
		public pitch = 28,
	) {}

	down(id: number, x: number, y: number, t: number): void {
		const alone = this.fingers.size === 0;
		// Two fingers are a pinch as often as not: neither may throw a piece.
		for (const other of this.fingers.values()) other.alone = false;
		this.fingers.set(id, {
			x0: x, y0: y, t0: t, x, y, mark: x, drop: y, column: 0, last: 0,
			moved: false, alone, soft: false, trail: [{ t, x, y }],
		});
	}

	move(id: number, x: number, y: number, t: number): void {
		const finger = this.fingers.get(id);
		if (!finger) return;
		const dx = x - finger.x;
		finger.x = x;
		finger.y = y;
		finger.trail.push({ t, x, y });
		while (finger.trail.length > 2 && finger.trail[1]!.t <= t - TOUCH.flickTime) finger.trail.shift();
		if (!finger.moved) {
			if (Math.hypot(x - finger.x0, y - finger.y0) < TOUCH.slop) return;
			finger.moved = true;
		}
		const way = this.way(finger, t, TOUCH.recent);
		if (Math.abs(way.x) < Math.abs(way.y) * 0.75) {
			// Going up or down. A flick always leans a little, and that lean
			// must not push the piece off the column it was lined up over.
			finger.mark += dx;
		} else this.slide(finger);
		this.sink(finger, t);
	}

	// Time passes under a finger that is not moving.
	tick(t: number): void {
		for (const finger of this.fingers.values()) if (finger.moved) this.sink(finger, t);
	}

	up(id: number, x: number, y: number, t: number): void {
		const finger = this.fingers.get(id);
		if (!finger) return;
		this.move(id, x, y, t);
		const speed = finger.soft ? TOUCH.softSpeed : TOUCH.flickSpeed;
		this.lift(id, finger);
		if (!finger.moved) {
			if (t - finger.t0 <= TOUCH.tap) this.hands.tap(finger.x0, finger.y0);
			return;
		}
		if (!finger.alone) return;
		const way = this.way(finger, t, TOUCH.flickTime);
		const tall = Math.abs(way.y);
		if (tall < TOUCH.flick || tall / way.t < speed || tall < Math.abs(way.x) * TOUCH.flickLean) return;
		if (way.y > 0) this.hands.hard();
		else this.hands.hold();
	}

	// The browser took the finger away: whatever it was doing, it did not mean it.
	cancel(id: number): void {
		const finger = this.fingers.get(id);
		if (finger) this.lift(id, finger);
	}

	releaseAll(): void {
		for (const id of [...this.fingers.keys()]) this.cancel(id);
	}

	private lift(id: number, finger: Finger): void {
		this.fingers.delete(id);
		if (finger.soft) this.hands.soft(false);
		finger.soft = false;
	}

	private way(finger: Finger, t: number, window: number): Sample {
		const from = finger.trail.find((one) => one.t >= t - window) ?? finger.trail.at(-1)!;
		return { x: finger.x - from.x, y: finger.y - from.y, t: Math.max(8, t - from.t) };
	}

	private slide(finger: Finger): void {
		for (;;) {
			const past = (finger.x - finger.mark) / this.pitch - finger.column;
			const side = past > 0 ? 1 : -1;
			if (Math.abs(past) < (finger.last === -side ? TOUCH.back : TOUCH.first)) return;
			finger.column += side;
			finger.last = side;
			finger.drop = finger.y; // Travelling sideways: a slow sag is not a drop.
			this.hands.step(side);
		}
	}

	private sink(finger: Finger, t: number): void {
		if (finger.soft) {
			// Pulled back up: enough.
			if (finger.y < finger.drop - this.pitch * 0.4) {
				finger.soft = false;
				this.hands.soft(false);
			} else finger.drop = Math.max(finger.drop, finger.y - this.pitch);
			return;
		}
		finger.drop = Math.min(finger.drop, finger.y);
		if (finger.y - finger.drop < this.pitch * TOUCH.soft || t - finger.t0 < TOUCH.softAfter) return;
		const way = this.way(finger, t, TOUCH.recent);
		if (way.y / way.t >= TOUCH.flickSpeed) return; // On its way to being a flick.
		finger.soft = true;
		finger.drop = finger.y - this.pitch;
		this.hands.soft(true);
	}
}

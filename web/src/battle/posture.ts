import type { CoreEvent } from '../core/types';

// What a foe's body does about what happens, whoever draws it. A blow is not
// a push that gets there later: the body is already thrown in the picture the
// blow is in, so that a frozen room freezes it thrown, and the spring only
// ever brings it back.

const BLACKOUT = 250; // ms the page stands in negative when overdrive catches.
const GLOAT = 1100;
const POURED = 130; // ms from the pot to its head.
export const ARRIVE = 300; // ms in the air on its way in. The stage has the dust ready by then.

class Spring {
	at = 0;
	private speed = 0;
	constructor(
		private readonly pull: number,
		private readonly drag: number,
	) {}
	throw(by: number): void {
		this.at += by;
		this.speed = by * 6; // It keeps going a little.
	}
	step(to: number, dt: number): void {
		// Small steps: a slow frame must not make the spring explode.
		for (let left = dt / 1000; left > 1e-6; left -= 0.008) {
			const s = Math.min(left, 0.008);
			this.speed += ((to - this.at) * this.pull - this.speed * this.drag) * s;
			this.at += this.speed * s;
		}
	}
}

export interface Stance {
	pose: 'idle' | 'windup' | 'attack' | 'hit' | 'stunned' | 'down' | 'turn';
	heat: number;
	combo: number;
	overdrive: boolean;
	towering: boolean; // The stack is high, and it likes that.
	fury?: number; // 0..1, how far it has turned.
	counter?: boolean;
	rage?: boolean;
}

// By damage tier: how far it is thrown, tipped, flattened and lit.
const BLOWS = [
	[0.05, 3, 0.05, 0.6],
	[0.11, 8, 0.1, 0.9],
	[0.2, 15, 0.17, 1.2],
	[0.32, 25, 0.27, 1.6],
] as const;

export class Posture {
	private readonly near = new Spring(120, 13); // To the board, in its own size.
	private readonly side = new Spring(160, 15);
	private readonly turn = new Spring(120, 11);
	private readonly squash = new Spring(260, 17);
	private readonly gape = new Spring(190, 12); // How far its breaks are pulled past where they rest.
	private light = 0;
	private clock: number;
	private blackout = 0;
	private gloating = 0;
	private scald = 0; // Until what was poured gets here.
	private coming = 0; // Of ARRIVE, what is left.
	private readonly rattle = new Spring(1500, 13); // A thing has no balance to lose: it shakes.

	// `wide`: the board is to its left; otherwise under it.
	constructor(
		private readonly wide: boolean,
		seed: number,
		private readonly thing = false, // Not a beast: it neither paces nor gloats.
	) {
		this.clock = seed * 0.7;
	}

	// Let in: over whatever is left of the one before, and down with its weight.
	arrive(): void {
		this.coming = ARRIVE;
	}

	// `mine`: whether the event names this foe. A clear is everybody's.
	hear(event: CoreEvent, mine: boolean): void {
		if (event.t === 'clear') {
			// Before anything has reached it: the light has.
			const loud = event.perfect || event.lines >= 4 || event.spin === 2;
			const force = loud ? 1.5 : 0.75 + event.lines * 0.15;
			if (event.lines > 0) this.blow(0.07 * force, 4.5 * force, 0.05 * force, 1.1 * force);
		} else if (event.t === 'overdrive') {
			if (!event.on) return;
			this.blackout = BLACKOUT;
			this.blow(0.12, 6, -0.12, 0);
		} else if (event.t === 'boom') {
			// In its own hands.
			this.blow(0.3, 24, 0.3, 3);
			this.gape.throw(1.2);
		} else if (event.t === 'device' && event.id === 'heart') {
			this.blow(0.08, 5, 0.1, 0.9);
		} else if (event.t === 'rise') {
			this.gloating = GLOAT;
			this.near.throw(0.12);
			this.squash.throw(-0.14);
		}
		else if (event.t === 'end' && this.thing) this.squash.throw(0.2); // Shut, for good.
		else if (!mine) return;
		else if (event.t === 'damage') {
			// Fire bites it once a second, and is not a blow.
			if (event.from === 'burn') {
				this.light = Math.max(this.light, 0.25);
				return;
			}
			const [far, tip, flat, light] = BLOWS[event.tier];
			// Nothing got through a guard but the noise of it.
			const force = event.amount > 0 ? (event.weak ? 1.25 : 1) : 0.35;
			this.blow(far * force, tip * force, flat * force, light * force);
			this.gape.throw(flat * 5 * force);
		} else if (event.t === 'act') {
			// The board shakes now, so it is there now.
			if (event.intent === 'counter') {
				this.near.throw(-0.1);
				this.squash.throw(0.3);
				return;
			}
			if (event.intent === 'rage') {
				this.near.throw(0.2);
				this.squash.throw(-0.28);
				this.light = Math.max(this.light, 1.2);
				return;
			}
			const smash = event.intent === 'smash';
			this.near.throw(smash ? 0.46 : 0.22);
			this.turn.throw(this.wide ? (smash ? -26 : -12) : smash ? 12 : 5);
			this.squash.throw(smash ? -0.16 : -0.1);
			this.gloating = GLOAT;
		} else if (event.t === 'broken') {
			this.blow(0.3, 32, 0.4, 2.2);
			this.gape.throw(1.6);
		}
		else if (event.t === 'shatter') {
			this.blow(0.28, 22, -0.22, 2);
			this.gape.throw(1.6);
		}
		// It does not give: whatever hit it comes back.
		else if (event.t === 'device') {
			if (event.id === 'lightning') this.blow(0.14, 18, -0.2, 1.8);
			else this.scald = POURED;
		}
		else if (event.t === 'countered') {
			this.near.throw(0.3);
			this.squash.throw(-0.2);
			this.light = Math.max(this.light, 0.9);
		}
		else if (event.t === 'phase') {
			this.blow(0.22, -16, 0.22, 1.6);
			this.gape.throw(1);
		}
		else if (event.t === 'down') this.blow(0.34, 26, 0.2, 4);
	}

	private blow(far: number, tip: number, flat: number, light: number): void {
		if (this.thing) {
			this.rattle.throw((tip < 0 ? -1 : 1) * (0.03 + Math.abs(flat) * 0.22));
			far *= 0.4;
			tip *= 0.45;
		}
		this.near.throw(-far);
		this.side.throw(this.wide ? 0 : far * 0.3);
		this.turn.throw(tip);
		this.squash.throw(flat);
		this.light = Math.max(this.light, light);
	}

	// `dt` is nothing while the room stands still, and so is the body.
	step(dt: number, now: Stance): void {
		const s = dt / 1000;
		this.clock += s;
		this.blackout = Math.max(0, this.blackout - dt);
		this.gloating = Math.max(0, this.gloating - dt);
		if (this.scald > 0) {
			this.scald = Math.max(0, this.scald - dt);
			if (!this.scald) this.blow(0.14, 6, 0.26, 1.8);
		}
		if (this.coming > 0) {
			this.coming = Math.max(0, this.coming - dt);
			if (!this.coming) {
				this.squash.throw(0.34);
				this.turn.throw(this.wide ? -7 : 5);
			}
		}
		this.rattle.step(0, dt);
		// Lit from the front for as long as the fire is white.
		const rest = now.overdrive ? 0.55 + Math.sin(this.clock * 9) * 0.12 : 0;
		this.light = rest + (this.light - rest) * Math.exp(-s * 9);

		const t = this.clock;
		let near = 0;
		let side = 0;
		let turn = 0;
		let squash = 0;
		if (this.thing) squash = 0;
		else if (now.pose === 'stunned' || now.pose === 'down') {
			near = -0.06;
			turn = 7;
			squash = 0.18 + Math.sin(t * 2) * 0.015;
		} else {
			if (now.pose === 'windup') {
				near = -0.03 - now.heat * 0.08;
				turn = (this.wide ? 1 : -1) * now.heat * 7;
				squash = 0.05 + now.heat * 0.12;
			} else if (this.gloating > 0 || now.towering) {
				// Rocking with laughter.
				const loud = this.gloating > 0 ? 1 : 0.6;
				side = Math.sin(t * 9) * 0.1 * loud;
				turn = Math.sin(t * 9 + 0.6) * 11 * loud;
				squash = Math.sin(t * 18) * 0.06 * loud;
				near = 0.07;
			} else {
				// It paces, weight from foot to foot.
				side = Math.sin(t * 1.7) * 0.04;
				turn = Math.sin(t * 1.7 + 0.7) * 2.6;
				squash = Math.cos(t * 3.4) * 0.018;
			}
			// Each time it has turned it hangs nearer over the board.
			const fury = now.fury ?? 0;
			near += 0.07 * fury;
			turn -= (this.wide ? 5 : 0) * fury;
			if (now.rage) {
				near += 0.06;
				turn += Math.sin(t * 13) * 2.4;
				squash -= 0.05 + Math.sin(t * 13) * 0.03;
			}
			if (now.counter) {
				near = -0.02;
				side = turn = 0;
				squash = 0.12;
			}
			// A combo never lets it all the way back.
			if (now.combo > 1) near -= Math.min(now.combo, 9) * 0.014;
		}
		this.near.step(near, dt);
		this.side.step(side, dt);
		this.turn.step(turn, dt);
		this.squash.step(squash, dt);
		// Open, it hangs open.
		this.gape.step(now.pose === 'stunned' ? 0.5 : 0, dt);
	}

	// What the foe's breaks are multiplied by: one is at rest.
	get gaping(): number {
		return 1 + Math.max(-0.25, Math.min(1.6, this.gape.at));
	}

	get dark(): boolean {
		return this.blackout > 0;
	}

	get transform(): string {
		const near = Math.max(-0.5, Math.min(0.5, this.near.at));
		const flat = Math.max(-0.3, Math.min(0.4, this.squash.at));
		// Over the board, back is also away from us.
		// In from the far side, in one leap: never across the board.
		const off = this.coming / ARRIVE;
		const x = this.side.at + this.rattle.at - (this.wide ? near : 0) + off * 1.25;
		const y = (this.wide ? 0 : near * 0.45) - Math.sin(off * Math.PI) * 0.3;
		const deep = 1 + near * (this.wide ? 0.35 : 0.75);
		return `translate(${(x * 100).toFixed(2)}%, ${(y * 100).toFixed(2)}%) rotate(${this.turn.at.toFixed(2)}deg) scale(${(deep * (1 + flat * 0.6)).toFixed(3)}, ${(deep * (1 - flat)).toFixed(3)})`;
	}

	get filter(): string {
		if (this.dark) return 'brightness(0)';
		const l = this.light;
		if (l < 0.03) return 'none';
		return `brightness(${(1 + l * 1.1).toFixed(2)}) sepia(${Math.min(0.7, l * 0.6).toFixed(2)}) saturate(${(1 + Math.min(1.6, l)).toFixed(2)})`;
	}
}

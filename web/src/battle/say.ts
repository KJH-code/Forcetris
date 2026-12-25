import type { CoreEvent, FrameFields } from '../core/types';

const FORMS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export interface Shout {
	key: string;
	vars?: Record<string, string | number>;
	b2b?: number;
	loud: boolean;
	over?: boolean; // Across the well: there is nothing on it to be read.
}

// The few clears worth a word. Everything smaller speaks through its number.
export function shoutFor(event: CoreEvent): Shout | null {
	if (event.t === 'overdrive') return event.on ? { key: 'battle.overdrive', loud: true } : null;
	if (event.t === 'round') return { key: event.won ? 'battle.roundWon' : 'battle.roundLost', loud: true, over: true };
	if (event.t !== 'clear') return null;
	const b2b = event.b2b > 0 ? event.b2b : undefined;
	if (event.perfect) return { key: 'battle.perfect', loud: true, over: true };
	if (event.spin === 2 && event.lines > 0)
		return {
			key: `battle.spin.${Math.min(event.lines, 3)}`,
			vars: { form: FORMS[event.form] ?? '' },
			b2b,
			loud: event.lines > 1,
		};
	if (event.lines > 4) return { key: 'battle.many', vars: { n: event.lines }, b2b, loud: true };
	return event.lines === 4 ? { key: 'battle.quad', b2b, loud: true } : null;
}

// 1:07 while there is time, 9.4 when there is not.
export function clockText(ms: number, down: boolean): string {
	const left = Math.max(0, ms);
	if (down && left < 10000) return (Math.floor(left / 100) / 10).toFixed(1);
	const whole = down ? Math.ceil(left / 1000) : Math.floor(left / 1000);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// How long is left to beat somebody's time in; past it, by how much it is missed.
export const chaseText = (left: number): string => (left > 0 ? clockText(left, true) : `+${clockText(-left, false)}`);

// Whole seconds until a frame count runs out: "1" for all of its last second.
export const secondsLeft = (frames: number): number => Math.max(0, Math.ceil(frames / 50));

// The gauge in notches. It only looks full when it is.
export function notches(permille: number, of: number): number {
	const on = Math.floor((Math.min(1000, Math.max(0, permille)) / 1000) * of + 1e-9);
	return permille > 0 ? Math.max(1, on) : 0;
}

type Read = (name: keyof FrameFields) => number;

// The one figure a room with nobody in it is about: the score wherever one is
// being answered.
export function goalFigure(mode: string, goal: string, read: Read, scored = false): { icon: string; value: number; label: string } {
	if (goal === 'survive')
		return { icon: 'survive', value: Math.max(0, read('goalTotal') - read('goalNow')), label: 'battle.seconds' };
	if (goal === 'dig' && mode !== 'bunker' && !scored)
		return { icon: 'dig', value: Math.max(0, read('goalTotal') - read('goalNow')), label: 'battle.rowsLeft' };
	return { icon: mode, value: read('score'), label: 'ui.score' };
}

// How big a number is printed, in px. Four tiers that nobody could mix up,
// and never wider than the room it has.
export function numberSize(tier: number, digits: number, small: number, room: number): number {
	const want = small * [0.13, 0.2, 0.3, 0.42][tier]!;
	return Math.round(Math.min(want, room / (0.62 * Math.max(1, digits))));
}

// How tall the plate of a card that went off is: as big as lets all of them
// fold into the place they have.
export function procSize(w: number, h: number, cell: number, most: number): number {
	for (let size = Math.floor(Math.min(32, Math.max(20, cell))); size > 15; size--) {
		const across = Math.max(1, Math.floor((w + 3) / (size * 3.1 + 3)));
		if (Math.ceil(most / across) * (size + 3) - 3 <= h) return size;
	}
	return 15;
}

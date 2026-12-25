import type { CoreEvent } from '../core/types';

// How long the foe and the room around it stand still, in ms. Only the loud
// events earn it: a game that stutters on every line feels slow, not heavy.
// The board is never among them: a piece that waits is lag, whatever for.
export function stopFor(event: CoreEvent, foesLeft: number, shake: number): number {
	if (shake <= 0) return 0;
	switch (event.t) {
		case 'clear':
			if (event.perfect) return 120;
			if (event.lines >= 4) return 70;
			return event.spin === 2 ? 60 : 0;
		case 'broken':
			return 110;
		case 'down':
			return foesLeft <= 0 ? 120 : 0;
		default:
			return 0;
	}
}

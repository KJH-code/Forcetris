import type { CoreEvent, IntentId } from '../../core/types';
import { damageEvent, type FakeGame } from './fake';

const act = (intent: IntentId): CoreEvent => ({ t: 'act', foe: 0, intent, power: 4, frames: 200 });

// Everything a button or ?fire= can ask for.
export const SHOTS: Record<string, (game: FakeGame) => CoreEvent[]> = {
	quad: (game) => game.quad(),
	drop: (game) => game.slam(),
	single: (game) => [...game.clearSome(1, 0), damageEvent(10, 0)],
	double: (game) => [...game.clearSome(2, 0), damageEvent(40, 1)],
	tspin: (game) => [...game.clearSome(2, 2), damageEvent(100, 2)],
	perfect: (game) => [...game.clearSome(2, 0, true), damageEvent(200, 3)],
	guarded: (game) => [...game.clearSome(2, 0), damageEvent(40, 1, { guarded: 40 })],
	broken: () => [{ t: 'broken', foe: 0, frames: 250 }],
	down: () => [{ t: 'down', foe: 0, overkill: 12 }],
	overdrive: (game) => {
		game.view.set('overdrive', 500);
		game.view.set('overdriveTotal', 500);
		return [{ t: 'overdrive', on: true }];
	},
	windup: () => [{ t: 'windup', foe: 0, intent: 'smash', power: 8, frames: 150 }],
	smash: () => [act('smash')],
	incoming: (game) => {
		game.view.set('pending', game.view.int('pending') + 4);
		return [act('strike'), { t: 'incoming', rows: 4 }];
	},
	cancel: (game) => {
		const rows = game.view.int('pending');
		game.view.set('pending', 0);
		return [{ t: 'cancel', rows: Math.max(1, rows) }];
	},
	rise: (game) => game.rise(3),
	seal: (game) => {
		game.view.set('sealed', game.view.int('sealed') ? 0 : 0b1000000001);
		return [act('seal')];
	},
	dark: (game) => (game.view.set('dim', 1 - game.view.int('dim')), [act('dark')]),
	fog: (game) => (game.view.set('fog', 1 - game.view.int('fog')), [act('fog')]),
	heavy: (game) => (game.view.set('heavy', 1 - game.view.int('heavy')), [act('heavy')]),
	bar: (game) => (game.view.set('holdBarred', 1 - game.view.int('holdBarred')), [act('bar')]),
	chill: (game) => {
		game.view.set('coldIron', 1);
		for (let i = 200; i < 220; i++) if (game.board[i]! >= 0) game.board[i]! |= 16;
		return [act('chill')];
	},
	steal: () => [act('steal')],
	guard: () => [act('guard')],
	mend: () => [act('mend')],
	shear: () => [{ t: 'tool', id: 'tool_shear', ok: true }],
	cull: () => [{ t: 'tool', id: 'tool_cull', ok: true }],
	flare: () => [{ t: 'tool', id: 'tool_flare', ok: true }],
	lost: (game) => (game.view.set('phase', 4), [{ t: 'end', won: false }]),
};

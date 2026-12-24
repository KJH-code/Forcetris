import { describe, expect, it, vi } from 'vitest';
import { notesFor } from '../src/audio/sound';
import { shape } from '../src/audio/voices';
import { settle } from '../src/app/route';
import { Fight, type FightHost } from '../src/battle/fight';
import { arrange, castOf, stageLayout } from '../src/battle/layout';
import { priceOf } from '../src/battle/Pause';
import { STAGES } from '../src/battle/stagecraft';
import { clockText, notches, numberSize, secondsLeft, shoutFor } from '../src/battle/say';
import type { Core } from '../src/core/api';
import { type CoreEvent, type CoreState, INTENTS } from '../src/core/types';
import { en } from '../src/i18n';
import { base, cases } from '../src/labs/fixtures';
import { damageEvent, FakeView, ROOM } from '../src/labs/stage/fake';
import type { Rect } from '../src/stage/types';

const { wall: WALL, base: BASE } = STAGES['2d'];
const clear = (more: object): CoreEvent => ({
	t: 'clear', rows: [], cells: [], lines: 1, form: 2, spin: 0, b2b: 0, combo: 0, perfect: false, attack: 0, cascade: false, ...more,
});

describe('what the page says', () => {
	it('tells the time', () => {
		expect(clockText(0, false)).toBe('0:00');
		expect(clockText(67_900, false)).toBe('1:07');
		expect(clockText(180_000, true)).toBe('3:00');
		expect(clockText(60_001, true)).toBe('1:01');
		expect(clockText(9_440, true)).toBe('9.4');
		expect(clockText(-20, true)).toBe('0.0');
	});
	it('counts a wind-up down to one, not to zero', () => {
		expect([0, 1, 50, 51, 250].map(secondsLeft)).toEqual([0, 1, 1, 2, 5]);
		expect(secondsLeft(-5)).toBe(0);
	});
	it('fills the gauge only when it is full', () => {
		expect([0, 1, 99, 500, 999, 1000, 1400, -3].map((n) => notches(n, 10))).toEqual([0, 1, 1, 5, 9, 10, 10, 0]);
	});
	it('prints four sizes nobody could mix up', () => {
		const sizes = [0, 1, 2, 3].map((tier) => numberSize(tier, 2, 390, 900));
		for (let i = 1; i < 4; i++) expect(sizes[i]! / sizes[i - 1]!).toBeGreaterThan(1.3);
		expect(numberSize(3, 5, 390, 350) * 0.62 * 5).toBeLessThanOrEqual(352);
	});
	it('shouts for the big ones only, in words it has', () => {
		expect(shoutFor(clear({ lines: 3 }))).toBeNull();
		expect(shoutFor(clear({ lines: 1, spin: 1 }))).toBeNull();
		expect(shoutFor(clear({ lines: 4, b2b: 2 }))).toMatchObject({ key: 'battle.quad', b2b: 2 });
		expect(shoutFor(clear({ lines: 2, spin: 2 }))).toMatchObject({ key: 'battle.spin.2', vars: { form: 'T' } });
		expect(shoutFor(clear({ lines: 4, spin: 2, form: 0 }))!.key in en).toBe(true);
		expect(shoutFor(clear({ lines: 2, perfect: true }))!.key).toBe('battle.perfect');
	});
});

describe('where things go', () => {
	const safe = { t: 0, r: 0, b: 0, l: 0 };
	const sizes: [number, number][] = [
		[390, 844], [360, 640], [390, 664], [320, 568], [430, 932], [844, 390], [667, 375], [768, 1024], [1024, 768], [1440, 900], [1920, 1080],
	];
	const meet = (a: Rect, b: Rect) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
	for (const [w, h] of sizes)
		for (const cast of ['one', 'pack', 'duel', 'quiet'] as const)
			it(`${w}x${h} ${cast}: nothing overlaps, nothing is cut`, () => {
				const foes = cast === 'pack' ? 3 : 1;
				const at = arrange(w, h, safe, cast, foes);
				const { board, cell } = at;
				const well = {
					x: board.x - cell * WALL, y: board.y, w: board.w + cell * WALL * 2, h: board.h + cell * BASE,
				};
				const parts: Record<string, Rect> = {
					well, hold: at.hold, next: at.next, status: at.status, combo: at.combo, flow: at.flow, tool: at.tool, pause: at.pause,
				};
				at.foes.forEach((foe, i) => {
					parts[`life${i}`] = foe.life;
					parts[`intent${i}`] = foe.intent;
					if (foe.name) parts[`name${i}`] = foe.name;
				});
				if (at.rival) parts.rival = at.rival;
				if (at.goal) parts.goal = at.goal;
				// Where a piece is born, two rows over the well and four across.
				parts.birth = { x: board.x + cell * 3, y: board.y - cell * 2 + 2, w: cell * 4, h: cell * 2 - 4 };
				const all = Object.entries(parts);
				for (const [name, rect] of all) {
					expect(rect.w, name).toBeGreaterThan(20);
					expect(rect.h, name).toBeGreaterThan(9);
					expect(rect.x, name).toBeGreaterThanOrEqual(-1);
					expect(rect.y, name).toBeGreaterThanOrEqual(-1);
					expect(rect.x + rect.w, name).toBeLessThanOrEqual(w + 1);
					expect(rect.y + rect.h, name).toBeLessThanOrEqual(h + 1);
				}
				for (let i = 0; i < all.length; i++)
					for (let j = i + 1; j < all.length; j++)
						expect(meet(all[i]![1], all[j]![1]), `${all[i]![0]} on ${all[j]![0]}`).toBe(false);
				for (const button of [at.tool, at.pause]) expect(Math.min(button.w, button.h)).toBeGreaterThanOrEqual(48);
				expect(board.w).toBe(cell * 10);
				if (at.wide && cast === 'one') {
					expect(Math.abs(at.foes[0]!.art.y + at.foes[0]!.art.h - (board.y + board.h + cell * BASE))).toBeLessThanOrEqual(1.5);
				}
			});
	it('keeps clear of a notch', () => {
		const at = arrange(390, 844, { t: 47, r: 0, b: 34, l: 0 }, 'one');
		expect(at.foes[0]!.name!.y).toBeGreaterThanOrEqual(47);
		expect(at.pause.y + at.pause.h).toBeLessThanOrEqual(844 - 34);
	});
	it('aims the stage at the other board in a duel', () => {
		const at = arrange(390, 844, safe, 'duel');
		expect(stageLayout(at).foes).toMatchObject([{ x: at.rival!.x, y: at.rival!.y, w: at.rival!.w }]);
		expect(castOf({ ...ROOM, goal: 'duel' })).toBe('duel');
		expect(castOf({ ...ROOM, foes: [] })).toBe('quiet');
	});
});

describe('a room', () => {
	function room() {
		const view = new FakeView();
		view.set('phase', 2);
		view.set('foeHp', 300);
		view.set('foeMaxHp', 300);
		view.set('foeCount', 1);
		let queued: CoreEvent[] = [];
		const keys: [number, boolean | 'carried'][] = [];
		let ticks = 0;
		const core: Core = {
			call: vi.fn(() => ({ ok: true, state: base })),
			key: (code, down) => void keys.push([code, down]),
			carry: (code) => void keys.push([code, 'carried']),
			tick: () => (ticks++, 1),
			frame: () => view,
			events: () => queued.splice(0),
			flush: () => Promise.resolve(),
			look: () => Promise.resolve(),
		};
		const host: FightHost = { core, stage: null, heard: vi.fn(), paused: vi.fn(), done: vi.fn() };
		const seen: CoreEvent[] = [];
		const make = () => {
			const fight = new Fight(ROOM, host);
			fight.onEvent((event) => seen.push(event));
			return fight;
		};
		return { view, core, host, keys, seen, make, say: (...events: CoreEvent[]) => (queued = events), ticks: () => ticks };
	}
	const run = (fight: Fight, ms: number) => {
		for (let t = 0; t < ms; t += 10) fight.advance(10);
	};

	it('stands as it last was once the room has gone from the core', () => {
		const r = room();
		const fight = r.make();
		fight.frame(0);
		const { view } = fight;
		r.core.frame = vi.fn(() => new FakeView());
		fight.leave();
		fight.press('hard');
		for (const now of [16, 400]) fight.frame(now);
		expect(fight.view).toBe(view);
		expect(r.core.frame).not.toHaveBeenCalled();
		expect([r.keys, r.ticks()]).toEqual([[], 0]);
	});
	it('shows what a hit did after the hit, never before', () => {
		const r = room();
		const fight = r.make();
		r.say(damageEvent(120, 2), { t: 'broken', foe: 0, frames: 250 }, { t: 'down', foe: 0, overkill: 0 }, { t: 'end', won: true });
		r.view.set('foeHp', 180);
		r.view.set('foeStun', 250);
		run(fight, 40);
		expect(r.seen).toEqual([]);
		expect(fight.stunned(0)).toBe(false);
		expect(fight.life(0)).toBe(300); // Struck, but nobody has seen it.
		expect(fight.down[0]).toBe(false);
		run(fight, 500);
		expect(r.seen.map((event) => event.t)).toEqual(['damage', 'broken', 'down', 'end']);
		expect(fight.life(0)).toBe(180);
		expect(fight.stunned(0)).toBe(true);
		expect(r.host.done).not.toHaveBeenCalled();
	});
	it('stands still in a pause, with every key let go', () => {
		const r = room();
		const fight = r.make();
		run(fight, 100);
		fight.pause();
		const before = r.ticks();
		run(fight, 1000);
		fight.press('left');
		expect(r.ticks()).toBe(before);
		expect(r.keys).toEqual([]);
		fight.resume();
		run(fight, 1000);
		expect(r.ticks()).toBeGreaterThan(before);
	});
	it('starts a held direction with the room and drops the rest of the countdown', () => {
		const r = room();
		r.view.set('phase', 1);
		const fight = r.make();
		fight.press('left');
		fight.press('hard');
		run(fight, 60);
		expect(r.keys).toEqual([]);
		r.view.set('phase', 2);
		run(fight, 40);
		expect(r.keys).toEqual([[0, true]]);
		fight.release('left');
		expect(r.keys.at(-1)).toEqual([0, false]);
	});
	it('goes on the way still held when the other is let go', () => {
		for (const [one, other, a, b] of [['left', 'right', 0, 1], ['right', 'left', 1, 0]] as const) {
			const r = room();
			const fight = r.make();
			fight.press(one);
			fight.press('soft');
			fight.press(other);
			fight.release(other);
			// Carried on and not pressed again, which would step; the soft drop is not touched.
			expect(r.keys.filter(([key]) => key < 2)).toEqual([[a, true], [b, true], [b, false], [a, 'carried']]);
			expect(r.keys).toHaveLength(5);
			fight.release('soft');
			fight.release(one);
			expect(r.keys.slice(5).map(([, down]) => down)).toEqual([false, false]);
		}
	});
	it('does not start again what was let go underneath', () => {
		const r = room();
		const fight = r.make();
		fight.press('left');
		fight.press('right');
		fight.release('left');
		expect(r.keys).toEqual([[0, true], [1, true], [0, false]]);
		fight.release('right');
		expect(r.keys.at(-1)).toEqual([1, false]);
		expect(r.keys).toHaveLength(4);
	});
	it('starts nothing out of a pause, a lost window or a room that is over', () => {
		const r = room();
		const fight = r.make();
		const both = () => {
			fight.press('left');
			fight.press('right');
			r.keys.length = 0;
		};
		const none = () => expect(r.keys.filter(([, down]) => down)).toEqual([]);
		both();
		fight.release('right', true);
		fight.release('left', true);
		none();
		both();
		fight.pause();
		fight.release('right');
		fight.release('left');
		fight.resume();
		none();
		both();
		r.say({ t: 'end', won: true });
		run(fight, 600);
		fight.release('right');
		none();
	});
	it('starts the room the way that was pressed last, and falls back to the other', () => {
		const r = room();
		r.view.set('phase', 1);
		const fight = r.make();
		fight.press('left');
		fight.press('right');
		fight.release('right');
		fight.press('right');
		r.view.set('phase', 2);
		run(fight, 40);
		expect(r.keys).toEqual([[0, true], [1, true]]);
		fight.release('right');
		expect(r.keys.slice(2)).toEqual([[1, false], [0, 'carried']]);
	});
	it('keeps the keys of a stop and plays them as it lifts', () => {
		const r = room();
		const fight = r.make();
		fight.stepper.hold(100);
		fight.tap('left');
		expect(r.keys).toEqual([[0, true], [0, false]]);
		expect(r.ticks()).toBe(0);
		run(fight, 130);
		expect(r.ticks()).toBeGreaterThan(0);
	});
	it('knows a wind-up from a rest', () => {
		const r = room();
		const fight = r.make();
		const set = (left: number, span: number, stun = 0) => {
			r.view.set('foeLeft', left);
			r.view.set('foeSpan', span);
			r.view.set('foeStun', stun);
			return fight.winding(0);
		};
		expect([set(300, 200), set(200, 200), set(1, 200), set(0, 0), set(150, 200, 40)]).toEqual([false, true, true, false, false]);
	});
	it('aims past the fallen', () => {
		const r = room();
		r.view.set('foeCount', 3);
		r.view.set('foeDown', 1, 1);
		r.make().aimNext();
		expect(r.core.call).toHaveBeenCalledWith({ cmd: 'aim', foe: 2 });
	});
});

const climb = Object.values(cases.map!).find((one) => one.run)!.run!;

describe('the road between screens', () => {
	const state = (more: Partial<CoreState>): CoreState => ({ ...base, phase: 'idle', room: null, result: null, draft: null, visit: null, ...more });
	it('lets a room be left only for its settings', () => {
		const inside = state({ phase: 'room', room: ROOM });
		for (const want of ['home', 'map', 'quick', 'battle'] as const) expect(settle(want, inside)).toBe('battle');
		expect(settle('settings', inside)).toBe('settings');
	});
	it('has nowhere to fight without a room', () => {
		expect(settle('battle', state({ run: null }))).toBe('home');
		expect(settle('result', state({ run: null }))).toBe('home');
		expect(settle('map', state({ run: null }))).toBe('map');
		expect(settle('battle', state({ run: climb }))).toBe('map');
	});
	it('says what walking out costs', () => {
		const run = climb;
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 0, lives: 0 } }))).toBe('free');
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 1, lives: 2 } }))).toBe('life');
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 2, lives: 0 } }))).toBe('run');
		expect(priceOf(state({ room: { ...ROOM, mode: 'sprint' }, run }))).toBe('free');
	});
});

describe('what the page sounds like', () => {
	const files = Object.keys(import.meta.glob('../src/audio/files/*.m4a')).map((path) => path.split('/').at(-1)!.slice(0, -4));
	it('only strikes notes it has', () => {
		const events: CoreEvent[] = [
			...INTENTS.flatMap((intent): CoreEvent[] => [
				{ t: 'act', foe: 0, intent, power: 1, frames: 0 },
				{ t: 'windup', foe: 0, intent, power: 1, frames: 90 },
			]),
			...([0, 1, 2, 3] as const).map((tier) => damageEvent(10, tier, { weak: true })),
			damageEvent(0, 0, { guarded: 9 }),
			clear({ combo: 14 }),
			{ t: 'broken', foe: 0, frames: 1 }, { t: 'phase', foe: 0, phase: 1 }, { t: 'down', foe: 0, overkill: 0 },
			{ t: 'cancel', rows: 1 }, { t: 'rise', rows: 1 }, { t: 'end', won: true }, { t: 'end', won: false },
			{ t: 'round', won: true }, { t: 'round', won: false },
			...['tool_shear', 'tool_cull', 'tool_flare'].map((id): CoreEvent => ({ t: 'tool', id, ok: true })),
			...['move', 'rotate', 'hold', 'lock', 'drop', 'clear', 'tetris', 'tspin', 'overdrive', 'fusewarn', 'finesse', 'gameover'].map(
				(name): CoreEvent => ({ t: 'cue', name }),
			),
		];
		for (const event of events) for (const note of notesFor(event)) expect(files, JSON.stringify(event)).toContain(note.name);
	});
	it('climbs with the combo past the last file', () => {
		const rate = (combo: number) => notesFor(clear({ combo }))[0]?.rate ?? 0;
		expect(rate(10)).toBe(0);
		expect(rate(12)).toBeGreaterThan(rate(11));
	});
	it('is silent at zero and whole at a hundred', () => {
		expect([shape(0), shape(100), shape(-4), shape(300)]).toEqual([0, 1, 0, 1]);
	});
});

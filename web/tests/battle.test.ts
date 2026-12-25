import { describe, expect, it, vi } from 'vitest';
import { notesFor } from '../src/audio/sound';
import { shape } from '../src/audio/voices';
import { placeOf, settle } from '../src/app/route';
import { Fight, type FightHost } from '../src/battle/fight';
import { arrange, castOf, stageLayout } from '../src/battle/layout';
import { priceOf } from '../src/battle/Pause';
import { STAGES } from '../src/battle/stagecraft';
import { MOST, pile } from '../src/battle/Procs';
import { clockText, notches, numberSize, procSize, secondsLeft, shoutFor } from '../src/battle/say';
import type { Core } from '../src/core/api';
import { type CoreEvent, type CoreState, INTENTS, type RoomInfo } from '../src/core/types';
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
			for (const [marked, tool, tallied] of [[false, true, false], [true, true, false], [true, false, false], [true, true, true]] as const)
				for (const armed of [true, false])
				it(`${w}x${h} ${cast}${marked ? ' marked' : ''}${tool ? '' : ' bare'}${tallied ? ' tallied' : ''}${armed ? ' armed' : ''}: nothing overlaps, nothing is cut`, () => {
					const foes = cast === 'pack' ? 3 : 1;
					const at = arrange(w, h, safe, cast, foes, tool, marked, tallied, armed);
					const { board, cell } = at;
					const well = {
						x: board.x - cell * WALL, y: board.y, w: board.w + cell * WALL * 2, h: board.h + cell * BASE,
					};
					const parts: Record<string, Rect> = {
						well, hold: at.hold, next: at.next, status: at.status, combo: at.combo, flow: at.flow, pause: at.pause,
					};
					if (tool) parts.tool = at.tool;
					expect(!!at.weapon).toBe(armed);
					if (at.weapon) parts.weapon = at.weapon;
					at.foes.forEach((foe, i) => {
						parts[`life${i}`] = foe.life;
						parts[`intent${i}`] = foe.intent;
						if (foe.name) parts[`name${i}`] = foe.name;
						expect(!!foe.marks).toBe(marked);
						expect(!!foe.tally).toBe(tallied && cast === 'one');
						if (foe.tally) parts.tally = foe.tally;
						if (foe.marks) parts[`marks${i}`] = foe.marks;
					});
					if (at.rival) parts.rival = at.rival;
					if (at.goal) parts.goal = at.goal;
					// Where a piece is born, two rows over the well and four across.
					parts.birth = { x: board.x + cell * 3, y: board.y - cell * 2 + 2, w: cell * 4, h: cell * 2 - 4 };
					const all = Object.entries(parts);
					for (const [name, rect] of all) {
						expect(rect.w, name).toBeGreaterThan(name === 'weapon' ? 14 : 20);
						expect(rect.h, name).toBeGreaterThanOrEqual(name === 'tally' ? 9 : 10);
						expect(rect.x, name).toBeGreaterThanOrEqual(-1);
						expect(rect.y, name).toBeGreaterThanOrEqual(-1);
						expect(rect.x + rect.w, name).toBeLessThanOrEqual(w + 1);
						expect(rect.y + rect.h, name).toBeLessThanOrEqual(h + 1);
					}
					for (let i = 0; i < all.length; i++)
						for (let j = i + 1; j < all.length; j++)
							expect(meet(all[i]![1], all[j]![1]), `${all[i]![0]} on ${all[j]![0]}`).toBe(false);
					for (const button of [at.tool, at.pause]) expect(Math.min(button.w, button.h)).toBeGreaterThanOrEqual(48);
					// What the cards say stays off the board, both queues and the birth.
					for (const name of ['well', 'hold', 'next', 'birth', 'flow', 'pause', ...(armed ? ['weapon'] : [])]) expect(meet(at.procs, parts[name]!), name).toBe(false);
					if (at.wide) expect(meet(at.procs, at.shout)).toBe(false);
					const size = procSize(at.procs.w, at.procs.h, cell, MOST);
					const across = Math.max(1, Math.floor((at.procs.w + 3) / (size * 3.1 + 3)));
					expect(Math.ceil(MOST / across) * (size + 3) - 3).toBeLessThanOrEqual(at.procs.h);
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
		let ms = 0;
		const core: Core = {
			call: vi.fn(() => ({ ok: true, state: base })),
			key: (code, down) => void keys.push([code, down]),
			carry: (code) => void keys.push([code, 'carried']),
			run: (want) => {
				const ran = Math.min(want, 20 - (ms % 20));
				ms += ran;
				return ran;
			},
			frame: () => view,
			events: () => queued.splice(0),
			flush: () => Promise.resolve(),
			look: () => Promise.resolve(),
		};
		const host: FightHost = { core, stage: null, heard: vi.fn(), paused: vi.fn(), done: vi.fn() };
		const seen: CoreEvent[] = [];
		const make = (more: Partial<RoomInfo> = {}) => {
			const fight = new Fight({ ...ROOM, ...more }, host);
			fight.onEvent((event) => seen.push(event));
			return fight;
		};
		return { view, core, host, keys, seen, make, say: (...events: CoreEvent[]) => (queued = events), ran: () => ms };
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
		expect([r.keys, r.ran()]).toEqual([[], 0]);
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
	it('ticks a burn at once, but never past a hit in the air', () => {
		const r = room();
		const fight = r.make();
		const burn = damageEvent(8, 0, { from: 'burn' });
		r.say(burn);
		run(fight, 20);
		expect(r.seen).toEqual([burn]);
		expect(fight.life(0)).toBe(300);
		r.say(damageEvent(120, 2));
		run(fight, 40);
		r.say(burn, { t: 'down', foe: 0, overkill: 0 });
		r.view.set('foeHp', 0);
		run(fight, 40);
		expect(r.seen).toHaveLength(1);
		expect(fight.life(0)).toBe(128);
		run(fight, 500);
		expect(r.seen.map((event) => event.t)).toEqual(['damage', 'damage', 'damage', 'down']);
		expect(fight.life(0)).toBe(0);
	});
	it('tells of cracks and counters with their hit, whichever came first', () => {
		const r = room();
		const fight = r.make();
		r.say({ t: 'shatter', foe: 0, amount: 90 }, damageEvent(90, 2, { from: 'shatter' }), { t: 'countered', foe: 0, rows: 2 });
		run(fight, 40);
		expect(r.seen).toEqual([]);
		run(fight, 500);
		expect(r.seen.map((event) => event.t).sort()).toEqual(['countered', 'damage', 'shatter']);
	});
	it('ends no sooner than the blow still on its way', () => {
		const r = room();
		const fight = r.make();
		r.say(damageEvent(90, 2), damageEvent(4, 0, { from: 'burn' }));
		run(fight, 40);
		r.say({ t: 'end', won: true });
		run(fight, 600);
		const names = r.seen.map((event) => event.t);
		expect(names.filter((name) => name === 'end')).toHaveLength(1);
		expect(names.at(-1)).toBe('end');
	});
	const RUSH: Partial<RoomInfo> = {
		kind: 'rush', foes: [{ ...ROOM.foes[0]!, maxHp: 300 }],
		queue: ['c1s2', 'c1s4'].map((key, i) => ({ ...ROOM.foes[0]!, key, maxHp: 200 + i })),
	};
	it('lets the next of a rush in after the last one has fallen, and hits it with what was left', () => {
		const r = room();
		const stage = { event: vi.fn(() => 0) };
		(r.host as { stage: unknown }).stage = stage;
		const fight = r.make(RUSH);
		r.say(damageEvent(400, 1), { t: 'down', foe: 0, overkill: 100 });
		r.view.set('foeHp', 0);
		run(fight, 20);
		// The sim runs ahead of the page: the next is there, hit, and not yet seen.
		r.view.set('wave', 1);
		r.view.set('foeMaxHp', 200);
		r.view.set('foeHp', 100);
		r.say({ t: 'next', foe: 0, at: 1 }, damageEvent(100, 1, { from: 'carry' }));
		run(fight, 40);
		expect(r.seen).toEqual([]);
		expect([fight.foe(0)!.key, fight.most(0), fight.life(0)]).toEqual(['c1s1', 300, 0]);
		run(fight, 380);
		expect(r.seen.map((event) => event.t)).toEqual(['damage', 'down', 'next']);
		expect([fight.down[0], fight.wave, fight.foe(0)!.key, fight.most(0), fight.life(0)]).toEqual([false, 1, 'c1s2', 200, 200]);
		// Nobody threw it: the stage is told as it is felt.
		expect(stage.event).not.toHaveBeenCalledWith(expect.objectContaining({ from: 'carry' }));
		run(fight, 300);
		expect(stage.event).toHaveBeenLastCalledWith(expect.objectContaining({ from: 'carry' }));
		expect([r.seen.at(-1)!.t, fight.life(0)]).toEqual(['damage', 100]);
	});
	it('shows one that what was left over has killed before it falls', () => {
		const r = room();
		const fight = r.make(RUSH);
		r.view.set('wave', 1);
		r.view.set('foeMaxHp', 200);
		r.view.set('foeHp', 0);
		r.say({ t: 'next', foe: 0, at: 1 }, damageEvent(200, 2, { from: 'carry' }), { t: 'down', foe: 0, overkill: 5 });
		run(fight, 40);
		expect([fight.down[0], fight.life(0)]).toEqual([false, 200]);
		run(fight, 300);
		expect(r.seen.map((event) => event.t)).toEqual(['next', 'damage', 'down']);
		expect([fight.down[0], fight.life(0)]).toEqual([true, 0]);
	});
	it('knows who stands there when it is come to halfway', () => {
		const r = room();
		r.view.set('wave', 2);
		expect(r.make(RUSH).foe(0)!.key).toBe('c1s4');
		expect(r.make({ foes: [] }).foe(0)).toBeUndefined();
	});
	it('counts the layers off a vault, the last with its fall', () => {
		const r = room();
		const fight = r.make({ kind: 'vault', foes: [{ ...ROOM.foes[0]!, key: 'vault', phases: 3, turns: [0.89, 0.58] }] });
		expect(fight.layers).toBe(0);
		r.say({ t: 'phase', foe: 0, phase: 2 });
		run(fight, 40);
		expect(fight.layers).toBe(2);
		r.say({ t: 'down', foe: 0, overkill: 0 });
		run(fight, 40);
		expect(fight.layers).toBe(3);
	});
	it('stays open to double when the break turns its phase as well', () => {
		const r = room();
		const fight = r.make();
		r.say({ t: 'phase', foe: 0, phase: 1 });
		run(fight, 40);
		expect(fight.stunned(0)).toBe(false);
		r.view.set('foeStun', 250);
		r.say({ t: 'broken', foe: 0, frames: 250 }, { t: 'phase', foe: 0, phase: 2 });
		run(fight, 40);
		expect(fight.stunned(0)).toBe(true);
	});
	it('stands still in a pause, with every key let go', () => {
		const r = room();
		const fight = r.make();
		run(fight, 100);
		fight.pause();
		const before = r.ran();
		run(fight, 1000);
		fight.press('left');
		expect(r.ran()).toBe(before);
		expect(r.keys).toEqual([]);
		fight.resume();
		run(fight, 1000);
		expect(r.ran()).toBeGreaterThan(before);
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
	it('hears a key in the breath after a pause, and moves no clock for it', () => {
		const r = room();
		const fight = r.make();
		fight.pause();
		fight.resume();
		fight.tap('left');
		expect(r.keys).toEqual([[0, true], [0, false]]);
		expect(r.ran()).toBe(0);
		run(fight, 480);
		expect(r.ran()).toBeGreaterThan(0);
	});
	it('never makes a hand wait for a blow, only the picture', () => {
		const r = room();
		const fight = r.make();
		(r.host as { stage: unknown }).stage = { event: vi.fn(() => 120) };
		r.say({ t: 'clear', rows: [], cells: [], lines: 4, form: 0, spin: 0, b2b: 0, combo: 0, perfect: true, attack: 10, cascade: false });
		run(fight, 20);
		expect(fight.still).toBe(true);
		const before = r.ran();
		r.say({ t: 'spawn', form: 3 });
		fight.tap('hard');
		expect(r.seen.at(-1)).toEqual({ t: 'spawn', form: 3 });
		expect(r.ran()).toBe(before); // Heard there and then, with no clock moved.
		run(fight, 100);
		expect(r.ran()).toBe(before + 100);
		run(fight, 40);
		expect(fight.still).toBe(false);
	});
	it('gives a key the ms it was pressed at, however late the page hears of it', () => {
		const r = room();
		const fight = r.make();
		const now = vi.spyOn(performance, 'now');
		const at = (when: number, heard: number, then: () => void) => {
			now.mockReturnValue(heard);
			const event = Object.defineProperty(new Event('keydown'), 'timeStamp', { value: when });
			window.addEventListener('keydown', then, { once: true });
			window.dispatchEvent(event);
		};
		const when: number[] = [];
		(r.core as { key: Core['key'] }).key = () => void when.push(r.ran());
		fight.frame(1000);
		at(1003, 1004, () => fight.press('left'));
		at(1041, 1090, () => fight.release('left')); // Behind a slow picture.
		fight.frame(1092);
		expect(when).toEqual([3, 41]);
		expect(r.ran()).toBe(92);
		now.mockRestore();
	});
	it('moves the page by the picture, whatever keys came in between', () => {
		const r = room();
		const fight = r.make();
		const steps: number[] = [];
		fight.onFrame((dt) => steps.push(dt));
		const now = vi.spyOn(performance, 'now');
		fight.frame(1000);
		now.mockReturnValue(1010);
		fight.tap('cw');
		fight.frame(1016);
		fight.frame(1032);
		expect(steps).toEqual([0, 16, 16]);
		now.mockRestore();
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

describe('what a card says it did', () => {
	const proc = (card: string, amount = 1, what: 'burn' | 'crack' = 'burn') => ({ t: 'proc', card, foe: 0, what, amount }) as const;
	it('adds the same card up and keeps the newest few', () => {
		let shown = pile([], proc('spark_rain', 2), 1);
		shown = pile(shown, proc('four_hammer', 3, 'crack'), 2);
		shown = pile(shown, proc('spark_rain', 2), 3);
		expect(shown.map(({ card, amount }) => [card, amount])).toEqual([['four_hammer', 3], ['spark_rain', 4]]);
		for (let i = 0; i < 9; i++) shown = pile(shown, proc(`c${i}`), 4 + i);
		expect(shown.map(({ card }) => card)).toEqual(['c4', 'c5', 'c6', 'c7', 'c8']);
	});
});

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
		expect(settle('dare', state({ run: climb }))).toBe('home');
		expect(settle('dare', state({ run: climb, dare: cases.dare!.boss!.dare }))).toBe('dare');
		expect(settle('battle', state({ run: climb }))).toBe('map');
	});
	it('is in the walls of the climb on every screen of a climb, and nowhere else', () => {
		const run = { ...climb, place: 3 as const };
		for (const screen of ['map', 'draft', 'forge', 'event'] as const) expect(placeOf(screen, state({ run }))).toBe(3);
		for (const screen of ['home', 'quick', 'anvil', 'settings', 'records'] as const) expect(placeOf(screen, state({ run }))).toBe(0);
		expect(placeOf('map', state({ run: null }))).toBe(0);
		// A challenge is fought in its own place, whatever climb is waiting.
		for (const screen of ['dare', 'result'] as const) expect(placeOf(screen, { ...cases.result!.dareWon!, run })).toBe(1);
		expect(placeOf('battle', state({ run, room: { ...ROOM, place: 1 } }))).toBe(1);
		expect(placeOf('result', state({ run, result: cases.result!.vault!.result }))).toBe(3);
		expect(placeOf('result', state({ run, result: cases.result!.sprint!.result }))).toBe(0);
	});
	it('says what walking out costs', () => {
		const run = climb;
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 0, lives: 0 } }))).toBe('free');
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 1, lives: 2 } }))).toBe('life');
		expect(priceOf(state({ room: ROOM, run: { ...run, difficulty: 2, lives: 0 } }))).toBe('run');
		expect(priceOf(state({ room: { ...ROOM, mode: 'sprint' }, run }))).toBe('free');
		expect(priceOf(state({ room: { ...ROOM, dare: true }, run: { ...run, difficulty: 2, lives: 0 } }))).toBe('free');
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
			...(['damage', 'burn', 'crack', 'rows', 'gauge', 'rule'] as const).map((what): CoreEvent => ({ t: 'proc', card: 'spark', foe: 0, what, amount: 1 })),
			damageEvent(4, 0, { from: 'burn' }), { t: 'shatter', foe: 0, amount: 1 }, { t: 'countered', foe: 0, rows: 1 },
			{ t: 'broken', foe: 0, frames: 1 }, { t: 'phase', foe: 0, phase: 1 }, { t: 'down', foe: 0, overkill: 0 },
			{ t: 'cancel', rows: 1 }, { t: 'rise', rows: 1 }, { t: 'swept', rows: 1 }, { t: 'end', won: true }, { t: 'end', won: false },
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

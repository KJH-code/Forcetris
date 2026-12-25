import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleLog, type Entry, fileName, type RoomEntry, type Shelf } from '../src/app/log';
import { defaults } from '../src/app/settings';
import type { Core } from '../src/core/api';
import type { Command, CoreEvent, CoreState, ResultState } from '../src/core/types';
import { base } from '../src/labs/fixtures';
import { ROOM } from '../src/labs/stage/fake';

// A core that says whatever it is told to say next.
function bench(on = true) {
	const own = { ...defaults(), log: on };
	const kept = new Map<number, Entry>();
	const shelf: Shelf = {
		read: async () => [...kept.values()],
		put: (at, entry) => void kept.set(at, structuredClone(entry)),
		clear: () => kept.clear(),
	};
	let state: CoreState = base;
	let told: CoreEvent[] = [];
	const calls: unknown[] = [];
	const core = {
		call: (command: Command) => (calls.push(command), { ok: !('refuse' in command), state }),
		key: (...given: unknown[]) => void calls.push(given),
		carry: (key: number) => void calls.push([key]),
		tick: (frames: number) => frames,
		events: () => told.splice(0),
	} as unknown as Core;
	const log = new BattleLog(() => own, () => '3d', shelf);
	const door = log.listen(core);
	const road = (more: object = {}): CoreState => ({ ...base, phase: 'room', room: { ...ROOM, ...more }, run: null, result: null });
	const over = (won: boolean): CoreState => ({ ...road(), phase: 'result', result: { won } as ResultState });
	return {
		log, door, kept, own, calls, road, over,
		send(command: object, next: CoreState) {
			state = next;
			return door.call(command as Command);
		},
		tell: (...events: CoreEvent[]) => void (told = events),
		story: (): Entry[] => JSON.parse(log.text()).story,
	};
}
const pressed = (at: number, then: () => void) => {
	const event = Object.defineProperty(new Event('keydown'), 'timeStamp', { value: at });
	window.addEventListener('keydown', then, { once: true });
	window.dispatchEvent(event);
};

describe('the battle log', () => {
	let now = 1000;
	beforeEach(() => {
		now = 1000;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
	});
	afterEach(() => vi.restoreAllMocks());

	it('keeps nothing until it is asked to, and lets everything through', () => {
		const { log, door, send, road, calls, kept } = bench(false);
		send({ cmd: 'first_run' }, road());
		door.key(3, true);
		door.carry(1);
		expect([door.tick(1), door.events(), log.any, kept.size]).toEqual([1, [], false, 0]);
		expect(calls).toEqual([{ cmd: 'first_run' }, [3, true], [1]]);
	});
	it('takes a room down as it was played', () => {
		const { log, door, send, road, over, tell, story, own } = bench();
		send({ cmd: 'first_run' }, road());
		tell({ t: 'end', won: false }); // Left lying by the room before.
		door.events();
		door.tick(1);
		door.key(0, true);
		send({ cmd: 'aim', foe: 1 }, road());
		door.tick(1);
		tell({ t: 'cue', name: 'x' }, { t: 'spawn', form: 2 });
		expect(door.events()).toHaveLength(2);
		door.key(0, false);
		door.carry(1);
		own.handling.das = 77; // A later hand is not this room's.
		send({ cmd: 'state' }, over(true));
		door.key(3, true); // Over: nobody's.
		const [room] = story() as RoomEntry[];
		expect(room!.acts).toEqual([[1, 0, 1, -1, -1], [1, { cmd: 'aim', foe: 1 }], [2, 0, 0, -1, -1], [2, 1, 2, -1, -1]]);
		expect(room!.events).toEqual([[2, { t: 'spawn', form: 2 }]]);
		expect([room!.frames, room!.view, room!.handling.das, room!.result]).toEqual([2, '3d', 120, { won: true }]);
		expect(log.any).toBe(true);
	});
	it('says how late a key was, to the core and to the eye', () => {
		const { log, door, send, road, story } = bench();
		send({ cmd: 'first_run' }, road());
		pressed(990, () => door.key(6, true));
		now = 1003;
		log.picture(1000, 3); // Drawn before the core got to it.
		door.tick(1);
		now = 1021;
		log.picture(1016, 4);
		now = 1080;
		log.picture(1076, 2);
		const [room] = story() as RoomEntry[];
		expect(room!.acts[0]).toEqual([0, 6, 1, 10, 31]);
		expect(room!.pictures).toMatchObject({ count: 2, work: 6, worst: 4, gaps: [0, 0, 0, 1, 0, 0, 0, 1, 0], slow: [[1, 60, 2]] });
	});
	it('does not take a pause for a stutter', () => {
		const { log, send, road, story } = bench();
		send({ cmd: 'first_run' }, road());
		log.picture(0, 1);
		send({ cmd: 'pause', on: true }, road());
		log.picture(5000, 1);
		send({ cmd: 'pause', on: false }, road());
		log.picture(9000, 1);
		log.picture(9016, 1);
		expect((story() as RoomEntry[])[0]!.pictures).toMatchObject({ count: 1, slow: [] });
	});
	it('holds a climb together, with what was chosen between its rooms', async () => {
		const { log, door, send, road, over, story, kept } = bench();
		const draft = { offers: ['spark', 'breaker'] } as CoreState['draft'];
		const run = { lives: 2, map: [1, 2, 3] } as unknown as CoreState['run'];
		send({ cmd: 'new_run' }, { ...base, run });
		send({ cmd: 'enter_node', node: 0 }, { ...road(), run });
		door.tick(5);
		send({ cmd: 'state' }, { ...over(true), run, draft });
		send({ cmd: 'leave_room' }, { ...base, run, draft });
		send({ cmd: 'draft_take', at: 1 }, { ...base, run });
		send({ cmd: 'draft_take', at: 9, refuse: 1 }, { ...base, run });
		expect(story().map((one) => (one.t === 'step' ? one.did.cmd : one.t))).toEqual(['new_run', 'room', 'draft_take']);
		expect(story()[2]).toMatchObject({ from: draft, run: { lives: 2 } });
		expect(JSON.stringify(story())).not.toContain('"map"');
		// A quick game on the side is what is handed over next, and costs the
		// climb nothing.
		send({ cmd: 'quick', mode: 'dig' }, road({ mode: 'dig' }));
		send({ cmd: 'retry' }, road({ mode: 'dig' }));
		expect(story()).toHaveLength(1);
		expect([...kept.keys()]).toEqual([0, 1, 2]);
		expect(JSON.parse(log.text(true)).story).toHaveLength(4); // From the settings, both.
		send({ cmd: 'retry' }, { ...road(), run }); // Lost and tried again: a room more.
		expect(story()).toHaveLength(4);
		log.keep();
		// The next visit has all of it, and goes on from there.
		const again = bench();
		for (const [at, entry] of kept) again.kept.set(at, entry);
		await again.log.recall();
		expect(again.story()).toHaveLength(4);
		again.send({ cmd: 'enter_node', node: 1 }, road());
		again.send({ cmd: 'state' }, over(false));
		expect([...again.kept.keys()]).toEqual([0, 1, 2, 3, 4]);
		again.send({ cmd: 'first_run' }, road());
		expect(again.story()).toHaveLength(1);
		again.log.forget();
		expect([again.log.any, again.kept.size]).toEqual([false, 0]);
	});
	it('drops the room under way when it is switched off in the middle', () => {
		const { log, door, send, road, over } = bench();
		send({ cmd: 'quick', mode: 'dig' }, road({ mode: 'dig' }));
		door.tick(1);
		log.forget();
		door.key(3, true);
		send({ cmd: 'state' }, over(true));
		expect(log.any).toBe(false);
	});
	it('writes a room walked out of without a result', () => {
		const { send, road, story, door } = bench();
		send({ cmd: 'first_run' }, road());
		door.tick(9);
		send({ cmd: 'leave_room' }, base);
		expect(story()).toMatchObject([{ frames: 9, result: null }]);
	});
	it('thins the oldest rooms of a very long climb', () => {
		const { send, road, over, story, door } = bench();
		for (let i = 0; i < 63; i++) {
			send({ cmd: 'enter_node', node: i }, road());
			door.key(3, true);
			door.tick(1);
			send({ cmd: 'state' }, over(true));
		}
		const rooms = story() as RoomEntry[];
		expect(rooms.map((room) => room.acts.length)).toEqual([0, 0, 0, ...Array(60).fill(1)]);
		expect(rooms[0]!.result).toEqual({ won: true });
	});
	it('names a file by the day and the hour', () => {
		expect(fileName(new Date(2026, 0, 5, 9, 7))).toBe('forcetris-0105-0907.json');
	});
});

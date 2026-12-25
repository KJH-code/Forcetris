import { stagecraft, STAGES } from '../battle/stagecraft';
import type { Core, KeyCode } from '../core/api';
import type { Command, CoreEvent, CoreState, Handling, Reply, ResultState, RoomInfo, RunState } from '../core/types';
import { device } from './device';
import type { Stage } from '../stage/types';
import { type Settings, useSettings } from './settings';

// The battle log: a whole climb as it was played, for whoever is going to be
// told what was wrong with it. Kept only where it was asked for in the
// settings, never sent anywhere, and handed over as one file. A room in it has
// everything the core was given, so scripts/replay.mjs can play it over again.
//
// It listens at the core's own door, and everything that goes through there
// is in it. It must never be what makes a key late: in a room it only ever
// adds to a list, and writing it down waits for the room to be over.

const VERSION = 2;
const KEPT = 60; // Rooms kept whole. Of the ones before, only how they went.
const SLOW = 40; // ms between two pictures that is worth a line of its own...
const LINES = 300; // ...and how many of those a room may have.
// Up to so many ms between two pictures; the last count is all the others.
export const GAPS = [5, 8, 12, 18, 25, 34, 50, 100] as const;

// Everything in a room is timed in ms of its own clock since it opened, which
// stands still in a pause.
type Press = [
	at: number,
	key: KeyCode,
	how: 0 | 1 | 2, // Up, down, or carried on from the other direction.
	late: number, // ms from the finger to the core; -1 for a key the page pressed itself.
	seen: number, // ms from the finger until a picture with it in was drawn; -1 for none.
];
type Order = [at: number, command: Command];

export interface RoomEntry {
	t: 'room';
	at: string;
	build: string;
	view: string;
	handling: Handling;
	run: Brief | null; // As it stood at the door.
	room: RoomInfo;
	ms: number;
	acts: (Press | Order)[];
	events: [at: number, event: CoreEvent][];
	pictures: {
		count: number;
		gaps: number[]; // By GAPS.
		work: number; // ms the page itself spent on them, all in all...
		worst: number; // ...and on the worst of them.
		slow: [at: number, gap: number, work: number][];
		// The graphics card, where it can be asked: how many pictures found it
		// done with the ones before, one behind, more than that; ms it took, all
		// in all; and what had been given up for it by the end.
		card?: { behind: [number, number, number]; took: number; tier: number };
	};
	result: ResultState | null; // Null for one walked out of, or cut short.
}
// Anything done between two rooms, with what there was to choose from.
interface StepEntry {
	t: 'step';
	at: string;
	did: Command;
	from: unknown;
	run: Brief | null;
}
export type Entry = RoomEntry | StepEntry;
type Brief = Omit<RunState, 'map'>;

const OPENS: Command['cmd'][] = ['first_run', 'enter_node', 'quick', 'retry', 'dare_go', 'rebuild'];
const ORDERS: Command['cmd'][] = ['pause', 'use_tool', 'aim', 'handling'];
const SILENT: Command['cmd'][] = [...ORDERS, 'state', 'records', 'autopilot', 'name_score', 'dare', 'dare_drop', 'leave_room'];

const brief = (run: RunState | null): Brief | null => {
	if (!run) return null;
	const { map: _, ...rest } = run;
	return rest;
};
const tenth = (ms: number) => Math.round(ms * 10) / 10;
const stamp = () => new Date().toISOString();

export class BattleLog {
	// A quick game or a challenge in the middle of a climb is no part of it.
	private climb: Entry[] = [];
	private aside: Entry[] = [];
	private latest = this.climb;
	private open: RoomEntry | null = null;
	private before: CoreState | null = null;
	private unseen: { press: Press; from: number }[] = [];
	private drawn = -1;
	private paused = false;

	constructor(
		private readonly own: () => Settings,
		private readonly view: () => string,
		private readonly shelf: Shelf,
	) {}

	// What was kept of a climb still being climbed.
	async recall(): Promise<void> {
		if (!this.own().log) return;
		const kept = await this.shelf.read();
		if (!this.climb.length) this.climb.push(...kept);
	}

	listen(core: Core): Core {
		return {
			...core,
			call: (command) => {
				const reply = core.call(command);
				this.did(command, reply);
				return reply;
			},
			key: (key, down) => {
				this.press(key, down ? 1 : 0);
				core.key(key, down);
			},
			carry: (key) => {
				this.press(key, 2);
				core.carry(key);
			},
			run: (ms) => {
				const ran = core.run(ms);
				if (this.open) this.open.ms += ran;
				return ran;
			},
			events: () => {
				const told = core.events();
				const room = this.open;
				// Before the clock has moved it is only what the last room left lying.
				if (room?.ms) for (const event of told) if (event.t !== 'cue') room.events.push([room.ms, event]);
				return told;
			},
		};
	}

	// A picture of the room was drawn, at `now` by the page's clock, and took
	// the page `work` ms.
	picture(now: number, work: number, strain?: Stage['strain']): void {
		const room = this.open;
		if (!room || this.paused) return;
		const { pictures } = room;
		const gap = this.drawn < 0 ? 0 : now - this.drawn;
		this.drawn = now;
		if (gap > 0) {
			pictures.count++;
			const at = GAPS.findIndex((most) => gap <= most);
			pictures.gaps[at < 0 ? GAPS.length : at]!++;
			pictures.work = tenth(pictures.work + work);
			pictures.worst = Math.max(pictures.worst, tenth(work));
			if (strain) {
				const card = (pictures.card ??= { behind: [0, 0, 0], took: 0, tier: 0 });
				card.behind[Math.min(2, strain.owed) as 0 | 1 | 2]++;
				card.took = tenth(card.took + strain.took);
				card.tier = strain.tier;
			}
			if (gap > SLOW && pictures.slow.length < LINES) pictures.slow.push([room.ms, tenth(gap), tenth(work)]);
		}
		if (!this.unseen.length) return;
		const done = performance.now();
		for (const { press, from } of this.unseen.splice(0)) press[4] = tenth(done - from);
	}

	get any(): boolean {
		return [...this.climb, ...this.aside].some(({ t }) => t === 'room');
	}

	// What was played last, or everything there is: the climb and whatever was
	// played on the side since. One line for every room and every step, so that
	// it can be read by eye and searched by line as well.
	text(all = false): string {
		const story = all ? [...this.climb, ...this.aside] : this.latest;
		const { set: _, ...settings } = this.own() as Settings & { set?: unknown };
		const head = { what: 'forcetris battle log', version: VERSION, saved: stamp(), device: device(), settings, gaps: GAPS };
		return `{"head":${JSON.stringify(head)},\n"story":[\n${story.map((entry) => JSON.stringify(entry)).join(',\n')}\n]}\n`;
	}

	// As far as it has got, before the page may be gone.
	keep(): void {
		if (this.open) this.write(this.open);
	}

	// The climb it was about is gone, or nobody wants it kept any more. A room
	// under way goes too: half of one is no use to anybody.
	forget(): void {
		this.open = null;
		this.climb.length = this.aside.length = 0;
		this.shelf.clear();
	}

	private did(command: Command, { ok, state }: Reply): void {
		const { before } = this;
		this.before = state;
		const { cmd } = command;
		const opened = ok && state.phase === 'room' && !!state.room && OPENS.includes(cmd);
		if (this.open && (opened || state.phase !== 'room')) this.close(state.phase === 'result' ? state.result : null);
		if (!this.own().log || !ok) return;
		if (cmd === 'new_run' || cmd === 'first_run' || cmd === 'wipe_save') this.forget();
		if (this.open && ORDERS.includes(cmd)) {
			this.open.acts.push([this.open.ms, command]);
			if (command.cmd === 'pause') {
				this.paused = command.on;
				this.drawn = -1;
			}
		} else if (opened) this.enter(state);
		else if (state.run && !SILENT.includes(cmd)) {
			this.add(this.climb, { t: 'step', at: stamp(), did: command, from: before?.draft ?? before?.visit ?? null, run: brief(state.run) });
		}
	}

	private enter(state: CoreState): void {
		const room = state.room!;
		const road = room.mode === 'road' && !room.dare;
		if (!road) this.aside.length = 0;
		this.latest = road ? this.climb : this.aside;
		this.open = {
			t: 'room', at: stamp(), build: __BUILD__, view: this.view(), handling: { ...this.own().handling },
			run: road ? brief(state.run) : null, room, ms: 0, acts: [], events: [],
			pictures: { count: 0, gaps: Array(GAPS.length + 1).fill(0), work: 0, worst: 0, slow: [] },
			result: null,
		};
		this.unseen = [];
		this.drawn = -1;
		this.paused = false;
		this.add(this.latest, this.open);
		const old = this.latest.filter((entry) => entry.t === 'room').at(-KEPT - 1);
		if (old?.acts.length) {
			old.acts = [];
			old.events = [];
			this.write(old);
		}
	}

	private close(result: ResultState | null): void {
		this.open!.result = result;
		this.write(this.open!);
		this.open = null;
		this.unseen = [];
	}

	private press(key: KeyCode, how: Press[2]): void {
		if (!this.open) return;
		// Whatever the page is in the middle of hearing. Both on the same clock.
		const from = (globalThis.event as Event | undefined)?.timeStamp || 0;
		const press: Press = [this.open.ms, key, how, from ? tenth(performance.now() - from) : -1, -1];
		this.open.acts.push(press);
		if (from && how === 1) this.unseen.push({ press, from });
	}

	private add(tape: Entry[], entry: Entry): void {
		tape.push(entry);
		if (entry.t === 'step') this.write(entry);
	}
	// Only the climb is worth keeping through a reload.
	private write(entry: Entry): void {
		const at = this.climb.indexOf(entry);
		if (at >= 0) this.shelf.put(at, entry);
	}
}

// --- Between visits. ----------------------------------------------------------

export interface Shelf {
	read(): Promise<Entry[]>;
	put(at: number, entry: Entry): void;
	clear(): void;
}

// A database of its own, well away from the saves: whatever goes wrong here
// costs a log and nothing else.
export function shelf(): Shelf {
	const NAME = 'forcetris.log';
	let opening: Promise<IDBDatabase> | null = null;
	const open = () =>
		(opening ??= new Promise((resolve, reject) => {
			const asked = indexedDB.open(NAME, 1);
			asked.onupgradeneeded = () => asked.result.createObjectStore(NAME);
			asked.onerror = () => reject(asked.error);
			asked.onsuccess = () => {
				asked.result.onclose = asked.result.onversionchange = () => {
					asked.result.close();
					opening = null;
				};
				resolve(asked.result);
			};
		}));
	const deal = async <T>(ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
		try {
			const work = (await open()).transaction(NAME, 'readwrite');
			const asked = ask(work.objectStore(NAME));
			work.commit?.(); // At once: the page may be on its way out.
			return await new Promise((resolve, reject) => {
				asked.onsuccess = () => resolve(asked.result);
				asked.onerror = () => reject(asked.error);
			});
		} catch (error) {
			opening = null;
			console.info('forcetris: log', error);
			return null;
		}
	};
	return {
		put: (at, entry) => void deal((store) => store.put(entry, at)),
		clear: () => void deal((store) => store.clear()),
		read: async () => (await deal((store) => store.getAll())) ?? [],
	};
}

const viewName = () => Object.entries(STAGES).find(([, craft]) => craft === stagecraft())?.[0] ?? '';
export const battleLog = new BattleLog(useSettings.getState, viewName, shelf());

// --- Out of the page. ----------------------------------------------------------

export function saveFile(name: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// forcetris-1225-2130.json, by the player's own clock.
export function fileName(now = new Date()): string {
	const two = (n: number) => String(n).padStart(2, '0');
	return `forcetris-${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;
}

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEAD, LOOPS } from '../src/audio/band';
import { notesFor, Sound, tickFor } from '../src/audio/sound';
import type { Fight } from '../src/battle/fight';
import type { CoreEvent, CoreState, Place, RoomInfo } from '../src/core/types';
import { FakeView, ROOM } from '../src/labs/stage/fake';
import type { ScreenName } from '../src/screens/types';

// Just enough of a browser's ears to see what was asked of them.
let now = 0;
let asked: string[] = [];
let broken: string[] = [];
let slow: Promise<void> | null = null;
let sources: Source[] = [];
let stream: { paused: boolean; src: string };

class Param {
	value = 0;
	setTargetAtTime = (value: number) => void (this.value = value);
	cancelScheduledValues = () => {};
}
class Node {
	gain = new Param();
	frequency = new Param();
	threshold = new Param();
	ratio = new Param();
	playbackRate = new Param();
	to: Node | null = null;
	connect(to: Node) {
		return (this.to = to);
	}
	disconnect() {}
}
class Source extends Node {
	buffer: { name: string } | null = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	begun: [number, number] = [0, 0];
	stopped = -1;
	start = (at: number, offset = 0) => void (this.begun = [at, offset]);
	stop = (at: number) => void (this.stopped = at);
}
class Context extends Node {
	state = 'running';
	destination = new Node();
	get currentTime() {
		return now;
	}
	createGain = () => new Node();
	createBiquadFilter = () => new Node();
	createDynamicsCompressor = () => new Node();
	createMediaElementSource = () => new Node();
	createBufferSource() {
		const source = new Source();
		sources.push(source);
		return source;
	}
	decodeAudioData = async (data: unknown) => data;
	resume = async () => void (this.state = 'running');
	suspend = async () => void (this.state = 'suspended');
}
class Player {
	paused = true;
	src = '';
	constructor() {
		stream = this;
	}
	play = async () => void (this.paused = false);
	pause = () => void (this.paused = true);
}

const settled = async () => {
	for (let i = 0; i < 400; i++) await Promise.resolve();
};
const songs = () => sources.filter((one) => one.loop && one.stopped < 0);
const playing = () => songs().map((one) => one.buffer!.name);
const fetched = () => asked.filter((name) => name.startsWith('song'));
const struck = () => sources.filter((one) => !one.loop).map((one) => one.buffer!.name);

const roomOf = (more: Partial<RoomInfo>): RoomInfo => ({ ...ROOM, ...more });
const state = (place: Place | null, room: RoomInfo | null = null) =>
	({ room, run: place === null ? null : { place } }) as unknown as CoreState;

function ears(music = 60) {
	// Kept off the real window, where the sounds of earlier tests would hear it too.
	const heard = new Map<string, () => void>();
	const listen = vi.spyOn(globalThis, 'addEventListener').mockImplementation((kind: string, hear: unknown) => void heard.set(kind, hear as () => void));
	const sound = new Sound();
	listen.mockRestore();
	sound.volumes({ sound: 80, music });
	heard.get('pointerup')!();
	return sound;
}
function fightIn(room: RoomInfo) {
	const view = new FakeView();
	const watchers = new Set<(dt: number) => void>();
	const fight = {
		room, view, over: false,
		onFrame: (watch: (dt: number) => void) => (watchers.add(watch), () => void watchers.delete(watch)),
	};
	return { fight: fight as unknown as Fight & { over: boolean }, view, watchers, frame: () => [...watchers].forEach((watch) => watch(16)) };
}
const spawn: CoreEvent = { t: 'spawn', form: 0 };

beforeEach(() => {
	now = 0;
	[asked, broken, sources, slow] = [[], [], [], null];
	vi.stubGlobal('AudioContext', Context);
	vi.stubGlobal('OfflineAudioContext', Context);
	vi.stubGlobal('Audio', Player);
	vi.stubGlobal('fetch', async (url: string) => {
		const name = url.split('/').at(-1)!.split('.')[0]!;
		asked.push(name);
		if (name.startsWith('song')) await slow;
		return { ok: !broken.includes(name), arrayBuffer: async () => ({ name }) };
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('whose song is on', () => {
	it('streams the long one at home and fetches no other', async () => {
		const sound = ears();
		sound.scene('home', state(1));
		await settled();
		expect([stream.paused, fetched(), playing()]).toEqual([false, [], []]);
	});
	it('plays the chapter on every page of its climb', async () => {
		for (const place of [1, 2, 3] as const) {
			sources = [];
			const sound = ears();
			for (const screen of ['map', 'draft', 'forge', 'event', 'settings', 'result'] as ScreenName[]) {
				sound.scene(screen, state(place));
				await settled();
				expect(playing(), screen).toEqual([`song${place}`]);
			}
			sound.scene('home', state(place));
			expect(playing()).toEqual([]);
			expect(stream.paused).toBe(false);
		}
	});
	it('takes the room at its word, page or no page', async () => {
		const sound = ears();
		sound.play(spawn, fightIn(roomOf({ place: 3 })).fight);
		await settled();
		expect(playing()).toEqual(['song3']);
		sound.play(spawn, fightIn(roomOf({ place: 0, mode: 'sprint' })).fight);
		await settled();
		expect(playing()).toEqual([]);
	});
	it('goes on with the last one until the next is here, and drops one nobody waits for', async () => {
		let come = () => {};
		slow = new Promise((resolve) => (come = resolve));
		const sound = ears();
		sound.scene('map', state(1));
		await settled();
		expect([stream.paused, playing()]).toEqual([false, []]);
		sound.scene('home', state(1));
		come();
		await settled();
		expect([stream.paused, playing()]).toEqual([false, []]);
	});
	it('rests the stream only after it has faded', async () => {
		vi.useFakeTimers();
		const sound = ears();
		sound.scene('map', state(2));
		await settled();
		expect([stream.paused, playing()]).toEqual([false, ['song2']]);
		vi.advanceTimersByTime(3000);
		expect(stream.paused).toBe(true);
		// Home and out again inside one fade: the old timer must not stop it.
		sound.scene('home', state(2));
		sound.scene('map', state(2));
		await settled();
		sound.scene('home', state(2));
		vi.advanceTimersByTime(3000);
		expect(stream.paused).toBe(false);
	});
	it('keeps the stream when a song does not come, and asks again later', async () => {
		broken = ['song1'];
		const sound = ears();
		sound.scene('map', state(1));
		await settled();
		expect([stream.paused, playing()]).toEqual([false, []]);
		broken = [];
		sound.scene('forge', state(1));
		await settled();
		expect(playing()).toEqual(['song1']);
	});
});

describe('the boss layer', () => {
	const boss = roomOf({ place: 2, role: 'boss', kind: 'boss' });
	it('comes in for a boss and a miniboss, where the song already is', async () => {
		for (const role of ['boss', 'miniboss'] as const) {
			sources = [];
			now = 10;
			const sound = ears();
			sound.scene('map', state(2));
			await settled();
			// More than once round the ring later.
			now = 10 + 130.5;
			sound.scene('battle', state(2, { ...boss, role }));
			await settled();
			expect(playing()).toEqual(['song2', 'song2_boss']);
			const [base, over] = songs();
			const phase = (at: number, one: Source) => (at - one.begun[0] + one.begun[1] - LEAD) % LOOPS[2];
			expect(phase(200, over!)).toBeCloseTo(phase(200, base!), 6);
			expect([over!.loopStart, over!.loopEnd]).toEqual([base!.loopStart, base!.loopEnd]);
			expect(over!.begun[1]).toBeLessThan(over!.loopEnd);
			sound.scene('result', state(2));
			expect(playing()).toEqual(['song2']);
		}
	});
	it('is not fetched for an ordinary room', async () => {
		const sound = ears();
		sound.scene('battle', state(2, roomOf({ place: 2 })));
		await settled();
		expect(fetched()).toEqual(['song2']);
	});
	it('steps forward with every phase, never past whole, and back for another go', async () => {
		const sound = ears();
		const one = fightIn(boss);
		sound.play(spawn, one.fight);
		await settled();
		const level = () => songs()[1]!.to!.gain.value;
		const seen = [level()];
		for (const phase of [1, 2, 3, 9]) {
			sound.play({ t: 'phase', foe: 0, phase }, one.fight);
			seen.push(level());
		}
		expect(seen[0]).toBeGreaterThan(0);
		expect(seen[1]).toBeGreaterThan(seen[0]!);
		expect(seen[2]).toBeGreaterThan(seen[1]!);
		expect(Math.max(...seen)).toBe(1);
		sound.play({ t: 'end', won: false }, one.fight);
		sound.scene('battle', state(2, boss));
		expect(level()).toBe(seen[0]);
	});
	it('stays where it was through the settings', async () => {
		const sound = ears();
		const one = fightIn(boss);
		sound.play({ t: 'phase', foe: 0, phase: 1 }, one.fight);
		await settled();
		const before = songs()[1]!.to!.gain.value;
		sound.scene('settings', state(2, boss));
		sound.scene('battle', state(2, boss));
		expect(playing()).toEqual(['song2', 'song2_boss']);
		expect(songs()[1]!.to!.gain.value).toBe(before);
	});
});

describe('a song that will not come', () => {
	it('is not sent for again with every key', async () => {
		broken = ['song1'];
		const sound = ears();
		sound.scene('map', state(1));
		await settled();
		for (let i = 0; i < 20; i++) {
			dispatchEvent(new Event('keydown'));
			await settled();
		}
		expect(fetched()).toEqual(['song1']);
		// The line may be back by the next screen.
		sound.scene('forge', state(1));
		await settled();
		expect(fetched()).toEqual(['song1', 'song1']);
	});
});

describe('no music', () => {
	it('fetches nothing and plays nothing at zero', async () => {
		const sound = ears(0);
		sound.scene('map', state(1));
		sound.scene('battle', state(1, roomOf({ place: 1, role: 'boss' })));
		await settled();
		expect([stream.paused, fetched(), playing()]).toEqual([true, [], []]);
		sound.volumes({ sound: 80, music: 40 });
		await settled();
		expect(playing()).toEqual(['song1', 'song1_boss']);
		sound.volumes({ sound: 80, music: 0 });
		expect([stream.paused, playing()]).toEqual([true, []]);
	});
	it('stops the stream with the tab', () => {
		const sound = ears();
		expect(stream.paused).toBe(false);
		sound.asleep(true);
		sound.volumes({ sound: 80, music: 50 });
		expect(stream.paused).toBe(true);
		sound.asleep(false);
		expect(stream.paused).toBe(false);
	});
});

describe('new things to hear', () => {
	const files = Object.keys(import.meta.glob('../src/audio/files/*.m4a')).map((path) => path.split('/').at(-1)!.slice(0, -4));
	it('has a file for each', () => {
		const vault = [notesFor({ t: 'phase', foe: 0, phase: 1 }, 'vault'), notesFor({ t: 'down', foe: 0, overkill: 0 }, 'vault')];
		const events: CoreEvent[] = [
			{ t: 'next', foe: 0, at: 1 }, { t: 'boom', rows: 6 },
			...(['lightning', 'crucible', 'heart'] as const).map((id): CoreEvent => ({ t: 'device', id, foe: 0 })),
		];
		const all = [...events.map((event) => notesFor(event)), ...vault, tickFor(9), tickFor(2)];
		for (const notes of all) {
			expect(notes.length).toBeGreaterThan(0);
			for (const { name } of notes) expect(files).toContain(name);
		}
		expect(vault[0]).not.toEqual(notesFor({ t: 'phase', foe: 0, phase: 1 }, 'boss'));
	});
	it('ticks once a second through the last ten of a bomb', async () => {
		const sound = ears();
		await settled();
		const one = fightIn(roomOf({ kind: 'bomb' }));
		one.view.set('timer', 12 * 50);
		sound.play(spawn, one.fight);
		const heard: number[] = [];
		for (let left = 12 * 50; left >= 0; left--) {
			now += 0.02;
			one.view.set('timer', left);
			const before = struck().length;
			one.frame();
			if (struck().length > before) heard.push(left);
		}
		expect(heard).toEqual([500, 450, 400, 350, 300, 250, 200, 150, 100, 50]);
		expect(struck().filter((name) => name === 'tick')).toHaveLength(13);
		// Won with the clock still running, or gone from the page: not a sound.
		one.view.set('timer', 250);
		one.fight.over = true;
		one.frame();
		expect(struck().filter((name) => name === 'tick')).toHaveLength(13);
		sound.scene('map', state(1));
		expect(one.watchers.size).toBe(0);
	});
	it('leaves a vault its quiet', () => {
		const sound = ears();
		const one = fightIn(roomOf({ kind: 'vault' }));
		sound.play(spawn, one.fight);
		expect(one.watchers.size).toBe(0);
		expect([tickFor(0), tickFor(11), tickFor(-1)]).toEqual([[], [], []]);
	});
});

it('loops inside what the files hold', () => {
	const long = (name: string) => {
		const file = readFileSync(`src/audio/files/${name}.m4a`);
		const at = file.indexOf('mvhd') + 4; // Version and flags, two dates, then ticks a second and ticks.
		return file.readUInt32BE(at + 16) / file.readUInt32BE(at + 12);
	};
	for (const place of [1, 2, 3] as const) {
		for (const name of [`song${place}`, `song${place}_boss`]) {
			expect(Math.abs(long(name) - (LOOPS[place] + 2 * LEAD)), name).toBeLessThan(0.05);
			expect(readFileSync(`src/audio/files/${name}.m4a`).length).toBeLessThan(900_000);
		}
	}
});

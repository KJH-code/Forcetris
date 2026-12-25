import type { Settings } from '../app/settings';
import type { Fight } from '../battle/fight';
import type { CoreEvent, CoreState, DeviceId, IntentId, NodeKind, Place, RoomInfo, WeaponId } from '../core/types';
import type { ScreenName } from '../screens/types';
import { strandGap, strands } from '../stage/arsenal';
import { shape, Voices } from './voices';

// What is struck, how loud, how high, and how late.
export interface Note {
	name: string;
	gain?: number;
	rate?: number;
	after?: number; // Seconds.
}
export type Mood = 'menu' | 'battle';

// The sim's own cues, where they need a different weight from the file's.
const CUES: Record<string, Note[] | null> = {
	move: [{ name: 'move', gain: 0.35 }],
	rotate: [{ name: 'rotate', gain: 0.4 }],
	hold: [{ name: 'hold', gain: 0.5 }],
	lock: [{ name: 'lock', gain: 0.55 }],
	drop: [{ name: 'drop', gain: 0.65 }],
	clear: [{ name: 'clear', gain: 0.7 }],
	finesse: null, // A scold on every other piece is no way to meet a beginner.
	gameover: null, // It rings for a win as well; `end` knows which it was.
};

const ACTS: Record<IntentId, Note[]> = {
	strike: [{ name: 'skillcast', gain: 0.6, rate: 0.85 }],
	barrage: [{ name: 'skillcast', gain: 0.5, rate: 1.2 }],
	seal: [{ name: 'skillseal', gain: 0.7 }],
	dark: [{ name: 'skilldark', gain: 0.7 }],
	fog: [{ name: 'skilldark', gain: 0.5, rate: 1.35 }],
	heavy: [{ name: 'skillheavy', gain: 0.8 }],
	chill: [{ name: 'freeze', gain: 0.8, rate: 0.8 }],
	steal: [{ name: 'burn', gain: 0.8, rate: 0.7 }],
	bar: [{ name: 'skillseal', gain: 0.6, rate: 1.4 }],
	guard: [{ name: 'tool_shear', gain: 0.5, rate: 0.6 }],
	mend: [{ name: 'tool_flare', gain: 0.5, rate: 0.8 }],
	smash: [
		{ name: 'forced', gain: 1, rate: 0.6 },
		{ name: 'hit', gain: 1, rate: 0.45 },
	],
	counter: [{ name: 'tool_shear', gain: 0.6, rate: 0.8 }],
	rage: [{ name: 'skillwarn', gain: 0.9, rate: 0.7 }],
};

type Proc = Extract<CoreEvent, { t: 'proc' }>;
// Small and high, over the blow they come with.
const PROCS: Record<Proc['what'], Note[]> = {
	damage: [{ name: 'crit', gain: 0.35, rate: 1.7 }],
	burn: [{ name: 'burn', gain: 0.4, rate: 1.35 }],
	crack: [{ name: 'freeze', gain: 0.4, rate: 1.6 }],
	rows: [{ name: 'tool_cull', gain: 0.35, rate: 1.4 }],
	gauge: [{ name: 'tool_flare', gain: 0.35, rate: 1.4 }],
	rule: [{ name: 'flash', gain: 0.35, rate: 1.4 }],
};

const DEVICES: Record<DeviceId, Note[]> = {
	lightning: [{ name: 'bolt', gain: 0.8 }],
	crucible: [{ name: 'pour', gain: 0.8 }],
	heart: [{ name: 'heart', gain: 0.9 }],
};

// What a hit was thrown with, and the clear that threw it.
export interface Swing {
	weapon: WeaponId | '';
	spin: number;
	combo: number;
}
const BLUNT: Swing = { weapon: '', spin: 0, combo: 0 };

// The sound of a weapon getting there, by how heavy it is. The low knock of a
// hit goes on under it: that is the foe, whatever strikes it.
function blowOf({ weapon, spin, combo }: Swing, tier: number): Note[] {
	const gain = [0.5, 0.68, 0.85, 1][tier]!;
	const under = { name: 'hit', gain: gain * 0.5, rate: [1.2, 0.95, 0.75, 0.6][tier]! };
	switch (weapon) {
		case 'awl':
			// Turning, it is a bigger piece of iron.
			return [{ name: 'awl', gain: gain * (spin ? 1 : 0.8), rate: [1.25, 1.12, 1, 0.9][tier]! * (spin ? 0.88 : 1.1) }, under];
		case 'chain': {
			// Every strand is heard, and a longer run is higher. Never a note of
			// the scale: those are the combo's own, and were rung at the clear.
			const high = 2 ** ((Math.min(combo, 10) * 0.6) / 12);
			const notes: Note[] = [];
			for (let i = 0; i < strands(combo); i++) {
				notes.push({ name: 'chain', gain: gain * (i ? 0.5 : 0.9), rate: [1.12, 1, 0.92, 0.85][tier]! * high * (1 + 0.05 * i), after: i * strandGap(combo) });
			}
			return [...notes, under];
		}
		case 'torch':
			return [{ name: 'torch', gain, rate: [1.3, 1.1, 0.95, 0.8][tier]! }, { ...under, gain: gain * 0.3 }];
		default:
			return [{ name: 'hit', gain: [0.45, 0.7, 0.9, 1][tier], rate: [1.35, 1.05, 0.8, 0.62][tier] }];
	}
}

// `kind`: the room it happened in. A vault breaks like a vault.
export function notesFor(event: CoreEvent, kind?: NodeKind, swing = BLUNT): Note[] {
	switch (event.t) {
		case 'cue': {
			const known = CUES[event.name];
			return known === undefined ? [{ name: event.name, gain: 0.7 }] : (known ?? []);
		}
		case 'clear':
			// Past ten links the files run out and the pitch goes on climbing.
			return event.combo > 10 ? [{ name: 'combo10', gain: 0.7, rate: 2 ** (Math.min(event.combo - 10, 12) / 12) }] : [];
		case 'damage': {
			// Once a second for as long as it burns: a tick, not a blow.
			if (event.from === 'burn') return [{ name: 'burn', gain: 0.16, rate: 1.7 }];
			if (event.guarded > 0 && event.amount <= 0)
				return [{ name: 'tool_shear', gain: 0.6, rate: 1.5 }];
			const heavy = event.tier;
			const notes = blowOf(event.from === 'clear' ? swing : BLUNT, heavy);
			if (heavy >= 2) notes.push({ name: 'crit', gain: heavy === 3 ? 0.9 : 0.55, rate: heavy === 3 ? 0.75 : 1 });
			if (event.weak) notes.push({ name: 'flash', gain: 0.6, rate: 0.8 });
			return notes;
		}
		case 'windup':
			return event.intent === 'smash'
				? [{ name: 'skillwarn', gain: 0.8 }]
				: [
						{ name: 'fusewarn', gain: 0.5, rate: 0.7 },
						{ name: 'fusewarn', gain: 0.5, rate: 0.9, after: 0.12 },
					];
		case 'act':
			return ACTS[event.intent];
		case 'broken':
			return [
				{ name: 'crit', gain: 1, rate: 0.7 },
				{ name: 'cascade', gain: 0.9, rate: 0.8 },
				{ name: 'tool_shear', gain: 0.8, rate: 0.7, after: 0.04 },
			];
		case 'proc':
			return PROCS[event.what];
		case 'shatter':
			return [
				{ name: 'cascade', gain: 0.8, rate: 1.25 },
				{ name: 'crit', gain: 0.7, rate: 1.3, after: 0.03 },
			];
		case 'countered':
			return [
				{ name: 'tool_shear', gain: 0.8, rate: 0.55 },
				{ name: 'skillwarn', gain: 0.5, rate: 1.4, after: 0.05 },
			];
		case 'phase':
			// Every layer in is a little higher than the last.
			if (kind === 'vault') return [{ name: 'vault', gain: 0.9, rate: 0.9 + 0.12 * Math.min(event.phase, 3) }];
			return [
				{ name: 'skillheavy', gain: 0.9, rate: 1.25 },
				{ name: 'forced', gain: 0.8, rate: 0.7, after: 0.08 },
			];
		case 'down':
			if (kind === 'vault')
				return [
					{ name: 'vault', gain: 1, rate: 0.8 },
					{ name: 'tetris', gain: 0.7, after: 0.1 },
				];
			return [
				{ name: 'forced', gain: 0.9, rate: 0.75 },
				{ name: 'tetris', gain: 0.7, rate: 0.8, after: 0.06 },
			];
		case 'next':
			// Through the air, and then the floor.
			return [
				{ name: 'skillcast', gain: 0.4, rate: 1.6 },
				{ name: 'drop', gain: 0.9, rate: 0.6, after: 0.14 },
				{ name: 'hit', gain: 0.5, rate: 0.7, after: 0.15 },
			];
		case 'boom':
			return [
				{ name: 'boom', gain: 1 },
				{ name: 'forced', gain: 0.8, rate: 0.55, after: 0.03 },
			];
		case 'device':
			return DEVICES[event.id];
		case 'cancel':
			return [{ name: 'tool_cull', gain: 0.35, rate: 1.4 }];
		case 'swept':
			return [{ name: 'tool_shear', gain: 0.45, rate: 1.1 }];
		case 'rise':
			return [{ name: 'drop', gain: 0.8, rate: 0.55 }];
		case 'tool':
			return event.ok ? [{ name: event.id, gain: 0.9 }] : [{ name: 'lock', gain: 0.6, rate: 0.6 }];
		case 'round':
			return [{ name: event.won ? 'tetris' : 'overdrive_end', gain: 0.8 }];
		case 'end':
			return [event.won ? { name: 'perfect', gain: 0.8 } : { name: 'gameover', gain: 0.8 }];
		default:
			return [];
	}
}

// A bomb's last ten seconds, one at a time: tick, tock, and the last three
// in a hurry.
export function tickFor(left: number): Note[] {
	if (left < 1 || left > 10) return [];
	if (left > 3) return [{ name: 'tick', gain: 0.5, rate: left % 2 ? 0.84 : 1 }];
	return [
		{ name: 'tick', gain: 0.8, rate: 1.25 },
		{ name: 'tick', gain: 0.65, rate: 1.1, after: 0.5 },
	];
}

const SECOND = 50; // Frames.
const OPEN = 18000; // Hz: the music with nothing in front of it.
const BESIDE = 9000; // With a fight in front of it. The songs leave the blows their room as they are.
const BEHIND = 900; // Through the wall: the chapter goes on while somebody reads the map.
const CLIMB: ScreenName[] = ['map', 'draft', 'forge', 'event'];
const LEVEL = { menu: 0.4, battle: 0.62 } as const;
// A boss brings more of the band with every phase it is pushed into.
const bossLevel = (phase: number) => Math.min(1, 0.7 + 0.15 * phase);
// A game against the clock is played with all of it from the start.
const QUICK = 0.9;

// Ears for the whole game. Silent until a finger or a key has asked for it,
// which is the only time a browser will listen.
export class Sound {
	private voices: Voices | null = null;
	private level = { sound: 80, music: 60 };
	private at: Mood = 'menu';
	private burning = false;
	private place: Place = 0;
	private boss = false;
	private quick = false;
	private phase = 0;
	private fight: Fight | null = null;
	private unwatch = () => {};
	private left = 0; // Seconds on a bomb, as last heard.
	private clear = { spin: 0, combo: 0 }; // The last one: what is in the air was thrown by it.

	constructor() {
		for (const kind of ['pointerup', 'keydown', 'touchend'] as const) {
			globalThis.addEventListener?.(kind, this.wake, { capture: true, passive: true });
		}
		globalThis.addEventListener?.('click', this.click, true);
	}

	private wake = () => {
		this.voices ??= Voices.open();
		if (!this.voices) return;
		this.voices.resume();
		this.mix();
	};

	private click = (event: Event) => {
		const button = (event.target as Element | null)?.closest?.('button');
		if (button && !button.disabled) this.strike([{ name: 'lock', gain: 0.5, rate: button.dataset.main ? 0.8 : 1.15 }]);
	};

	volumes({ sound, music }: Pick<Settings, 'sound' | 'music'>): void {
		this.level = { sound, music };
		this.mix();
	}

	mood(mood: Mood): void {
		this.at = mood;
		if (mood === 'menu') this.burning = false;
		this.mix();
	}

	// Which page is up, and so whose song: the room's, or on the way between
	// rooms the climb's. Settings and a result stay with what was on.
	scene(screen: ScreenName, { room, run }: Pick<CoreState, 'room' | 'run'>): void {
		if (screen === 'battle') {
			if (room) this.stand(room);
		} else if (screen !== 'settings') {
			this.forget();
			this.boss = this.quick = false;
			if (screen !== 'result') this.place = CLIMB.includes(screen) ? (run?.place ?? 0) : 0;
		}
		this.voices?.retry();
		this.mood(screen === 'battle' ? 'battle' : 'menu');
	}

	asleep(on: boolean): void {
		if (on) this.voices?.suspend();
		else this.voices?.resume();
	}

	play(event: CoreEvent, fight?: Fight): void {
		if (fight && fight !== this.fight) this.follow(fight);
		if (event.t === 'clear') this.clear = { spin: event.spin, combo: event.combo };
		this.strike(notesFor(event, fight?.room.kind, { weapon: fight?.room.weapon ?? '', ...this.clear }));
		if (event.t === 'phase') {
			this.phase = event.phase;
			this.mix();
		}
		if (event.t === 'end') this.phase = 0; // One more go starts from the first.
		if (event.t === 'overdrive') {
			this.burning = event.on;
			this.mix();
		}
		const heavy =
			event.t === 'broken' || event.t === 'down' || (event.t === 'clear' && (event.lines >= 4 || event.perfect));
		// The room holds its breath, and the band with it.
		if (heavy) this.voices?.duck(0.22);
		if (event.t === 'boom') this.voices?.duck(0.5);
	}

	private stand({ place, role, mode }: RoomInfo): void {
		this.place = place;
		this.quick = !place && !!mode;
		this.boss = role !== 'room';
	}

	private follow(fight: Fight): void {
		this.forget();
		this.fight = fight;
		this.phase = fight.view.int('foePhase');
		this.stand(fight.room);
		this.mix();
		// The clock on a bomb is a number and not an event: it has to be watched.
		if (fight.room.kind === 'bomb') this.unwatch = fight.onFrame(() => this.count(fight));
	}

	private forget(): void {
		this.unwatch();
		this.unwatch = () => {};
		this.fight = null;
		this.phase = 0;
		this.left = 0;
	}

	private count(fight: Fight): void {
		const left = Math.ceil(fight.view.int('timer') / SECOND);
		if (left === this.left || fight.over) return;
		this.left = left;
		this.strike(tickFor(left));
	}

	private strike(notes: Note[]): void {
		for (const note of notes) this.voices?.strike(note);
	}

	private mix(): void {
		const { at, burning, level, place, boss, quick, phase } = this;
		this.voices?.mix({
			sound: shape(level.sound),
			music: shape(level.music) * (burning ? 0.85 : LEVEL[at]),
			cutoff: burning ? OPEN : at === 'battle' ? BESIDE : place ? BEHIND : OPEN,
			place,
			boss: boss ? bossLevel(phase) : quick ? QUICK : 0,
		});
	}
}

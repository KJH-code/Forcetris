import type { Settings } from '../app/settings';
import type { Fight } from '../battle/fight';
import type { CoreEvent, IntentId } from '../core/types';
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

export function notesFor(event: CoreEvent): Note[] {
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
			const notes: Note[] = [{ name: 'hit', gain: [0.45, 0.7, 0.9, 1][heavy], rate: [1.35, 1.05, 0.8, 0.62][heavy] }];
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
			return [
				{ name: 'skillheavy', gain: 0.9, rate: 1.25 },
				{ name: 'forced', gain: 0.8, rate: 0.7, after: 0.08 },
			];
		case 'down':
			return [
				{ name: 'forced', gain: 0.9, rate: 0.75 },
				{ name: 'tetris', gain: 0.7, rate: 0.8, after: 0.06 },
			];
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

const OPEN = 18000; // Hz: the music with nothing in front of it.
const SOFT = { menu: 520, battle: 3200 } as const;
const LEVEL = { menu: 0.4, battle: 0.62 } as const;

// Ears for the whole game. Silent until a finger or a key has asked for it,
// which is the only time a browser will listen.
export class Sound {
	private voices: Voices | null = null;
	private level = { sound: 80, music: 60 };
	private at: Mood = 'menu';
	private burning = false;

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

	asleep(on: boolean): void {
		if (on) this.voices?.suspend();
		else this.voices?.resume();
	}

	play(event: CoreEvent, _fight?: Fight): void {
		this.strike(notesFor(event));
		if (event.t === 'overdrive') {
			this.burning = event.on;
			this.mix();
		}
		const heavy =
			event.t === 'broken' || event.t === 'down' || (event.t === 'clear' && (event.lines >= 4 || event.perfect));
		// The room holds its breath, and the band with it.
		if (heavy) this.voices?.duck(0.22);
	}

	private strike(notes: Note[]): void {
		for (const note of notes) this.voices?.strike(note);
	}

	private mix(): void {
		const { at, burning, level } = this;
		this.voices?.mix({
			sound: shape(level.sound),
			music: shape(level.music) * (burning ? 0.85 : LEVEL[at]),
			cutoff: burning ? OPEN : SOFT[at],
		});
	}
}

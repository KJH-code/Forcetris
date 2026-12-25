import { create } from 'zustand';
import type { Handling } from '../core/types';

export const ACTIONS = [
	'left', 'right', 'soft', 'hard', 'cw', 'ccw', 'flip', 'hold', 'tool', 'target', 'pause', 'retry',
] as const;
export type Action = (typeof ACTIONS)[number];
export type Keys = Record<Action, string[]>; // KeyboardEvent.code, up to two each.

export const VIEWS = ['auto', '2d', '3d'] as const;
export type View = (typeof VIEWS)[number];

export interface Settings {
	handling: Handling;
	sound: number; // 0..100
	music: number; // 0..100
	shake: number; // 0..1, what the stage takes.
	effects: number; // 0..1
	ghost: boolean;
	view: View;
	log: boolean; // Keep a battle log, and offer it where a climb ends.
	keys: Keys;
}

export type Preset = 'normal' | 'fast' | 'instant';
export const PRESETS: Record<Preset, Handling> = {
	normal: { das: 120, arr: 20, dcd: 0, sdf: 20, are: 0 },
	fast: { das: 100, arr: 0, dcd: 0, sdf: 30, are: 0 },
	instant: { das: 80, arr: 0, dcd: 0, sdf: 40, are: 0 },
};
// What they were up to `made` 1. Whoever has one of these from back then chose
// the name, not the numbers.
const MADE = 2;
const FORMER: Record<Preset, Handling> = {
	normal: { das: 140, arr: 30, dcd: 0, sdf: 20, are: 0 },
	fast: { das: 110, arr: 15, dcd: 0, sdf: 30, are: 0 },
	instant: { das: 90, arr: 0, dcd: 0, sdf: 40, are: 0 },
};

export const LIMITS: Record<keyof Handling, [number, number]> = {
	das: [0, 500],
	arr: [0, 200],
	dcd: [0, 200],
	sdf: [5, 40],
	are: [0, 500],
};

export const DEFAULT_KEYS: Keys = {
	left: ['ArrowLeft'],
	right: ['ArrowRight'],
	soft: ['ArrowDown'],
	hard: ['Space'],
	cw: ['ArrowUp', 'KeyX'],
	ccw: ['KeyZ', 'ControlLeft'],
	flip: ['KeyA'],
	hold: ['ShiftLeft', 'KeyC'],
	tool: ['KeyF'],
	target: ['Tab'],
	pause: ['Escape'],
	retry: ['KeyR'],
};

export function defaults(): Settings {
	return {
		handling: { ...PRESETS.normal },
		sound: 80,
		music: 60,
		shake: 1,
		effects: 1,
		ghost: true,
		view: 'auto',
		log: false,
		keys: structuredClone(DEFAULT_KEYS),
	};
}

export function presetOf(handling: Handling, among = PRESETS): Preset | null {
	const names = Object.keys(among) as Preset[];
	return (
		names.find((name) =>
			(Object.keys(LIMITS) as (keyof Handling)[]).every(
				(field) => among[name][field] === handling[field],
			),
		) ?? null
	);
}

const STORE = 'forcetris.settings';

type Loose = Record<string, unknown>;

function record(value: unknown): Loose {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : {};
}

function within(value: unknown, low: number, high: number, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value)
		? Math.min(high, Math.max(low, value))
		: fallback;
}

// Whatever was in storage, a whole and playable set of settings comes out.
// Each value is judged alone, so one bad number does not cost the rest.
export function clean(raw: unknown): Settings {
	const from = record(raw);
	const base = defaults();
	const handling = record(from.handling);
	for (const field of Object.keys(LIMITS) as (keyof Handling)[]) {
		const [low, high] = LIMITS[field];
		base.handling[field] = Math.round(within(handling[field], low, high, base.handling[field]));
	}
	base.sound = Math.round(within(from.sound, 0, 100, base.sound));
	base.music = Math.round(within(from.music, 0, 100, base.music));
	base.shake = within(from.shake, 0, 1, base.shake);
	base.effects = within(from.effects, 0, 1, base.effects);
	base.view = VIEWS.find((view) => view === from.view) ?? base.view;
	if (typeof from.ghost === 'boolean') base.ghost = from.ghost;
	if (typeof from.log === 'boolean') base.log = from.log;

	// Bindings only stand together: a key that does two things, or an action
	// with no key at all, is a game that cannot be played.
	const kept = record(from.keys);
	const taken = new Set<string>();
	const keys = {} as Keys;
	for (const action of ACTIONS) {
		const codes = kept[action];
		if (!Array.isArray(codes) || codes.length < 1 || codes.length > 2) return base;
		for (const code of codes) {
			if (typeof code !== 'string' || !code || taken.has(code)) return base;
			taken.add(code);
		}
		keys[action] = [...codes];
	}
	base.keys = keys;
	return base;
}

// Puts `code` in one of an action's two places. If another action had it,
// that action is handed the key this one gives up. Null when that would
// leave it with nothing to press.
export function rebind(keys: Keys, action: Action, slot: 0 | 1, code: string): Keys | null {
	const next = structuredClone(keys);
	const mine = next[action];
	const given = mine[slot];
	if (given === code) return next;
	const elsewhere = mine.indexOf(code);
	if (elsewhere >= 0) {
		mine.reverse();
		return next;
	}
	const owner = ACTIONS.find((other) => next[other].includes(code));
	if (owner) {
		const theirs = next[owner];
		if (given) theirs[theirs.indexOf(code)] = given;
		else theirs.splice(theirs.indexOf(code), 1);
		if (!theirs.length) return null;
	}
	mine[Math.min(slot, mine.length)] = code;
	return next;
}

function load(): Settings {
	try {
		const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? 'null');
		const kept = clean(raw);
		const former = record(raw).made === MADE ? null : presetOf(kept.handling, FORMER);
		return former ? { ...kept, handling: { ...PRESETS[former] } } : kept;
	} catch {
		return defaults();
	}
}

// Not a setting: what this machine turned out to be. It stays here when the
// settings are changed, and says only what 'auto' means on it. After a week it
// is found out again: it may have been a bad day, or a flat battery.
const FLAT = 'forcetris.flat';
const WEEK = 7 * 24 * 3600 * 1000;
let flat: boolean | null = null;

export function isFlat(): boolean {
	if (flat !== null) return flat;
	try {
		const age = Date.now() - Number(globalThis.localStorage?.getItem(FLAT) || NaN);
		flat = age >= 0 && age < WEEK;
	} catch {
		flat = false;
	}
	return flat;
}
// `kept`: found out by trying, and worth knowing at the next visit. A browser
// that is only without its graphics card today is asked again tomorrow.
export function setFlat(kept = true): void {
	flat = true;
	if (!kept) return;
	try {
		globalThis.localStorage?.setItem(FLAT, String(Date.now()));
	} catch {
		// Then it is found out again next time.
	}
}

interface SettingsStore extends Settings {
	set(change: Partial<Settings>): void;
}

export const useSettings = create<SettingsStore>((set, get) => ({
	...load(),
	set(change) {
		const next = clean({ ...get(), ...change });
		set(next);
		try {
			globalThis.localStorage?.setItem(STORE, JSON.stringify({ ...next, made: MADE }));
		} catch {
			// Private windows and full disks: the choice holds until the tab goes.
		}
	},
}));

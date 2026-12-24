import type { Command, CoreEvent, FrameFields, Reply } from './types';

export type FieldName = keyof FrameFields;

// One look at the running room. Reads straight out of the wasm heap, so it
// is only good until the next tick: copy what has to outlive it.
export interface FrameView {
	int(name: FieldName, at?: number): number;
	slice(name: FieldName): Int32Array;
}

export const Key = {
	left: 0,
	right: 1,
	soft: 2,
	hard: 3,
	hold: 4,
	ccw: 5,
	cw: 6,
	flip: 7,
} as const;
export type KeyCode = (typeof Key)[keyof typeof Key];

export interface Core {
	call(command: Command): Reply;
	key(key: KeyCode, down: boolean): void;
	// The other direction was let go and this one is still held: it goes on,
	// charging anew, without the step a press makes.
	carry(key: KeyCode): void;
	tick(frames: number): number;
	frame(): FrameView;
	events(): CoreEvent[];
	// Write the saves out to IndexedDB. Orders that changed them, and the end
	// of a room, do it by themselves. `leaving`: the page may not be there to
	// finish it.
	flush(leaving?: boolean): Promise<void>;
	// See whether another tab has saved since.
	look(): Promise<void>;
}

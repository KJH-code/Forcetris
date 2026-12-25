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
	// Heard there and then: whatever a key does it has done when this returns,
	// and events() has it.
	key(key: KeyCode, down: boolean): void;
	// The other direction was let go and this one is still held: it goes on,
	// charging anew, without the step a press makes.
	carry(key: KeyCode): void;
	// So many ms, or to the end of the sim frame when that comes first. Returns
	// how many ran: 0 for a room that is paused, over or not there.
	run(ms: number): number;
	frame(): FrameView;
	events(): CoreEvent[];
	// Write the saves out to IndexedDB. Orders that changed them, and the end
	// of a room, do it by themselves. `leaving`: the page may not be there to
	// finish it.
	flush(leaving?: boolean): Promise<void>;
	// See whether another tab has saved since.
	look(): Promise<void>;
}

import type { Core, FieldName, FrameView } from './api';
import { type Files, type Keeping, Saves } from './saves';
import type { Command, CoreEvent, Reply } from './types';

interface Module {
	HEAP32: Int32Array;
	UTF8ToString(at: number): string;
	cwrap(name: string, returns: string | null, args: string[]): (...args: unknown[]) => unknown;
	FS: Files;
}

// The same folder, and so the same IndexedDB database, the first web build
// saved to: someone who was already climbing keeps their climb.
const ROOT = '/game';
const SAVES = `${ROOT}/data`;

class HeapView implements FrameView {
	base = 0;
	constructor(
		private core: Module,
		private layout: Record<string, { at: number; len: number }>,
	) {}
	private where(name: FieldName) {
		const spot = this.layout[name];
		if (!spot) throw new Error(`frame has no field ${name}`);
		return spot;
	}
	int(name: FieldName, at = 0) {
		// HEAP32 is read off the module every time: the heap moves when it
		// grows, and a kept view would go on reading the old one.
		return this.core.HEAP32[this.base + this.where(name).at + at] ?? 0;
	}
	slice(name: FieldName) {
		const { at, len } = this.where(name);
		return this.core.HEAP32.subarray(this.base + at, this.base + at + len);
	}
}

export async function loadCore(seed: number, tell: (keeping: Keeping) => void): Promise<Core> {
	const [{ default: create }, { default: wasm }] = await Promise.all([
		import('./wasm/forcetris_web.mjs'),
		import('./wasm/forcetris_web.wasm?url'),
	]);
	const core = (await create({ locateFile: () => wasm })) as Module;
	core.FS.mkdirTree(SAVES);
	const saves = new Saves(core.FS, SAVES, tell);
	await saves.load();

	const boot = core.cwrap('fc_boot', 'number', ['string', 'number']);
	const call = core.cwrap('fc_call', 'string', ['string']);
	const key = core.cwrap('fc_key', null, ['number', 'number']);
	const carry = core.cwrap('fc_carry', null, ['number']);
	const tick = core.cwrap('fc_tick', 'number', ['number']);
	const frame = core.cwrap('fc_frame', 'number', []);
	const layout = core.cwrap('fc_layout', 'string', []);
	const events = core.cwrap('fc_events', 'string', []);

	boot(ROOT, seed);
	const view = new HeapView(core, JSON.parse(layout() as string));

	return {
		call: (command: Command) => {
			const reply = JSON.parse(call(JSON.stringify(command)) as string) as Reply;
			if (reply.state.dirty) void saves.flush();
			return reply;
		},
		key: (code, down) => void key(code, down ? 1 : 0),
		carry: (code) => void carry(code),
		tick: (frames) => tick(frames) as number,
		frame: () => {
			view.base = (frame() as number) >> 2;
			return view;
		},
		events: () => {
			const told = JSON.parse(events() as string) as CoreEvent[];
			// A room is settled the moment it ends, and the page takes another
			// second to say so: long enough to close a tab in.
			if (told.some(({ t }) => t === 'end')) void saves.flush();
			return told;
		},
		flush: (leaving) => saves.flush(leaving),
		look: () => saves.look(),
	};
}

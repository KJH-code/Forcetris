import { HEIGHT, WIDTH } from '../core/types';

export const CELLS = WIDTH * HEIGHT;
export const COOL_SECONDS = 0.4;
const GARBAGE = 7;
const UNKNOWN = -2; // A risen cell whose hole we have not seen yet.
const MAX_SLIDE = 4;
const STALE_SECONDS = 1.5;

interface State {
	forms: Int8Array;
	ids: Int32Array; // 0 joins nothing.
	heat: Float32Array;
	slide: Float32Array; // Per row, how far from its place it is still drawn.
}

type Op =
	| { t: 'lock'; form: number; cells: number[]; age: number }
	| { t: 'clear'; rows: number[]; age: number }
	| { t: 'rise'; rows: number; age: number };

const blank = (): State => ({
	forms: new Int8Array(CELLS).fill(-1),
	ids: new Int32Array(CELLS),
	heat: new Float32Array(CELLS),
	slide: new Float32Array(HEIGHT),
});

function copy(from: State, to: State): void {
	to.forms.set(from.forms);
	to.ids.set(from.ids);
	to.heat.set(from.heat);
	to.slide.set(from.slide);
}

function moveRow(s: State, from: number, to: number): void {
	const a = from * WIDTH;
	s.forms.copyWithin(to * WIDTH, a, a + WIDTH);
	s.ids.copyWithin(to * WIDTH, a, a + WIDTH);
	s.heat.copyWithin(to * WIDTH, a, a + WIDTH);
	s.slide[to] = Math.max(-MAX_SLIDE, Math.min(MAX_SLIDE, s.slide[from]! + from - to));
}

function fillRow(s: State, row: number, form: number): void {
	const a = row * WIDTH;
	s.forms.fill(form, a, a + WIDTH);
	s.ids.fill(0, a, a + WIDTH);
	s.heat.fill(0, a, a + WIDTH);
}

// The core only says what colour a cell is. Which cells came down as one
// piece, how hot they still are and where a row just fell from is remembered
// here, by replaying the events next to the board and checking against it.
export class BoardModel {
	private now = blank();
	private trial = blank();
	private hit = blank();
	private ops: Op[] = [];
	private nextId = 1;
	private seen = new Int8Array(CELLS).fill(-2);
	private stack = new Int16Array(CELLS);
	readonly masks = new Uint8Array(CELLS);
	readonly raw = new Int8Array(CELLS).fill(-1);

	get forms(): Int8Array {
		return this.now.forms;
	}
	get ids(): Int32Array {
		return this.now.ids;
	}
	get heat(): Float32Array {
		return this.now.heat;
	}
	get slide(): Float32Array {
		return this.now.slide;
	}

	reset(): void {
		this.now = blank();
		this.ops.length = 0;
		this.seen.fill(-2);
		this.raw.fill(-1);
		this.masks.fill(0);
	}

	lock(form: number, cells: number[]): void {
		this.ops.push({ t: 'lock', form, cells, age: 0 });
	}
	clear(rows: number[]): void {
		if (rows.length) this.ops.push({ t: 'clear', rows: [...rows].sort((a, b) => a - b), age: 0 });
	}
	rise(rows: number): void {
		if (rows > 0) this.ops.push({ t: 'rise', rows: Math.min(rows, HEIGHT), age: 0 });
	}

	// Rubble burned out from under everything, a row of it at a time.
	sweep(rows: number): void {
		for (let i = 0; i < Math.min(rows, HEIGHT); i++) this.clear([HEIGHT - 1]);
	}

	// `at(i)` is the core's cell. True when the picture has to be sent again.
	sync(at: (cell: number) => number): boolean {
		let same = true;
		for (let i = 0; i < CELLS; i++) {
			const cell = at(i);
			if (this.raw[i] !== cell) {
				this.raw[i] = cell;
				same = false;
			}
		}
		if (same && !this.ops.length && this.seen[0] !== -2) return false;
		for (let i = 0; i < CELLS; i++) this.seen[i] = this.raw[i]! < 0 ? -1 : this.raw[i]! & 15;

		// The core may take a few frames to act on what it already announced,
		// so take the point in the replay that looks most like the board.
		copy(this.now, this.trial);
		// Something is always unexplained somewhere, hence closest, not equal.
		let matched = 0;
		let fewest = CELLS + 1;
		for (let k = 0; ; k++) {
			const misses = this.misses(this.trial);
			if (misses <= fewest) {
				matched = k;
				fewest = misses;
				copy(this.trial, this.hit);
			}
			if (k === this.ops.length) break;
			this.apply(this.trial, this.ops[k]!);
		}
		const old = this.now;
		this.now = this.hit;
		this.hit = old;
		this.ops.splice(0, matched);
		this.patch();
		this.join();
		return true;
	}

	// Cooling and settling. True while something still changes.
	step(dt: number): boolean {
		let moving = false;
		const { heat, slide } = this.now;
		for (let i = 0; i < CELLS; i++) {
			if (heat[i]! > 0) {
				heat[i] = Math.max(0, heat[i]! - dt / COOL_SECONDS);
				moving = true;
			}
		}
		const keep = Math.exp(-dt * 22);
		for (let r = 0; r < HEIGHT; r++) {
			if (slide[r] === 0) continue;
			slide[r] = Math.abs(slide[r]!) < 0.01 ? 0 : slide[r]! * keep;
			moving = true;
		}
		for (const op of this.ops) op.age += dt;
		while (this.ops.length && this.ops[0]!.age > STALE_SECONDS) this.ops.shift();
		return moving;
	}

	private misses(s: State): number {
		let count = 0;
		for (let i = 0; i < CELLS; i++) {
			const mine = s.forms[i]!;
			const real = this.seen[i]!;
			if (mine !== real && !(mine === UNKNOWN && (real === GARBAGE || real === -1))) count++;
		}
		return count;
	}

	private apply(s: State, op: Op): void {
		if (op.t === 'lock') {
			const id = this.nextId++;
			for (let i = 0; i + 1 < op.cells.length; i += 2) {
				const x = op.cells[i]!;
				const y = op.cells[i + 1]!;
				if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) continue;
				s.forms[y * WIDTH + x] = op.form;
				s.ids[y * WIDTH + x] = id;
				s.heat[y * WIDTH + x] = 1;
			}
		} else if (op.t === 'clear') {
			let to = HEIGHT - 1;
			for (let from = HEIGHT - 1; from >= 0; from--) {
				if (op.rows.includes(from)) continue;
				if (from !== to) moveRow(s, from, to);
				to--;
			}
			for (; to >= 0; to--) {
				fillRow(s, to, -1);
				s.slide[to] = 0;
			}
		} else {
			for (let to = 0; to < HEIGHT - op.rows; to++) moveRow(s, to + op.rows, to);
			for (let row = HEIGHT - op.rows; row < HEIGHT; row++) {
				fillRow(s, row, UNKNOWN);
				s.slide[row] = Math.min(MAX_SLIDE, op.rows);
			}
		}
	}

	// The board is the truth. Whatever the replay got wrong is taken from it,
	// and touching cells of one colour are guessed to be one piece.
	private patch(): void {
		const { forms, ids, heat } = this.now;
		let lost = false;
		for (let i = 0; i < CELLS; i++) {
			if (forms[i] === this.seen[i]) continue;
			forms[i] = this.seen[i]!;
			ids[i] = forms[i]! >= 0 && forms[i] !== GARBAGE ? -1 : 0;
			heat[i] = 0;
			lost ||= ids[i] === -1;
		}
		if (!lost) return;
		for (let start = 0; start < CELLS; start++) {
			if (ids[start] !== -1) continue;
			const id = this.nextId++;
			let top = 0;
			let size = 1;
			this.stack[top++] = start;
			ids[start] = id;
			while (top > 0) {
				const cell = this.stack[--top]!;
				const x = cell % WIDTH;
				for (let side = 0; side < 4 && size < 4; side++) {
					const to = side === 0 ? cell - WIDTH : side === 1 ? cell + WIDTH : side === 2 ? cell - 1 : cell + 1;
					if (to < 0 || to >= CELLS || (side === 2 && x === 0) || (side === 3 && x === WIDTH - 1)) continue;
					if (ids[to] !== -1 || forms[to] !== forms[start]) continue;
					ids[to] = id;
					size++;
					this.stack[top++] = to;
				}
			}
		}
	}

	private join(): void {
		const { ids } = this.now;
		for (let y = 0; y < HEIGHT; y++) {
			for (let x = 0; x < WIDTH; x++) {
				const id = ids[y * WIDTH + x]!;
				let mask = 0;
				if (id !== 0) {
					for (let bit = 0; bit < 8; bit++) {
						const nx = x + AROUND[bit * 2]!;
						const ny = y + AROUND[bit * 2 + 1]!;
						if (nx < 0 || nx >= WIDTH || ny < 0 || ny >= HEIGHT) continue;
						if (ids[ny * WIDTH + nx] === id) mask |= 1 << bit;
					}
				}
				this.masks[y * WIDTH + x] = mask;
			}
		}
	}
}

// N E S W, then NE SE SW NW: the shader reads the same bits.
export const AROUND = [0, -1, 1, 0, 0, 1, -1, 0, 1, -1, 1, 1, -1, 1, -1, -1];

// I O T S Z J L lying flat, for the boxes at the side.
export const SHAPES: readonly (readonly number[])[] = [
	[0, 0, 1, 0, 2, 0, 3, 0],
	[0, 0, 1, 0, 0, 1, 1, 1],
	[1, 0, 0, 1, 1, 1, 2, 1],
	[1, 0, 2, 0, 0, 1, 1, 1],
	[0, 0, 1, 0, 1, 1, 2, 1],
	[0, 0, 0, 1, 1, 1, 2, 1],
	[2, 0, 0, 1, 1, 1, 2, 1],
];

export const shapeWidth = (form: number) => (form === 0 ? 4 : form === 1 ? 2 : 3);
export const shapeHeight = (form: number) => (form === 0 ? 1 : 2);

import type { FieldName, FrameView } from '../../core/api';
import { type CoreEvent, HEIGHT, type RoomInfo, WIDTH } from '../../core/types';
import { SHAPES } from '../../stage/model';

const LONG: Partial<Record<FieldName, number>> = {
	pieceCells: 8, ghostCells: 8, next: 5, board: 220, duelBoard: 220, duelWins: 2,
	foeHp: 3, foeMaxHp: 3, foePhase: 3, foeIntent: 3, foePower: 3, foeLeft: 3, foeSpan: 3,
	foeBreak: 3, foeStun: 3, foeGuard: 3, foeDown: 3,
	foeBurn: 3, foeCrack: 3, foeCrackAt: 3, foeCounter: 3, foeRage: 3,
};

export class FakeView implements FrameView {
	private fields = new Map<FieldName, Int32Array>();
	slice(name: FieldName): Int32Array {
		let field = this.fields.get(name);
		if (!field) this.fields.set(name, (field = new Int32Array(LONG[name] ?? 1)));
		return field;
	}
	int(name: FieldName, at = 0): number {
		return this.slice(name)[at]!;
	}
	set(name: FieldName, value: number, at = 0): void {
		this.slice(name)[at] = value;
	}
}

export const ROOM: RoomInfo = {
	stage: 'c1s1', kind: 'battle', mode: 'road', goal: 'fight', role: 'room',
	foes: [{ key: 'c1s1', maxHp: 600, phases: 1, turns: [], traits: [], rank: -1 }],
	queue: [], rule: '', place: 2,
	par: 60, weapon: 'hammer', dare: false, tool: '', tempers: [], hints: false, blaze: 4, kit: null,
};

const turn = (shape: readonly number[]): number[] => {
	const out: number[] = [];
	let low = 99;
	for (let i = 0; i < 8; i += 2) low = Math.min(low, -shape[i + 1]!);
	for (let i = 0; i < 8; i += 2) out.push(-shape[i + 1]! - low, shape[i]!);
	return out;
};
const TURNS = SHAPES.map((shape) => {
	const all = [[...shape]];
	for (let i = 0; i < 3; i++) all.push(turn(all[i]!));
	return all;
});

// Just enough of a game to feed the stage: it drops pieces where a decent
// player would, and announces what happened in the core's own words.
export class FakeGame {
	readonly view = new FakeView();
	private bag: number[] = [];
	private seed = 7;
	private goal = { x: 0, cells: TURNS[0]![0]! };
	private x = 0;
	private y = 0;
	private turned = false;
	private wait = 0;
	private events: CoreEvent[] = [];

	constructor(rows = 9, private readonly well = 9) {
		const { view } = this;
		view.slice('board').fill(-1);
		view.slice('duelBoard').fill(-1);
		view.set('phase', 2);
		view.set('hold', 2);
		view.set('foeCount', 1);
		view.set('foeMaxHp', 600);
		view.set('foeHp', 420);
		view.set('foeBreak', -1);
		view.set('timer', -1);
		view.set('device', -1);
		for (let i = 0; i < 5; i++) view.set('next', this.draw(), i);
		view.set('form', -1);
		for (let tries = 0; tries < 60 && this.height() < rows; tries++) this.drop(true);
		this.events.length = 0;
		this.spawn();
	}

	private random(): number {
		this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
		return this.seed / 0x7fffffff;
	}
	private draw(): number {
		if (!this.bag.length) {
			this.bag = [0, 1, 2, 3, 4, 5, 6];
			for (let i = 6; i > 0; i--) {
				const j = Math.floor(this.random() * (i + 1));
				[this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!];
			}
		}
		return this.bag.pop()!;
	}
	get board(): Int32Array {
		return this.view.slice('board');
	}
	private height(): number {
		for (let i = 0; i < 220; i++) if (this.board[i]! >= 0) return HEIGHT - Math.floor(i / WIDTH);
		return 0;
	}
	private fits(cells: readonly number[], x: number, y: number): boolean {
		for (let i = 0; i < 8; i += 2) {
			const cx = cells[i]! + x;
			const cy = cells[i + 1]! + y;
			if (cx < 0 || cx >= WIDTH || cy >= HEIGHT || (cy >= 0 && this.board[cy * WIDTH + cx]! >= 0)) return false;
		}
		return true;
	}
	private floor(cells: readonly number[], x: number, from = 0): number {
		let y = from;
		while (this.fits(cells, x, y + 1)) y++;
		return y;
	}

	private best(form: number): { x: number; cells: number[] } {
		let best = { x: 3, cells: TURNS[form]![0]! };
		let score = -1e9;
		for (const cells of TURNS[form]!) {
			for (let x = 0; x < WIDTH; x++) {
				if (!this.fits(cells, x, 0)) continue;
				const y = this.floor(cells, x);
				let value = 0;
				for (let i = 0; i < 8; i += 2) {
					const cx = cells[i]! + x;
					const cy = cells[i + 1]! + y;
					value += cy * 2;
					if (cx === this.well && form !== 0) value -= 60;
					for (let below = cy + 1; below < HEIGHT; below++) {
						let own = false;
						for (let j = 0; j < 8; j += 2) own ||= cells[j]! + x === cx && cells[j + 1]! + y === below;
						if (own) break;
						if (this.board[below * WIDTH + cx]! >= 0) break;
						value -= 22;
					}
					if (cx === 0 || (cy < HEIGHT && cx > 0 && this.board[cy * WIDTH + cx - 1]! >= 0)) value += 3;
				}
				if (value > score) {
					score = value;
					best = { x, cells };
				}
			}
		}
		return best;
	}

	private spawn(): void {
		const { view } = this;
		if (this.height() > 15) this.board.fill(-1);
		const form = view.int('next');
		for (let i = 0; i < 4; i++) view.set('next', view.int('next', i + 1), i);
		view.set('next', this.draw(), 4);
		view.set('form', form);
		view.set('pieceId', view.int('pieceId') + 1);
		view.set('stack', this.height());
		this.goal = this.best(form);
		this.turned = false;
		this.x = 3;
		this.y = 0;
		this.wait = 0;
		this.show(TURNS[form]![0]!);
		this.events.push({ t: 'spawn', form });
	}

	private show(cells: readonly number[]): void {
		const ghost = this.floor(cells, this.x, this.y);
		for (let i = 0; i < 8; i++) {
			this.view.set('pieceCells', cells[i]! + (i & 1 ? this.y : this.x), i);
			this.view.set('ghostCells', cells[i]! + (i & 1 ? ghost : this.x), i);
		}
	}

	// Put the piece where the picture wants it.
	hang(y: number): void {
		this.turned = true;
		this.x = this.goal.x;
		this.y = Math.min(y, this.floor(this.goal.cells, this.goal.x));
		this.show(this.goal.cells);
	}

	private drop(quiet: boolean): void {
		const { view, board } = this;
		let form = view.int('form');
		if (quiet) {
			form = this.draw();
			this.goal = this.best(form);
		}
		const { cells, x } = this.goal;
		const y = this.floor(cells, x);
		const put: number[] = [];
		for (let i = 0; i < 8; i += 2) {
			put.push(cells[i]! + x, cells[i + 1]! + y);
			board[(cells[i + 1]! + y) * WIDTH + cells[i]! + x] = form;
		}
		this.events.push({ t: 'lock', form, cells: put, forced: false, hard: true });
		this.sweep(form, quiet);
	}

	private sweep(form: number, quiet: boolean): void {
		const { board, view } = this;
		const rows: number[] = [];
		const gone: number[] = [];
		for (let r = 0; r < HEIGHT; r++) {
			const row = board.subarray(r * WIDTH, (r + 1) * WIDTH);
			if (row.some((cell) => cell < 0)) continue;
			rows.push(r);
			gone.push(...row);
		}
		for (const r of rows) {
			board.copyWithin(WIDTH, 0, r * WIDTH);
			board.fill(-1, 0, WIDTH);
		}
		if (quiet) return;
		if (!rows.length) {
			view.set('combo', 0);
			return;
		}
		view.set('combo', view.int('combo') + 1);
		view.set('flow', Math.min(1000, view.int('flow') + rows.length * 90));
		const amount = [0, 10, 40, 70, 120][rows.length] ?? 120;
		this.events.push(clearEvent(rows, gone, form, 0, false));
		this.events.push(damageEvent(amount, rows.length === 4 ? 2 : rows.length > 1 ? 1 : 0));
	}

	tick(): void {
		const { view } = this;
		view.set('frame', view.int('frame') + 1);
		if (view.int('overdrive') > 0) view.set('overdrive', view.int('overdrive') - 1);
		if (view.int('form') < 0) {
			if (++this.wait > 8) this.spawn();
			return;
		}
		this.wait++;
		if (this.wait === 8) this.turned = true;
		if (this.turned && this.x !== this.goal.x && this.wait % 3 === 0) this.x += Math.sign(this.goal.x - this.x);
		if (this.wait % 6 === 0 && this.y < 7) this.y++;
		this.show(this.turned ? this.goal.cells : TURNS[view.int('form')]![0]!);
		if (this.wait > 42 && this.x === this.goal.x) {
			this.drop(false);
			view.set('form', -1);
			this.wait = 0;
		}
	}

	slam(): CoreEvent[] {
		this.drop(false);
		this.view.set('form', -1);
		this.wait = 0;
		return this.take();
	}

	take(): CoreEvent[] {
		const out = this.events;
		this.events = [];
		return out;
	}

	// Four rows with one gap, and the piece that fills it.
	quad(): CoreEvent[] {
		const { board } = this;
		const x = this.well;
		for (let r = HEIGHT - 4; r < HEIGHT; r++) {
			for (let c = 0; c < WIDTH; c++) {
				if (c === x) board[r * WIDTH + c] = -1;
				else if (board[r * WIDTH + c]! < 0) board[r * WIDTH + c] = [5, 3, 1, 6][(c + r) & 3]!;
			}
		}
		for (let r = 0; r < HEIGHT; r++) board[r * WIDTH + x] = -1;
		this.goal = { x, cells: TURNS[0]![1]! };
		this.view.set('form', 0);
		this.drop(false);
		this.view.set('form', -1);
		this.wait = 0;
		return this.take().map((e) => (e.t === 'damage' ? { ...e, tier: 3 as const } : e));
	}

	clearSome(lines: number, spin: 0 | 1 | 2, perfect = false): CoreEvent[] {
		const { board } = this;
		const rows = Array.from({ length: lines }, (_, i) => HEIGHT - lines - 1 + i);
		if (perfect) {
			board.fill(-1);
			rows.forEach((_, i) => (rows[i] = HEIGHT - lines + i));
		}
		const cells: number[] = [];
		for (const r of rows) for (let c = 0; c < WIDTH; c++) cells.push(board[r * WIDTH + c]! >= 0 ? board[r * WIDTH + c]! : c % 7);
		if (!perfect) {
			for (const r of rows) {
				board.copyWithin(WIDTH, 0, r * WIDTH);
				board.fill(-1, 0, WIDTH);
			}
		}
		return [
			{ t: 'lock', form: 2, cells: [4, rows[0]!, 3, rows[0]! + 1, 4, rows[0]! + 1, 5, rows[0]! + 1], forced: false, hard: false },
			clearEvent(rows, cells, 2, spin, perfect),
		];
	}

	rise(rows: number): CoreEvent[] {
		const { board } = this;
		const hole = Math.floor(this.random() * WIDTH);
		board.copyWithin(0, rows * WIDTH);
		for (let r = HEIGHT - rows; r < HEIGHT; r++) for (let c = 0; c < WIDTH; c++) board[r * WIDTH + c] = c === hole ? -1 : 7;
		this.view.set('pending', 0);
		this.view.set('stack', this.height());
		return [{ t: 'rise', rows }];
	}
}

const clearEvent = (rows: number[], cells: number[], form: number, spin: 0 | 1 | 2, perfect: boolean): CoreEvent => ({
	t: 'clear', rows, cells, lines: rows.length, form, spin, b2b: 0, combo: 1, perfect, attack: 1, cascade: false,
});
export const damageEvent = (amount: number, tier: 0 | 1 | 2 | 3, more: Partial<Extract<CoreEvent, { t: 'damage' }>> = {}): CoreEvent => ({
	t: 'damage', foe: 0, amount, tier, from: 'clear', guarded: 0, weak: false, hp: 300, ...more,
});

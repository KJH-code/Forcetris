import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type CoreEvent, HEIGHT, WIDTH } from '../src/core/types';
import { BoardModel, CELLS } from '../src/stage/model';
import { pastFirst } from '../src/stage/forge';
import { FORMS, HEAT } from '../src/stage/palette';
import { Shake } from '../src/stage/shake';
import { stopFor } from '../src/stage/stops';

const at = (x: number, y: number) => y * WIDTH + x;
const E = 2;
const W = 8;

class Board {
	cells = new Int32Array(CELLS).fill(-1);
	read = (i: number) => this.cells[i]!;
	put(form: number, cells: number[]) {
		for (let i = 0; i < cells.length; i += 2) this.cells[at(cells[i]!, cells[i + 1]!)] = form;
	}
	clear(row: number) {
		this.cells.copyWithin(WIDTH, 0, row * WIDTH);
		this.cells.fill(-1, 0, WIDTH);
	}
}

describe('board model', () => {
	const floor = HEIGHT - 1;

	it('keeps two touching pieces of one colour apart', () => {
		const board = new Board();
		const model = new BoardModel();
		for (const x of [0, 2]) {
			const cells = [x, floor - 1, x + 1, floor - 1, x, floor, x + 1, floor];
			board.put(1, cells);
			model.lock(1, cells);
		}
		model.sync(board.read);
		expect(model.masks[at(0, floor)]! & E).toBe(E);
		expect(model.masks[at(1, floor)]! & E).toBe(0);
		expect(model.masks[at(2, floor)]! & W).toBe(0);
		expect(model.heat[at(3, floor)]).toBe(1);
	});

	it('cools a locked piece in 0.4 seconds', () => {
		const board = new Board();
		const model = new BoardModel();
		const cells = [0, floor, 1, floor, 2, floor, 3, floor];
		board.put(0, cells);
		model.lock(0, cells);
		model.sync(board.read);
		model.step(0.2);
		expect(model.heat[at(0, floor)]).toBeCloseTo(0.5);
		model.step(0.21);
		expect(model.heat[at(0, floor)]).toBe(0);
		expect(model.step(0.1)).toBe(false);
	});

	it('carries pieces down with a clear, even when the board is late', () => {
		const board = new Board();
		const model = new BoardModel();
		const tee = [4, floor - 2, 3, floor - 1, 4, floor - 1, 5, floor - 1];
		board.put(2, tee);
		for (let x = 0; x < WIDTH; x++) board.cells[at(x, floor)] = 7;
		model.lock(2, tee);
		model.clear([floor]);
		model.sync(board.read); // Announced, not done yet.
		const id = model.ids[at(4, floor - 1)];
		expect(id).toBeGreaterThan(0);
		board.clear(floor);
		model.sync(board.read);
		expect(model.ids[at(4, floor)]).toBe(id);
		expect(model.ids[at(4, floor - 1)]).toBe(id);
		expect(model.slide[floor]).toBe(-1);
	});

	it('lifts everything when rows rise, whichever column the hole is in', () => {
		const board = new Board();
		const model = new BoardModel();
		const bar = [0, floor, 1, floor, 2, floor, 3, floor];
		board.put(0, bar);
		model.lock(0, bar);
		model.sync(board.read);
		const id = model.ids[at(0, floor)];
		board.cells.copyWithin(0, 2 * WIDTH);
		for (let i = at(0, floor - 1); i < CELLS; i++) board.cells[i] = i % WIDTH === 6 ? -1 : 7;
		model.rise(2);
		model.sync(board.read);
		expect(model.ids[at(0, floor - 2)]).toBe(id);
		expect(model.forms[at(6, floor)]).toBe(-1);
		expect(model.slide[floor - 2]).toBe(2);
	});

	it('drops everything a row when rubble is swept from under it', () => {
		const board = new Board();
		const model = new BoardModel();
		const bar = [0, floor - 1, 1, floor - 1, 2, floor - 1, 3, floor - 1];
		for (let x = 1; x < WIDTH; x++) board.cells[at(x, floor)] = 7;
		board.put(0, bar);
		model.lock(0, bar);
		model.sync(board.read);
		const id = model.ids[at(0, floor - 1)];
		board.cells.copyWithin(WIDTH, 0, CELLS - WIDTH);
		board.cells.fill(-1, 0, WIDTH);
		model.sweep(1);
		model.sync(board.read);
		expect(model.ids[at(0, floor)]).toBe(id);
		expect(model.slide[floor]).toBe(-1);
	});

	it('trusts the board when nothing explains it, and never joins more than four', () => {
		const board = new Board();
		const model = new BoardModel();
		for (let x = 0; x < 8; x++) board.cells[at(x, floor)] = 3;
		model.clear([5, 6]);
		model.sync(board.read);
		const size = new Map<number, number>();
		for (let x = 0; x < 8; x++) size.set(model.ids[at(x, floor)]!, (size.get(model.ids[at(x, floor)]!) ?? 0) + 1);
		expect(Math.max(...size.values())).toBeLessThanOrEqual(4);
		expect(model.sync(board.read)).toBe(false);
	});

	it('survives cells outside the board, an empty clear and a flood', () => {
		const model = new BoardModel();
		const board = new Board();
		model.lock(0, [-1, 0, 10, 0, 3, -2, 3, 40]);
		model.lock(0, []);
		model.clear([]);
		model.rise(0);
		model.rise(99);
		expect(() => model.sync(board.read)).not.toThrow();
		expect(model.forms.every((cell) => cell === -1)).toBe(true);
	});
});

describe('shake', () => {
	it('starts the way it was kicked and dies out', () => {
		const shake = new Shake();
		shake.kick(10, 0);
		shake.step(1 / 60);
		expect(shake.x).toBeGreaterThan(0);
		expect(shake.y).toBe(0);
		for (let i = 0; i < 90; i++) shake.step(1 / 60);
		expect(Math.abs(shake.x)).toBeLessThan(0.05);
	});
	it('does not blow up on a long frame', () => {
		const shake = new Shake();
		shake.kick(20, -20, 0.1);
		for (let i = 0; i < 20; i++) shake.step(5);
		expect(Math.abs(shake.x) + Math.abs(shake.y)).toBeLessThan(1);
	});
});

describe('smoke over NEXT', () => {
	const cell = 20;
	const rim = cell * 0.3;
	it('leaves the first slot alone, stacked down or laid across', () => {
		const down = pastFirst({ x: 10, y: 40, w: 60, h: 300 }, 5, cell);
		expect(down.y + rim).toBeCloseTo(40 + 60);
		expect(down.y + down.h).toBeCloseTo(340);
		expect([down.x, down.w]).toEqual([10, 60]);
		const across = pastFirst({ x: 10, y: 40, w: 300, h: 60 }, 5, cell);
		expect(across.x + rim).toBeCloseTo(10 + 60);
		expect(across.x + across.w).toBeCloseTo(310);
		expect([across.y, across.h]).toEqual([40, 60]);
	});
});

describe('hit stop', () => {
	const clear = (more: object): CoreEvent => ({
		t: 'clear', rows: [], cells: [], lines: 1, form: 0, spin: 0, b2b: 0, combo: 0, perfect: false, attack: 0, cascade: false, ...more,
	});
	it('stops only for the loud ones', () => {
		expect(stopFor(clear({}), 1, 1)).toBe(0);
		expect(stopFor(clear({ lines: 4 }), 1, 1)).toBe(70);
		expect(stopFor(clear({ lines: 2, spin: 2 }), 1, 1)).toBe(60);
		expect(stopFor(clear({ lines: 2, spin: 1 }), 1, 1)).toBe(0);
		expect(stopFor(clear({ lines: 4, perfect: true }), 1, 1)).toBe(120);
		expect(stopFor({ t: 'broken', foe: 0, frames: 1 }, 1, 1)).toBe(110);
		expect(stopFor({ t: 'down', foe: 0, overkill: 0 }, 0, 1)).toBe(120);
		expect(stopFor({ t: 'down', foe: 0, overkill: 0 }, 2, 1)).toBe(0);
	});
	it('never stops with the shake turned off', () => {
		expect(stopFor(clear({ perfect: true }), 1, 0)).toBe(0);
	});
});

describe('palette', () => {
	it('carries the same numbers as tokens.css', () => {
		const css = readFileSync('src/styles/tokens.css', 'utf8');
		const token = (name: string) => Number.parseInt(css.match(new RegExp(`--${name}: #([0-9a-f]{6})`))![1]!, 16);
		for (const [name, value] of Object.entries(HEAT)) {
			const kebab = name.replace(/([a-z])(\d)/, '$1-$2').replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
			expect(token(kebab), name).toBe(value);
		}
		[...'iotszjlg'].forEach((form, i) => expect(token(`form-${form}`), form).toBe(FORMS[i]));
	});
});

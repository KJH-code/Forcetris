import { describe, expect, it } from 'vitest';
import type { Place } from '../src/core/types';
import { ember, haste, LAST } from '../src/foes/Bomb';
import { Effects } from '../src/stage/effects';
import { backdrop, room, survey } from '../src/stage/forge';
import { Ink } from '../src/stage/ink';
import { omen, OMEN, POUR, type Trap } from '../src/stage/places';
import type { StageLayout } from '../src/stage/types';

const MAX = 36000; // What index.ts gives the layer behind the cells.
const SIZES = [[320, 480], [390, 844], [844, 390], [1280, 800], [3840, 1600]] as const;
const TRAPS: Trap[] = [
	{ left: -1, since: 9 }, { left: 25, since: 9 }, { left: OMEN / 2, since: 9 }, { left: 0, since: 9 },
	{ left: 25, since: 0 }, { left: 25, since: 0.2 }, { left: 25, since: POUR },
];

function layout(w: number, h: number, foes: number): StageLayout {
	const cell = Math.floor(Math.min(h * 0.75, w * 1.4) / 20);
	const board = w > h ? { x: w * 0.3, y: h - cell * 21.5, w: cell * 10, h: cell * 20 } : { x: 10, y: h - cell * 24, w: cell * 10, h: cell * 20 };
	const size = w > h ? h * 0.4 : board.y * 0.8;
	const foe = (i: number) => (w > h ? { x: w * 0.6 + i * 40, y: board.y + board.h - size, w: size, h: size } : { x: w * 0.3 + i * 40, y: 8, w: size, h: size });
	return { board, hold: null, next: null, foes: Array.from({ length: foes }, (_, i) => foe(i)), duel: null };
}
const mood = (heat: number) => ({ time: 12.3, heat, under: heat, over: heat, flip: false });

describe('a place', () => {
	for (const place of [0, 1, 2, 3] as Place[])
		it(`fits in the ink at any size, and is all there: ${place}`, () => {
			const ink = new Ink(MAX);
			for (const [w, h] of SIZES)
				for (const trap of TRAPS)
					for (const still of [false, true])
						for (const foes of [0, 1, 3]) {
							ink.begin();
							room(ink, w, h, foes ? layout(w, h, foes) : null, 20, mood(1), place, { trap, fine: 2, still });
							expect(ink.count, `${w}x${h}`).toBeGreaterThan(200);
							expect(ink.count, `${w}x${h}`).toBeLessThan(MAX - 4000);
							for (let i = 0; i < ink.count; i++)
								if (!Number.isFinite(ink.floats[i * 3]!) || !Number.isFinite(ink.floats[i * 3 + 1]!)) throw new Error(`${w}x${h}: a corner nowhere`);
						}
		});
	it('stands still for whoever asked it to', () => {
		for (const place of [1, 2, 3] as Place[]) {
			const drawn = [3, 7.7].map((time) => {
				const ink = new Ink(MAX);
				// Without the fire, which has its own mind.
				room(ink, 1280, 800, null, 20, { ...mood(0), time }, place, { trap: TRAPS[0]!, fine: 2, still: true });
				return ink.count;
			});
			expect(drawn[0], String(place)).toBe(drawn[1]);
		}
	});
	it('has less floating about in it on a slow machine', () => {
		for (const place of [1, 3] as Place[]) {
			const [low, high] = [0, 2].map((fine) => {
				const ink = new Ink(MAX);
				room(ink, 390, 844, layout(390, 844, 1), 14, mood(0), place, { trap: TRAPS[0]!, fine, still: false });
				return ink.count;
			});
			expect(low, String(place)).toBeLessThan(high!);
		}
	});
	it('gives warning, and only so long before', () => {
		expect(omen({ left: -1, since: 9 })).toBe(0);
		expect(omen({ left: OMEN + 0.1, since: 9 })).toBe(0);
		expect(omen({ left: OMEN / 2, since: 9 })).toBeCloseTo(0.5);
		expect(omen({ left: 0, since: 9 })).toBe(1);
	});
	it('strikes from inside the page, whoever is there and nobody', () => {
		for (const [w, h] of SIZES)
			for (const foes of [0, 1, 3]) {
				const { mast, ladle, heart } = survey(w, h, foes ? layout(w, h, foes) : null, 20);
				for (const { x, y } of [mast, ladle, heart]) {
					expect(x).toBeGreaterThan(0);
					expect(x).toBeLessThan(w);
					expect(y).toBeGreaterThan(0);
					expect(y).toBeLessThan(h);
				}
			}
	});
	it('has its blow drawn from the first moment to the last', () => {
		const ink = new Ink(9000);
		for (const kind of ['bolt', 'ladle'] as const)
			for (const [w, h] of [[200, 300], [-80, 0], [0, 0]] as const) {
				const all = new Effects(2);
				all.spawn(kind, 100, 100, w, h, 1, 0.5, 0.1, 40, 30);
				for (let t = 0; t < 70; t++) {
					ink.begin();
					all.draw(ink);
					expect(ink.floats.subarray(0, ink.count * 3).filter((_, i) => i % 3 < 2).every(Number.isFinite), kind).toBe(true);
					all.step(1 / 60);
				}
				ink.begin();
				all.draw(ink);
				expect(ink.count).toBe(0);
			}
	});
	it('has its colour behind the cards too', () => {
		const seen = ([0, 1, 2, 3] as Place[]).map((place) => {
			const ink = new Ink(9000);
			backdrop(ink, 390, 844, 1, 0.5, place);
			return [...ink.words.subarray(0, 60)].filter((_, i) => i % 3 === 2).join();
		});
		expect(new Set(seen).size).toBe(4);
	});
});

describe('the bomb', () => {
	it('burns from the far end of its fuse to the neck', () => {
		const high = [1, 0.75, 0.5, 0.25, 0].map(ember);
		for (let i = 1; i < high.length; i++) expect(high[i]).not.toEqual(high[i - 1]);
		expect(ember(-1)).toEqual(ember(0));
		expect(ember(2)).toEqual(ember(1));
	});
	it('hurries at the end, and never strobes', () => {
		expect(haste(LAST - 1)).toBeGreaterThan(haste(LAST + 1));
		for (const s of [0, 1, 5, 10, 60, -1]) expect(haste(s)).toBeLessThan(3);
	});
});

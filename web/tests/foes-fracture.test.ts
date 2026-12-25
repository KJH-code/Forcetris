import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { wounded } from '../src/foes/Broken';
import { casting, drawn } from '../src/foes/cast';
import { FoeArt } from '../src/foes/FoeArt';
import { Crown, CROWN, seat } from '../src/foes/hoard';
import { area, chip, depth, fracture, lot, margin, type Point, type Ring, rings, sever, splits, thickness, within } from '../src/foes/fracture';

const numbers = Array.from({ length: 12 }, (_, i) => i + 1);
const FOES = ['c1', 'c2', 'c3'].flatMap((c) => ['s', 'k', 'm', 'b', 'r'].flatMap((kind) => numbers.map((n) => `${c}${kind}${n}`))).concat('vault').filter(drawn);
const inOrOn = (at: Point, ring: Ring, slack = 0.05) => within(at, ring) || margin(at, ring) < slack;
const total = (all: Ring[]) => all.reduce((sum, ring) => sum + area(ring), 0);

const PLATES: Record<string, Ring> = {
	square: [[0, 0], [60, 0], [60, 60], [0, 60]],
	thin: [[0, 0], [90, 0], [90, 9], [0, 9]],
	hollow: [[0, 0], [80, 0], [80, 80], [50, 80], [50, 25], [30, 25], [30, 80], [0, 80]],
	star: rings('M50 0L60 35L95 35L67 57L78 92L50 70L22 92L33 57L5 35L40 35z')[0]!,
};

describe('a plate', () => {
	for (const [name, plate] of Object.entries(PLATES)) {
		// In the middle, on a corner, on an edge, and nowhere near it.
		for (const spot of [[40, 15], plate[0]!, [plate[1]![0] / 2, 0], [-500, 900]] as Point[])
			it(`breaks from edge to edge: ${name}, struck at ${spot}`, () => {
				for (let n = 0; n < 6; n++) {
					const cut = fracture(plate, spot, lot(name, n))!;
					expect(cut).not.toBeNull();
					expect(area(cut.loose) + area(cut.fixed)).toBeCloseTo(area(plate), 1);
					expect(area(cut.loose)).toBeLessThanOrEqual(area(cut.fixed));
					for (const p of [...cut.path, ...cut.loose, ...cut.fixed, ...depth(cut, 1)]) expect(inOrOn(p, plate), String(p)).toBe(true);
					expect(margin(cut.path[0]!, plate)).toBeLessThan(0.01);
					expect(margin(cut.path.at(-1)!, plate)).toBeLessThan(0.01);
					expect(cut.path.length).toBeGreaterThan(2); // Never one straight line.
				}
			});
	}
	it('that is too small to break does not', () => {
		expect(fracture([[0, 0], [8, 0], [8, 8], [0, 8]], [4, 4], lot('a', 0))).toBeNull();
		expect(fracture([], [4, 4], lot('a', 0))).toBeNull();
	});
	it('lying across the cut gives with it, and one clear of it does not', () => {
		const { path } = fracture(PLATES.square!, [30, 30], lot('a', 1))!;
		const over = sever(PLATES.square!, path);
		expect(over.length).toBe(2);
		expect(total(over)).toBeCloseTo(3600, 0);
		expect(sever([[200, 200], [220, 200], [210, 220]], path)).toHaveLength(1);
	});
	it('loses a corner at the mouth and no more', () => {
		const { loose, path } = fracture(PLATES.square!, [30, 30], lot('a', 1))!;
		const left = chip(loose, path, 12)!;
		expect(area(left)).toBeLessThan(area(loose));
		expect(area(left)).toBeGreaterThan(area(loose) * 0.5);
	});
	it('is read off a path whatever way it is written', () => {
		expect(rings('M0 0h10v10l-10 0z')[0]).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
		expect(rings('M0 0L9 0L9 9zM20 20L30 20L30 30z')).toHaveLength(2);
		expect(area(rings('M0 0C0 10 10 10 10 0z')[0]!)).toBeGreaterThan(40);
		expect(rings('')).toEqual([]);
	});
});

describe('every foe', () => {
	it('is here', () => expect(FOES.length).toBe(47));

	it('comes apart without losing or gaining any iron', () => {
		for (const foe of FOES)
			for (const phase of [0, 1, 2]) {
				const role = casting(foe);
				const { parts, cuts } = wounded(foe, role, 0, phase, role.wounds.length);
				expect(cuts.length, `${foe} at ${phase}`).toBeGreaterThanOrEqual(3);
				for (const { before, after } of parts) {
					expect(Math.abs(total(after) - total(before)) / total(before), foe).toBeLessThan(0.01);
					expect(after.length).toBeGreaterThanOrEqual(before.length);
				}
				if (phase === 0) expect(cuts.some(({ wide }) => wide > 0), `${foe} never breaks`).toBe(true);
				for (const { plate, loose, fixed, path, wide } of cuts) {
					// Too thin to show a gap: whole, and only askew.
					expect(wide > 0, foe).toBe(splits(plate));
					if (wide) expect(thickness(plate) / wide).toBeGreaterThanOrEqual(4 - 1e-6);
					expect(area(loose) + area(fixed), foe).toBeCloseTo(area(plate), 0);
					for (const p of [...loose, ...fixed, ...path]) expect(inOrOn(p, plate), `${foe} ${p}`).toBe(true);
				}
			}
	}, 60_000);

	it('keeps its eyes, its fires and its seams', () => {
		const art = (foe: string, hurt: number) => renderToStaticMarkup(createElement(FoeArt, { foe, pose: 'idle', heat: 0, hurt }));
		const count = (html: string, name: string) => html.match(new RegExp(`class="[^"]*\\b_?${name}(?:_|")`, 'g'))?.length ?? 0;
		for (const foe of FOES)
			for (const name of ['eye', 'fire', 'seam']) expect(count(art(foe, 1), name), `${foe} ${name}`).toBe(count(art(foe, 0), name));
		expect(count(art('c1s1', 0), 'eye')).toBeGreaterThan(0);
	}, 60_000);

	it('breaks the same way every time, and each foe its own', () => {
		const first = (foe: string, n: number) => JSON.stringify(wounded(foe, casting(foe), 0, 0, n).cuts[0]?.path);
		// Each count is worked out from nothing, and a later wound only adds.
		for (const foe of FOES) {
			const paths = (n: number) => wounded(foe, casting(foe), 0, 0, n).cuts.map(({ path }) => JSON.stringify(path));
			for (const n of [1, 3]) expect(paths(5), foe).toEqual(expect.arrayContaining(paths(n)));
		}
		// The three golems are struck in the same places.
		expect(new Set(['c1s2', 'c3s6', 'c3s8'].map((foe) => first(foe, 1))).size).toBe(3);
	});

	it('can wear a crown, and stays on its sheet in it', () => {
		for (const foe of FOES)
			for (const phase of [0, 1, 2]) {
				const { at, wide, turn } = seat(foe, casting(foe), 0, phase);
				expect(at[0], foe).toBeGreaterThan(20);
				expect(at[0], foe).toBeLessThan(180);
				expect(at[1] - wide * CROWN, `${foe} at ${phase}`).toBeGreaterThan(-60);
				expect(at[1], `${foe} at ${phase}`).toBeLessThan(120);
				expect(Math.abs(turn)).toBeLessThanOrEqual(16);
			}
		const art = (crowned: boolean) => renderToStaticMarkup(createElement(FoeArt, { foe: 'c1s1', pose: 'idle', heat: 0, hurt: 0, crowned }));
		expect(art(true)).toContain('data-crowned');
		expect(art(false)).not.toContain('data-crowned');
		expect(renderToStaticMarkup(createElement(Crown, seat('c1s1', casting('c1s1'), 0, 0)))).toContain('path');
	});
});

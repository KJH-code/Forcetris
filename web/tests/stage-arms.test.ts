import { describe, expect, it } from 'vitest';
import { notesFor, type Swing } from '../src/audio/sound';
import { TRAVEL } from '../src/battle/fight';
import type { CoreEvent } from '../src/core/types';
import { damageEvent } from '../src/labs/stage/fake';
import { Arms, type Blow } from '../src/stage/arms';
import { type Arm, armOf, arrival, DRAWN, HIT, strandGap, strands } from '../src/stage/arsenal';
import { Effects, type FxKind } from '../src/stage/effects';
import { Ink } from '../src/stage/ink';
import { Sparks } from '../src/stage/sparks';

const ARMS: Arm[] = ['awl', 'chain', 'torch'];
const TIERS = [0, 1, 2, 3] as const;
const blow = (more: Partial<Blow>): Blow => ({
	arm: 'awl', tier: 1, foe: 0, weak: false, eaten: false, spin: 0, combo: 0,
	x: 380, y: 660, at: { x: 920, y: 420, w: 320, h: 360 }, cell: 33, seed: 5, spread: 330, ...more,
});
const FRAME = 1 / 60;

// Every step until it is over, and what was heard on which.
function run(one: Blow, set: Partial<Arms> = {}) {
	const arms = Object.assign(new Arms(), set);
	const ink = new Ink(36000);
	const lands: number[] = [];
	const lashes: number[] = [];
	let step = 0;
	let most = 0;
	let sound = true;
	arms.onLand = () => void lands.push(step);
	arms.onLash = () => void lashes.push(step);
	arms.swing(one);
	for (step = 1; step < 120; step++) {
		ink.begin();
		arms.throw(FRAME, ink);
		most = Math.max(most, ink.count);
		for (let i = 0; i < ink.count; i++) sound &&= Number.isFinite(ink.floats[i * 3]!) && Number.isFinite(ink.floats[i * 3 + 1]!);
	}
	return { lands, lashes, most, sound, left: ink.count };
}

describe('when a weapon gets there', () => {
	it('is when the page prints the number', () => {
		for (const tier of TIERS) expect(arrival(tier) * 1000).toBeCloseTo(TRAVEL[tier], 6);
	});
	it('is the very frame a fireball would have', () => {
		for (const tier of TIERS) {
			const sparks = new Sparks();
			const ink = new Ink(24000);
			let hammer = 0;
			let step = 1;
			sparks.onLand = () => void (hammer = step);
			sparks.bolt(0, 380, 660, 1080, 600, 0.2, HIT[tier].span, DRAWN, 10, tier, 0);
			for (; step < 120; step++) sparks.throw(FRAME, ink);
			expect(hammer).toBeGreaterThan(0);
			for (const arm of ARMS) {
				for (const more of [{}, { spin: 2 }, { combo: 12 }, { eaten: true }, { at: { x: 20, y: 40, w: 90, h: 80 } }]) {
					expect(run(blow({ arm, tier, ...more })).lands, `${arm} ${tier}`).toEqual([hammer]);
				}
			}
		}
	});
	it('still lands when it is on top of what it hits, has no size, or a frame is long', () => {
		for (const arm of ARMS) {
			for (const more of [{ x: 1080, y: 600 }, { at: { x: 400, y: 600, w: 0, h: 0 } }, { cell: 4 }]) {
				const { lands, sound, left } = run(blow({ arm, ...more }));
				expect([lands.length, sound, left], arm).toEqual([1, true, 0]);
			}
			const arms = new Arms();
			let landed = 0;
			arms.onLand = () => void landed++;
			arms.swing(blow({ arm, combo: 9 }));
			arms.throw(5, new Ink(9000));
			arms.throw(0.1, new Ink(9000));
			expect(landed).toBe(1);
		}
	});
	it('forgets what was in the air when the room does', () => {
		const arms = new Arms();
		let landed = 0;
		arms.onLand = () => void landed++;
		arms.swing(blow({}));
		arms.clear();
		arms.throw(1, new Ink(9000));
		expect(landed).toBe(0);
	});
});

describe('a chain', () => {
	it('grows a strand a link, up to five, and quickens', () => {
		expect([-1, 0, 1, 2, 4, 5, 99].map(strands)).toEqual([1, 1, 2, 3, 5, 5, 5]);
		for (let combo = 1; combo < 5; combo++) expect(strandGap(combo)).toBeLessThan(strandGap(combo - 1));
		expect(strandGap(99)).toBeGreaterThan(0.03);
	});
	it('lands the others after the first, and none on a shield', () => {
		expect(run(blow({ arm: 'chain' })).lashes).toEqual([]);
		const { lands, lashes } = run(blow({ arm: 'chain', combo: 9 }));
		expect(lashes).toHaveLength(4);
		expect(lashes[0]).toBeGreaterThan(lands[0]!);
		expect(run(blow({ arm: 'chain', combo: 9, eaten: true })).lashes).toEqual([]);
	});
});

it('leaves room in the layer it is drawn in, and the page clean after', () => {
	for (const arm of ARMS) {
		const { most, sound, left } = run(blow({ arm, tier: 3, spin: 2, combo: 9 }));
		expect(most, arm).toBeGreaterThan(0);
		expect(most, arm).toBeLessThan(12000);
		expect([sound, left]).toEqual([true, 0]);
	}
	const effects = new Effects(10);
	const ink = new Ink(9000);
	for (const kind of ['stab', 'thrust', 'scorch', 'lash'] as FxKind[]) effects.spawn(kind, 900, 400, 300, 340, 0.9, 3, 0.2, 3, 2, 33, 700);
	for (let i = 0; i < 5; i++) effects.spawn('coil', 900, 400, 300, 340, 0.9, i, 0.2, 3, 90 + i, 33, 700);
	for (let i = 0; i < 60; i++) {
		ink.begin();
		effects.draw(ink);
		expect(ink.count).toBeLessThan(8900);
		for (let v = 0; v < ink.count; v++) if (!Number.isFinite(ink.floats[v * 3]! + ink.floats[v * 3 + 1]!)) throw new Error('not a number');
		effects.step(FRAME);
	}
});

it('is cheaper on a slow phone, and holds still for who asked for that', () => {
	for (const arm of ['chain', 'torch'] as const) {
		const one = blow({ arm, tier: 3, combo: 9 });
		expect(run(one, { fine: 0.3 }).most, arm).toBeLessThan(run(one).most);
	}
	// Drawn at one moment and a hair later: nothing on it has turned or licked.
	const shape = (still: boolean) => {
		const arms = Object.assign(new Arms(), { still });
		const ink = new Ink(36000);
		arms.swing(blow({ arm: 'torch', eaten: true }));
		return [arrival(1) + 0.02, 0.03].map((dt) => (ink.begin(), arms.throw(dt, ink), [...ink.floats.slice(0, ink.count * 3)].map(Math.round)));
	};
	const [a, b] = shape(true);
	expect(b).toEqual(a);
	const [c, d] = shape(false);
	expect(d).not.toEqual(c);
});

describe('what a weapon sounds like', () => {
	const files = Object.keys(import.meta.glob('../src/audio/files/*.m4a')).map((path) => path.split('/').at(-1)!.slice(0, -4));
	const swing = (more: Partial<Swing>): Swing => ({ weapon: 'hammer', spin: 0, combo: 0, ...more });
	const heard = (event: CoreEvent, more: Partial<Swing>) => notesFor(event, 'battle', swing(more));

	it('is its own, and the hammer is what it always was', () => {
		for (const tier of TIERS) {
			const hit = damageEvent(50, tier);
			const was = notesFor(hit);
			expect(was[0]!.name).toBe('hit');
			for (const weapon of ['', 'hammer'] as const) expect(heard(hit, { weapon, spin: 2, combo: 7 })).toEqual(was);
			for (const weapon of ARMS) {
				const notes = heard(hit, { weapon });
				expect(notes[0]!.name).toBe(weapon);
				expect(files).toContain(weapon);
				// On time: nothing holds the first of it back.
				expect(notes[0]!.after ?? 0).toBe(0);
			}
		}
	});
	it('is only for what was thrown', () => {
		for (const from of ['burn', 'shatter', 'card', 'carry', 'riposte', 'opening'] as const) {
			const hit = damageEvent(50, 2, { from });
			for (const weapon of ARMS) expect(heard(hit, { weapon, combo: 4 })).toEqual(notesFor(hit));
		}
		const eaten = damageEvent(0, 1, { guarded: 40 });
		for (const weapon of ARMS) expect(heard(eaten, { weapon })).toEqual(notesFor(eaten));
	});
	it('climbs with a combo, a strand at a time, and stops climbing', () => {
		const chain = (combo: number) => heard(damageEvent(50, 1), { weapon: 'chain', combo }).filter(({ name }) => name === 'chain');
		for (let combo = 1; combo <= 10; combo++) expect(chain(combo)[0]!.rate).toBeGreaterThan(chain(combo - 1)[0]!.rate!);
		expect(chain(40)).toEqual(chain(10));
		for (const combo of [0, 1, 3, 9]) {
			expect(chain(combo).map(({ after }) => after)).toEqual(Array.from({ length: strands(combo) }, (_, i) => i * strandGap(combo)));
		}
	});
});

it('knows a weapon from a room without one', () => {
	expect([armOf(''), armOf('hammer'), armOf(undefined), armOf('awl')]).toEqual([null, null, null, 'awl']);
});

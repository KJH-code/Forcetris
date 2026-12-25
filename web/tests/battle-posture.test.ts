import { describe, expect, it } from 'vitest';
import { ARRIVE, Posture, type Stance } from '../src/battle/posture';
import type { CoreEvent } from '../src/core/types';
import { damageEvent } from '../src/labs/stage/fake';

const idle: Stance = { pose: 'idle', heat: 0, combo: 0, overdrive: false, towering: false };
const clear = (lines: number, spin = 0): CoreEvent =>
	({ t: 'clear', rows: [], cells: [], lines, form: 2, spin, b2b: 0, combo: 0, perfect: false, attack: 0, cascade: false }) as CoreEvent;

// [across, down, degrees, wide, tall]
const read = (body: Posture) => body.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number, number, number, number];
// How different two pictures are, near enough: percent, degrees and stretch.
const apart = (a: Posture | number[], b: number[]) =>
	(Array.isArray(a) ? a : read(a)).reduce((sum, n, i) => sum + Math.abs(n - b[i]!) * (i > 2 ? 100 : 1), 0);
const run = (body: Posture, ms: number, now = idle) => {
	for (let t = 0; t < ms; t += 16) body.step(16, now);
};

describe("a foe's body", () => {
	for (const wide of [true, false]) {
		const struck = (event: CoreEvent, mine = true, now = idle) => {
			const body = new Posture(wide, 0);
			run(body, 500, now);
			const before = read(body);
			body.hear(event, mine);
			return { body, before, by: apart(body, before) };
		};

		it(`is somewhere else in the very picture of the event (${wide ? 'beside' : 'above'} the board)`, () => {
			const events: CoreEvent[] = [
				damageEvent(200, 2), clear(4), { t: 'broken', foe: 0, frames: 250 }, { t: 'phase', foe: 0, phase: 1 },
				{ t: 'down', foe: 0, overkill: 0 }, { t: 'act', foe: 0, intent: 'strike', power: 4, frames: 0 }, { t: 'overdrive', on: true },
			];
			for (const event of events) expect(struck(event).by, event.t).toBeGreaterThan(20);
		});
		it('is hit harder by a harder hit', () => {
			const by = ([0, 1, 2, 3] as const).map((tier) => struck(damageEvent(10, tier)).by);
			for (let i = 1; i < 4; i++) expect(by[i]!).toBeGreaterThan(by[i - 1]! * 1.35);
			expect(struck(damageEvent(0, 2, { guarded: 50 })).by).toBeLessThan(by[2]! / 2);
		});
		it('throws itself at the board and is thrown from it', () => {
			const axis = wide ? 0 : 1;
			const towards = wide ? -1 : 1;
			const act = struck({ t: 'act', foe: 0, intent: 'smash', power: 8, frames: 0 });
			expect((read(act.body)[axis] - act.before[axis]) * towards).toBeGreaterThan(10);
			const hit = struck(damageEvent(300, 3));
			expect((read(hit.body)[axis] - hit.before[axis]) * towards).toBeLessThan(-10);
		});
	}

	it('stands as still as the room, and black while the page is in negative', () => {
		const body = new Posture(true, 0);
		body.hear({ t: 'overdrive', on: true }, false);
		body.step(0, idle);
		const [still, filter] = [body.transform, body.filter];
		for (let i = 0; i < 20; i++) body.step(0, idle);
		expect([body.transform, body.filter]).toEqual([still, filter]);
		expect(filter).toBe('brightness(0)');
		run(body, 270, { ...idle, overdrive: true });
		expect(body.dark).toBe(false);
		expect(body.filter).not.toBe('none'); // Lit for as long as it lasts.
	});
	it('does not get all the way back during a combo', () => {
		const rest = (combo: number) => {
			const body = new Posture(true, 0);
			let sum = 0;
			run(body, 2000, { ...idle, combo });
			for (let i = 0; i < 240; i++) {
				body.step(16, { ...idle, combo });
				sum += read(body)[0];
			}
			return sum / 240;
		};
		expect(rest(6)).toBeGreaterThan(rest(0) + 5);
		expect(rest(9)).toBeGreaterThan(rest(3) + 5);
	});
	it("keeps out of the others' business, but sees the light", () => {
		const body = new Posture(true, 0);
		const before = read(body);
		body.hear(damageEvent(300, 3), false);
		expect(apart(body, before)).toBe(0);
		body.hear(clear(1), false);
		expect(apart(body, before)).toBeGreaterThan(3);
	});
	it('comes home, and never blows up on a bad frame', () => {
		const body = new Posture(false, 0);
		for (let i = 0; i < 30; i++) body.hear(damageEvent(9999, 3), true);
		for (const ms of [100, 0, 1, 100, 33]) body.step(ms, idle);
		for (const n of read(body)) expect(Number.isFinite(n) && Math.abs(n) < 1000).toBe(true);
		run(body, 4000);
		expect(Math.abs(read(body)[1])).toBeLessThan(3);
	});
	it('is torn open by a blow, settles, and hangs open while it is stunned', () => {
		const body = new Posture(true, 0);
		expect(body.gaping).toBe(1);
		body.hear(damageEvent(100, 1), true);
		const small = body.gaping;
		const other = new Posture(true, 0);
		other.hear({ t: 'broken', foe: 0, frames: 250 }, true);
		expect(small).toBeGreaterThan(1.2);
		expect(other.gaping).toBeGreaterThan(small);
		run(other, 2000, { ...idle, pose: 'stunned' });
		expect(other.gaping).toBeCloseTo(1.5, 1);
		run(other, 2000);
		expect(other.gaping).toBeCloseTo(1, 1);
	});
	it('never stands quite still', () => {
		const body = new Posture(true, 0);
		run(body, 500);
		const at = read(body);
		run(body, 600);
		expect(apart(body, at)).toBeGreaterThan(4);
	});
});

describe('a body let in', () => {
	for (const wide of [true, false])
		it(`comes from the side the board is not on, and lands where it stands (${wide ? 'beside' : 'above'} it)`, () => {
			const body = new Posture(wide, 0);
			body.arrive();
			const [x] = read(body);
			expect(x).toBeGreaterThan(100);
			body.step(ARRIVE / 2, idle);
			expect(read(body)[0]).toBeLessThan(x);
			expect(read(body)[1]).toBeLessThan(0);
			run(body, ARRIVE);
			expect(Math.abs(read(body)[0])).toBeLessThan(10);
			run(body, 1500);
			expect(apart(body, [0, 0, 0, 1, 1])).toBeLessThan(20);
		});
	it('stands still in a frozen room', () => {
		const body = new Posture(true, 0);
		body.arrive();
		const before = body.transform;
		body.step(0, idle);
		expect(body.transform).toBe(before);
	});
});

describe('what the place does to it', () => {
	const strike = (id: 'lightning' | 'crucible' | 'heart', mine = true) => {
		const body = new Posture(true, 0);
		const before = read(body);
		body.hear({ t: 'device', id, foe: 0 }, mine);
		return { body, before };
	};
	it('is felt when it gets there, by whoever it was meant for', () => {
		const bolt = strike('lightning');
		expect(apart(bolt.body, bolt.before)).toBeGreaterThan(20);
		const pot = strike('crucible');
		expect(apart(pot.body, pot.before)).toBe(0);
		run(pot.body, 140);
		expect(apart(pot.body, pot.before)).toBeGreaterThan(20);
		const heart = strike('heart', false); // The whole room feels that one.
		expect(apart(heart.body, heart.before)).toBeGreaterThan(5);
		const other = strike('lightning', false);
		expect(apart(other.body, other.before)).toBe(0);
	});
});

describe('a thing', () => {
	it('neither paces nor laughs, and rattles when it is hit', () => {
		const box = new Posture(true, 0, true);
		for (const now of [idle, { ...idle, towering: true }]) {
			run(box, 700, now);
			expect(apart(box, [0, 0, 0, 1, 1])).toBeLessThan(0.5);
		}
		box.hear(damageEvent(200, 2), true);
		expect(apart(box, [0, 0, 0, 1, 1])).toBeGreaterThan(10);
		run(box, 3000);
		expect(apart(box, [0, 0, 0, 1, 1])).toBeLessThan(0.5);
	});
});

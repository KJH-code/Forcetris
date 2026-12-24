import { afterEach, describe, expect, it } from 'vitest';
import { clean, defaults } from '../src/app/settings';
import { arrange, stageLayout } from '../src/battle/layout';
import { chooseStage, pickStage } from '../src/battle/stagecraft';
import { drawn } from '../src/foes/cast';
import { ko } from '../src/i18n';
import { anatomy } from '../src/stage3d/foe';
import { Spring } from '../src/stage3d/math';
import { LOWEST, Pace } from '../src/stage3d/pace';

const EDGES = { t: 0, r: 0, b: 0, l: 0 };
afterEach(() => void chooseStage('2d'));

describe('which stage', () => {
	it('opens the deep one unless the machine has failed at it', () => {
		expect(pickStage('auto', false)).toBe('3d');
		expect(pickStage('auto', true)).toBe('2d');
	});
	it('is never overruled once it has been asked for by name', () => {
		expect(pickStage('3d', true)).toBe('3d');
		expect(pickStage('2d', false)).toBe('2d');
	});
	it('keeps the choice, and drops nonsense', () => {
		expect(clean({ view: '3d' }).view).toBe('3d');
		expect(clean({ view: '4d' }).view).toBe(defaults().view);
		expect(defaults().view).toBe('auto');
	});
	it('hands the other board of a duel to the stage that draws it', () => {
		for (const [w, h] of [[390, 844], [1440, 900]] as const) {
			chooseStage('2d');
			expect(stageLayout(arrange(w, h, EDGES, 'duel')).duel).toBeNull();
			chooseStage('3d');
			const at = arrange(w, h, EDGES, 'duel');
			expect(stageLayout(at).duel).toEqual(at.rival);
		}
	});
});

describe('when to draw less', () => {
	const run = (pace: Pace, ms: number, seconds: number) => {
		const said: string[] = [];
		for (let t = 0; t < seconds * 1000; t += ms) said.push(pace.feel(ms) ?? '');
		return said.filter(Boolean);
	};
	it('leaves a machine that keeps up alone', () => {
		for (const ms of [1000 / 60, 1000 / 120, 1000 / 144]) expect(run(new Pace(), ms, 30)).toEqual([]);
	});
	it('takes about as long to notice at five a second as at forty', () => {
		const first = (ms: number) => {
			const pace = new Pace();
			let t = 0;
			while (!pace.feel(ms)) t += ms;
			return t;
		};
		expect(first(200)).toBeLessThanOrEqual(1000);
		expect(first(25)).toBeLessThanOrEqual(1000);
	});
	it('gives up only with nothing left to give', () => {
		const pace = new Pace();
		const said = run(pace, 50, 12);
		expect(said.slice(0, LOWEST)).toEqual(Array(LOWEST).fill('lower'));
		expect(said[LOWEST]).toBe('worn');
		expect(pace.tier).toBe(LOWEST);
	});
	it('does not call a phone on a thirty-a-second diet slow', () => {
		const pace = new Pace();
		expect(run(pace, 1000 / 30, 60)).not.toContain('worn');
		expect(pace.tier).toBeLessThanOrEqual(1);
	});
	it('is not fooled by one long picture, or by a tab coming back', () => {
		const pace = new Pace();
		for (let i = 0; i < 40; i++) {
			expect(pace.feel(i % 10 ? 16.7 : 90)).toBeNull();
			expect(pace.feel(4000)).toBeNull();
			expect(pace.feel(0)).toBeNull();
		}
	});
});

describe('springs', () => {
	it('come to rest however long a picture takes', () => {
		for (const dt of [1 / 144, 1 / 60, 1 / 20, 1 / 10]) {
			const spring = new Spring(27, 0.24);
			spring.v = 30;
			let most = 0;
			for (let t = 0; t < 3; t += dt) most = Math.max(most, Math.abs(spring.step(dt)));
			expect(most).toBeLessThan(2);
			expect(Math.abs(spring.x)).toBeLessThan(0.01);
		}
		const still = new Spring(10, 0.5, 3);
		expect(still.step(0)).toBe(3);
	});
});

describe('bodies', () => {
	it('has one for every foe there is, whole numbers all through', () => {
		for (const id of Object.keys(ko).flatMap((key) => /^stage\.(\w+)\.name$/.exec(key)?.[1] ?? []).filter(drawn)) {
			const body = anatomy(id);
			expect(body.width, id).toBeGreaterThan(0.1);
			expect(body.height, id).toBeGreaterThan(0.1);
			const at = body.geometry.attributes.position!.array;
			expect(at.length, id).toBeGreaterThan(300);
			expect(at.every(Number.isFinite), id).toBe(true);
			expect(body.bones.filter((bone) => bone.role === 'chunk').length, id).toBeGreaterThan(2);
		}
	}, 60000);
	it('gives a boss another body under its shell', () => {
		const [a, b] = [anatomy('c1s8', 0, 0), anatomy('c1s8', 0, 1)];
		expect(a).not.toBe(b);
		expect(anatomy('c1s8', 0, 1)).toBe(b);
	});
});

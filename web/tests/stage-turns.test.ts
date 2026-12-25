import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Posture, type Stance } from '../src/battle/posture';
import type { CoreEvent } from '../src/core/types';
import { cracks, FLAMES, perches } from '../src/foes/Ails';
import { drawn } from '../src/foes/cast';
import { extent, FoeArt } from '../src/foes/FoeArt';
import { ko } from '../src/i18n';
import { damageEvent } from '../src/labs/stage/fake';
import { Flames } from '../src/stage3d/flames';
import { anatomy, Foe } from '../src/stage3d/foe';
import { Dice } from '../src/stage3d/math';

const ALL = Object.keys(ko).flatMap((key) => /^stage\.(\w+)\.name$/.exec(key)?.[1] ?? []).filter(drawn);
const TURNERS = ALL.filter((foe) => /[bm]\d$|c1s8|c2s8|c3s9/.test(foe)).map((foe) => [foe, /m\d$/.test(foe) ? 2 : 3] as const);
const around = { piece: new Vector3(0, 10, 0), over: 0, stack: 5 };
const live = (foe: Foe, seconds: number, step = 1 / 60) => {
	for (let t = 0; t < seconds; t += step) foe.step(step, around);
};
const sound = (foe: Foe) => foe.body.bones.every((_, i) => foe.boneMatrix(i).elements.every(Number.isFinite));

// Which squares of the sheet have iron or fire on them, seen from the front.
function outline(foe: string, phase: number): Set<number> {
	const { geometry } = anatomy(foe, 0, phase);
	const at = geometry.attributes.position!;
	const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
	const out = new Set<number>();
	for (let i = 0; i + 2 < at.count; i += 3) {
		a.fromBufferAttribute(at, i);
		b.fromBufferAttribute(at, i + 1);
		c.fromBufferAttribute(at, i + 2);
		for (let u = 0; u <= 6; u++)
			for (let v = 0; v <= 6 - u; v++) {
				const w = 6 - u - v;
				out.add(Math.floor((a.x * u + b.x * v + c.x * w) / 6 + 40) * 200 + Math.floor((a.y * u + b.y * v + c.y * w) / 6 + 20));
			}
	}
	return out;
}

describe('a foe that turns', () => {
	it('is every boss and every one before a boss', () => expect(TURNERS.length).toBe(18));

	it('has another outline in each phase, in the still alone', () => {
		for (const [foe, phases] of TURNERS) {
			const seen = Array.from({ length: phases }, (_, phase) => outline(foe, phase));
			for (let i = 0; i < phases; i++)
				for (let j = i + 1; j < phases; j++) {
					const [p, q] = [seen[i]!, seen[j]!];
					const both = [...p].filter((one) => q.has(one)).length;
					expect(1 - both / (p.size + q.size - both), `${foe}: ${i} and ${j}`).toBeGreaterThan(0.12);
				}
		}
	}, 60_000);

	it('grows something in each of them, on both stages', () => {
		for (const [foe, phases] of TURNERS)
			for (let phase = 0; phase < phases; phase++) {
				const grown = anatomy(foe, 0, phase).bones.some((bone) => bone.fresh);
				const html = renderToStaticMarkup(createElement(FoeArt, { foe, pose: 'idle', heat: 0, hurt: 0, phase }));
				expect(grown, `${foe} at ${phase}`).toBe(phase > 0);
				expect(html.includes(`data-grown="${phase}"`), `${foe} at ${phase}`).toBe(phase > 0);
				expect(extent(foe, 0, phase).every((n) => Number.isFinite(n) && n < 290), foe).toBe(true);
			}
	}, 60_000);

	it('has no two parts of one name', () => {
		const said = vi.spyOn(console, 'error').mockImplementation(() => {});
		for (const [foe, phases] of TURNERS)
			for (let phase = 0; phase < phases; phase++)
				for (const hurt of [0, 1]) renderToStaticMarkup(createElement(FoeArt, { foe, pose: 'idle', heat: 0, hurt, phase }));
		expect(said.mock.calls.map(String)).toEqual([]);
		said.mockRestore();
	}, 60_000);

	it('joined halfway stands there as it is, with nothing still to come out', () => {
		for (const [name, phases] of TURNERS) {
			const foe = new Foe(name, 3, 0, phases - 1, 1);
			foe.stand();
			foe.step(1 / 60, around);
			expect(foe.state, name).toBe('idle');
			for (let i = 0; i < foe.body.bones.length; i++) if (foe.body.bones[i]!.fresh) expect(foe.gone(i), name).toBe(false);
			foe.dispose();
		}
	}, 60_000);

	it('comes out of the shell within the two seconds it reels, and roars once', () => {
		const old = new Foe('c1s8', 1);
		old.stand();
		const foe = new Foe('c1s8', 2, 0, 1, 0.5);
		let roars = 0;
		foe.onRoar = () => roars++;
		foe.mimic(old);
		old.shed();
		foe.turn();
		foe.step(1 / 60, around);
		const fresh = foe.body.bones.flatMap((bone, i) => (bone.fresh && bone.parent < 0 ? [i] : []));
		expect(fresh.length).toBeGreaterThan(0);
		expect(fresh.every((i) => foe.gone(i))).toBe(true);
		live(foe, 2);
		live(old, 2);
		expect([foe.state, roars]).toEqual(['idle', 1]);
		expect(fresh.every((i) => !foe.gone(i))).toBe(true);
		expect(sound(foe) && sound(old)).toBe(true);
	});
});

describe('whatever comes, in whatever order', () => {
	const acts: ((foe: Foe, dice: Dice) => void)[] = [
		(foe) => foe.turn(), (foe) => foe.swell(0.3), (foe) => foe.split(new Vector3(0, 6, 3)), (foe) => foe.shatter(3), (foe) => foe.reel(0),
		(foe) => foe.parry(), (foe) => foe.flatten(), (foe) => foe.die(), (foe) => foe.shed(), (foe) => foe.crumble(9, 20), (foe) => foe.hit(new Vector3(1, 5, 3), 1),
		(foe) => foe.setHp(0), (foe) => foe.setHp(0.4), (foe) => foe.wind(0.5), (foe) => foe.wind(null), (foe) => foe.settle(),
		(foe, dice) => Object.assign(foe.ails, { burn: dice.next(), crack: dice.next() * 2, counter: Math.round(dice.next()), rage: Math.round(dice.next()) }),
	];
	it('a body stays a body, fallen or not', () => {
		for (let seed = 1; seed <= 24; seed++) {
			const dice = new Dice(seed);
			const foe = new Foe(TURNERS[seed % TURNERS.length]![0], seed, 0, seed % 2, 0.5);
			for (let i = 0; i < 40; i++) {
				acts[Math.floor(dice.next() * acts.length)]!(foe, dice);
				live(foe, dice.next() * 0.3, dice.next() < 0.2 ? 0.1 : 1 / 60);
			}
			expect(sound(foe), `seed ${seed}`).toBe(true);
			foe.dispose();
		}
	}, 60_000);
	it('the page thrown by it keeps its feet', () => {
		const events: CoreEvent[] = [
			{ t: 'phase', foe: 0, phase: 2 }, { t: 'phase', foe: 0, phase: 1 }, { t: 'shatter', foe: 0, amount: 90 }, { t: 'countered', foe: 0, rows: 0 },
			{ t: 'broken', foe: 0, frames: 0 }, { t: 'down', foe: 0, overkill: 0 }, { t: 'act', foe: 0, intent: 'rage', power: 0, frames: 0 },
			{ t: 'act', foe: 0, intent: 'counter', power: 0, frames: 0 }, damageEvent(5, 0, { from: 'burn' }), damageEvent(300, 3, { from: 'shatter' }),
		];
		const dice = new Dice(5);
		const body = new Posture(true, 0);
		const now: Stance = { pose: 'idle', heat: 0, combo: 0, overdrive: false, towering: false };
		for (let i = 0; i < 400; i++) {
			body.hear(events[Math.floor(dice.next() * events.length)]!, true);
			body.step(dice.next() * 100, { ...now, fury: dice.next(), rage: dice.next() < 0.5, counter: dice.next() < 0.3 });
			expect(body.transform + body.filter).not.toMatch(/NaN|Infinity/);
		}
	});
	it('fire biting is not a blow', () => {
		const now: Stance = { pose: 'idle', heat: 0, combo: 0, overdrive: false, towering: false };
		const thrown = (event: CoreEvent) => {
			const body = new Posture(true, 0);
			body.step(16, now);
			const before = body.transform;
			body.hear(event, true);
			return body.transform !== before;
		};
		expect(thrown(damageEvent(18, 0, { from: 'burn' }))).toBe(false);
		expect(thrown(damageEvent(18, 0))).toBe(true);
	});
});

describe('fire and cracks', () => {
	it('have somewhere to be on every foe', () => {
		for (const foe of ALL) {
			expect(perches(foe, 0, 0).length, foe).toBeGreaterThan(3);
			expect(perches(foe, 0, 0).length, foe).toBeLessThanOrEqual(FLAMES);
			expect(cracks(foe, 0, 0).length, foe).toBeGreaterThan(4);
			for (const { pit, core } of cracks(foe, 0, 0)) expect(pit + core).not.toMatch(/NaN|Infinity/);
		}
	}, 60_000);
	it('are drawn as strongly as they are, and not at all at nothing', () => {
		const art = (burn: number, crack: number) => renderToStaticMarkup(createElement(FoeArt, { foe: 'c1s2', pose: 'idle', heat: 0, hurt: 0, burn, crack }));
		const count = (html: string) => html.match(/--lag/g)?.length ?? 0;
		expect(art(0, 0)).toBe(art(-1, NaN));
		expect(count(art(0, 0))).toBe(0);
		expect(count(art(0.2, 0))).toBeLessThan(count(art(0.6, 0)));
		expect(count(art(0.6, 0))).toBeLessThan(count(art(1, 0)));
		expect(count(art(5, 0))).toBe(count(art(1, 0)));
		const long = [0.2, 0.4, 0.6, 0.8].map((crack) => art(0, crack).length);
		for (let i = 1; i < 4; i++) expect(long[i]!).toBeGreaterThan(long[i - 1]!);
	});
	it('go out over the page and past a wall never', () => {
		const flames = new Flames(1);
		const foe = new Foe('c1s2', 1);
		foe.stand();
		foe.mesh.updateMatrixWorld(true);
		foe.wall = () => 3;
		for (let i = 0; i < 60; i++) {
			flames.begin();
			flames.burn(0, foe, 1, 1 / 60, () => {});
		}
		expect(flames.mesh.visible).toBe(true);
		const at = flames.mesh.geometry.attributes.iP!;
		for (let i = 0; i < at.count; i++) if (at.getW(i) > 0) expect(at.getX(i)).toBeGreaterThanOrEqual(3);
		for (let i = 0; i < 240; i++) {
			flames.begin();
			flames.burn(0, foe, 0, 1 / 60, () => {});
		}
		expect(flames.mesh.visible).toBe(false);
	});
});

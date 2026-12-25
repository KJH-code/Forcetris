import { describe, expect, it } from 'vitest';
import { STEP, Stepper } from '../src/app/loop';

// A room that stops at the end of each of its frames, the way the core does.
function room() {
	const seen = { ms: 0, frames: 0 };
	const go = (ms: number) => {
		const ran = Math.min(ms, STEP - (seen.ms % STEP));
		seen.ms += ran;
		if (seen.ms % STEP === 0) seen.frames++;
		return ran;
	};
	return { seen, stepper: new Stepper(go) };
}
function play(rate: number, seconds: number) {
	const { seen, stepper } = room();
	const pictures = Math.round(rate * seconds);
	for (let i = 0; i < pictures; i++) stepper.run(1000 / rate);
	return seen;
}

describe('the clock', () => {
	it('is the same game on every screen', () => {
		for (const rate of [30, 60, 75, 120, 144, 240]) {
			const seen = play(rate, 10);
			expect(Math.abs(seen.ms - 10_000), `${rate}Hz`).toBeLessThanOrEqual(1);
			expect(Math.abs(seen.frames - 500), `${rate}Hz`).toBeLessThanOrEqual(1);
		}
	});

	it('has the room at the very ms it is asked for', () => {
		const { seen, stepper } = room();
		let t = 0;
		for (const step of [3.3, 16.7, 0.4, 7, 41.9, 2.2]) {
			stepper.run(step);
			t += step;
			expect(seen.ms).toBe(Math.floor(t + 1e-6));
		}
	});

	it('runs nothing while it is held', () => {
		const { seen, stepper } = room();
		stepper.hold(100);
		for (let i = 0; i < 9; i++) stepper.run(10);
		expect(seen.ms).toBe(0);
		expect(stepper.still).toBe(true);
		stepper.run(10 + STEP);
		expect(seen.frames).toBe(1);
	});

	it('does not catch up on the time a tab was away', () => {
		const { seen, stepper } = room();
		stepper.run(60_000);
		expect(seen.ms).toBeLessThanOrEqual(100);
	});

	it('saves nothing up for a room that does not run', () => {
		let open = false;
		let ms = 0;
		const stepper = new Stepper((want) => (open ? ((ms += want), want) : 0));
		for (let i = 0; i < 50; i++) stepper.run(16);
		open = true;
		stepper.run(5);
		expect(ms).toBe(5);
	});

	it('keeps the picture between two frames', () => {
		const { seen, stepper } = room();
		for (const ms of [0, -5, 7, 13, 19, 100, Number.EPSILON, 4.5]) {
			stepper.run(ms);
			expect(stepper.alpha).toBeGreaterThanOrEqual((seen.ms % STEP) / STEP);
			expect(stepper.alpha).toBeLessThanOrEqual(1);
		}
		expect(stepper.alpha).toBeCloseTo(((139 + 4.5) % STEP) / STEP);
	});
});

import { describe, expect, it } from 'vitest';
import { STEP, Stepper } from '../src/app/loop';

// Plays `seconds` at a refresh rate; `stops` says which frames freeze it.
function play(rate: number, seconds: number, stops: Record<number, number> = {}) {
	let frames = 0;
	const stepper = new Stepper(() => stops[++frames] ?? 0);
	const pictures = Math.round(rate * seconds);
	for (let i = 0; i < pictures; i++) stepper.run(1000 / rate);
	return frames;
}

describe('the clock', () => {
	it('is the same game on every screen', () => {
		for (const rate of [30, 60, 75, 120, 144, 240]) expect(Math.abs(play(rate, 10) - 500), `${rate}Hz`).toBeLessThanOrEqual(1);
		expect(play(60, 10)).toBe(play(144, 10));
	});

	it('loses exactly the length of a stop, at any rate', () => {
		const stops = { 100: 120, 300: 80 };
		for (const rate of [60, 144]) expect(Math.abs(play(rate, 10, stops) - 490), `${rate}Hz`).toBeLessThanOrEqual(1);
	});

	it('runs nothing while it is held', () => {
		let frames = 0;
		const stepper = new Stepper(() => (++frames, 0));
		stepper.hold(100);
		for (let i = 0; i < 9; i++) stepper.run(10);
		expect(frames).toBe(0);
		expect(stepper.still).toBe(true);
		stepper.run(10 + STEP);
		expect(frames).toBe(1);
	});

	it('does not catch up on the time a tab was away', () => {
		let frames = 0;
		new Stepper(() => (++frames, 0)).run(60_000);
		expect(frames).toBeLessThanOrEqual(5);
	});

	it('answers a key at once and pays the time back', () => {
		let frames = 0;
		const stepper = new Stepper(() => (++frames, 0));
		stepper.run(5);
		stepper.nudge();
		expect(frames).toBe(1);
		// A burst does not run the game ahead of the clock.
		for (let i = 0; i < 10; i++) stepper.nudge();
		expect(frames).toBe(1);
		for (let i = 0; i < 59; i++) stepper.run(16.6667);
		expect(Math.abs(frames - 49)).toBeLessThanOrEqual(1);
	});

	it('keeps the picture between two frames', () => {
		const stepper = new Stepper(() => 0);
		for (const ms of [0, -5, 7, 13, 19, 100, Number.EPSILON]) {
			stepper.run(ms);
			expect(stepper.alpha).toBeGreaterThanOrEqual(0);
			expect(stepper.alpha).toBeLessThanOrEqual(1);
		}
	});
});

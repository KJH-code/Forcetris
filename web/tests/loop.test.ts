import { describe, expect, it } from 'vitest';
import { STEP, Stepper } from '../src/app/loop';

function play(rate: number, seconds: number) {
	let frames = 0;
	const stepper = new Stepper(() => void ++frames);
	const pictures = Math.round(rate * seconds);
	for (let i = 0; i < pictures; i++) stepper.run(1000 / rate);
	return frames;
}

describe('the clock', () => {
	it('is the same game on every screen', () => {
		for (const rate of [30, 60, 75, 120, 144, 240]) expect(Math.abs(play(rate, 10) - 500), `${rate}Hz`).toBeLessThanOrEqual(1);
		expect(play(60, 10)).toBe(play(144, 10));
	});

	it('runs nothing while it is held', () => {
		let frames = 0;
		const stepper = new Stepper(() => void ++frames);
		stepper.hold(100);
		for (let i = 0; i < 9; i++) stepper.run(10);
		expect(frames).toBe(0);
		expect(stepper.still).toBe(true);
		stepper.run(10 + STEP);
		expect(frames).toBe(1);
	});

	it('does not catch up on the time a tab was away', () => {
		let frames = 0;
		new Stepper(() => void ++frames).run(60_000);
		expect(frames).toBeLessThanOrEqual(5);
	});

	it('answers a key at once and pays the time back', () => {
		let frames = 0;
		const stepper = new Stepper(() => void ++frames);
		stepper.run(5);
		stepper.nudge();
		expect(frames).toBe(1);
		// Nor does the second of two quick ones wait for the first.
		stepper.nudge();
		expect(frames).toBe(2);
		// But a burst does not run the game ahead of the clock.
		for (let i = 0; i < 10; i++) stepper.nudge();
		expect(frames).toBe(2);
		for (let i = 0; i < 59; i++) stepper.run(16.6667);
		expect(Math.abs(frames - 49)).toBeLessThanOrEqual(1);
	});

	it('gives a key that had to wait the first frame there is', () => {
		let frames = 0;
		const stepper = new Stepper(() => void ++frames);
		stepper.run(5);
		for (let i = 0; i < 3; i++) stepper.nudge();
		expect(frames).toBe(2); // 35 ms ahead of the clock.
		stepper.run(16);
		expect(frames).toBe(3);
		// And nothing goes on asking once it has had it.
		stepper.run(5);
		expect(frames).toBe(3);
	});

	it('keeps the picture between two frames', () => {
		const stepper = new Stepper(() => {});
		for (const ms of [0, -5, 7, 13, 19, 100, Number.EPSILON]) {
			stepper.run(ms);
			expect(stepper.alpha).toBeGreaterThanOrEqual(0);
			expect(stepper.alpha).toBeLessThanOrEqual(1);
		}
	});
});

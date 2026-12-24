import { beforeEach, describe, expect, it } from 'vitest';
import { Touch } from '../src/input/touch';

let said: string[];
let touch: Touch;

beforeEach(() => {
	said = [];
	touch = new Touch({
		step: (side) => said.push(side < 0 ? 'left' : 'right'),
		tap: (x) => said.push(`tap ${x}`),
		soft: (on) => said.push(on ? 'soft' : 'soft off'),
		hard: () => said.push('HARD'),
		hold: () => said.push('HOLD'),
	}, 26);
});

// A straight pull in `ms`, one sample every eight, ending with a lift.
function pull(from: [number, number], to: [number, number], ms: number, { id = 1, t = 0, lift = true } = {}) {
	const n = Math.max(1, Math.round(ms / 8));
	touch.down(id, ...from, t);
	for (let i = 1; i <= n; i++) {
		touch.move(id, from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n, t + (ms * i) / n);
		touch.tick(t + (ms * i) / n);
	}
	if (lift) touch.up(id, ...to, t + ms);
}
const count = (what: string) => said.filter((one) => one === what).length;

describe('a thumb', () => {
	it('taps where it lands', () => {
		pull([300, 500], [304, 503], 90);
		expect(said).toEqual(['tap 300']);
	});
	it('does not tap when it rests', () => {
		pull([300, 500], [301, 500], 600);
		expect(said).toEqual([]);
	});

	it('moves one column for one column, and the first one early', () => {
		pull([200, 500], [214, 500], 60);
		expect(said).toEqual(['right']);
		said = [];
		pull([200, 500], [200 - 26 * 4, 506], 300);
		expect(said).toEqual(Array(4).fill('left'));
	});
	it('misses no column of a very fast swipe', () => {
		touch.down(1, 60, 500, 0);
		touch.move(1, 60 + 26 * 7, 500, 16);
		touch.up(1, 60 + 26 * 7, 500, 20);
		expect(count('right')).toBe(7);
	});
	it('does not flicker between two columns', () => {
		touch.down(1, 200, 500, 0);
		touch.move(1, 214, 500, 20);
		for (let i = 0; i < 20; i++) touch.move(1, i % 2 ? 211 : 215, 500, 30 + i * 16);
		expect(said).toEqual(['right']);
	});

	it('throws a piece down with a flick', () => {
		pull([200, 400], [206, 540], 100);
		expect(said).toEqual(['HARD']);
	});
	it('throws after lining up in the same stroke', () => {
		pull([200, 400], [252, 402], 250, { lift: false });
		for (let i = 1; i <= 10; i++) touch.move(1, 252 + i, 402 + i * 14, 250 + i * 8);
		touch.up(1, 262, 542, 330);
		expect(said).toEqual(['right', 'right', 'HARD']);
	});
	it('holds with a flick up', () => {
		pull([200, 500], [196, 380], 100);
		expect(said).toEqual(['HOLD']);
	});

	it('drops softly while it is dragged down, and stops when it lifts', () => {
		pull([200, 400], [203, 520], 700);
		expect(said).toEqual(['soft', 'soft off']);
	});
	it('lets the soft drop go when it is pulled back up', () => {
		pull([200, 400], [200, 480], 500, { lift: false });
		for (let i = 1; i <= 10; i++) touch.move(1, 200, 480 - i * 6, 500 + i * 30);
		expect(said).toEqual(['soft', 'soft off']);
	});

	// The mistake that costs a game: a piece thrown that nobody threw.
	describe('never throws a piece by accident', () => {
		const never: [string, [number, number], [number, number], number][] = [
			['a diagonal', [150, 400], [260, 510], 110],
			['a fast swipe sideways that sags', [100, 500], [260, 545], 110],
			['a short jerk down', [200, 400], [201, 430], 40],
			['a brisk drag down', [200, 400], [200, 520], 260],
			['a slow long drag', [200, 200], [200, 700], 1200],
		];
		for (const [name, from, to, ms] of never)
			it(name, () => {
				pull(from, to, ms);
				expect(count('HARD')).toBe(0);
				expect(count('soft')).toBe(count('soft off'));
			});
		it('a flick that was thought better of', () => {
			pull([200, 400], [200, 520], 90, { lift: false });
			touch.up(1, 200, 520, 400);
			expect(count('HARD')).toBe(0);
		});
		it('a pinch', () => {
			touch.down(1, 200, 400, 0);
			touch.down(2, 200, 420, 4);
			for (let i = 1; i <= 10; i++) {
				touch.move(1, 200, 400 - i * 14, i * 9);
				touch.move(2, 200, 420 + i * 14, i * 9);
			}
			touch.up(1, 200, 260, 90);
			touch.up(2, 200, 560, 92);
			expect(said).toEqual([]);
		});
		it('a touch the system took away', () => {
			pull([200, 400], [200, 540], 90, { lift: false });
			touch.cancel(1);
			expect(count('HARD')).toBe(0);
		});
	});

	it('turns with one finger while the other slides', () => {
		pull([80, 500], [80 + 26 * 2, 500], 200, { lift: false });
		touch.down(2, 330, 520, 210);
		touch.up(2, 331, 520, 280);
		touch.move(1, 80 + 26 * 3, 500, 300);
		expect(said).toEqual(['right', 'right', 'tap 330', 'right']);
	});
	it('lets everything go when the room does', () => {
		pull([200, 400], [200, 500], 600, { lift: false });
		touch.releaseAll();
		touch.up(1, 200, 640, 640);
		expect(said).toEqual(['soft', 'soft off']);
	});
	it('ignores a finger it never saw land', () => {
		touch.move(9, 10, 10, 0);
		touch.up(9, 10, 300, 20);
		expect(said).toEqual([]);
	});
});

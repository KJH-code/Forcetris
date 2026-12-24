import type { RunState } from '../core/types';

const ROWS = 6;
const OIL = { hot: 14, frost: 16 } as const;

// What a coat of oil costs on the road. The state only carries prices while
// a forge is open, so this repeats campaign::priced: eight percent a row
// climbed, integer arithmetic, never past three times the door price.
export function oilPrice(oil: 'hot' | 'frost', run: RunState): number {
	const base = OIL[oil];
	const rows = (run.endless ? run.ring : run.chapter) * ROWS + run.depth;
	return Math.min(base + Math.floor((base * 8 * rows) / 100), base * 3);
}

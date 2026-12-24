export const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

// How far `to` is from `from` when looking along (dx, dy); Infinity when it
// is not that way at all. Drifting sideways costs more than going far, so a
// column is walked down before it is left.
export function reach(from: Box, to: Box, dx: number, dy: number): number {
	const along = dx
		? dx * ((to.left + to.right) / 2 - (from.left + from.right) / 2)
		: dy * ((to.top + to.bottom) / 2 - (from.top + from.bottom) / 2);
	if (along <= 1) return Infinity;
	const gap = dx
		? Math.max(0, to.top - from.bottom, from.top - to.bottom)
		: Math.max(0, to.left - from.right, from.left - to.right);
	// Boxes that share the whole line still sit beside, not beyond.
	const beside = dx
		? Math.min(from.right, to.right) - Math.max(from.left, to.left)
		: Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top);
	return along + gap * 3 + (beside > 8 ? 4000 : 0);
}

export function nearest(
	root: HTMLElement,
	from: HTMLElement | null,
	dx: number,
	dy: number,
): HTMLElement | null {
	const all = [...root.querySelectorAll<HTMLElement>('button, input')].filter((one) => {
		const box = one.getBoundingClientRect();
		return !(one as HTMLButtonElement).disabled && box.width > 0 && box.height > 0;
	});
	if (!from) return all.find((one) => one.dataset.main) ?? all[0] ?? null;
	const here = from.getBoundingClientRect();
	let best: HTMLElement | null = null;
	let least = Infinity;
	for (const one of all) {
		if (one === from) continue;
		const cost = reach(here, one.getBoundingClientRect(), dx, dy);
		if (cost < least) {
			least = cost;
			best = one;
		}
	}
	return best;
}

// Whether the page this is on is giving way to another, or has only just
// come: what is pressed then was meant for something else.
export const moving = (one: Element) => !!one.closest('[inert], [data-moving]');

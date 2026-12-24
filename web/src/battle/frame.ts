import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CoreEvent } from '../core/types';
import type { Rect } from '../stage/types';
import type { Fight } from './fight';

export const place = ({ x, y, w, h }: Rect): CSSProperties => ({ left: x, top: y, width: w, height: h });

// Runs for every picture. What it writes goes straight to the element.
export function useFrame(fight: Fight, draw: (dt: number) => void): void {
	const now = useRef(draw);
	now.current = draw;
	useLayoutEffect(() => {
		now.current(0);
		return fight.onFrame((dt) => now.current(dt));
	}, [fight]);
}

export function useEvents(fight: Fight, hear: (event: CoreEvent) => void): void {
	const now = useRef(hear);
	now.current = hear;
	useEffect(() => fight.onEvent((event) => now.current(event)), [fight]);
}

// A handful of plain values read off every picture. React hears about it
// only when one of them is different.
export function useRead<T extends Record<string, unknown>>(fight: Fight, read: () => T): T {
	const [seen, setSeen] = useState(read);
	const last = useRef(seen);
	useFrame(fight, () => {
		const next = read();
		for (const key in next) {
			if (next[key] !== last.current[key]) {
				last.current = next;
				setSeen(next);
				return;
			}
		}
	});
	return seen;
}

export function write(element: HTMLElement | null, text: string): void {
	if (element && element.textContent !== text) element.textContent = text;
}

export function fill(element: HTMLElement | null, part: number): void {
	if (element) element.style.transform = `scaleX(${Math.min(1, Math.max(0, part)).toFixed(4)})`;
}

const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const calm = () => still?.matches ?? false;

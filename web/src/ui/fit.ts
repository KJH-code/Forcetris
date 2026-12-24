import type { CSSProperties } from 'react';

// How wide the longest word is, in ems of the display face. A headline sizes
// itself by it (--word), so that a long English word shrinks instead of
// snapping in two.
export function fit(text: string): CSSProperties {
	const widths = text
		.split(/\s+/)
		.map((word) => [...word].reduce((sum, letter) => sum + (letter > '\u1100' ? 0.95 : 0.7), 0));
	return { '--word': Math.max(1, ...widths) } as CSSProperties;
}

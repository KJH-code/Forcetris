// The few marks the menus cannot do without, drawn here so that a screen
// never depends on how the icon set spells them.
const paths = {
	back: 'M15 2 5 12l10 10h5L10 12 20 2z',
	star: 'M12 1l3.1 7.2L23 9l-6 5.2L18.8 22 12 17.9 5.2 22 7 14.2 1 9l7.9-.8z',
	lock: 'M6 10V7l3-5h6l3 5v3h3v12H3V10zm4 0h4V7.5L13 6h-2l-1 1.5z',
	check: 'M3 11l4-3 4 5 8-10 3 3-11 15z',
	cross: 'M4 2l8 7 8-7 2 2-7 8 7 8-2 2-8-7-8 7-2-2 7-8-7-8z',
	down: 'M2 7h6l4 5 4-5h6L12 20z',
	melt: 'M2 2h20v7h-3v5h-3V9h-3v9H9V9H7v3H4V9H2zM11 20l2.5 3h-5z',
	copy: 'M2 2h11l3 3v11H2zM18 7l4 4v11H8v-4h10z',
	hand: 'M1 8l6-3 5 13-6 3zM9 2h7v14h-2.5zM18 4l5 2-4 13-1-.4z',
	cards: 'M2 4h12l2 2v14H2zM17.5 8 22 9.5 18 22l-3-1h2.5z',
	save: 'M9 1h6v9h5l-8 8-8-8h5zM2 19h20v4H2z',
} as const;

export type MarkName = keyof typeof paths;

export function Mark({ name, className }: { name: MarkName; className?: string }) {
	return (
		<svg viewBox="0 0 24 24" width="1em" height="1em" className={className} aria-hidden>
			<path d={paths[name]} fill="currentColor" fillRule="evenodd" />
		</svg>
	);
}

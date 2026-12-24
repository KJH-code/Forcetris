// Replaced by the real cast. `foe` is a stage id; an id nobody drew falls
// back to a plain mask rather than to nothing.
export type FoePose = 'idle' | 'windup' | 'attack' | 'hit' | 'stunned' | 'down';

export interface FoeArtProps {
	foe: string;
	index?: number; // Which of a pack this is.
	pose: FoePose;
	heat: number; // 0..1, how far through the wind-up.
	hurt: number; // 0..1, how much of its life is gone.
	phase?: number;
	className?: string;
}

export function FoeArt({ className }: FoeArtProps) {
	return (
		<svg viewBox="0 0 200 200" className={className} aria-hidden>
			<path d="M40 30h120l20 40-20 90-40 25H80l-40-25L20 70z" fill="var(--soot-600)" />
		</svg>
	);
}

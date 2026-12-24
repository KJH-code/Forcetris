import { memo, type CSSProperties } from 'react';
import { casting, type Tint } from './cast';
import css from './foe.module.css';
import { Phase } from './kit';

export type FoePose = 'idle' | 'windup' | 'attack' | 'hit' | 'stunned' | 'down';

export interface FoeArtProps {
	foe: string;
	index?: number; // Which of a pack this is.
	pose: FoePose;
	heat: number; // 0..1, how far through the wind-up.
	hurt: number; // 0..1, how much of its life is gone.
	phase?: number; // 0 is whole; each one after breaks a layer of shell.
	className?: string;
}

// One crack in the iron, laid at each of a foe's five wounds in turn.
const CRACK = 'M-3-17L4-7L-2 1L6 9L1 20M-2 1L-10 5L-12 13';

const unit = (n: number) => Math.min(1, Math.max(0, n || 0));
const TINT: Record<Tint, string | undefined> = { hot: undefined, cold: css.cold, pale: css.pale };

// The body does not depend on heat, so the sixty-a-second part of a wind-up
// never re-renders it: only the variables on the root move.
const Body = memo(function Body({ foe, index, phase }: { foe: string; index: number; phase: number }) {
	const { draw: Draw } = casting(foe);
	return (
		<Phase value={phase}>
			<Draw index={index} />
		</Phase>
	);
});

export function FoeArt({ foe, index = 0, pose, heat, hurt, phase = 0, className }: FoeArtProps) {
	const { tint, size = 1, wounds } = casting(foe);
	const warm = unit(heat);
	const broken = pose === 'stunned' ? wounds.length : Math.round(unit(hurt) * wounds.length);
	const glow = unit((pose === 'attack' ? 1 : warm) * 0.85 + phase * 0.22);
	return (
		<svg
			viewBox="0 0 200 200"
			className={[css.foe, TINT[tint], className].filter(Boolean).join(' ')}
			data-pose={pose}
			style={{ '--heat': warm, '--glow': glow } as CSSProperties}
			aria-hidden
		>
			<g className={css.pose}>
				<g className={css.shake}>
					<g className={css.life}>
						<g transform={size === 1 ? undefined : `translate(${100 - 100 * size} ${188 - 188 * size}) scale(${size})`}>
							<Body foe={foe} index={index} phase={phase} />
							<g className={css.cracks}>
								{wounds.slice(0, broken).map(([x, y], at) => (
									<g key={at} transform={`translate(${x} ${y}) rotate(${at * 67 - 20})`}>
										<path className={css.crackBed} d={CRACK} />
										<path className={css.crack} d={CRACK} />
									</g>
								))}
							</g>
						</g>
					</g>
				</g>
			</g>
		</svg>
	);
}

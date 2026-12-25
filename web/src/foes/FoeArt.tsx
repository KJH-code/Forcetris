import { memo, useMemo, type CSSProperties } from 'react';
import { Ails } from './Ails';
import { relief, wounded } from './Broken';
import { casting, type Tint } from './cast';
import css from './foe.module.css';
import { CROWN, Crown, seat } from './hoard';
import { Phase } from './kit';

export type FoePose = 'idle' | 'windup' | 'attack' | 'hit' | 'stunned' | 'down' | 'turn';

export interface FoeArtProps {
	foe: string;
	index?: number; // Which of a pack this is.
	pose: FoePose;
	heat: number; // 0..1, how far through the wind-up.
	hurt: number; // 0..1, how much of its life is gone.
	scarred?: boolean; // It has been broken once, and shows it.
	phase?: number; // 0 is whole; each one after breaks a layer of shell.
	burn?: number; // 0..1 of all the fire there can be.
	crack?: number; // 0..1 of the cracks it takes to go off.
	counter?: boolean; // Shut, and waiting to be hit.
	rage?: boolean;
	crowned?: boolean; // An elite.
	lick?: number; // How often the fire has bitten.
	className?: string;
}

// The room a drawing takes on its sheet: left, top, width and height.
export function extent(foe: string, index: number, phase: number, crowned = false): [number, number, number, number] {
	const role = casting(foe);
	const { size = 1 } = role;
	const all = relief(foe, role, index, phase).flatMap(({ ring }) => ring);
	const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
	if (crowned) {
		const { at, wide } = seat(foe, role, index, phase);
		ys.push(at[1] - wide * CROWN);
	}
	const [x, y] = [Math.min(...xs), Math.min(...ys)];
	return [100 + (x - 100) * size, 188 + (y - 188) * size, (Math.max(...xs) - x) * size, (Math.max(...ys) - y) * size];
}

const unit = (n: number) => Math.min(1, Math.max(0, n || 0));
const TINT: Record<Tint, string | undefined> = { hot: undefined, cold: css.cold, pale: css.pale };

// The body does not depend on heat, so the sixty-a-second part of a wind-up
// never re-renders it: only the variables on the root move. Nor does a wound
// opening: that is a variable too.
const Body = memo(function Body({ foe, index, phase, count }: { foe: string; index: number; phase: number; count: number }) {
	const body = useMemo(() => {
		const role = casting(foe);
		const { draw: Draw } = role;
		return count ? wounded(foe, role, index, phase, count).body : <Draw index={index} />;
	}, [foe, index, phase, count]);
	return <Phase value={phase}>{body}</Phase>;
});

// Works out a foe's breaks ahead of time, a few milliseconds at a go.
export function prepare(foe: string, index: number): () => void {
	const role = casting(foe);
	const timers = role.wounds.map((_, i) => setTimeout(() => wounded(foe, role, index, 0, i + 1), 80 * (i + 1)));
	return () => timers.forEach(clearTimeout);
}

export function FoeArt({ foe, index = 0, pose, heat, hurt, scarred = false, phase = 0, burn = 0, crack = 0, counter = false, rage = false, crowned = false, lick = 0, className }: FoeArtProps) {
	const { tint, size = 1, wounds, thing } = casting(foe);
	const warm = unit(heat);
	const all = wounds.length;
	const deep = unit(hurt) * all;
	// Broken open, everything that could give has given, and stays that way.
	const count = scarred || pose === 'stunned' ? all : Math.round(deep);
	const glow = unit((pose === 'attack' ? 1 : warm) * 0.85 + phase * 0.3 + (rage ? 0.4 : 0) + (crowned ? 0.35 : 0));
	// Old wounds are the widest; `--gape` is a blow pulling at all of them.
	const open = Object.fromEntries(
		wounds.map((_, i) => [`--w${i}`, `calc(${(0.5 + 0.5 * unit((deep - i) / (all - 1))).toFixed(2)} * var(--gape, 1))`]),
	);
	const worn = crowned ? seat(foe, casting(foe), index, phase) : null;
	return (
		<svg
			viewBox="0 0 200 200"
			className={[css.foe, TINT[tint], className].filter(Boolean).join(' ')}
			data-pose={pose}
			data-counter={counter || undefined}
			data-rage={rage || undefined}
			data-crowned={crowned || undefined}
			data-thing={thing || undefined}
			style={{ '--heat': warm, '--glow': glow, '--fury': Math.min(1, phase * 0.5), ...open } as CSSProperties}
			aria-hidden
		>
			<g className={css.pose}>
				<g className={css.shake}>
					<g className={css.life}>
						<g transform={size === 1 ? undefined : `translate(${100 - 100 * size} ${188 - 188 * size}) scale(${size})`}>
							<Body foe={foe} index={index} phase={phase} count={count} />
							{worn && (
								<g className={css.crown} style={{ '--drop': `${(188 - worn.at[1]).toFixed(1)}px`, transformOrigin: `${worn.at[0].toFixed(1)}px ${worn.at[1].toFixed(1)}px` } as CSSProperties}>
									<Crown {...worn} />
								</g>
							)}
							{pose !== 'down' && <Ails foe={foe} index={index} phase={phase} burn={unit(burn)} crack={unit(crack)} rage={rage} lick={lick} />}
						</g>
					</g>
				</g>
			</g>
		</svg>
	);
}

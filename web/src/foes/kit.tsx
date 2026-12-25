import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import css from './foe.module.css';

interface Shape {
	d: string;
	t?: string;
}

// The metal: plate, the facet the light catches, the side turned away, a hole.
export const Iron = ({ d, t }: Shape) => <path className={css.iron} d={d} transform={t} />;
export const Edge = ({ d, t }: Shape) => <path className={css.edge} d={d} transform={t} />;
export const Shade = ({ d, t }: Shape) => <path className={css.shade} d={d} transform={t} />;
export const Pit = ({ d, t }: Shape) => <path className={css.pit} d={d} transform={t} />;
// The light: a solid opening, a thin split, an eye. Eyes go out in a stagger.
export const Fire = ({ d, t }: Shape) => <path className={css.fire} d={d} transform={t} />;
export const Eye = ({ d, t }: Shape) => <path className={css.eye} d={d} transform={t} />;
export const Seam = ({ d, w = 3 }: Shape & { w?: number }) => <path className={css.seam} d={d} strokeWidth={w} />;

export const Rod = ({ d, w = 10 }: Shape & { w?: number }) => (
	<>
		<path className={css.rodEdge} d={d} strokeWidth={w + 4} />
		<path className={css.rod} d={d} strokeWidth={w} />
	</>
);

// One piece of the body, and where it flies when the body comes apart.
export function Part({ to: [x, y, turn], children }: { to: [number, number, number]; children: ReactNode }) {
	return (
		<g className={css.part} style={{ '--dx': `${x}px`, '--dy': `${y}px`, '--turn': `${turn}deg` } as CSSProperties}>
			{children}
		</g>
	);
}

export const Twin = ({ children }: { children: ReactNode }) => (
	<>
		{children}
		<g transform="translate(200 0) scale(-1 1)">{children}</g>
	</>
);

export const Phase = createContext(0);

// Armour that is gone from phase `until` on; `bare` is what it was hiding.
export function Shell({ until, bare, children }: { until: number; bare?: ReactNode; children: ReactNode }) {
	return useContext(Phase) < until ? children : bare;
}

// What was not there before phase `at`. It comes out from behind the body, so
// it is drawn before whatever it should come out from.
export const Grown = ({ at, children }: { at: number; children: ReactNode }) => (
	<Shell until={at} bare={<g className={css.grown} data-grown={at}>{children}</g>}>{null}</Shell>
);

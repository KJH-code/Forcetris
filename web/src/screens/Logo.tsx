import { type CSSProperties, useEffect, useRef } from 'react';
import { theStage, useGame } from '../app/game';
import type { Lettering } from '../stage/types';
import css from './Logo.module.css';

// FORCETRIS cut as slabs that sit in each other's gaps the way pieces do:
// the C climbs into the F, the E runs under the T, the S fills its other
// side. Two cuts, because three rows of three fill a phone and two rows
// fill a desk.
const tall = [
	'M0 0H80L92 12V32H40V44H80V70H40V97H0Z',
	'M114 0H180L196 16V81L180 97H114L98 81V16ZM139 28V69H155V28Z',
	'M202 0H284L300 16V50L290 60L300 70V97H258V72H246V97H202ZM244 26V40H266V26Z',
	'M16 103H46V76H92V138H42V165H92V200H16L0 184V119Z',
	'M98 103H182V130H138V142H216V163H138V175H216V200H98Z',
	'M188 103H300V137H266V200H222V137H188Z',
	'M0 206H82L98 222V256L88 266L98 276V300H56V278H44V300H0ZM42 232V246H64V232Z',
	'M104 206H152V300H104Z',
	'M272 143H300V232H206V243H284L300 259V284L284 300H158V273H252V263H174L158 247V222L174 206H272Z',
];
const broad = [
	'M0 0H76L88 12V30H42V41H78V68H42V97H0Z',
	'M110 0H180L196 16V81L180 97H110L94 81V16ZM137 28V69H153V28Z',
	'M202 0H286L302 16V46L292 55L302 64V78H262V68H248V97H202ZM246 25V38H266V25Z',
	'M324 0H398V32H350V65H398V97H324L308 81V16Z',
	'M404 0H500V26H446V36H500V62H446V72H466V97H404Z',
	'M0 103H46V76H88V103H140V137H92V200H48V137H0Z',
	'M146 103H240L256 119V152L246 162L256 172V200H212V175H196V200H98V143H146ZM192 128V142H214V128Z',
	'M262 84H302V200H262Z',
	'M472 68H500V129H366V140H484L500 156V184L484 200H308V173H442V163H324L308 147V119L324 103H472Z',
];

const words: Lettering[] = [
	{ view: [300, 300], paths: tall },
	{ view: [500, 200], paths: broad },
];

export function Logo() {
	const box = useRef<HTMLHeadingElement>(null);
	const stand = useGame((game) => game.stand);
	const deep = useGame((game) => game.deep);
	// Beside the 3D stage the letters hang in front of the metal itself, and
	// the drawing only keeps their place.
	useEffect(() => (deep && box.current ? theStage()?.sign?.(box.current, words) : undefined), [deep, stand]);
	return (
		<h1 ref={box} className={css.logo} data-cast={deep} aria-label="FORCETRIS">
			{words.map(({ view, paths }, cut) => (
				<svg
					key={cut}
					className={cut ? css.broad : css.tall}
					viewBox={`0 0 ${view.join(' ')}`}
					preserveAspectRatio="none"
					aria-hidden
				>
					{paths.map((path, at) => (
						// Bottom row lands first, as it would.
						<path
							key={at}
							d={path}
							style={{ '--turn': (at * 5 + 2) % paths.length } as CSSProperties}
						/>
					))}
				</svg>
			))}
		</h1>
	);
}

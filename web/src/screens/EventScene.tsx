import type { ReactNode } from 'react';
import type { EventVisit } from '../core/types';
import { useGame } from '../app/game';
import { Sitting } from '../ui/Sitting';
import css from './Event.module.css';

// Four sets, cut from flat shapes: the light in each is the thing on offer,
// and it goes out once the offer is spent.
const sets: Record<EventVisit['id'], { wall: string; draw: ReactNode }> = {
	scrap_dealer: {
		wall: 'var(--ember)',
		draw: (
			<g transform="translate(70 104) scale(0.72)">
				<path d="M-400 374H1000V500H-400Z" fill="var(--blood)" />
				<path className={css.glow} d="M250 40 330 60 350 140 300 200H200L150 140 170 60Z" fill="var(--straw)" />
				<path d="M60 250 96 176 130 190 160 120 214 150 250 84 286 158 330 128 356 196 400 180 420 250Z" fill="var(--soot-700)" />
				<path d="M176 250 200 172 238 190 262 250ZM300 250 312 190 352 210 366 250Z" fill="var(--soot-600)" />
				<path d="M20 244H470L440 336H70Z" fill="var(--soot-900)" />
				<path d="M470 244 500 214V236L482 262Z" fill="var(--soot-900)" />
				<path d="M96 266H226V280H92ZM250 266H420L416 280H250Z" fill="var(--ember)" />
				<path d="M120 296 164 296 188 332 164 374H120L96 332ZM336 296H380L404 332 380 374H336L312 332Z" fill="var(--soot-900)" />
				<path d="M134 320H150L158 334 150 350H134L126 334ZM350 320H366L374 334 366 350H350L342 334Z" fill="var(--straw)" />
			</g>
		),
	},
	tithe: {
		wall: 'var(--soot-700)',
		draw: (
			<>
				<path d="M70 0H430L460 60V400H40V60Z" fill="var(--soot-800)" />
				<path d="M120 70H380L404 110V330L380 360H120L96 330V110Z" fill="var(--soot-900)" />
				<path className={css.glow} d="M150 196H350L362 214 350 232H150L138 214Z" fill="var(--flame)" />
				<path className={css.glow} d="M176 207H324V221H176Z" fill="var(--white-hot)" />
				<path d="M176 120 214 136 206 156 170 140ZM324 120 286 136 294 156 330 140Z" fill="var(--soot-600)" />
				<path d="M150 270H180V320H150ZM200 270H230V330H200ZM250 270H280V330H250ZM300 270H330V320H300Z" fill="var(--soot-700)" />
			</>
		),
	},
	stray_spark: {
		wall: 'var(--soot-800)',
		draw: (
			<>
				<path d="M0 300 80 262 160 290 250 256 340 292 430 264 500 296V400H0Z" fill="var(--soot-700)" />
				<path d="M0 346 120 318 260 344 380 316 500 340V400H0Z" fill="var(--soot-900)" />
				<path className={css.glow} d="M250 30 286 158 410 190 286 222 250 350 214 222 90 190 214 158Z" fill="var(--ember)" />
				<path className={css.glow} d="M250 92 272 168 344 190 272 212 250 288 228 212 156 190 228 168Z" fill="var(--straw)" />
				<path className={css.glow} d="M250 148 262 178 292 190 262 202 250 232 238 202 208 190 238 178Z" fill="var(--white-hot)" />
				<path className={css.glow} d="M96 90 104 108 122 116 104 124 96 142 88 124 70 116 88 108ZM410 66 416 80 430 86 416 92 410 106 404 92 390 86 404 80Z" fill="var(--flame)" />
			</>
		),
	},
	quench_trough: {
		wall: 'var(--soot-700)',
		draw: (
			<g transform="translate(78 92) scale(0.69)">
				<path d="M-400 350H1000V500H-400Z" fill="var(--soot-800)" />
				<path d="M196 -300H226V206H196Z" fill="var(--soot-900)" />
				<path className={css.glow} d="M196 120H226V206H196Z" fill="var(--ember)" />
				<path className={css.steam} d="M120 150 150 96 130 60 176 100 160 150ZM250 140 286 76 262 30 318 88 296 140ZM370 150 396 104 382 74 420 112 404 150Z" fill="var(--soot-600)" />
				<path className={css.glow} d="M52 184H448L430 244H70Z" fill="var(--quench)" />
				<path className={css.glow} d="M110 196H230L222 208H114ZM270 214H400L394 226H274Z" fill="var(--frost)" />
				<path d="M20 170H70L86 230H414L430 170H480L440 370H60Z" fill="var(--soot-900)" />
				<path d="M92 268H408L402 290H98ZM106 318H394L388 340H112Z" fill="var(--soot-600)" />
			</g>
		),
	},
};

export function EventScene({ id, spent }: { id: EventVisit['id']; spent: boolean }) {
	const deep = useGame((game) => game.deep);
	const { wall, draw } = sets[id];
	if (deep) return <Sitting who={{ prop: id, spent }} className={css.stood} />;
	return (
		<div className={css.wall} style={{ background: wall }} data-spent={spent}>
			<svg viewBox="60 0 380 400" preserveAspectRatio="xMidYMax slice" aria-hidden>
				{draw}
			</svg>
		</div>
	);
}

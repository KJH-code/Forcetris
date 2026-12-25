import { useState } from 'react';
import type { Difficulty, WeaponId } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze, STARTS } from '../ui/Blaze';
import { Button, Coin } from '../ui/Button';
import { Press, type Tone } from '../ui/Cast';
import { cx } from '../ui/cx';
import { grouped } from '../ui/format';
import { Mark } from '../ui/Mark';
import { Screen, Top } from '../ui/Screen';
import css from './Depart.module.css';
import type { ScreenProps } from './types';

const fires: { level: Difficulty; tone: Tone }[] = [
	{ level: 0, tone: 'ember' },
	{ level: 1, tone: 'hot' },
	{ level: 2, tone: 'white' },
];

const WEAPONS: WeaponId[] = ['hammer', 'awl', 'chain', 'torch'];

export function Depart({ state, send, go }: ScreenProps) {
	const t = useT();
	const furthest = state.chapters.findLastIndex((chapter) => chapter.open);
	const [road, setRoad] = useState<number | 'endless'>(Math.max(0, furthest));
	const [chosen, setFire] = useState<Difficulty>(0);
	const [weapon, setWeapon] = useState(state.weapon);
	const endless = road === 'endless';
	// The climb without end is only ever fought at white heat.
	const fire = endless ? 2 : chosen;

	function depart() {
		send({
			cmd: 'new_run',
			chapter: endless ? 0 : road, // From zero, as the core counts them.
			difficulty: fire,
			endless,
			weapon,
		});
	}

	return (
		<Screen name={t('ui.depart')} onBack={() => go('home')} className={css.depart}>
			<Top title={t('ui.where')} onBack={() => go('home')}>
				<Coin name="slag" value={grouped(state.slag)} />
			</Top>
			<div className={css.roads} role="radiogroup" aria-label={t('ui.where')}>
				{state.chapters.map((chapter, at) => (
					<Press
						key={chapter.id}
						role="radio"
						aria-checked={road === at}
						tone={road === at ? 'ember' : 'cold'}
						data-place={at + 1} // In the light of where it leads.
						corner="slant"
						disabled={!chapter.open}
						className={css.road}
						onClick={() => setRoad(at)}
					>
						<span className={css.number}>{at + 1}</span>
						<span className={css.name}>{t(`chapter.${chapter.id}.name`)}</span>
						<span className={css.score}>
							<Mark name={chapter.open ? 'star' : 'lock'} />
							{chapter.open && `${chapter.stars}/${chapter.starsMax}`}
						</span>
					</Press>
				))}
				<Press
					role="radio"
					aria-checked={endless}
					tone={endless ? 'ember' : 'cold'}
					corner="slant"
					disabled={!state.endless.open}
					className={cx(css.road, css.endless)}
					onClick={() => setRoad('endless')}
				>
					<span className={css.number}>∞</span>
					<span className={css.name}>{t('ui.endless')}</span>
					<span className={css.score}>
						{state.endless.open ? t('ui.rows', { n: state.endless.best }) : <Mark name="lock" />}
					</span>
				</Press>
			</div>
			<div className={css.foot}>
				<div className={css.fires} role="radiogroup" aria-label={t('ui.fire')}>
					{fires.map(({ level, tone }) => (
						<Press
							key={level}
							role="radio"
							aria-checked={fire === level}
							tone={fire === level ? tone : 'cold'}
							disabled={endless && level !== 2}
							className={css.fire}
							onClick={() => setFire(level)}
						>
							{t(`difficulty.${level}.name`)}
							{/* The endless road is lit by how far along it is. */}
							{!endless && <Blaze value={STARTS[level]} />}
						</Press>
					))}
				</div>
				<p className={css.terms}>{t(endless ? 'ui.endlessTerms' : `difficulty.${fire}.text`)}</p>
				<div className={css.arms} role="radiogroup" aria-label={t('ui.weapon')}>
					{WEAPONS.map((one) => (
						<Press
							key={one}
							role="radio"
							aria-checked={weapon === one}
							tone={weapon === one ? 'white' : 'cold'}
							className={css.arm}
							onClick={() => setWeapon(one)}
						>
							<Icon name={one} size={38} />
							{t(`weapon.${one}.name`)}
						</Press>
					))}
				</div>
				<p className={cx(css.terms, css.does)}>{t(`weapon.${weapon}.text`)}</p>
				<Button tone={fires[fire]!.tone} big wide main className={css.go} onClick={depart}>
					{t('ui.depart')}
				</Button>
			</div>
		</Screen>
	);
}

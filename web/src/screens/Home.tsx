import { useDare } from '../app/dare';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from '../ui/Button';
import { grouped } from '../ui/format';
import { Mark } from '../ui/Mark';
import { Screen } from '../ui/Screen';
import css from './Home.module.css';
import { Logo } from './Logo';
import { onward, type ScreenProps } from './types';

const doors = { quick: 'play', anvil: 'forge', records: 'records', settings: 'settings' } as const;
type Door = keyof typeof doors;

export function Home({ state, send, go }: ScreenProps) {
	const t = useT();
	const refused = useDare((own) => own.refused);
	const stars = Object.values(state.stars).reduce((sum, count) => sum + count, 0);

	function start() {
		if (state.firstRun) {
			send({ cmd: 'first_run' });
			go('battle');
		} else {
			go(state.run ? onward(state) : 'map');
		}
	}

	return (
		<Screen name="Forcetris" className={css.home}>
			<Logo />
			<div className={css.foot}>
				{!state.firstRun && (
					<ul className={css.tally}>
						<li aria-label={t('ui.slag')}>
							<Icon name="slag" size="0.85em" />
							{grouped(state.slag)}
						</li>
						<li aria-label={t('ui.stars')}>
							<Mark name="star" />
							{stars}
						</li>
						{state.endless.open && (
							<li aria-label={t('ui.endless')}>
								<Icon name="endless" size="0.85em" />
								{state.endless.best}
							</li>
						)}
					</ul>
				)}
				{refused && (
					<p role="alert" className={css.refused}>
						{t(`ui.dare.${refused}`)}
					</p>
				)}
				<Button tone="black" big main className={css.start} onClick={start}>
					{t(state.firstRun ? 'ui.start' : state.run ? 'ui.resume' : 'ui.depart')}
				</Button>
				<nav className={css.doors}>
					{(Object.keys(doors) as Door[]).map((door) => (
						<button key={door} type="button" className={css.door} onClick={() => go(door)}>
							<Icon name={doors[door]} size={26} />
							{t(`ui.${door}`)}
						</button>
					))}
				</nav>
			</div>
		</Screen>
	);
}

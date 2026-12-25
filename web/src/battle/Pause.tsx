import { useDare } from '../app/dare';
import type { CoreState } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from '../ui/Button';
import { markText } from '../screens/feat';
import { Screen } from '../ui/Screen';
import { Sure } from '../ui/Sure';
import type { ScreenProps } from '../screens/types';
import type { Fight } from './fight';
import css from './Pause.module.css';

// What walking out of the room in progress costs: nothing on a mild fire
// or in a quick game or answering a challenge, a life elsewhere, and the climb with the last one.
export function priceOf(state: CoreState): 'free' | 'life' | 'run' {
	const { room, run } = state;
	if (room?.dare || room?.mode !== 'road' || !run || run.difficulty === 0) return 'free';
	return run.lives > 0 ? 'life' : 'run';
}

export function Pause({ fight, state, send, go }: ScreenProps & { fight: Fight }) {
	const t = useT();
	const from = useDare((own) => own.from);
	const { mode, weapon, dare } = fight.room;
	const price = priceOf(state);
	const retry = () => send({ cmd: 'retry' });
	const leave = () => {
		send({ cmd: 'leave_room' });
		go(dare ? 'dare' : mode === 'road' ? 'map' : 'quick');
	};
	const labels = (key: 'retry' | 'giveUp') =>
		price === 'free'
			? [t(`battle.${key}`)]
			: [t(price === 'life' ? `battle.${key}Life` : `battle.${key}`), t(price === 'run' ? 'battle.lastLife' : 'battle.sure')];
	return (
		<Screen name={t('battle.paused')} onBack={() => fight.resume()} className={css.pause}>
			<div className={css.head}>
				<h1>{t('battle.paused')}</h1>
				<div className={css.kit}>
					{weapon && (
						<span>
							<Icon name={weapon} size="1.3em" />
							{t(`weapon.${weapon}.name`)}
						</span>
					)}
					{dare && state.dare && (
						<span>
							<Icon name="dare" size="1.3em" />
							<bdi>{from || t('ui.dare.nobody')}</bdi>
							{markText(state.dare.by, state.dare.mark)}
						</span>
					)}
				</div>
			</div>
			<div className={css.acts}>
				<Button tone="black" big main icon={<Icon name="play" size="1em" />} onClick={() => fight.resume()}>
					{t('battle.resume')}
				</Button>
				{/* The day's one attempt is not dealt twice, and the last life
				    buys no second try. */}
				{mode !== 'daily' && price !== 'run' && (
					<Sure labels={labels('retry')} icon={<Icon name="retry" size={24} />} onSure={retry} />
				)}
				<Button icon={<Icon name="settings" size={24} />} onClick={() => go('settings')}>
					{t('ui.settings')}
				</Button>
				<Sure labels={labels('giveUp')} icon={<Icon name="close" size={24} />} onSure={leave} />
			</div>
		</Screen>
	);
}

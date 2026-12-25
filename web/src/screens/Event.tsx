import { useEffect } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button, Coin } from '../ui/Button';
import { metalOf } from '../ui/CardRow';
import { Plate } from '../ui/Cast';
import { Screen } from '../ui/Screen';
import css from './Event.module.css';
import { EventScene } from './EventScene';
import { onward, type ScreenProps } from './types';

export function Event({ state, send, go }: ScreenProps) {
	const t = useT();
	const visit = state.visit?.kind === 'event' ? state.visit : null;

	useEffect(() => {
		if (!visit) go(onward(state));
		// Only when the visit is over.
	}, [!visit]);

	if (!visit) return <Screen name={t('node.event')}>{null}</Screen>;

	function leave() {
		send({ cmd: 'leave_visit' });
		go('map');
	}

	return (
		<Screen name={t(`event.${visit.id}.name`)} place={state.run?.place} className={css.event}>
			<div className={css.scene}>
				<EventScene id={visit.id} spent={visit.done} />
				<div className={css.purse}>
					<Coin name="ember" value={state.run?.embers ?? 0} />
				</div>
			</div>
			<div className={css.words}>
				<h1>{t(`event.${visit.id}.name`)}</h1>
				{visit.done && visit.gained ? (
					<Plate tone="family" className={css.gained} style={metalOf(visit.gained)}>
						<Icon name={visit.gained} size={56} />
						<strong>{t(`card.${visit.gained}.name`)}</strong>
					</Plate>
				) : (
					<p>{visit.done ? t('ui.dealt') : t(`event.${visit.id}.text`)}</p>
				)}
			</div>
			<div className={css.foot}>
				{visit.done ? (
					<Button tone="hot" big wide main onClick={leave}>
						{t('ui.toMap')}
					</Button>
				) : (
					<>
						<Button
							tone="hot"
							big
							main
							className={css.accept}
							disabled={!visit.canAccept}
							onClick={() => send({ cmd: 'event_accept' })}
						>
							{t(`event.${visit.id}.deed`)}
						</Button>
						<Button tone="cold" className={css.pass} onClick={leave}>
							{t('ui.pass')}
						</Button>
					</>
				)}
			</div>
		</Screen>
	);
}

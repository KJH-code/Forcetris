import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button, Coin } from '../ui/Button';
import { metalOf } from '../ui/CardRow';
import { Press } from '../ui/Cast';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { Screen } from '../ui/Screen';
import { TagHint, Tags } from '../ui/TagMarks';
import css from './Draft.module.css';
import { onward, type ScreenProps } from './types';

const STRIKE = 420; // ms: the chosen plate heats, the others drop away.
const DEAL = 480; // ms until the last plate of a new hand is down.

export function Draft({ state, send, go }: ScreenProps) {
	const t = useT();
	const { draft } = state;
	const [taken, setTaken] = useState<number | null>(null);
	const hand = draft?.offers.join() ?? '';
	const strike = useRef<ReturnType<typeof setTimeout>>(undefined);
	const rolled = useRef(-DEAL);

	useEffect(() => () => clearTimeout(strike.current), []);
	// A new hand, or the same one handed back: either way nothing is taken.
	useEffect(() => setTaken(null), [draft]);
	useEffect(() => {
		if (!draft) go(onward(state));
		// Only when the hand leaves the table.
	}, [!draft]);

	if (!draft) return <Screen name={t('ui.pick')}>{null}</Screen>;
	const busy = taken !== null;

	function take(at: number) {
		if (busy) return;
		setTaken(at);
		strike.current = setTimeout(() => send({ cmd: 'draft_take', at }), STRIKE);
	}

	// Nobody pays to be rid of a hand they have not seen: the second half of a
	// double click is not another order.
	function reroll() {
		const now = performance.now();
		if (now - rolled.current < DEAL) return;
		rolled.current = now;
		send({ cmd: 'draft_reroll' });
	}

	return (
		<Screen name={t('ui.pick')} className={css.draft}>
			<header className={css.head}>
				<h1>{t(draft.extra ? 'ui.pickMore' : 'ui.pick')}</h1>
				<Coin name="ember" value={draft.embers} />
			</header>
			<div className={css.hand} key={hand}>
				{draft.offers.map((card, at) => {
					const held = state.run?.tempers ?? [];
					const owned = held.filter((one) => one === card).length;
					return (
						<div key={card} className={css.fall} style={{ '--at': at } as CSSProperties}>
							<Press
								tone="family"
								corner={at % 2 ? 'br' : 'tr'}
								className={cx(css.card, busy && (taken === at ? css.taken : css.left))}
								style={metalOf(card)}
								onClick={() => take(at)}
							>
								<span className={css.art}>
									<Icon name={card} size="100%" />
								</span>
								<span className={css.words}>
									<span className={css.kind}>
										<Tags card={card} held={held} />
									</span>
									<strong style={fit(t(`card.${card}.name`))}>
									{t(`card.${card}.name`)}
									{owned > 0 && <b> ×{owned + 1}</b>}
								</strong>
									<span className={css.text}>{t(`card.${card}.text`)}</span>
								<TagHint card={card} className={css.hint} />
								</span>
							</Press>
						</div>
					);
				})}
			</div>
			<footer className={css.foot}>
				<Button
					disabled={busy || !draft.canReroll}
					cost={draft.rerollCost}
					onClick={reroll}
				>
					{t('ui.reroll')}
				</Button>
				<Button
					disabled={busy || !draft.canExtra || draft.extra}
					cost={draft.extra ? 0 : draft.extraCost}
					onClick={() => send({ cmd: 'draft_extra' })}
				>
					{t('ui.extra')}
				</Button>
				<Button disabled={busy} onClick={() => send({ cmd: 'draft_skip' })}>
					{t('ui.skip')} <span className={css.pays}>+{draft.skipPays}</span>
				</Button>
			</footer>
		</Screen>
	);
}

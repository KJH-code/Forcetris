import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button, Coin } from '../ui/Button';
import { metalOf } from '../ui/CardRow';
import { Press } from '../ui/Cast';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { Mark } from '../ui/Mark';
import { Screen } from '../ui/Screen';
import { TagHint, Tags } from '../ui/TagMarks';
import css from './Draft.module.css';
import { onward, type ScreenProps } from './types';

const STRIKE = 420; // ms: the chosen plate heats, the others drop away.
const DEAL = 480; // ms until the last plate of a new hand is down.

export function Draft({ state, send, go }: ScreenProps) {
	const t = useT();
	const { draft } = state;
	const [taken, setTaken] = useState<string | null>(null);
	// The hand as it was dealt. A card taken out of it leaves its place empty,
	// and those still there do not come down a second time.
	const dealt = useRef<{ cards: string[]; deal: number }>({ cards: [], deal: 0 });
	if (draft && !draft.offers.every((card) => dealt.current.cards.includes(card)))
		dealt.current = { cards: draft.offers, deal: dealt.current.deal + 1 };
	const strike = useRef<ReturnType<typeof setTimeout>>(undefined);
	const rolled = useRef(-DEAL);

	useEffect(() => () => clearTimeout(strike.current), []);
	// A new hand, or the same one handed back: either way nothing is taken.
	useLayoutEffect(() => setTaken(null), [draft]);
	useEffect(() => {
		if (!draft) go(onward(state));
		// Only when the hand leaves the table.
	}, [!draft]);

	if (!draft) return <Screen name={t('ui.pick')}>{null}</Screen>;
	const busy = taken !== null;
	const { cards, deal } = dealt.current;
	const gone = cards.length - draft.offers.length;
	const wanted = gone + draft.picks; // Out of this hand, all told.

	function take(card: string) {
		if (busy) return;
		const at = draft!.offers.indexOf(card);
		setTaken(card);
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
		<Screen name={t('ui.pick')} place={state.run?.place} className={css.draft}>
			<header className={css.head}>
				<h1>{t(draft.picks > 1 ? 'ui.pickMany' : draft.extra || gone > 0 ? 'ui.pickMore' : 'ui.pick', { n: draft.picks })}</h1>
				{wanted > 1 && (
					<span className={css.slots} role="img" aria-label={`${gone}/${wanted}`}>
						{Array.from({ length: wanted }, (_, at) => (
							<i key={at} data-on={at < gone}>
								{at < gone && <Mark name="check" />}
							</i>
						))}
					</span>
				)}
				<Coin name="ember" value={draft.embers} />
			</header>
			<div className={css.hand} key={deal}>
				{cards.map((card, at) => {
					if (!draft.offers.includes(card))
						return (
							<div key={card} className={css.hole} style={metalOf(card)}>
								<Icon name={card} size="100%" />
								<b>{t(`card.${card}.name`)}</b>
								<Mark name="check" />
							</div>
						);
					const held = state.run?.tempers ?? [];
					const owned = held.filter((one) => one === card).length;
					return (
						<div key={card} className={css.fall} style={{ '--at': at } as CSSProperties}>
							<Press
								tone="family"
								corner={at % 2 ? 'br' : 'tr'}
								className={cx(css.card, busy && (taken === card ? css.taken : draft.picks < 2 && css.left))}
								style={metalOf(card)}
								onClick={() => take(card)}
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

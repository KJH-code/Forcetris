import { useRef, useState } from 'react';
import type { CoreEvent } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { metalOf } from '../ui/CardRow';
import type { Fight } from './fight';
import { place, useEvents } from './frame';
import type { Arrangement } from './layout';
import css from './Procs.module.css';
import { procSize } from './say';

type Proc = Extract<CoreEvent, { t: 'proc' }>;
type Shown = Pick<Proc, 'card' | 'what' | 'amount'> & { serial: number };

export const MOST = 5; // At once; the oldest makes way.
const SIGNS: Record<Proc['what'], string | null> = {
	damage: 'hit', burn: 'burn', crack: 'crack', rows: 'tool_cull', gauge: 'drive', rule: null,
};

// The same card twice in one breath is one plate with a bigger figure.
export function pile(shown: Shown[], { card, what, amount }: Proc, serial: number): Shown[] {
	const last = shown.find((one) => one.card === card && one.what === what);
	const rest = shown.filter((one) => one !== last);
	return [...rest, { card, what, amount: amount + (last?.amount ?? 0), serial }].slice(-MOST);
}

// A card that did something, struck off beside the well: its face, and what
// it put in.
export function Procs({ fight, at }: { fight: Fight; at: Arrangement }) {
	const [shown, setShown] = useState<Shown[]>([]);
	const serial = useRef(0);
	const t = useT();
	useEvents(fight, (event) => {
		if (event.t !== 'proc') return;
		const mine = ++serial.current;
		setShown((now) => pile(now, event, mine));
	});
	if (!shown.length) return null;
	const { procs, cell } = at;
	return (
		<div className={css.procs} style={{ ...place(procs), fontSize: procSize(procs.w, procs.h, cell, MOST) }} aria-hidden>
			{shown.map(({ card, what, amount, serial: key }) => {
				const sign = SIGNS[what];
				return (
					<span
						key={key}
						className={css.proc}
						data-proc={card}
						onAnimationEnd={(event) => {
							if (event.target === event.currentTarget) setShown((now) => now.filter((one) => one.serial !== key));
						}}
					>
						<span className={css.face} style={metalOf(card)}>
							<Icon name={card} size="0.86em" />
						</span>
						{!sign && <span className={css.name}>{t(`card.${card}.name`)}</span>}
						{sign && (
							<span className={css.sum} data-what={what}>
								<Icon name={sign} size="0.72em" />
								{amount > 0 && what !== 'gauge' && <b>{what === 'rows' ? `−${amount}` : `+${amount}`}</b>}
							</span>
						)}
					</span>
				);
			})}
		</div>
	);
}

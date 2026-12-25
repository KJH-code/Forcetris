import { useRef, useState } from 'react';
import type { CoreEvent, DeviceId } from '../core/types';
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

// What the place does of its own accord is told the way a card is.
export const DEVICES: Record<DeviceId, Proc> = {
	lightning: { t: 'proc', card: 'lightning', foe: 0, what: 'crack', amount: 1 },
	crucible: { t: 'proc', card: 'crucible', foe: 0, what: 'burn', amount: 3 },
	heart: { t: 'proc', card: 'heart', foe: 0, what: 'gauge', amount: 10 },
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
		const proc = event.t === 'device' ? DEVICES[event.id] : event.t === 'proc' ? event : null;
		// The place speaks through its own event, whatever else tells of it.
		if (!proc || (event.t === 'proc' && (!proc.card || proc.card in DEVICES))) return;
		const mine = ++serial.current;
		setShown((now) => pile(now, proc, mine));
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
						data-device={card in DEVICES || undefined}
						onAnimationEnd={(event) => {
							if (event.target === event.currentTarget) setShown((now) => now.filter((one) => one.serial !== key));
						}}
					>
						<span className={css.face} style={card in DEVICES ? undefined : metalOf(card)}>
							<Icon name={card} size="0.86em" />
						</span>
						{!sign && <span className={css.name}>{t(card in DEVICES ? `device.${card}` : `card.${card}.name`)}</span>}
						{sign && (
							<span className={css.sum} data-what={what}>
								<Icon name={sign} size="0.72em" />
								{amount > 0 && (what !== 'gauge' || card in DEVICES) && <b>{what === 'rows' ? `−${amount}` : `+${amount}${what === 'gauge' ? '%' : ''}`}</b>}
							</span>
						)}
					</span>
				);
			})}
		</div>
	);
}

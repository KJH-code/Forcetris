import { useState } from 'react';
import { Icon } from '../icons/Icon';
import { metalOf } from '../ui/CardRow';
import type { Fight } from './fight';
import { place, useEvents } from './frame';
import type { Arrangement } from './layout';
import css from './HoldCurse.module.css';

// The curses that get at the hold box. They sit on it for as long as they are
// carried, and jump when they do it: a hold that changes by itself with nobody
// to blame looks like a broken game.
const CURSES = ['turning_rack', 'sticky_tongs'];

export function HoldCurse({ fight, at }: { fight: Fight; at: Arrangement }) {
	const [times, setTimes] = useState<Record<string, number>>({});
	useEvents(fight, (event) => {
		if (event.t === 'proc' && CURSES.includes(event.card)) setTimes((now) => ({ ...now, [event.card]: (now[event.card] ?? 0) + 1 }));
	});
	const laid = CURSES.filter((card) => fight.room.tempers.includes(card));
	if (!laid.length || !at.hold.w) return null;
	return (
		<div className={css.box} style={{ ...place(at.hold), fontSize: at.cell }} aria-hidden>
			{laid.map((card) => !!times[card] && <i key={`${card} ${times[card]}`} className={css.caught} style={metalOf(card)} />)}
			{laid.map((card) => (
				<span key={`${card} ${times[card] ?? 0}`} className={css.curse} style={metalOf(card)} data-curse={card} data-hit={times[card] || undefined}>
					<Icon name={card} size="0.72em" />
				</span>
			))}
		</div>
	);
}

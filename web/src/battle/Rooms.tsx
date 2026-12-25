import { useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { cx } from '../ui/cx';
import { Mark } from '../ui/Mark';
import type { Fight } from './fight';
import { calm, fill, place, useFrame, useRead, write } from './frame';
import type { Arrangement, FoeSpot } from './layout';
import css from './Rooms.module.css';
import { chaseText, secondsLeft } from './say';

// What the new kinds of room add to the page: the rule, the bomb's clock, how
// far a rush has got, and what is left on a vault.

export function RuleSign({ fight, className }: { fight: Fight; className?: string }) {
	const t = useT();
	const { rule } = fight.room;
	if (!rule) return null;
	return (
		<span className={cx(css.rule, className)} role="img" aria-label={t(`rule.${rule}.name`)}>
			<Icon name={`rule.${rule}`} size="0.8em" />
		</span>
	);
}

// The only clock in a bomb's room, where the star's would have been: as long
// as nothing has gone off, it is the star's as well. Answering a challenge,
// there is neither star nor spoils at stake, only `chased`: their time, in ms.
export function BombClock({ fight, at, chased = 0 }: { fight: Fight; at: Arrangement; chased?: number }) {
	const t = useT();
	const bar = useRef<HTMLElement>(null);
	const theirs = useRef<HTMLElement>(null);
	const { par } = fight.room;
	const { left, twice, starred, safe } = useRead(fight, () => {
		const { view } = fight;
		const timer = view.int('timer');
		return {
			left: secondsLeft(timer),
			twice: !fight.booms && timer * 2 > view.int('timerTotal'),
			starred: chased ? view.int('clock') < chased : par > 0 && view.int('clock') <= par * 1000,
			safe: fight.down[0]!,
		};
	});
	const hurry = left <= 10 && !safe;
	useFrame(fight, () => {
		fill(bar.current, fight.view.int('timer') / Math.max(1, fight.view.int('timerTotal')));
		write(theirs.current, chaseText(chased - fight.view.int('clock')));
	});
	return (
		<div
			key={fight.booms}
			className={cx(css.bomb, hurry && css.hurry, twice && !chased && css.twice, chased > 0 && css.chased, safe && css.safe, fight.booms > 0 && css.again)}
			style={place(at.status)}
			role="img"
			aria-label={t('battle.fuse', { n: left })}
		>
			<Icon name="bomb" size="100%" className={css.shell} />
			<b key={hurry ? left : 'calm'} className={css.count}>
				{left}
			</b>
			<span className={css.stakes}>
				{chased > 0 ? (
					<span className={starred ? css.lit : css.out}>
						<Icon name="dare" size="0.9em" />
						<b ref={theirs} />
					</span>
				) : (
					<>
						<Mark name="star" className={starred ? css.lit : css.out} />
						<span className={twice ? css.lit : css.out}>
							<Icon name="ember" size="0.9em" />
							×2
						</span>
					</>
				)}
			</span>
			<i className={css.fuse}>
				<i ref={bar} />
			</i>
		</div>
	);
}

// One notch for every foe of a rush: behind, here, and still to come.
export function Tally({ fight, spot }: { fight: Fight; spot: FoeSpot }) {
	const t = useT();
	const { wave, down } = useRead(fight, () => ({ wave: fight.wave, down: fight.down[0]! }));
	const of = fight.room.queue.length + 1;
	if (!spot.tally) return null;
	return (
		<div className={css.tally} style={place(spot.tally)} role="img" aria-label={t('battle.wave', { n: wave + 1, of })}>
			{Array.from({ length: of }, (_, i) => (
				<i key={i} data-on={i < wave || (i === wave && down) ? 'done' : i === wave ? 'now' : undefined} />
			))}
		</div>
	);
}

export const LOOT = ['ember', 'card', 'oil'] as const; // Layer by layer, the outer one first.

// A vault threatens nobody. Where a foe would show its next blow, this one
// shows how long it stays and what each of its layers has in it.
export function Hoard({ fight, spot, oiled }: { fight: Fight; spot: FoeSpot; oiled?: boolean }) {
	const t = useT();
	const bar = useRef<HTMLElement>(null);
	const { left, open } = useRead(fight, () => ({ left: secondsLeft(fight.view.int('timer')), open: fight.layers }));
	const [start] = useState(open);
	// With both oils on there is no room for a third, and it pays embers instead.
	const [loot] = useState(() => (oiled ? [...LOOT.slice(0, 2), 'ember'] : LOOT));
	useFrame(fight, () => fill(bar.current, fight.view.int('timer') / Math.max(1, fight.view.int('timerTotal'))));
	const hurry = left <= 5 && open < LOOT.length;
	return (
		<div className={css.hoard} style={place(spot.intent)}>
			<b key={hurry ? left : 'calm'} className={cx(css.stay, hurry && css.beat)} role="img" aria-label={t('battle.stay', { n: left })}>
				{left}
			</b>
			<div className={css.layers} role="img" aria-label={t('battle.layers', { n: open, of: LOOT.length })}>
				{loot.map((prize, i) => (
					<span key={i} className={css.layer} data-on={i < open ? 'open' : i === open ? 'now' : undefined}>
						{i < open ? <Prize name={prize} from={i < start ? null : spot} /> : <Icon name={prize} size="100%" />}
					</span>
				))}
			</div>
			<i className={css.fuse}>
				<i ref={bar} />
			</i>
		</div>
	);
}

// Thrown out of the vault, and into the slot that was kept for it.
function Prize({ name, from }: { name: string; from: FoeSpot | null }) {
	const own = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		const made = own.current;
		if (!made || !from || calm()) return;
		const slot = made.getBoundingClientRect();
		const x = from.art.x + from.art.w / 2 - slot.x - slot.width / 2;
		const y = from.art.y + from.art.h * 0.5 - slot.y - slot.height / 2;
		const size = Math.min(3, (from.art.h * 0.42) / Math.max(1, slot.height));
		const run = made.animate(
			[
				{ transform: `translate(${x}px, ${y}px) scale(${size * 0.4})`, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
				{ transform: `translate(${x * 0.92}px, ${y - from.art.h * 0.2}px) scale(${size}) rotate(-14deg)`, offset: 0.3, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
				{ transform: 'scale(1.25)', offset: 0.86 },
				{ transform: 'none' },
			],
			{ duration: 820 },
		);
		return () => run.cancel();
	}, []);
	return (
		<span ref={own} className={css.prize}>
			<Icon name={name} size="100%" />
		</span>
	);
}

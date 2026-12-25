import type { CSSProperties } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { cx } from './cx';
import css from './TagMarks.module.css';
import { TAGS, type Tag, tagsOf, tally } from './tags';

const MOST = 5; // Lit marks before they are counted instead.
const inked = (tag: Tag) => ({ '--tag': `var(--tag-${tag})` }) as CSSProperties;

// A card's tags. With `held`, one mark is lit for every card already in the
// build that carries the same one.
export function Tags({ card, held, small }: { card: string; held?: string[]; small?: boolean }) {
	const t = useT();
	const mine = held && tally(held);
	return (
		<span className={cx(css.tags, small && css.small)}>
			{tagsOf(card).map((tag) => {
				const count = mine?.[tag] ?? 0;
				return (
					<span key={tag} className={cx(css.tag, count > 0 && css.lit)} style={inked(tag)} title={t(`tag.${tag}.name`)} data-tag={tag} data-held={held && count}>
						{count === 0 && <Icon name={tag} size="1.15em" />}
						<span className={css.name}>{t(`tag.${tag}.name`)}</span>
						{count > 0 && (
							<span className={css.pips} role="img" aria-label={`×${count}`}>
								{Array.from({ length: count > MOST ? 1 : count }, (_, at) => (
									<Icon key={at} name={tag} size="1.15em" />
								))}
								{count > MOST && <b>×{count}</b>}
							</span>
						)}
					</span>
				);
			})}
		</span>
	);
}

// What the two stacks do, in one line, under a card that adds to them.
export function TagHint({ card, className }: { card: string; className?: string }) {
	const t = useT();
	const tag = tagsOf(card).find((one) => one === 'burn' || one === 'crack');
	if (!tag) return null;
	return (
		<span className={cx(css.hint, className)} style={inked(tag)}>
			<Icon name={tag} size="1.2em" />
			{t(`tag.${tag}.text`)}
		</span>
	);
}

// What a whole build is made of.
export function Tally({ cards }: { cards: string[] }) {
	const t = useT();
	const sum = tally(cards);
	const all = TAGS.filter((tag) => sum[tag] > 0).sort((a, b) => sum[b] - sum[a]);
	if (!all.length) return null;
	return (
		<ul className={css.tally}>
			{all.map((tag) => (
				<li key={tag} style={inked(tag)} title={t(`tag.${tag}.name`)} aria-label={`${t(`tag.${tag}.name`)} ${sum[tag]}`}>
					<Icon name={tag} size="1em" />
					{sum[tag]}
				</li>
			))}
		</ul>
	);
}

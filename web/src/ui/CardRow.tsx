import type { CSSProperties } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import css from './CardRow.module.css';
import { Plate, Press } from './Cast';
import { familyOf, stacks } from './families';
import { Tags } from './TagMarks';

export function metalOf(card: string): CSSProperties {
	return { '--family': `var(--fam-${familyOf(card)})` } as CSSProperties;
}

// A build laid out flat. With `onPick` the plates can be pressed.
export function CardRows({
	cards,
	picked,
	onPick,
}: {
	cards: string[];
	picked?: string | null;
	onPick?: (card: string) => void;
}) {
	const t = useT();
	return (
		<div className={css.rows}>
			{stacks(cards).map(({ id, count }) => {
				const inside = (
					<>
						<Icon name={id} size={44} />
						<span>
							<b>
								{t(`card.${id}.name`)}
								<Tags card={id} small />
							</b>
							<small>{t(`card.${id}.text`)}</small>
						</span>
						{count > 1 && <span className={css.count}>×{count}</span>}
					</>
				);
				if (!onPick)
					return (
						<Plate key={id} tone="family" className={css.row} style={metalOf(id)}>
							{inside}
						</Plate>
					);
				const live = id === picked;
				return (
					<Press
						key={id}
						tone={live ? 'white' : 'family'}
						aria-pressed={live}
						className={css.row}
						style={metalOf(id)}
						onClick={() => onPick(id)}
					>
						{inside}
					</Press>
				);
			})}
		</div>
	);
}

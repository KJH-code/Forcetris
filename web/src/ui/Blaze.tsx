import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import css from './Blaze.module.css';
import { cx } from './cx';

export const STARTS = [1, 4, 7] as const; // Where each fire lights a climb.
const STEP = 10; // Percent more spoils for every step over the start.

// How hard the fire is. Off the road there is none, and nothing is drawn.
export function Blaze({ value, className }: { value: number; className?: string }) {
	const t = useT();
	if (!(value >= 0)) return null;
	return (
		<span className={cx(css.blaze, className)} role="img" aria-label={`${t('ui.blaze')} ${value}`}>
			<Icon name="blaze" size="1.05em" />
			{value}
		</span>
	);
}

export const bonus = (blaze: number, start: number): number => Math.max(0, blaze - start) * STEP;

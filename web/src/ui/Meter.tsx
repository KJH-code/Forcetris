import css from './Meter.module.css';
import { cx } from './cx';
import { Mark } from './Mark';

// Bought, on offer, and not yet: a notch each.
export function Meter({
	value,
	of,
	next,
	className,
	label,
}: {
	value: number;
	of: number;
	next?: boolean;
	className?: string;
	label?: string;
}) {
	return (
		<div className={cx(css.meter, className)} role="img" aria-label={label ?? `${value}/${of}`}>
			{Array.from({ length: of }, (_, at) => (
				<i
					key={at}
					data-on={at < value}
					className={cx(css.step, at < value && css.on, next && at === value && css.next)}
				/>
			))}
		</div>
	);
}

export function Stars({ value, of = 3 }: { value: number; of?: number }) {
	return (
		<span className={css.stars} role="img" aria-label={`${value}/${of}`}>
			{Array.from({ length: of }, (_, at) => (
				<Mark key={at} name="star" className={at < value ? undefined : css.dim} />
			))}
		</span>
	);
}

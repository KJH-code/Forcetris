import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { cx } from './cx';
import css from './Sure.module.css';

const COLD_FEET = 4000; // ms before an unanswered question takes itself back.

// For what cannot be undone: the same button asks again, once per label,
// and only the last press counts. No window in the middle of the page.
// The next answer is taken only after `gap` ms of leaving the button alone,
// so that a double click, or ten, is still one press; and a key held down
// is one press however long it is held.
export function Sure({
	labels,
	onSure,
	icon,
	gap = 400,
}: {
	labels: string[];
	onSure(): void;
	icon?: ReactNode;
	gap?: number;
}) {
	const [asked, setAsked] = useState(0);
	const [presses, setPresses] = useState(0);
	const pressed = useRef(0);
	useEffect(() => {
		if (!asked) return;
		const timer = setTimeout(() => setAsked(0), COLD_FEET);
		return () => clearTimeout(timer);
	}, [asked, presses]);
	return (
		<Button
			icon={icon}
			className={asked ? cx(css.asking, presses % 2 ? css.odd : css.even) : css.calm}
			style={{ '--gap': `${gap}ms` } as CSSProperties}
			onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault()}
			onBlur={() => setAsked(0)}
			onClick={() => {
				const now = performance.now();
				const soon = now - pressed.current < gap;
				pressed.current = now;
				setPresses(presses + 1);
				if (asked && soon) return;
				if (asked < labels.length - 1) return setAsked(asked + 1);
				setAsked(0);
				onSure();
			}}
		>
			{labels[asked]}
		</Button>
	);
}

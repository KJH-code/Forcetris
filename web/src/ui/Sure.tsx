import { type ReactNode, useEffect, useState } from 'react';
import { Button } from './Button';
import css from './Sure.module.css';

const COLD_FEET = 4000; // ms before an unanswered question takes itself back.

// For what cannot be undone: the same button asks again, once per label,
// and only the last press counts. No window in the middle of the page.
export function Sure({
	labels,
	onSure,
	icon,
}: {
	labels: string[];
	onSure(): void;
	icon?: ReactNode;
}) {
	const [asked, setAsked] = useState(0);
	useEffect(() => {
		if (!asked) return;
		const timer = setTimeout(() => setAsked(0), COLD_FEET);
		return () => clearTimeout(timer);
	}, [asked]);
	return (
		<Button
			icon={icon}
			className={asked ? css.asking : css.calm}
			onBlur={() => setAsked(0)}
			onClick={() => {
				if (asked < labels.length - 1) return setAsked(asked + 1);
				setAsked(0);
				onSure();
			}}
		>
			{labels[asked]}
		</Button>
	);
}

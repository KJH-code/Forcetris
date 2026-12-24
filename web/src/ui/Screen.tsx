import { type ReactNode, useEffect, useRef } from 'react';
import { useT } from '../i18n';
import { Press } from './Cast';
import { cx } from './cx';
import { Mark } from './Mark';
import { ARROWS, nearest } from './move';
import css from './Screen.module.css';

// Every screen's frame. It owns the keyboard: arrows walk to the nearest
// thing in that direction, Escape goes back, and Enter with nothing in
// hand does whatever the screen marked as its main act.
export function Screen({
	name,
	onBack,
	className,
	children,
}: {
	name: string;
	onBack?: () => void;
	className?: string;
	children: ReactNode;
}) {
	const root = useRef<HTMLDivElement>(null);
	const back = useRef(onBack);
	back.current = onBack;

	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			const frame = root.current;
			if (!frame || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
			const held = document.activeElement;
			const inside = held instanceof HTMLElement && frame.contains(held) ? held : null;
			if (event.key === 'Escape') {
				if (!back.current) return;
				event.preventDefault();
				back.current();
			} else if (event.key === 'Enter' && !inside) {
				if (event.repeat) return;
				event.preventDefault();
				frame.querySelector<HTMLElement>('[data-main]:not(:disabled)')?.click();
			} else if (ARROWS[event.key]) {
				const [dx, dy] = ARROWS[event.key]!;
				// A slider and a text field want their own left and right.
				if (inside instanceof HTMLInputElement && dx) return;
				event.preventDefault();
				nearest(frame, inside, dx, dy)?.focus();
			}
		}
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, []);

	return (
		<main ref={root} aria-label={name} className={cx(css.screen, className)}>
			{children}
		</main>
	);
}

export function Top({
	title,
	onBack,
	children,
}: {
	title?: ReactNode;
	onBack?: () => void;
	children?: ReactNode;
}) {
	const t = useT();
	return (
		<header className={css.top}>
			{onBack && (
				<Press className={css.back} onClick={onBack} aria-label={t('ui.back')}>
					<Mark name="back" />
				</Press>
			)}
			{title && <h1 className={css.title}>{title}</h1>}
			{children && <div className={css.right}>{children}</div>}
		</header>
	);
}

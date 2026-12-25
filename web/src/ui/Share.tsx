import { type FormEvent, useEffect, useRef, useState } from 'react';
import { handOn, keepName, linkTo, ownName, shorten } from '../app/dare';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from './Button';
import type { Tone } from './Cast';
import { cx } from './cx';
import { Mark } from './Mark';
import css from './Share.module.css';

// A won game on its way to a friend: one button, which turns into the only
// question there is, who it is from, and then into how it went.
export function Share({
	code,
	line,
	label,
	tone = 'cold',
	main,
	className,
}: {
	code: string;
	line: string; // What was done, in one line. The address goes after it.
	label: string;
	tone?: Tone;
	main?: boolean;
	className?: string;
}) {
	const t = useT();
	const [asking, setAsking] = useState(false);
	const [name, setName] = useState(ownName);
	const [went, setWent] = useState<'' | 'sent' | 'copied' | 'stuck'>('');
	const form = useRef<HTMLFormElement>(null);

	// A name it knows already only wants sending: no keyboard over the page.
	useEffect(() => {
		if (asking) form.current?.querySelector<HTMLElement>(name ? 'button' : 'input')?.focus();
	}, [asking]);
	// No other way out of this browser: the address, picked and ready to copy.
	useEffect(() => {
		if (went === 'stuck') form.current?.querySelector('input')?.select();
	}, [went]);

	if (!asking)
		return (
			<Button tone={tone} big={main} main={main} className={className} icon={<Icon name="dare" size="1.2em" />} onClick={() => setAsking(true)}>
				{label}
			</Button>
		);

	const link = linkTo(code, name);
	async function send(event: FormEvent) {
		event.preventDefault();
		keepName(name);
		const how = await handOn(`${line} ${link}`);
		// Thought better of: that is an answer too.
		setWent(how === 'cancelled' ? '' : how);
	}
	const cut = (text: string) => (setWent(''), setName(shorten(text)));

	return (
		<form
			ref={form}
			className={cx(css.share, main && css.main)}
			onSubmit={send}
			onKeyDown={(event) => {
				if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
				event.preventDefault();
				setAsking(false);
				setWent('');
			}}
		>
			{went === 'stuck' ? (
				<input key="link" aria-label={t('ui.dare.link')} value={link} readOnly onFocus={(event) => event.target.select()} />
			) : (
				<input
					key="name"
					aria-label={t('ui.name')}
					placeholder={t('ui.name')}
					value={name}
					autoComplete="off"
					spellCheck={false}
					enterKeyHint="send"
					// A letter still being put together is not cut short.
					onChange={(event) => ((event.nativeEvent as InputEvent).isComposing ? setName(event.target.value) : cut(event.target.value))}
					onCompositionEnd={(event) => cut(event.currentTarget.value)}
				/>
			)}
			{went === 'stuck' ? (
				<p role="status">{t('ui.dare.link')}</p>
			) : (
				<Button type="submit" tone={went ? 'white' : 'hot'} main={main} icon={went ? <Mark name="check" /> : undefined}>
					<span role="status">{t(went ? `ui.dare.${went}` : 'ui.dare.send')}</span>
				</Button>
			)}
		</form>
	);
}

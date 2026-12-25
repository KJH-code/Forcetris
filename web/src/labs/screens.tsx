import { type ComponentType, useMemo, useState } from 'react';
import { useDare } from '../app/dare';
import type { Command, CoreState } from '../core/types';
import { useLang } from '../i18n';
import * as screens from '../screens';
import type { ScreenName, ScreenProps } from '../screens';
import { Wipe } from '../ui/Wipe';
import { cases } from './fixtures';
import css from './screens.module.css';

const parts: Partial<Record<ScreenName, ComponentType<ScreenProps>>> = {
	home: screens.Home,
	map: screens.Map,
	draft: screens.Draft,
	forge: screens.Forge,
	event: screens.Event,
	result: screens.Result,
	anvil: screens.Anvil,
	quick: screens.Quick,
	settings: screens.Settings,
	records: screens.Records,
	dare: screens.Dare,
};
const names = Object.keys(parts) as ScreenName[];

// ?lab=screens&screen=map&case=door&lang=en, and &bare to hide the strip. &from=
// is whose challenge it is, &refused=old_code why a link was turned away.
export default function ScreensLab() {
	const asked = useMemo(() => new URLSearchParams(location.search), []);
	const [screen, setScreen] = useState<ScreenName>((asked.get('screen') as ScreenName) ?? 'home');
	const [which, setWhich] = useState(asked.get('case') ?? '');
	const [patch, setPatch] = useState<Partial<CoreState>>({});
	const [last, setLast] = useState('');
	const { lang, setLang } = useLang();
	useMemo(() => {
		useDare.setState({ from: asked.get('from') ?? '대장장이', refused: (asked.get('refused') ?? '') as '' });
		const want = asked.get('lang');
		if (want === 'ko' || want === 'en') queueMicrotask(() => setLang(want));
	}, [asked, setLang]);

	const mine = cases[screen] ?? {};
	const name = which in mine ? which : (Object.keys(mine)[0] ?? '');
	const state = { ...mine[name]!, ...patch };
	const Part = parts[screen];

	function show(next: ScreenName, at = '') {
		setPatch({});
		setWhich(at);
		setScreen(next);
	}
	// Just enough of a core for the buttons to be felt; the rules are not here.
	function send(command: Command) {
		setLast(JSON.stringify(command));
		if (command.cmd === 'tool_equip') setPatch({ tool: command.id });
		if (command.cmd === 'draft_take' && state.draft && state.draft.picks > 1)
			setPatch({ draft: { ...state.draft, picks: state.draft.picks - 1, offers: state.draft.offers.filter((_, at) => at !== command.at) } });
		else if (command.cmd === 'draft_take' || command.cmd === 'draft_skip') setPatch({ draft: null });
		if (command.cmd === 'event_accept' && state.visit?.kind === 'event')
			setPatch({ visit: { ...state.visit, done: true } });
	}

	return (
		<div className={screen === 'home' ? css.molten : css.cold}>
			<Wipe at={`${screen}/${name}`}>
				{Part && (
					<Part
						state={state}
						send={send}
						go={(next) => (parts[next] ? show(next) : setLast(`go ${next}`))}
					/>
				)}
			</Wipe>
			{!asked.has('bare') && (
				<div className={css.strip}>
					<select value={screen} onChange={(event) => show(event.target.value as ScreenName)}>
						{names.map((one) => (
							<option key={one}>{one}</option>
						))}
					</select>
					<select value={name} onChange={(event) => show(screen, event.target.value)}>
						{Object.keys(mine).map((one) => (
							<option key={one}>{one}</option>
						))}
					</select>
					<button type="button" onClick={() => setLang(lang === 'ko' ? 'en' : 'ko')}>
						{lang}
					</button>
					<code>{last}</code>
				</div>
			)}
		</div>
	);
}

import { Component, type ComponentType, type ReactNode, StrictMode, useEffect, useLayoutEffect, useRef } from 'react';
import css from './App.module.css';
import { boot, fail, go, send, theFight, theStage, useGame } from './app/game';
import { useLang, useT } from './i18n';
import * as screens from './screens';
import { Battle } from './screens/Battle';
import type { ScreenName, ScreenProps } from './screens';
import { Button } from './ui/Button';

const parts: Record<Exclude<ScreenName, 'battle'>, ComponentType<ScreenProps>> = {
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

let booted = false;

export function App() {
	const host = useRef<HTMLDivElement>(null);
	const { status, shown, state, target, moving, keeping } = useGame();
	const lang = useLang((own) => own.lang);

	useEffect(() => {
		if (booted) return;
		booted = true;
		void boot(host.current!);
	}, []);
	useEffect(() => {
		document.documentElement.lang = lang;
	}, [lang]);
	// The logo in the page itself stands until there is something behind it.
	useEffect(() => {
		if (status !== 'loading') document.getElementById('splash')?.remove();
	}, [status]);

	return (
		<StrictMode>
			<div ref={host} className={css.stage} />
			{status === 'failed' && <Trouble />}
			{status === 'ready' && keeping !== 'safe' && <Unkept how={keeping} />}
			{status === 'ready' && shown && state && (
				<div
					key={`${shown.screen}${shown.room}`}
					className={css.page}
					inert={target !== shown.screen}
					data-screen={shown.screen}
					data-moving={moving || undefined}
				>
					<Guard>
						<Page shown={shown} />
					</Guard>
				</div>
			)}
		</StrictMode>
	);
}

function Page({ shown }: { shown: NonNullable<ReturnType<typeof useGame.getState>['shown']> }) {
	const props = { state: shown.state, send, go };
	if (shown.screen !== 'battle') {
		const Part = parts[shown.screen];
		return <Part {...props} />;
	}
	const fight = theFight();
	return fight && <Battle {...props} fight={fight} stage={theStage()} />;
}

// A screen that throws would take the whole page with it, and leave the logo
// or nothing at all.
class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
	state = { broken: false };
	static getDerivedStateFromError = () => ({ broken: true });
	componentDidCatch(error: unknown) {
		fail('crash', error);
	}
	render() {
		return this.state.broken ? null : this.props.children;
	}
}

// What is being played is not being kept. The plate takes its room out of
// the safe area, so that every screen, the board too, stands clear of it.
function Unkept({ how }: { how: string }) {
	const t = useT();
	useLayoutEffect(() => {
		const root = document.documentElement;
		root.dataset.unkept = how;
		window.dispatchEvent(new Event('resize'));
		return () => {
			delete root.dataset.unkept;
			window.dispatchEvent(new Event('resize'));
		};
	}, [how]);
	return (
		<p role="status" className={css.unkept}>
			{t(`ui.keep.${how}`)}
		</p>
	);
}

function Trouble() {
	const t = useT();
	const trouble = useGame((game) => game.trouble);
	return (
		<main className={css.trouble}>
			<h1>{t(`battle.trouble.${trouble}`)}</h1>
			<Button tone="black" big main onClick={() => location.reload()}>
				{t('battle.reload')}
			</Button>
		</main>
	);
}

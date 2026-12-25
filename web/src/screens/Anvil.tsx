import type { CSSProperties } from 'react';
import type { AnvilItem } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Coin } from '../ui/Button';
import { Press } from '../ui/Cast';
import { cx } from '../ui/cx';
import { grouped } from '../ui/format';
import { Meter } from '../ui/Meter';
import { Screen, Top } from '../ui/Screen';
import css from './Anvil.module.css';
import type { ScreenProps } from './types';

// What a level is worth, for the face of the plate. The arithmetic itself
// lives in campaign.cpp (stage_config, begin_run, ember_bonus_percent).
const worth: Record<string, (level: number) => string> = {
	wick: (level) => `+${level * 8}%`,
	bank: (level) => `+${level * 0.5}`,
	bellows: (level) => `+${(level * 0.5).toFixed(1)}s`,
	sense: (level) => `+${level * 25}%`,
	preheat: (level) => `+${level}`,
	lifeblood: (level) => `+${level}`,
	warchest: (level) => `+${level * 12}`,
};

export function Anvil({ state, send, go }: ScreenProps) {
	const t = useT();
	const back = () => go('home');
	const metals = state.anvil.filter((item) => !item.tool);
	const tools = state.anvil.filter((item) => item.tool);

	return (
		<Screen name={t('ui.anvil')} onBack={back} className={css.anvil}>
			<Top title={t('ui.anvil')} onBack={back} />
			<div className={css.purse} style={{ '--digits': grouped(state.slag).length } as CSSProperties}>
				<Icon name="slag" size="0.8em" />
				{grouped(state.slag)}
			</div>
			<div className={css.stock}>
				<div className={css.tools}>
					{tools.map((tool) => (
						<Tool key={tool.id} tool={tool} state={state} send={send} />
					))}
				</div>
				<div className={css.metals}>
					{metals.map((item) => (
						<Metal key={item.id} item={item} slag={state.slag} send={send} />
					))}
				</div>
			</div>
		</Screen>
	);
}

function Metal({ item, slag, send }: { item: AnvilItem; slag: number; send: ScreenProps['send'] }) {
	const t = useT();
	const full = item.level >= item.levels;
	const able = !full && slag >= item.cost;
	const value = worth[item.id];
	return (
		<Press
			tone={able ? 'hot' : 'cold'}
			disabled={!able}
			className={cx(css.metal, full && css.full)}
			onClick={() => send({ cmd: 'anvil_buy', id: item.id })}
		>
			<Meter value={item.level} of={item.levels} next={able} className={css.levels} />
			<span className={css.icon}>
				<Icon name={item.id} size="100%" />
			</span>
			<span className={css.words}>
				<strong>{t(`anvil.${item.id}.name`)}</strong>
				<small>{t(`anvil.${item.id}.text`)}</small>
			</span>
			<span className={css.deal}>
				<b>{value?.(full ? item.level : item.level + 1)}</b>
				{full ? <span>{t('ui.max')}</span> : <Coin name="slag" value={item.cost} />}
			</span>
		</Press>
	);
}

function Tool({ tool, state, send }: { tool: AnvilItem } & Pick<ScreenProps, 'state' | 'send'>) {
	const t = useT();
	const owned = tool.level > 0;
	const carried = owned && state.tool === tool.id;
	return (
		<Press
			tone={carried ? 'white' : owned ? 'cold' : 'hot'}
			corner="br"
			aria-pressed={owned ? carried : undefined}
			disabled={!owned && state.slag < tool.cost}
			className={css.tool}
			onClick={() =>
				send(
					owned
						? { cmd: 'tool_equip', id: carried ? '' : tool.id }
						: { cmd: 'anvil_buy', id: tool.id },
				)
			}
		>
			<span className={css.icon}>
				<Icon name={tool.id} size="100%" />
			</span>
			<strong>{t(`anvil.${tool.id}.name`)}</strong>
			<small>{t(`anvil.${tool.id}.text`)}</small>
			<span className={css.toolFoot}>
				{owned ? t(carried ? 'ui.carried' : 'ui.carry') : <Coin name="slag" value={tool.cost} />}
			</span>
		</Press>
	);
}

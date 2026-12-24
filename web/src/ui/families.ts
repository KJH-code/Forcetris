// Which family a card belongs to. The core sends bare ids and both columns
// are frozen (cpp/src/temper.cpp and docs/RENEWAL.md 2.6), so the colour of
// a card can be looked up here.
export type Family = 'fuel' | 'flow' | 'risk' | 'rule' | 'chaos' | 'ward' | 'style' | 'hunt';

const members: Record<Family, string> = {
	fuel: 'thick_wick quench slow_burn deep_bank hard_quench',
	flow: 'bellows white_heat spark heavy_hand frostbrand hobnails draught',
	risk: 'overheat gamble loaded_dice cold_forge glass_edge hair_trigger hollow_wick',
	rule: 'collapse every_twist linked_chain',
	chaos: 'wild_spins ring_walls crossed_wires loose_ratchet sticky_tongs turning_rack',
	ward: 'counterweight free_hand floor_sweep cold_shoulder coolant sifter',
	style:
		'plonking dig_toll dig_creed striding stride_span stride_creed opener open_flare open_creed downstacker plain_edge plain_creed',
	hunt: 'first_blood executioner riposte breaker long_stun overkill spark_rain heat_drain last_stand four_hammer',
};

const table = new Map<string, Family>();
for (const family of Object.keys(members) as Family[])
	for (const id of members[family].split(' ')) table.set(id, family);

export function familyOf(card: string): Family {
	return table.get(card) ?? 'fuel';
}

export function isCurse(card: string): boolean {
	return familyOf(card) === 'chaos';
}

// A build in pick order, repeats folded into a count.
export function stacks(cards: string[]): { id: string; count: number }[] {
	const seen = new Map<string, number>();
	for (const id of cards) seen.set(id, (seen.get(id) ?? 0) + 1);
	return [...seen].map(([id, count]) => ({ id, count }));
}

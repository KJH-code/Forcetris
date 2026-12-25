// What each card is about (docs/RENEWAL.md 2.11). Two cards with a tag in
// common work together, and the core deals such cards twice as often.
export type Tag = 'burn' | 'crack' | 'drive' | 'break' | 'guard' | 'hit' | 'rule';

export const TAGS: Tag[] = ['burn', 'crack', 'drive', 'break', 'guard', 'hit', 'rule'];

// The first one named is what the card is known by.
export const tagged: Record<string, string> = {
	four_hammer: 'crack',
	every_twist: 'crack',
	plonking: 'crack',
	plain_edge: 'crack',
	opener: 'crack',
	hobnails: 'crack',
	hair_trigger: 'crack',
	breaker: 'crack break',
	downstacker: 'burn',
	spark_rain: 'burn',
	white_heat: 'burn drive',
	stride_span: 'burn',
	open_flare: 'burn',
	hard_quench: 'burn',
	thick_wick: 'burn',
	slow_burn: 'burn',
	executioner: 'burn',
	heavy_hand: 'hit',
	loaded_dice: 'hit',
	striding: 'hit',
	first_blood: 'hit',
	last_stand: 'hit',
	riposte: 'hit guard',
	deep_bank: 'drive',
	dig_toll: 'guard',
	frostbrand: 'break',
	long_stun: 'break',
	heat_drain: 'guard',
	overkill: 'hit',
	bellows: 'drive',
	draught: 'drive',
	spark: 'drive',
	overheat: 'drive',
	gamble: 'drive',
	hollow_wick: 'drive',
	quench: 'drive',
	counterweight: 'guard',
	free_hand: 'guard',
	floor_sweep: 'guard',
	cold_shoulder: 'guard',
	coolant: 'guard',
	sifter: 'guard',
	glass_edge: 'hit',
	cold_forge: 'hit',
	dig_creed: 'hit',
	stride_creed: 'hit',
	open_creed: 'hit',
	plain_creed: 'hit',
	collapse: 'rule',
	linked_chain: 'rule',
};

// A curse has none, and neither has a card this build does not know.
export function tagsOf(card: string): Tag[] {
	return Object.hasOwn(tagged, card) ? (tagged[card]!.split(' ') as Tag[]) : [];
}

// How many cards of a build carry each tag, copies counted.
export function tally(cards: string[]): Record<Tag, number> {
	const sum = Object.fromEntries(TAGS.map((tag) => [tag, 0])) as Record<Tag, number>;
	for (const card of cards) for (const tag of tagsOf(card)) sum[tag]++;
	return sum;
}

// Whether a build can leave anything on a foe.
export const marks = (cards: string[]): boolean => cards.some((card) => tagsOf(card).some((tag) => tag === 'burn' || tag === 'crack'));

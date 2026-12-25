#include "encounter.hpp"

#include <algorithm>
#include <cmath>
#include <iterator>
#include <utility>

#include "forcetris/campaign.hpp"

namespace forcetris {
namespace bridge {

namespace {

// Frames between two rows of one barrage: close enough to be one volley,
// far enough apart that a quick clear can catch the tail of it.
constexpr int kVolleyGap = 20;

// A foe's clock runs in fifths of a frame, so that a rage can be eight of
// them - 1.6 times as fast - without a fraction to round.
constexpr int kBeat = 5;
constexpr int kRageBeat = 8;

constexpr double kBellowsTempo = 1.15;
constexpr double kGlassRows = 1.6;
constexpr double kBombAgain = 0.75;  // Of the time it had before.

// The cards that used to be arithmetic in the sim and are now something the
// foe feels. Both at once would pay them twice.
const char* const kPlayedHere[] = {
	"every_twist", "plonking", "plain_edge", "opener", "hair_trigger",
	"downstacker", "white_heat", "stride_span", "open_flare", "hard_quench",
	"thick_wick", "slow_burn", "heavy_hand", "loaded_dice", "striding",
	"deep_bank", "dig_toll",
};

int whole (double value) {
	return static_cast<int>(std::lround(value));
}

} // namespace

const char* intent_id (Intent intent) {
	static const char* ids[kIntents] = {
		"strike", "barrage", "seal", "dark", "fog", "heavy", "chill",
		"steal", "bar", "guard", "mend", "smash", "counter", "rage",
	};
	return ids[static_cast<int>(intent)];
}

const char* kind_id (RoomKind kind) {
	static const char* ids[kRoomKinds] = {
		"battle", "boss", "forge", "event", "miniboss", "elite", "rush",
		"bomb", "vault",
	};
	return ids[static_cast<int>(kind)];
}

const char* rule_id (Rule rule) {
	static const char* ids[kRules] = {
		"", "spin", "quad", "combo", "tide", "glass", "brittle", "bellows",
		"nohold", "dark", "heavy",
	};
	return ids[static_cast<int>(rule)];
}

const char* weapon_id (Weapon weapon) {
	static const char* ids[kWeapons] = {
		"", "hammer", "awl", "chain", "torch",
	};
	return ids[static_cast<int>(weapon)];
}

Weapon weapon_of (const std::string& id) {
	for (int at = 1; at < kWeapons; ++at) {
		if (id == weapon_id(static_cast<Weapon>(at))) {
			return static_cast<Weapon>(at);
		}
	}
	return Weapon::None;
}

bool holds_the_board (Intent intent) {
	switch (intent) {
		case Intent::Seal:
		case Intent::Dark:
		case Intent::Fog:
		case Intent::Heavy:
		case Intent::Chill:
		case Intent::Bar:
			return true;
		default:
			return false;
	}
}

namespace {

// One entry a step, nought to twelve; the table's own pace is four's. A
// room barely thickens for as long as people are still learning, and only
// from seven up does it keep pace with hands that would otherwise be
// through it before it moved. The watch thickens all the way up: it is the long fight
// whoever is fighting it, and so its blows grow slower than a room's.
constexpr double kTempoTop = 2.2;
constexpr double kHp[] = {
	.58, .74, .84, .9, .94, 1., 1.1, 1.6, 2.4, 3.6, 5.3, 7.5, 9.8};
constexpr double kBossHp[] = {
	.32, .45, .59, .77, .98, 1.2, 1.62, 2.45, 4.1, 6.6, 10.3, 15., 20.};
constexpr double kTempo[] = {
	.62, .74, .83, .91, 1., 1.07, 1.14, 1.22, 1.31, 1.4, 1.5, 1.61, 1.72};
constexpr double kPower[] = {
	.4, .54, .64, .74, .83, .91, 1.05, 1.3, 1.75, 2.3, 3.2, 4.3, 5.5};
constexpr double kBossPower[] = {
	.3, .38, .42, .45, .47, .49, .55, .73, 1.1, 1.5, 2.1, 3., 3.9};
constexpr double kBreaks[] = {
	.6, .68, .77, .88, 1., 1.14, 1.3, 1.48, 1.69, 1.93, 2.2, 2.5, 2.85};

// Past the road's top it goes on in steps the size of the last one.
double at_blaze (const double (&column)[kBlazeTop + 1], int blaze) {
	const int over = std::max(0, blaze - kBlazeTop);
	return column[blaze - over] + over
		* (column[kBlazeTop] - column[kBlazeTop - 1]);
}

} // namespace

Dials dials_for (int blaze) {
	blaze = std::max(0, blaze);
	Dials dials;
	dials.hp = at_blaze(kHp, blaze);
	dials.boss_hp = at_blaze(kBossHp, blaze);
	// A warning still has to be read, so the pace is what stops first.
	dials.tempo = std::min(kTempoTop, at_blaze(kTempo, blaze));
	dials.power = at_blaze(kPower, blaze);
	dials.boss_power = at_blaze(kBossPower, blaze);
	dials.breaks = at_blaze(kBreaks, blaze);
	return dials;
}

int blaze_start (int difficulty) {
	return difficulty == campaign::kMild ? 1
		: difficulty == campaign::kWhite ? 7 : 4;
}

int blaze_of_ring (int ring, int depth) {
	return blaze_start(campaign::kWhite)
		+ (std::max(0, ring) * campaign::kMapDepth + std::max(0, depth))
			/ (2 * campaign::kMapDepth);
}

namespace {

int cooled (int blaze, int tries) {
	return std::max(0, blaze - (tries > 1 ? 2 : 1));
}

} // namespace

int blaze_after_fight (int blaze, bool won, double seconds, int par,
		int peak, int tries) {
	if (!won) {
		return cooled(blaze, tries);
	}
	const double strain = peak + kPaceRows * seconds / std::max(1, par);
	const int up = strain <= kIdleStrain ? 3 : strain <= kEasyStrain ? 2
		: strain <= kSafeStrain ? 1 : 0;
	return std::min(kBlazeTop, blaze + up);
}

// Nothing in a dig or a watch answers to the blaze, so there is only the
// room's own measure of it to go by.
int blaze_after_watch (int blaze, bool won, int stars, int tries) {
	return !won ? cooled(blaze, tries)
		: std::min(kBlazeTop, blaze + (stars >= 3 ? 1 : 0));
}

Cards cards_of (const std::vector<std::string>& tempers) {
	const auto held = [&tempers] (const char* id) {
		return static_cast<int>(std::count(
			tempers.begin(), tempers.end(), std::string(id)));
	};
	Cards cards;
	cards.first_blood = held("first_blood");
	cards.executioner = held("executioner");
	cards.riposte = held("riposte");
	cards.breaker = held("breaker");
	cards.long_stun = held("long_stun");
	cards.overkill = held("overkill");
	cards.spark_rain = held("spark_rain");
	cards.heat_drain = held("heat_drain");
	cards.last_stand = held("last_stand");
	cards.four_hammer = held("four_hammer");
	cards.hobnails = held("hobnails");
	cards.frostbrand = held("frostbrand");
	cards.coolant = held("coolant");
	cards.every_twist = held("every_twist");
	cards.plonking = held("plonking");
	cards.plain_edge = held("plain_edge");
	cards.opener = held("opener");
	cards.hair_trigger = held("hair_trigger");
	cards.downstacker = held("downstacker");
	cards.white_heat = held("white_heat");
	cards.stride_span = held("stride_span");
	cards.open_flare = held("open_flare");
	cards.hard_quench = held("hard_quench");
	cards.thick_wick = held("thick_wick");
	cards.slow_burn = held("slow_burn");
	cards.heavy_hand = held("heavy_hand");
	cards.loaded_dice = held("loaded_dice");
	cards.striding = held("striding");
	cards.deep_bank = held("deep_bank");
	cards.dig_toll = held("dig_toll");
	return cards;
}

std::vector<std::string> board_cards (
		const std::vector<std::string>& tempers) {
	std::vector<std::string> kept;
	std::copy_if(tempers.begin(), tempers.end(), std::back_inserter(kept),
		[] (const std::string& id) {
			return std::find(std::begin(kPlayedHere), std::end(kPlayedHere),
				id) == std::end(kPlayedHere);
		});
	return kept;
}

Encounter::Encounter (std::vector<FoeSpec> specs, const Dials& dials,
		const Cards& cards, unsigned seed, const Terms& terms,
		std::vector<FoeSpec> queue)
	: dials_(dials), cards_(cards), terms_(terms),
		queue_(std::move(queue)), timer_(terms.timer),
		timer_full_(terms.timer), rng_(seed) {
	if (terms_.rule == Rule::Bellows) {
		dials_.tempo *= kBellowsTempo;
	}
	for (FoeSpec& spec : specs) {
		Foe foe = stand(std::move(spec));
		// A pack does not breathe in step: three first blows on one frame
		// is one blow drawn three times.
		foe.rest += static_cast<int>(foes_.size()) * 100;
		foes_.push_back(std::move(foe));
	}
}

Encounter::Foe Encounter::stand (FoeSpec spec) {
	Foe foe;
	foe.max_hp = std::max(1, whole(spec.hp * dials_.hp_of(spec)));
	foe.hp = foe.max_hp;
	foe.spec = std::move(spec);
	if (terms_.rule == Rule::Brittle) {
		// Always one short at the most: the next crack is what sets it off.
		foe.crack = std::min(kBrittleStart, crack_at() - 1);
	}
	line_up(foe);
	return foe;
}

// Hobnails, under whoever has just come in.
void Encounter::stud (size_t at) {
	if (cards_.hobnails > 0) {
		proc("hobnails", at, Happening::What::Crack, 3 * cards_.hobnails);
		crack(at, 3 * cards_.hobnails);
	}
}

// Rows on their way from a foe: under glass they are more.
int Encounter::sent (int rows) const {
	return terms_.rule == Rule::Glass ? whole(rows * kGlassRows) : rows;
}

// The next act of the round, with the blaze's dials on it.
void Encounter::line_up (Foe& foe) {
	foe.winding = false;
	foe.gauge = 0.;
	foe.left = 0;
	const std::vector<Act>& round
		= foe.spec.phases[static_cast<size_t>(foe.phase)];
	if (round.empty()) {
		foe.act = {};
		foe.rest = 0;
		return;
	}
	foe.act = round[static_cast<size_t>(foe.next)
		% round.size()];
	foe.next = (foe.next + 1) % static_cast<int>(round.size());
	Act& act = foe.act;
	act.windup = std::max(1, whole(act.windup / dials_.tempo));
	switch (act.intent) {
		case Intent::Seal:
			break;      // A wall is a wall; there is no half of one.
		case Intent::Steal:
			// Capped short of everything: a full drain leaves nothing to
			// take the next time and no reason to fear it.
			act.power = std::min(90,
				campaign::skill_rows(act.power, dials_.power_of(foe.spec)));
			break;
		default:
			act.power = campaign::skill_rows(act.power, dials_.power_of(foe.spec));
			break;
	}
	if (act.intent == Intent::Strike || act.intent == Intent::Barrage
		|| act.intent == Intent::Smash) {
		act.power = sent(act.power);
	}
	// Coolant is what makes a held thing let go sooner.
	if (holds_the_board(act.intent)) {
		act.hold = whole(act.hold
			* std::max(0.1, 1. - 0.3 * cards_.coolant));
	}
	if (act.breaks > 0) {
		// The bar grows with the blaze, or a deep ring's smash would break
		// on any clear at all.
		act.breaks = std::max(1, whole(act.breaks * dials_.breaks));
	}
	// The breath, uneven by a sixth either way, so a round is a rhythm
	// rather than a metronome.
	const int sway = static_cast<int>(rng_() % 31u);
	foe.rest = whole(act.rest * (85 + sway) / 100. / dials_.tempo);
}

int Encounter::left (size_t at) const {
	const Foe& foe = foes_[at];
	if (intent(at) < 0) {
		return 0;
	}
	// Nothing of the next act runs while it reels or stands in its
	// stance; a rage burns down all the same.
	const int idle = std::max(foe.stun, foe.stagger) + foe.counter
		+ foe.frozen;
	const auto frames = [&foe] (int steps, int wait) {
		const int quick = std::max(0, foe.rage - wait);
		const int owed = steps * kBeat - foe.gait;
		if (owed <= quick * kRageBeat) {
			return (std::max(0, owed) + kRageBeat - 1) / kRageBeat;
		}
		return quick + (owed - quick * kRageBeat + kBeat - 1) / kBeat;
	};
	if (foe.winding) {
		return idle + frames(foe.left, idle);
	}
	const int whole_way = idle + frames(foe.rest + foe.act.windup, idle);
	// The board still held is time it cannot start in, at whatever pace it
	// will be going by then.
	return hold_left_ > 0 && holds_the_board(foe.act.intent)
		? std::max(whole_way, hold_left_
			+ frames(foe.act.windup, hold_left_)) : whole_way;
}

int Encounter::span (size_t at) const {
	const Foe& foe = foes_[at];
	if (intent(at) < 0) {
		return 0;
	}
	const int full = foe.rage > 0
		? (foe.act.windup * kBeat + kRageBeat - 1) / kRageBeat
		: foe.act.windup;
	// A rage that gives out half way through leaves more to run than that.
	return foe.winding ? std::max(full, left(at)) : full;
}

int Encounter::gauge (size_t at) const {
	const Foe& foe = foes_[at];
	if (foe.down || !foe.winding || foe.act.breaks <= 0) {
		return -1;
	}
	return std::min(1000, static_cast<int>(
		foe.gauge * 1000. / foe.act.breaks));
}

int Encounter::intent (size_t at) const {
	const Foe& foe = foes_[at];
	return foe.down || foe.spec.harmless() ? -1
		: static_cast<int>(foe.act.intent);
}

int Encounter::layers () const {
	if (terms_.kind != RoomKind::Vault || foes_.empty()) {
		return 0;
	}
	const Foe& vault = foes_[0];
	return vault.down ? static_cast<int>(vault.spec.phases.size())
		: vault.phase;
}

bool Encounter::aim (int foe) {
	if (foe < 0 || foe >= static_cast<int>(foes_.size())
		|| foes_[static_cast<size_t>(foe)].down) {
		return false;
	}
	target_ = foe;
	return true;
}

bool Encounter::cleared () const {
	return !coming() && std::all_of(foes_.begin(), foes_.end(),
		[] (const Foe& foe) { return foe.down; });
}

bool Encounter::coming () const {
	return !foes_.empty() && wave_ < static_cast<int>(queue_.size())
		&& std::all_of(foes_.begin(), foes_.end(),
			[] (const Foe& foe) { return foe.down; });
}

int Encounter::take_rows () { return std::exchange(rows_, 0); }
int Encounter::take_drain () { return std::exchange(drain_, 0); }
int Encounter::take_shed () { return std::exchange(shed_, 0); }
int Encounter::take_breaks () { return std::exchange(broke_, 0); }
int Encounter::take_toll () { return std::exchange(toll_, 0); }
int Encounter::take_stoke () { return std::exchange(stoke_, 0); }
std::vector<Happening> Encounter::take_happenings () {
	return std::exchange(happenings_, {});
}

int Encounter::embers () const {
	return cards_.overkill > 0 ? std::min(kOverkillCap, spare_ / 20) : 0;
}

// What the room itself makes of a clear.
double Encounter::ruled (const Blow& blow) const {
	switch (terms_.rule) {
		case Rule::Spin:
			return blow.spin ? 2.5 : 0.8;
		case Rule::Quad:
			return blow.lines >= 4 ? 2. : blow.lines == 1 ? 0. : 1.;
		case Rule::Combo:
			return blow.combo > 0 ? 1. + 0.2 * std::min(10, blow.combo)
				: 0.7;
		case Rule::Glass:
			return 2.;
		case Rule::NoHold:
			return 1.4;
		case Rule::Heavy:
			return 1.3;
		default:
			return 1.;
	}
}

// And what the weapon does.
double Encounter::wielded (const Blow& blow) const {
	switch (terms_.weapon) {
		case Weapon::Awl:
			return blow.spin ? kAwlSpin : kAwlDull;
		case Weapon::Chain:
			return blow.combo > 0 ? 1. : kChainSlack;
		case Weapon::Torch:
			return kTorchHeat;
		default:
			return 1.;
	}
}

void Encounter::strike (const Blow& blow) {
	if (blow.lines <= 0 || cleared() || spent_) {
		return;
	}
	const size_t at = static_cast<size_t>(target_);
	// Between two of a rush it is the next one that will feel this.
	const bool proud = coming()
		? queue_[static_cast<size_t>(wave_)].proud : foes_[at].spec.proud;
	const double rule = ruled(blow);
	// The attack already carries Overdrive - the sim put it there. The
	// lines are this side's own, so this side has to.
	double amount = 10. * blow.lines * blow.overdrive + 20. * blow.attack
		+ 5. * blow.dug;
	if (terms_.rule == Rule::Tide) {
		amount += kTideDug * blow.dug;
	}
	// In this order: what is added, the foe's pride, the room's rule and
	// the weapon, the dice, First Blood, Last Stand - and then hit() has the
	// stagger and the shield. A clear the rule makes nothing of still counts
	// as one, but no card gets to say it added damage to it.
	const auto boast = [&] (const char* card, int added) {
		if (rule > 0.) {
			proc(card, at, Happening::What::Damage, added);
		}
	};
	++clears_;
	if (cards_.heavy_hand > 0
		&& clears_ % (cards_.heavy_hand > 1 ? 3 : 4) == 0) {
		amount += 40.;
		boast("heavy_hand", 40);
	}
	if (cards_.striding > 0 && blow.b2b > 0) {
		const int stride = cards_.striding * std::min(100, 20 * blow.b2b);
		amount += stride;
		boast("striding", stride);
	}
	if (terms_.weapon == Weapon::Chain) {
		amount += kChainLink * std::min(kChainLinks, blow.combo);
	}
	if (proud) {
		if (blow.lines >= 4 || blow.spin) {
			amount *= 2.;
		} else if (blow.lines <= 2) {
			amount *= 0.5;
		}
	}
	amount *= rule * wielded(blow);
	const auto lift = [&] (double by, const char* card) {
		boast(card, whole(amount * (by - 1.)));
		amount *= by;
	};
	int times = 1;
	if (cards_.loaded_dice > 0
		&& clears_ % (cards_.loaded_dice > 1 ? 2 : 3) == 0) {
		times = 2;
		lift(2., "loaded_dice");
	}
	if (cards_.first_blood > 0 && !drawn_) {
		lift(3., "first_blood");
	}
	// Three times nothing is not first blood: it waits for a clear that
	// draws some.
	drawn_ = drawn_ || rule > 0.;
	if (cards_.last_stand > 0 && blow.stack >= 14) {
		lift(1.5, "last_stand");
	}
	hit(at, amount, Happening::From::Clear,
		terms_.weapon == Weapon::Awl && blow.spin);
	brand(at, blow, times);
	toll_ += cards_.dig_toll * blow.dug;
	if (cards_.riposte > 0 && blow.cancelled > 0 && !cleared()) {
		// Whoever is being aimed at now: the clear itself may have just
		// put the first one down.
		const int back = 20 * cards_.riposte * blow.cancelled * times;
		proc("riposte", static_cast<size_t>(target_),
			Happening::What::Damage, back);
		hit(static_cast<size_t>(target_), back, Happening::From::Riposte);
	}
}

void Encounter::proc (const char* card, size_t at, Happening::What what,
		int amount) {
	Happening did;
	did.kind = Happening::Kind::Proc;
	did.foe = static_cast<int>(at);
	did.card = card;
	did.what = what;
	did.amount = amount;
	happenings_.push_back(did);
}

// What a clear leaves on the foe it struck: the burn first, so cracks that
// go off on the same clear go off on all of it. A foe the clear put down
// takes neither, and nor does whoever is aimed at next.
void Encounter::brand (size_t at, const Blow& blow, int times) {
	Foe& foe = foes_[at];
	if (foe.down) {
		return;
	}
	const bool rare = blow.lines >= 4 || blow.spin;
	const bool plain = blow.lines == 2 || blow.lines == 3;
	if (cards_.frostbrand > 0 && rare && !foe.spec.harmless()) {
		foe.frozen = std::max(foe.frozen,
			kFreezeFrames * cards_.frostbrand);
		proc("frostbrand", at, Happening::What::Rule, 0);
	}
	// Iron does a little of both by itself, so a card that only feeds on
	// one of them is worth something in a bare hand.
	sear(at, blow.overdrive > 1. ? times : 0, nullptr);
	sear(at, terms_.weapon == Weapon::Torch
		? kTorchBurn * blow.lines * times : 0, nullptr);
	sear(at, plain ? 3 * cards_.downstacker * times : 0, "downstacker");
	sear(at, blow.combo >= 3 ? 2 * cards_.spark_rain * times : 0,
		"spark_rain");
	sear(at, blow.overdrive > 1. ? 3 * cards_.white_heat * times : 0,
		"white_heat");
	sear(at, cards_.stride_span * std::min(5, blow.b2b) * times,
		"stride_span");
	sear(at, clock_ < kFlareFrames ? 3 * cards_.open_flare * times : 0,
		"open_flare");
	int cracks = rare ? times : 0;
	const auto chip = [&] (int count, const char* card) {
		if (count > 0) {
			cracks += count;
			proc(card, at, Happening::What::Crack, count);
		}
	};
	chip(blow.lines >= 4 ? 3 * cards_.four_hammer * times : 0,
		"four_hammer");
	chip(blow.spin ? 2 * cards_.every_twist * times : 0, "every_twist");
	chip(blow.dug * cards_.plonking * times, "plonking");
	chip(plain ? cards_.plain_edge * times : 0, "plain_edge");
	chip(clock_ < kOpenerFrames ? cards_.opener * times : 0, "opener");
	crack(at, cracks);
}

void Encounter::sear (size_t at, int stacks, const char* card) {
	Foe& foe = foes_[at];
	const int put = foe.down ? 0 : std::min(stacks, kBurnCap - foe.burn);
	if (put <= 0) {
		return;
	}
	if (foe.burn == 0) {
		foe.beat = kBurnBeat;
		foe.beats = 0;
	}
	foe.burn += put;
	if (card != nullptr) {
		proc(card, at, Happening::What::Burn, put);
	}
}

void Encounter::crack (size_t at, int cracks) {
	Foe& foe = foes_[at];
	if (foe.down || cracks <= 0) {
		return;
	}
	foe.crack += cracks;
	if (foe.crack < crack_at()) {
		return;
	}
	if (cards_.hair_trigger > 0 && foe.crack
		< (terms_.rule == Rule::Brittle ? kBrittleCracks : kCracks)) {
		proc("hair_trigger", at, Happening::What::Rule, 0);
	}
	shatter(at);
}

// Every crack at once, however many: what is over the mark is not kept.
void Encounter::shatter (size_t at) {
	Foe& foe = foes_[at];
	foe.crack = 0;
	Happening burst;
	burst.kind = Happening::Kind::Shatter;
	burst.foe = static_cast<int>(at);
	burst.amount = kShatterBase + kShatterBurn * foe.burn;
	happenings_.push_back(burst);
	hit(at, burst.amount, Happening::From::Shatter);
}

// A frame of every burn, in the order the foes stand. A shield eats a tick
// as it eats anything else, and the stack cools behind it all the same.
void Encounter::smoulder () {
	for (size_t at = 0; at < foes_.size(); ++at) {
		Foe& foe = foes_[at];
		if (foe.burn <= 0 || --foe.beat > 0) {
			continue;
		}
		const double bite = kBurnBite * foe.burn
			* (1. + 0.5 * cards_.thick_wick);
		foe.beat = kBurnBeat;
		if (++foe.beats % (1 + cards_.slow_burn) == 0) {
			--foe.burn;
		}
		hit(at, bite, Happening::From::Burn);
	}
}

void Encounter::scorch (int rows) {
	if (rows > 0 && !cleared() && !spent_) {
		// Three foes send into one queue, so whose rows these were is not
		// known: the one being aimed at answers for them.
		sear(static_cast<size_t>(target_), 2 * rows * cards_.hard_quench,
			"hard_quench");
	}
}

void Encounter::ignite () {
	if (spent_) {
		return;
	}
	for (size_t at = 0; cards_.deep_bank > 0 && at < foes_.size(); ++at) {
		if (!foes_[at].down || (at == 0 && coming())) {
			proc("deep_bank", at, Happening::What::Damage,
				60 * cards_.deep_bank);
			hit(at, 60. * cards_.deep_bank, Happening::From::Card);
		}
	}
}

void Encounter::hit (size_t at, double raw, Happening::From from,
		bool pierce) {
	Foe& foe = foes_[at];
	if (foe.down) {
		if (coming()) {
			// Nobody to feel it yet. Whoever steps in next will.
			const int kept = whole(raw);
			best_hit_ = std::max(best_hit_, kept);
			carry_ += kept;
		}
		return;
	}
	const int broken_before = breaks_;
	const bool weak = foe.stun > 0;
	const double swung = raw * (weak ? 2. : 1.) * (foe.rage > 0 ? 1.25 : 1.);
	// Only a clear is thrown back. What a card does on its own has nobody's
	// hand on it to punish.
	const int thrown = foe.counter > 0 && from == Happening::From::Clear
		? std::min(kCounterRows, whole(swung) / kCounterDamage) : 0;
	// Never less than one, unless the room's rule made it nothing at all.
	int amount = swung > 0. ? std::max(1,
		whole(swung * (foe.counter > 0 ? 0.5 : 1.))) : 0;
	int guarded = pierce ? 0 : std::min(foe.guard, amount);
	if ((from == Happening::From::Clear || from == Happening::From::Burn)
		&& cards_.executioner > 0) {
		const int bar = cards_.executioner > 1 ? 25 : 15;
		if (static_cast<long>(foe.hp) * 100
			< static_cast<long>(foe.max_hp) * bar) {
			// No shield answers this one. That is the card.
			if (amount - guarded < foe.hp) {
				proc("executioner", at, Happening::What::Damage, foe.hp);
			}
			guarded = 0;
			amount = std::max(amount, foe.hp);
		}
	}
	foe.guard -= guarded;
	// The gauge counts the swing, not what got through: a shield is not
	// also a way to finish the wind-up in peace.
	if (foe.winding && foe.act.breaks > 0) {
		foe.gauge += amount * (1. + 0.5 * cards_.breaker
			+ (terms_.weapon == Weapon::Hammer
				&& from == Happening::From::Clear ? kHammerGauge : 0.));
	}
	amount -= guarded;
	const int over = std::max(0, amount - foe.hp);
	foe.hp = std::max(0, foe.hp - amount);
	// What spills into the next of a rush is counted where it lands, and
	// a heap of it is nobody's best blow.
	const int counted = amount
		- (wave_ < static_cast<int>(queue_.size()) ? over : 0);
	damage_ += counted;
	if (from != Happening::From::Carry) {
		best_hit_ = std::max(best_hit_, amount);
	}
	if (cards_.heat_drain > 0) {
		heat_ += counted;
		shed_ += heat_ / 100;
		heat_ %= 100;
	}
	Happening told;
	told.kind = Happening::Kind::Damage;
	told.foe = static_cast<int>(at);
	told.amount = amount;
	told.from = from;
	told.guarded = guarded;
	told.weak = weak;
	told.hp = foe.hp;
	happenings_.push_back(told);
	if (foe.hp == 0) {
		fell(at, over);
		return;
	}
	if (thrown > 0) {
		const int rows = sent(thrown);
		rows_ += rows;
		Happening back;
		back.kind = Happening::Kind::Countered;
		back.foe = static_cast<int>(at);
		back.amount = rows;
		happenings_.push_back(back);
	}
	if (foe.winding && foe.act.breaks > 0
		&& foe.gauge >= foe.act.breaks) {
		++breaks_;
		++broke_;
		// Everything on its way is swept off with it, the rows of a volley
		// still in the air too.
		volley_ = 0;
		rows_ = 0;
		foe.stun = kStunFrames + kLongStunFrames * cards_.long_stun;
		line_up(foe);
		Happening broken;
		broken.kind = Happening::Kind::Broken;
		broken.foe = static_cast<int>(at);
		broken.frames = foe.stun;
		happenings_.push_back(broken);
	}
	// Phases only ever go forward: a mend buys time, not an easier round.
	const int count = static_cast<int>(foe.spec.phases.size());
	int phase = foe.phase;
	while (phase + 1 < count && foe.hp <= foe.max_hp
			* foe.spec.turn(static_cast<size_t>(phase)) + 1e-6) {
		++phase;
	}
	if (phase != foe.phase) {
		foe.phase = phase;
		foe.next = 0;
		// Whatever it was about to do is dropped, stance and rage with it.
		// It reels, and comes out of that straight into the new round.
		foe.counter = 0;
		foe.rage = 0;
		foe.stagger = foe.spec.harmless() ? 0 : kStaggerFrames;
		// And what it had laid on the board goes too, so the new round can
		// open on one of its own.
		if (hold_foe_ == static_cast<int>(at)) {
			lift();
		}
		line_up(foe);
		foe.rest = 0;
		Happening turned;
		turned.kind = Happening::Kind::Phase;
		turned.foe = static_cast<int>(at);
		turned.phase = phase;
		happenings_.push_back(turned);
	}
	if (breaks_ > broken_before) {
		ring(at);
	}
}

// What the cards make of a break, once the break itself is settled.
void Encounter::ring (size_t at) {
	if (cards_.long_stun > 0) {
		proc("long_stun", at, Happening::What::Rule, 0);
	}
	if (cards_.breaker > 0) {
		proc("breaker", at, Happening::What::Rule, 0);
		if (foes_[at].crack > 0) {
			shatter(at);
		}
	}
}

void Encounter::fell (size_t at, int over) {
	Foe& foe = foes_[at];
	foe.down = true;
	foe.winding = false;
	foe.stun = 0;
	foe.stagger = 0;
	foe.counter = 0;
	foe.rage = 0;
	foe.guard = 0;
	foe.gauge = 0.;
	foe.burn = 0;
	foe.crack = 0;
	foe.frozen = 0;
	const int paid = embers();
	spare_ += over;
	if (embers() > paid) {
		proc("overkill", at, Happening::What::Rule, 0);
	}
	Happening down;
	down.kind = Happening::Kind::Down;
	down.foe = static_cast<int>(at);
	down.amount = over;
	happenings_.push_back(down);
	if (hold_foe_ == static_cast<int>(at)) {
		lift();
	}
	if (coming()) {
		volley_ = 0;
		next_ = kNextFrames;
		carry_ += over;
		return;
	}
	if (cleared()) {
		volley_ = 0;
		return;
	}
	if (target_ == static_cast<int>(at)) {
		// An aim left on a corpse would swallow the next clear.
		for (size_t next = 0; next < foes_.size(); ++next) {
			if (!foes_[next].down) {
				target_ = static_cast<int>(next);
				break;
			}
		}
	}
}

// Whether something is held over the board, or already announced. The
// second half matters: two warnings up at once would mean one of them was
// lying.
bool Encounter::board_taken () const {
	return hold_left_ > 0 || std::any_of(foes_.begin(), foes_.end(),
		[] (const Foe& foe) {
			return !foe.down && foe.winding
				&& holds_the_board(foe.act.intent);
		});
}

void Encounter::lift () {
	if (hold_foe_ < 0) {
		return;
	}
	Happening over;
	over.kind = Happening::Kind::Effect;
	over.foe = hold_foe_;
	over.intent = hold_;
	over.on = false;
	happenings_.push_back(over);
	hold_left_ = 0;
	hold_foe_ = -1;
	walls_ = 0;
}

void Encounter::land (size_t at) {
	Foe& foe = foes_[at];
	const Act act = foe.act;
	Happening told;
	told.kind = Happening::Kind::Act;
	told.foe = static_cast<int>(at);
	told.intent = act.intent;
	told.power = act.power;
	told.frames = act.hold;
	happenings_.push_back(told);
	smashed_ += act.breaks > 0 ? 1 : 0;
	switch (act.intent) {
		case Intent::Smash:
			drain_ = std::max(drain_, kSmashDrain);
			rows_ += act.power;
			break;
		case Intent::Strike:
			rows_ += act.power;
			break;
		case Intent::Barrage:
			volley_ += act.power;
			break;
		case Intent::Steal:
			drain_ = std::max(drain_, act.power);
			break;
		case Intent::Guard:
			// A second shield replaces the first. Stacked, a foe left
			// alone for a minute could not be hurt at all.
			foe.guard = std::max(foe.guard, act.power);
			break;
		case Intent::Counter:
			foe.counter = act.hold;
			break;
		case Intent::Rage:
			foe.rage = act.hold;
			break;
		case Intent::Mend:
			foe.hp = std::min(foe.max_hp, foe.hp + act.power);
			break;
		default: {
			hold_ = act.intent;
			hold_left_ = act.hold;
			hold_foe_ = static_cast<int>(at);
			first_ = (at + 1) % foes_.size();
			walls_ = act.intent != Intent::Seal ? 0
				: act.power >= 2 ? 3 : 1 << (rng_() % 2u);
			told.kind = Happening::Kind::Effect;
			told.on = true;
			happenings_.push_back(told);
			break;
		}
	}
	line_up(foe);
}

// The next of a rush, into the place the last one fell in.
void Encounter::step_in () {
	const size_t at = 0;
	target_ = 0;
	foes_[at] = stand(queue_[static_cast<size_t>(wave_)]);
	++wave_;
	Happening next;
	next.kind = Happening::Kind::Next;
	next.foe = static_cast<int>(at);
	next.amount = wave_;
	happenings_.push_back(next);
	if (const int owed = std::exchange(carry_, 0); owed > 0) {
		hit(at, owed, Happening::From::Carry);
	}
	if (!foes_[at].down) {
		stud(at);
	}
}

// The place's own hand in it. It waits for somebody to strike.
void Encounter::go_off () {
	device_ -= device_ > 0 ? 1 : 0;
	const size_t at = static_cast<size_t>(target_);
	if (device_ > 0 || foes_[at].down) {
		return;
	}
	device_ = kDeviceFrames;
	Happening struck;
	struck.kind = Happening::Kind::Device;
	struck.foe = target_;
	struck.what = terms_.place == 1 ? Happening::What::Crack
		: terms_.place == 2 ? Happening::What::Burn
		: Happening::What::Gauge;
	struck.amount = terms_.place == 1 ? kLightningCracks
		: terms_.place == 2 ? kCrucibleBurn : kHeartStoke;
	happenings_.push_back(struck);
	if (terms_.place == 1) {
		crack(at, kLightningCracks);
	} else if (terms_.place == 2) {
		sear(at, kCrucibleBurn, nullptr);
	} else {
		stoke_ += kHeartStoke;
	}
}

// A frame off the room's clock, whatever state the foe is in.
void Encounter::run_down () {
	if (--timer_ > 0) {
		return;
	}
	if (terms_.kind == RoomKind::Vault) {
		spent_ = true;
		return;
	}
	rows_ += terms_.boom;
	Happening boom;
	boom.kind = Happening::Kind::Boom;
	boom.foe = target_;
	boom.amount = terms_.boom;
	happenings_.push_back(boom);
	timer_full_ = std::max(kBombLeast, whole(timer_full_ * kBombAgain));
	timer_ = timer_full_;
}

void Encounter::tick () {
	if (cleared() || spent_) {
		return;
	}
	if (!opened_) {
		// On the first frame of the fight and not at the door: a blow has
		// to be seen to land, and nobody sees one behind the countdown.
		opened_ = true;
		for (size_t at = 0; at < foes_.size(); ++at) {
			stud(at);
		}
		if (cleared()) {
			return;
		}
	}
	++clock_;
	if (coming() && --next_ <= 0) {
		step_in();
	}
	smoulder();
	if (terms_.place > 0 && !cleared()) {
		go_off();
	}
	if (cleared()) {
		return;
	}
	if (terms_.timer > 0) {
		run_down();
		if (spent_) {
			return;
		}
	}
	if (terms_.rule == Rule::Tide && clock_ % kTideFrames == 0) {
		++rows_;
	}
	if (hold_left_ > 0 && --hold_left_ == 0) {
		lift();
	}
	if (volley_ > 0 && --volley_wait_ <= 0) {
		--volley_;
		++rows_;
		volley_wait_ = kVolleyGap;
	}
	const size_t start = first_;
	for (size_t step = 0; step < foes_.size(); ++step) {
		// Whoever held the board last asks for it last, or the first
		// meddler in a pack would be the only one ever heard from.
		const size_t at = (start + step) % foes_.size();
		Foe& foe = foes_[at];
		if (foe.down) {
			continue;
		}
		const bool raging = foe.rage > 0;
		foe.rage -= raging ? 1 : 0;
		const bool reeling = foe.stun > 0 || foe.stagger > 0;
		foe.stun -= foe.stun > 0 ? 1 : 0;
		foe.stagger -= foe.stagger > 0 ? 1 : 0;
		if (reeling) {
			continue;
		}
		if (foe.counter > 0) {
			// It waits in its stance and readies nothing: what comes after
			// starts only once the guard is dropped.
			--foe.counter;
			continue;
		}
		if (foe.frozen > 0) {
			--foe.frozen;
			continue;
		}
		foe.gait += raging ? kRageBeat : kBeat;
		for (; foe.gait >= kBeat; foe.gait -= kBeat) {
			if (foe.counter == 0) {
				advance(at);
			}
		}
	}
}

// One step of a foe's round: a frame of it, or a bit less under a rage.
void Encounter::advance (size_t at) {
	Foe& foe = foes_[at];
	if (foe.spec.harmless()) {
		return;
	}
	if (foe.winding) {
		if (--foe.left <= 0) {
			land(at);
		}
		return;
	}
	if (foe.rest > 0) {
		--foe.rest;
		return;
	}
	if (holds_the_board(foe.act.intent) && board_taken()) {
		return;
	}
	foe.winding = true;
	foe.left = foe.act.windup;
	foe.gauge = 0.;
	Happening warned;
	warned.kind = Happening::Kind::Windup;
	warned.foe = static_cast<int>(at);
	warned.intent = foe.act.intent;
	warned.power = foe.act.power;
	warned.frames = left(at);
	happenings_.push_back(warned);
}

} // namespace bridge
} // namespace forcetris

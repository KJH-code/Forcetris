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

Dials dials_for (int difficulty, bool endless, int ring) {
	Dials dials;
	dials.hp = difficulty == campaign::kMild ? 0.8
		: difficulty == campaign::kWhite ? 1.25 : 1.;
	dials.windup = difficulty == campaign::kMild ? 1.25 : 1.;
	if (endless) {
		dials.hp *= 1. + 0.2 * std::max(0, ring);
	}
	dials.power = campaign::skill_scale(difficulty, endless, ring);
	return dials;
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
		const Cards& cards, unsigned seed)
	: dials_(dials), cards_(cards), rng_(seed) {
	for (FoeSpec& spec : specs) {
		Foe foe;
		foe.max_hp = std::max(1, whole(spec.hp * dials.hp));
		foe.hp = foe.max_hp;
		foe.spec = std::move(spec);
		line_up(foe);
		// A pack does not breathe in step: three first blows on one frame
		// is one blow drawn three times.
		foe.rest += static_cast<int>(foes_.size()) * 100;
		foes_.push_back(std::move(foe));
	}
}

// The next act of the round, with the fire's dials on it.
void Encounter::line_up (Foe& foe) {
	foe.winding = false;
	foe.gauge = 0.;
	foe.left = 0;
	const std::vector<Act>& round
		= foe.spec.phases[static_cast<size_t>(foe.phase)];
	foe.act = round[static_cast<size_t>(foe.next)
		% round.size()];
	foe.next = (foe.next + 1) % static_cast<int>(round.size());
	Act& act = foe.act;
	act.windup = std::max(1, whole(act.windup * dials_.windup));
	switch (act.intent) {
		case Intent::Seal:
			break;      // A wall is a wall; there is no half of one.
		case Intent::Steal:
			// Capped short of everything: a full drain leaves nothing to
			// take the next time and no reason to fear it.
			act.power = std::min(90,
				campaign::skill_rows(act.power, dials_.power));
			break;
		default:
			act.power = campaign::skill_rows(act.power, dials_.power);
			break;
	}
	// Coolant is what makes a held thing let go sooner.
	act.hold = whole(act.hold * std::max(0.1, 1. - 0.3 * cards_.coolant));
	if (act.breaks > 0) {
		// The bar grows with the foe, or a deep ring's smash would break
		// on any clear at all.
		act.breaks = std::max(1, whole(act.breaks * dials_.hp));
	}
	// The breath, uneven by a sixth either way, so a round is a rhythm
	// rather than a metronome.
	const int sway = static_cast<int>(rng_() % 31u);
	foe.rest = act.rest * (85 + sway) / 100;
}

int Encounter::left (size_t at) const {
	const Foe& foe = foes_[at];
	if (foe.down) {
		return 0;
	}
	if (foe.winding) {
		return foe.frozen + foe.left;
	}
	int wait = foe.stun + foe.frozen + foe.rest;
	if (holds_the_board(foe.act.intent)) {
		wait = std::max(wait, hold_left_);
	}
	return wait + foe.act.windup;
}

int Encounter::gauge (size_t at) const {
	const Foe& foe = foes_[at];
	if (foe.down || !foe.winding || foe.act.breaks <= 0) {
		return -1;
	}
	return std::min(1000, static_cast<int>(
		foe.gauge * 1000. / foe.act.breaks));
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
	return std::all_of(foes_.begin(), foes_.end(),
		[] (const Foe& foe) { return foe.down; });
}

int Encounter::take_rows () { return std::exchange(rows_, 0); }
int Encounter::take_drain () { return std::exchange(drain_, 0); }
int Encounter::take_shed () { return std::exchange(shed_, 0); }
int Encounter::take_toll () { return std::exchange(toll_, 0); }
std::vector<Happening> Encounter::take_happenings () {
	return std::exchange(happenings_, {});
}

int Encounter::embers () const {
	return cards_.overkill > 0 ? std::min(kOverkillCap, spare_ / 20) : 0;
}

void Encounter::strike (const Blow& blow) {
	if (blow.lines <= 0 || cleared()) {
		return;
	}
	const size_t at = static_cast<size_t>(target_);
	const Foe& foe = foes_[at];
	// The attack already carries Overdrive - the sim put it there. The
	// lines are this side's own, so this side has to.
	double amount = 10. * blow.lines * blow.overdrive + 20. * blow.attack
		+ 5. * blow.dug;
	// In this order: what is added, the foe's pride, the dice, First Blood,
	// Last Stand - and then hit() has the stagger and the shield.
	++clears_;
	if (cards_.heavy_hand > 0
		&& clears_ % (cards_.heavy_hand > 1 ? 3 : 4) == 0) {
		amount += 40.;
		proc("heavy_hand", at, Happening::What::Damage, 40);
	}
	if (cards_.striding > 0 && blow.b2b > 0) {
		const int stride = cards_.striding * std::min(100, 20 * blow.b2b);
		amount += stride;
		proc("striding", at, Happening::What::Damage, stride);
	}
	if (foe.spec.proud) {
		if (blow.lines >= 4 || blow.spin) {
			amount *= 2.;
		} else if (blow.lines <= 2) {
			amount *= 0.5;
		}
	}
	const auto lift = [&] (double by, const char* card) {
		proc(card, at, Happening::What::Damage, whole(amount * (by - 1.)));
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
	drawn_ = true;
	if (cards_.last_stand > 0 && blow.stack >= 14) {
		lift(1.5, "last_stand");
	}
	hit(at, amount, Happening::From::Clear);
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
	const bool plain = !rare && blow.lines >= 2;
	if (cards_.frostbrand > 0 && rare) {
		foe.frozen = std::max(foe.frozen,
			kFreezeFrames * cards_.frostbrand);
		proc("frostbrand", at, Happening::What::Rule, 0);
	}
	// Iron does a little of both by itself, so a card that only feeds on
	// one of them is worth something in a bare hand.
	sear(at, blow.overdrive > 1. ? times : 0, nullptr);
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
	if (foe.crack < kCracks) {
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
	if (rows > 0 && !cleared()) {
		// Three foes send into one queue, so whose rows these were is not
		// known: the one being aimed at answers for them.
		sear(static_cast<size_t>(target_), 2 * rows * cards_.hard_quench,
			"hard_quench");
	}
}

void Encounter::ignite () {
	for (size_t at = 0; cards_.deep_bank > 0 && at < foes_.size(); ++at) {
		if (!foes_[at].down) {
			proc("deep_bank", at, Happening::What::Damage,
				60 * cards_.deep_bank);
			hit(at, 60. * cards_.deep_bank, Happening::From::Card);
		}
	}
}

void Encounter::hit (size_t at, double raw, Happening::From from) {
	Foe& foe = foes_[at];
	if (foe.down) {
		return;
	}
	const int broken_before = breaks_;
	const bool weak = foe.stun > 0;
	int amount = std::max(1, whole(raw * (weak ? 1.5 : 1.)));
	int guarded = std::min(foe.guard, amount);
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
		foe.gauge += amount * (1. + 0.5 * cards_.breaker);
	}
	amount -= guarded;
	damage_ += amount;
	best_hit_ = std::max(best_hit_, amount);
	if (cards_.heat_drain > 0) {
		heat_ += amount;
		shed_ += heat_ / 100;
		heat_ %= 100;
	}
	const int over = std::max(0, amount - foe.hp);
	foe.hp = std::max(0, foe.hp - amount);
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
	if (foe.winding && foe.act.breaks > 0
		&& foe.gauge >= foe.act.breaks) {
		++breaks_;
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
	while (phase + 1 < count && static_cast<long>(foe.hp) * count
			<= static_cast<long>(foe.max_hp) * (count - phase - 1)) {
		++phase;
	}
	if (phase != foe.phase) {
		foe.phase = phase;
		foe.next = 0;
		if (!foe.winding) {
			// A blow already on its way still lands; anything less than
			// that gives way to the new temper.
			line_up(foe);
		}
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
	switch (act.intent) {
		case Intent::Strike:
		case Intent::Smash:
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

void Encounter::tick () {
	if (cleared()) {
		return;
	}
	if (!opened_) {
		// On the first frame of the fight and not at the door: a blow has
		// to be seen to land, and nobody sees one behind the countdown.
		opened_ = true;
		for (size_t at = 0; cards_.hobnails > 0 && at < foes_.size(); ++at) {
			proc("hobnails", at, Happening::What::Crack,
				3 * cards_.hobnails);
			crack(at, 3 * cards_.hobnails);
		}
		if (cleared()) {
			return;
		}
	}
	++clock_;
	smoulder();
	if (cleared()) {
		return;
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
		foe.counter -= foe.counter > 0 ? 1 : 0;
		foe.rage -= foe.rage > 0 ? 1 : 0;
		if (foe.stun > 0) {
			--foe.stun;
			continue;
		}
		if (foe.frozen > 0) {
			--foe.frozen;
			continue;
		}
		if (foe.winding) {
			if (--foe.left <= 0) {
				land(at);
			}
			continue;
		}
		if (foe.rest > 0) {
			--foe.rest;
			continue;
		}
		if (holds_the_board(foe.act.intent) && board_taken()) {
			continue;
		}
		foe.winding = true;
		foe.left = foe.act.windup;
		foe.gauge = 0.;
		Happening warned;
		warned.kind = Happening::Kind::Windup;
		warned.foe = static_cast<int>(at);
		warned.intent = foe.act.intent;
		warned.power = foe.act.power;
		warned.frames = foe.act.windup;
		happenings_.push_back(warned);
	}
}

} // namespace bridge
} // namespace forcetris

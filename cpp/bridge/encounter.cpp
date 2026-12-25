#include "encounter.hpp"

#include <algorithm>
#include <cmath>
#include <utility>

#include "forcetris/campaign.hpp"

namespace forcetris {
namespace bridge {

namespace {

// Frames between two rows of one barrage: close enough to be one volley,
// far enough apart that a quick clear can catch the tail of it.
constexpr int kVolleyGap = 20;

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
	return cards;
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
	act.windup = std::max(1, whole(act.windup * dials_.windup
		* (1. + 0.15 * cards_.frostbrand)));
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
		return foe.left;
	}
	int wait = foe.stun + foe.rest;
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
	if (blow.lines >= 4) {
		amount += 40. * cards_.four_hammer;
	}
	if (blow.spin) {
		amount += 20. * cards_.every_twist;
	}
	if (blow.combo >= 3) {
		amount += 15. * cards_.spark_rain;
	}
	if (foe.spec.proud) {
		if (blow.lines >= 4 || blow.spin) {
			amount *= 2.;
		} else if (blow.lines <= 2) {
			amount *= 0.5;
		}
	}
	if (cards_.first_blood > 0 && !drawn_) {
		amount *= 3.;
	}
	drawn_ = true;
	if (cards_.last_stand > 0 && blow.stack >= 14) {
		amount *= 1.5;
	}
	hit(at, amount, Happening::From::Clear);
	if (cards_.riposte > 0 && blow.cancelled > 0 && !cleared()) {
		// Whoever is being aimed at now: the clear itself may have just
		// put the first one down.
		hit(static_cast<size_t>(target_),
			10. * cards_.riposte * blow.cancelled,
			Happening::From::Riposte);
	}
}

void Encounter::hit (size_t at, double raw, Happening::From from) {
	Foe& foe = foes_[at];
	if (foe.down) {
		return;
	}
	const bool weak = foe.stun > 0;
	int amount = std::max(1, whole(raw * (weak ? 1.5 : 1.)));
	int guarded = std::min(foe.guard, amount);
	if (from == Happening::From::Clear && cards_.executioner > 0) {
		const int bar = cards_.executioner > 1 ? 25 : 15;
		if (static_cast<long>(foe.hp) * 100
			< static_cast<long>(foe.max_hp) * bar) {
			// No shield answers this one. That is the card.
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
}

void Encounter::fell (size_t at, int over) {
	Foe& foe = foes_[at];
	foe.down = true;
	foe.winding = false;
	foe.stun = 0;
	foe.guard = 0;
	foe.gauge = 0.;
	spare_ += over;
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
			hit(at, 30. * cards_.hobnails, Happening::From::Opening);
		}
		if (cleared()) {
			return;
		}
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

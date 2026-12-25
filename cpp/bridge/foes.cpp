// The foe table: who is standing in every room that is a fight.
//
// Nothing but numbers, the way stages.cpp is nothing but recipes. They are
// written at blaze 4, where the forged fire starts; dials_for scales them
// from there, and most of what separates one chapter from the next is the
// blaze the climb has reached. Hit points and pace were set against
// foe_balance --climb, not by eye - change a row, run it again.
//
// The rules a row has to keep, which encountercheck holds it to:
//  - every foe carries at least one smash that can be broken, because the
//    wind-up is where the fight is won;
//  - nobody imposes what the room already does (no lights out in a room
//    that is dark), and never the dark and the smoke on one foe;
//  - a miniboss has two phases, a boss three, a room one;
//  - every phase opens on something the ones before it never did, because
//    the stagger runs straight into its first act;
//  - after a stance comes an attack, and within two seconds: waiting it out
//    is the right answer, and has to cost something;
//  - chapter one keeps its stances and rages for the watch at its top.
#include "encounter.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <utility>

#include "forcetris/campaign.hpp"

namespace forcetris {
namespace bridge {

namespace {

int frames (double seconds) { return static_cast<int>(seconds * 50. + 0.5); }

// Breath, warning, and what it is worth - in seconds, because that is how
// a fight is thought about.
Act strike (double rest, double warn, int rows) {
	return {Intent::Strike, frames(rest), frames(warn), rows, 0, 0};
}
Act barrage (double rest, double warn, int rows) {
	return {Intent::Barrage, frames(rest), frames(warn), rows, 0, 0};
}
Act steal (double rest, double warn, int percent) {
	return {Intent::Steal, frames(rest), frames(warn), percent, 0, 0};
}
Act guard (double rest, double warn, int damage) {
	return {Intent::Guard, frames(rest), frames(warn), damage, 0, 0};
}
Act mend (double rest, double warn, int points) {
	return {Intent::Mend, frames(rest), frames(warn), points, 0, 0};
}
Act smash (double rest, double warn, int rows, int breaks) {
	return {Intent::Smash, frames(rest), frames(warn), rows, 0, breaks};
}
// The held ones, by how long they hold.
Act held (Intent intent, double rest, double warn, double hold,
		int power = 0) {
	return {intent, frames(rest), frames(warn), power, frames(hold), 0};
}
Act seal (double rest, double warn, double hold) {
	return held(Intent::Seal, rest, warn, hold, 1);
}
Act pincer (double rest, double warn, double hold) {
	return held(Intent::Seal, rest, warn, hold, 2);
}
Act dark (double rest, double warn, double hold) {
	return held(Intent::Dark, rest, warn, hold);
}
Act fog (double rest, double warn, double hold) {
	return held(Intent::Fog, rest, warn, hold);
}
Act heavy (double rest, double warn, double hold) {
	return held(Intent::Heavy, rest, warn, hold);
}
Act chill (double rest, double warn, double hold) {
	return held(Intent::Chill, rest, warn, hold);
}
Act bar (double rest, double warn, double hold) {
	return held(Intent::Bar, rest, warn, hold);
}

// The two it does to itself, by how long they last.
Act counter (double rest, double warn, double hold) {
	return held(Intent::Counter, rest, warn, hold);
}
Act rage (double rest, double warn, double hold) {
	return held(Intent::Rage, rest, warn, hold);
}

using Round = std::vector<Act>;

std::map<std::string, Room> table () {
	std::map<std::string, Room> rooms;
	const auto add = [&rooms] (const char* id, int hp, int par,
			std::vector<Round> phases, bool proud = false) {
		rooms[id].par = par;
		rooms[id].foes.push_back({id, hp, std::move(phases), proud});
	};

	// --- Chapter 1: The Outer Yard. ------------------------------------
	// The first thing anyone ever hits. It is slow, it is weak, and its
	// one big swing is there to be broken.
	add("c1s1", 230, 60, {{
		strike(10, 5, 1), smash(9, 8, 2, 40),
	}});
	// A heap: it hides behind itself.
	// Behind one of the first doors, so it leaves room to look around.
	add("c1s2", 230, 50, {{
		guard(5, 2.5, 30), strike(5, 4, 1), strike(4, 3, 2),
		smash(5, 7, 3, 50),
	}});
	// Falls apart and sticks itself back together.
	add("c1s4", 280, 50, {{
		strike(4, 3, 2), mend(4, 3, 30), barrage(3, 3, 3),
		smash(4, 6, 4, 55),
	}});
	// Small, quick, and never hits hard.
	add("c1k1", 270, 45, {{
		barrage(3, 2, 2), strike(2, 2, 1), barrage(2, 2, 3),
		smash(3, 5, 3, 50),
	}});
	// Proud: points were the old way to say "make it a good one".
	add("c1s10", 190, 50, {{
		strike(4, 3, 3), steal(4, 2.5, 40), smash(4, 6, 4, 60),
	}}, true);
	add("c1s5", 270, 50, {{
		strike(4, 3, 2), heavy(4, 2.5, 6), barrage(3, 3, 2),
		smash(4, 6, 3, 55),
	}});
	// The floor that climbs: one row, again and again.
	add("c1s6", 280, 50, {{
		strike(2, 2, 1), strike(2, 2, 1), strike(2, 2, 1), strike(2, 2, 1),
		smash(3, 6, 4, 55),
	}});
	add("c1s9", 280, 50, {{
		strike(4, 3, 2), bar(4, 2.5, 6), strike(3, 3, 2),
		smash(4, 6, 4, 55),
	}});
	add("c1s7", 280, 50, {{
		steal(3, 2.5, 40), strike(3, 3, 2), strike(2, 3, 2),
		smash(4, 5, 4, 55),
	}});
	// The Underwarden: rust and the tongs. Hurt, it learns to parry.
	add("c1m1", 620, 100, {
		{strike(4, 3, 2), bar(4, 2.5, 6), smash(4, 6, 4, 60)},
		{counter(2, 2.5, 3.5), barrage(1, 2, 4), bar(4, 2.5, 6),
			smash(4, 6, 4, 65)},
	});
	// The Gatekeeper: rust, the gate, the lamps, and then its temper.
	add("c1s8", 1040, 150, {
		{strike(4, 3, 2), seal(4, 2.5, 7), smash(4, 6, 4, 60)},
		{dark(3, 2.5, 6), strike(3, 3, 3), guard(3, 2.5, 50),
			smash(4, 6, 4, 65)},
		{rage(2, 2, 9), strike(3, 3, 2), seal(3, 2.5, 7),
			strike(3, 3, 3), smash(4, 6, 5, 75)},
	});
	// The Slag Fist and the Anvil-Breaker: weight, and long warnings.
	add("c1m2", 620, 100, {
		{smash(4, 7, 4, 65), heavy(4, 2.5, 6)},
		{rage(2, 2, 8), smash(4, 7, 5, 70), heavy(4, 2.5, 6),
			strike(3, 3, 3)},
	});
	add("c1b2", 1010, 150, {
		{smash(5, 7, 5, 70), heavy(4, 2.5, 6)},
		{counter(2, 2.5, 4), smash(1, 6, 4, 65), heavy(4, 2.5, 6),
			strike(3, 3, 2)},
		{rage(2, 2, 9), smash(4, 7, 6, 80), strike(3, 3, 3),
			smash(4, 6, 5, 70)},
	});
	// The Lamplighter and the Rust Weaver: never still, never heavy.
	add("c1m3", 580, 100, {
		{seal(3, 2.5, 6), strike(3, 2.5, 2), bar(3, 2.5, 5),
			smash(4, 5, 3, 55)},
		{dark(3, 2.5, 6), barrage(2, 2, 3), counter(3, 2.5, 3),
			strike(1, 2, 3), seal(3, 2.5, 6), smash(4, 5, 4, 55)},
	});
	add("c1b3", 1020, 150, {
		{seal(3, 2.5, 6), strike(3, 2.5, 2), steal(3, 2.5, 40),
			smash(4, 5, 3, 60)},
		{counter(2, 2.5, 3), barrage(1, 2, 4), dark(3, 2.5, 6),
			strike(3, 2.5, 2), smash(4, 5, 4, 60)},
		{rage(2, 2, 8), steal(3, 2, 50), strike(3, 2.5, 2),
			dark(3, 2.5, 6), strike(3, 2.5, 2), smash(4, 5, 4, 65)},
	});

	// --- Chapter 2: The Deep Forge. ------------------------------------
	add("c2s1", 280, 50, {{
		strike(3, 3, 2), heavy(4, 2.5, 6), strike(3, 3, 3),
		smash(4, 6, 4, 60),
	}});
	add("c2k1", 270, 45, {{
		barrage(2, 2, 3), strike(2, 2, 2), rage(3, 2, 6),
		strike(2, 2, 1), smash(3, 5, 4, 60),
	}});
	add("c2s10", 200, 50, {{
		guard(3, 2.5, 50), strike(4, 3, 3), smash(4, 6, 4, 65),
	}}, true);
	add("c2s3", 280, 50, {{
		mend(4, 3, 40), strike(3, 3, 2), barrage(3, 3, 3),
		smash(4, 6, 4, 60),
	}});
	add("c2s9", 280, 50, {{
		strike(3, 3, 2), bar(4, 2.5, 6), barrage(3, 2.5, 3),
		smash(4, 6, 4, 60),
	}});
	add("c2s4", 270, 50, {{
		steal(3, 2.5, 50), barrage(3, 3, 3), strike(3, 3, 2),
		smash(4, 5, 4, 60),
	}});
	// Buried, and in no hurry: it lets the player come to it.
	add("c2s5", 280, 50, {{
		counter(3, 2.5, 3), strike(1, 2, 3), guard(4, 2.5, 40),
		smash(4, 6, 4, 60),
	}});
	add("c2s6", 280, 50, {{
		strike(2, 2, 1), strike(2, 2, 1), strike(2, 2, 2),
		strike(2, 2, 1), smash(3, 6, 4, 60),
	}});
	add("c2s7", 270, 55, {{
		strike(4, 3, 2), fog(4, 2.5, 6), strike(3, 3, 2),
		smash(4, 6, 4, 55),
	}});
	add("c2m1", 660, 100, {
		{chill(4, 2.5, 7), strike(3, 3, 2), smash(4, 6, 4, 65)},
		{counter(2, 2.5, 3.5), strike(1, 2, 3), fog(4, 2.5, 7),
			strike(3, 3, 2), smash(4, 6, 5, 70)},
	});
	add("c2s8", 1190, 150, {
		{chill(4, 2.5, 7), strike(3, 3, 2), smash(4, 6, 4, 65)},
		{steal(2, 2.5, 50), strike(3, 3, 3), pincer(4, 2.5, 6),
			smash(4, 6, 5, 70)},
		{rage(2, 2, 9), strike(3, 3, 3), counter(3, 2.5, 3),
			barrage(1, 2, 4), chill(3, 2.5, 7), smash(4, 6, 5, 80)},
	});
	add("c2m2", 670, 100, {
		{smash(4, 7, 5, 70), heavy(4, 2.5, 7)},
		{counter(2, 2.5, 4), smash(1, 6, 5, 75), heavy(4, 2.5, 7),
			strike(3, 3, 3)},
	});
	add("c2b2", 1180, 150, {
		{smash(4, 7, 5, 75), heavy(4, 2.5, 7)},
		{strike(2, 3, 3), guard(3, 2.5, 60), smash(4, 7, 5, 75),
			heavy(4, 2.5, 7)},
		{rage(2, 2, 9), smash(4, 7, 6, 85), heavy(4, 2.5, 7),
			smash(4, 6, 5, 75)},
	});
	add("c2m3", 630, 100, {
		{chill(3, 2.5, 7), strike(3, 2.5, 2), seal(3, 2.5, 6),
			smash(4, 5, 4, 60)},
		{rage(2, 2, 7), fog(3, 2.5, 6), strike(3, 2.5, 2),
			chill(3, 2.5, 7), strike(2, 2.5, 2), smash(4, 5, 4, 60)},
	});
	add("c2b3", 1160, 150, {
		{chill(3, 2.5, 7), strike(3, 2.5, 2), fog(3, 2.5, 6),
			smash(4, 5, 4, 65)},
		{steal(2, 2, 50), seal(3, 2.5, 6), strike(3, 2.5, 3),
			chill(3, 2.5, 7), smash(4, 5, 4, 70)},
		{counter(2, 2.5, 3), barrage(1, 2, 5), fog(3, 2.5, 6),
			rage(3, 2, 7), strike(3, 2.5, 2), smash(4, 5, 5, 70)},
	});

	// --- Chapter 3: The White Heart. -----------------------------------
	add("c3s1", 310, 50, {{
		barrage(3, 2.5, 3), strike(3, 3, 3), rage(3, 2, 6),
		smash(4, 5, 4, 65),
	}});
	add("c3s2", 280, 55, {{
		strike(4, 3, 2), bar(4, 2.5, 6), counter(3, 2.5, 3),
		strike(1, 2, 3), smash(4, 6, 4, 60),
	}});
	add("c3k1", 290, 45, {{
		strike(2, 2, 2), barrage(2, 2, 3), steal(3, 2, 50),
		smash(3, 5, 4, 65),
	}});
	add("c3s3", 210, 50, {{
		steal(3, 2.5, 50), strike(3, 3, 3), guard(3, 2.5, 60),
		smash(4, 5, 5, 70),
	}}, true);
	add("c3s4", 270, 55, {{
		strike(4, 3, 2), steal(3, 2.5, 50), strike(3, 3, 3),
		smash(4, 6, 4, 60),
	}});
	add("c3s6", 270, 55, {{
		guard(3, 2.5, 50), strike(3, 3, 2), heavy(4, 2.5, 6),
		smash(4, 6, 4, 60),
	}});
	add("c3s7", 300, 50, {{
		steal(3, 2, 50), barrage(2, 2, 4), rage(3, 2, 6),
		strike(3, 2.5, 2), smash(4, 5, 4, 65),
	}});
	add("c3s8", 300, 55, {{
		mend(4, 3, 45), chill(3, 2.5, 6), strike(3, 3, 3),
		smash(4, 5, 4, 65),
	}});
	add("c3m1", 700, 100, {
		{seal(3, 2.5, 7), strike(3, 3, 3), smash(4, 6, 5, 70)},
		{counter(2, 2.5, 3.5), strike(1, 2, 4), heavy(4, 2.5, 7),
			strike(3, 3, 2), smash(4, 6, 5, 75)},
	});
	add("c3s9", 1170, 150, {
		{chill(3, 2.5, 7), strike(3, 3, 3), smash(4, 6, 5, 70)},
		{counter(2, 2.5, 3.5), barrage(1, 2, 5), steal(3, 2, 50),
			chill(3, 2.5, 7), smash(4, 6, 5, 75)},
		{rage(2, 2, 10), strike(3, 2.5, 3), steal(3, 2, 60),
			barrage(3, 2, 4), chill(3, 2.5, 7), smash(4, 6, 6, 85)},
	});
	add("c3m2", 720, 100, {
		{smash(4, 7, 5, 75), heavy(4, 2.5, 7)},
		{rage(2, 2, 8), smash(4, 7, 6, 80), heavy(3, 2.5, 7),
			smash(4, 6, 5, 70)},
	});
	add("c3b2", 1160, 150, {
		{smash(4, 7, 5, 80), heavy(4, 2.5, 7)},
		{counter(2, 2.5, 4), smash(1, 6, 6, 80), heavy(4, 2.5, 7),
			strike(3, 3, 3)},
		{rage(2, 2, 10), smash(4, 7, 7, 90), strike(3, 3, 3),
			heavy(3, 2.5, 7), smash(4, 6, 6, 80)},
	});
	add("c3m3", 660, 100, {
		{steal(3, 2, 50), strike(3, 2.5, 2), bar(3, 2.5, 6),
			smash(4, 5, 4, 65)},
		{fog(2, 2.5, 6), counter(3, 2.5, 3), barrage(1, 2, 4),
			bar(3, 2.5, 6), strike(3, 2.5, 2), smash(4, 5, 5, 65)},
	});
	add("c3b3", 1130, 150, {
		{steal(3, 2, 50), strike(3, 2.5, 3), chill(3, 2.5, 7),
			smash(4, 5, 4, 70)},
		{pincer(2, 2.5, 6), strike(3, 2.5, 3), counter(3, 2.5, 3),
			strike(1, 2, 3), smash(4, 5, 5, 75)},
		{rage(2, 2, 9), strike(3, 2, 3), pincer(3, 2.5, 6),
			steal(3, 2, 60), bar(3, 2.5, 5), smash(4, 5, 5, 80)},
	});

	// --- The raids: three at once, and none of them much alone. --------
	const Round yap = {strike(7, 3, 1), smash(9, 6, 2, 40)};
	const Round bite = {barrage(8, 3, 2), smash(9, 6, 3, 45)};
	const Round howl = {heavy(9, 3, 5), strike(6, 3, 1),
		smash(9, 6, 2, 40)};
	add("c2r1", 110, 60, {yap});
	add("c2r1", 110, 60, {bite});
	add("c2r1", 120, 60, {howl});
	add("c3r1", 120, 60, {{strike(6, 3, 1), smash(8, 6, 3, 45)}});
	add("c3r1", 120, 60, {{barrage(7, 3, 2), rage(8, 2, 6),
		smash(8, 6, 3, 45)}});
	add("c3r1", 130, 60, {{chill(8, 3, 6), strike(6, 3, 2),
		smash(8, 6, 3, 50)}});
	return rooms;
}

} // namespace

const Room& room_of (const std::string& stage) {
	static const std::map<std::string, Room> rooms = table();
	static const Room empty;
	const auto found = rooms.find(stage);
	return found != rooms.end() ? found->second : empty;
}

namespace {

constexpr double kEliteHp = 1.6;
constexpr double kEliteTempo = 1.15;
constexpr size_t kRushFoes = 5;
constexpr double kRushHp = 0.3;
// Of what they send: the first two are there to be got into.
constexpr double kRushRows[] = {0.5, 0.75};
// Three layers, each a good deal thicker than the one over it. Anybody has
// the first off; the last is for thirty seconds with nothing wasted in them.
constexpr int kVaultThick[] = {40, 110, 210};

int scaled (double value, double by) {
	return std::max(1, static_cast<int>(std::lround(value * by)));
}

// One foe with one round to it: who a rush is made of.
bool plain (const Room& room) {
	return room.foes.size() == 1 && room.foes[0].phases.size() == 1;
}

FoeSpec vault () {
	FoeSpec box{"vault", 0, {}};
	for (const int layer : kVaultThick) {
		box.hp += layer;
		box.phases.emplace_back();
	}
	double off = 0.;
	for (size_t at = 0; at + 1 < box.phases.size(); ++at) {
		off += kVaultThick[at];
		box.turns.push_back(1. - off / box.hp);
	}
	return box;
}

Cast elite (const Room& room) {
	Cast cast{room.foes, {}, scaled(room.par, kEliteHp)};
	for (FoeSpec& foe : cast.foes) {
		foe.crowned = true;
		foe.hp = scaled(foe.hp, kEliteHp);
		for (Round& round : foe.phases) {
			for (Act& act : round) {
				act.rest = scaled(act.rest, 1. / kEliteTempo);
				act.windup = scaled(act.windup, 1. / kEliteTempo);
			}
		}
	}
	return cast;
}

// Five from the front of the chapter's table, the door's own stage first.
Cast rush (const std::string& stage, int chapter, unsigned seed, Rule rule) {
	std::vector<std::string> pool;
	for (const int at : campaign::chapter_rooms(chapter)) {
		const std::string id
			= campaign::stages()[static_cast<size_t>(at)].id;
		if (plain(room_of(id)) && news_to(room_of(id).foes, rule)) {
			pool.push_back(id);
		}
	}
	// Half a short table is not five of them.
	pool.resize(std::min(pool.size(),
		std::max(kRushFoes, (pool.size() + 1) / 2)));
	std::vector<std::string> line;
	if (plain(room_of(stage))) {
		pool.erase(std::remove(pool.begin(), pool.end(), stage),
			pool.end());
		line.push_back(stage);
	}
	// By hand: std::shuffle is each library's own, and the page and the
	// tests have to deal the same five.
	std::mt19937 rng(seed);
	while (line.size() < kRushFoes && !pool.empty()) {
		const size_t pick = rng() % pool.size();
		line.push_back(pool[pick]);
		pool.erase(pool.begin() + static_cast<std::ptrdiff_t>(pick));
	}
	Cast cast;
	int par = 0;
	for (size_t at = 0; at < line.size(); ++at) {
		const Room& room = room_of(line[at]);
		FoeSpec foe = room.foes[0];
		foe.hp = scaled(foe.hp, kRushHp);
		for (Act& act : foe.phases[0]) {
			if (act.intent == Intent::Guard || act.intent == Intent::Mend) {
				// Hit points, so they go the way the foe's own do.
				act.power = scaled(act.power, kRushHp);
			} else if (act.intent == Intent::Strike
				|| act.intent == Intent::Barrage
				|| act.intent == Intent::Smash) {
				act.power = scaled(act.power, kRushRows[at < 2 ? 0 : 1]);
			}
		}
		par += room.par;
		(at == 0 ? cast.foes : cast.queue).push_back(std::move(foe));
	}
	cast.par = scaled(par, kRushHp);
	return cast;
}

} // namespace

bool news_to (const std::vector<FoeSpec>& foes, Rule rule) {
	const auto does = [&foes] (Intent intent) {
		for (const FoeSpec& foe : foes) {
			for (const Round& round : foe.phases) {
				for (const Act& act : round) {
					if (act.intent == intent) {
						return true;
					}
				}
			}
		}
		return false;
	};
	switch (rule) {
		case Rule::Spin:
		case Rule::Quad:
			// They ask for the good ones already.
			return std::none_of(foes.begin(), foes.end(),
				[] (const FoeSpec& foe) { return foe.proud; });
		case Rule::NoHold:
			return !does(Intent::Bar);
		case Rule::Dark:
			return !does(Intent::Dark) && !does(Intent::Fog);
		case Rule::Heavy:
			return !does(Intent::Heavy);
		default:
			return true;
	}
}

Cast cast_for (RoomKind kind, const std::string& stage, int chapter,
		unsigned seed, Rule rule) {
	const Room& room = room_of(stage);
	switch (kind) {
		case RoomKind::Elite:
			return elite(room);
		case RoomKind::Rush:
			return rush(stage, chapter, seed, rule);
		case RoomKind::Vault:
			// Nothing to do behind any of them. No par: there are no stars
			// in it.
			return {{vault()}, {}, 0};
		default:
			return {room.foes, {}, room.par};
	}
}

} // namespace bridge
} // namespace forcetris

// The foe table: who is standing in every room that is a fight.
//
// Nothing but numbers, the way stages.cpp is nothing but recipes. They are
// written as the forged fire plays them; the fire at the door and the ring
// of the climb scale them in encounter.cpp. Hit points and pace were set
// against foe_balance, not by eye - change a row, run it again.
//
// The rules a row has to keep, which encountercheck holds it to:
//  - every foe carries at least one smash that can be broken, because the
//    wind-up is where the fight is won;
//  - nobody imposes what the room already does (no lights out in a room
//    that is dark), and never the dark and the smoke on one foe;
//  - a miniboss has two phases, a boss three, a room one.
#include "encounter.hpp"

#include <map>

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
		strike(12, 5, 1), smash(12, 8, 2, 40),
	}});
	// A heap: it hides behind itself.
	add("c1s2", 250, 65, {{
		strike(8, 4, 1), guard(6, 3, 30), smash(9, 7, 3, 50),
	}});
	// Falls apart and sticks itself back together.
	add("c1s4", 280, 65, {{
		strike(8, 4, 2), mend(7, 4, 30), smash(9, 7, 3, 50),
	}});
	// Small, quick, and never hits hard.
	add("c1k1", 270, 65, {{
		barrage(6, 3, 2), strike(5, 3, 1), smash(8, 6, 3, 50),
	}});
	// Proud: points were the old way to say "make it a good one".
	add("c1s10", 165, 70, {{
		strike(8, 4, 2), steal(8, 3, 40), smash(9, 7, 3, 60),
	}}, true);
	add("c1s5", 250, 70, {{
		strike(9, 4, 1), heavy(8, 3, 5), smash(9, 7, 3, 50),
	}});
	// The floor that climbs: one row, again and again.
	add("c1s6", 280, 70, {{
		strike(4, 3, 1), strike(4, 3, 1), strike(4, 3, 1),
		smash(6, 7, 3, 50),
	}});
	add("c1s9", 280, 65, {{
		strike(7, 4, 2), bar(7, 3, 5), smash(9, 7, 3, 55),
	}});
	add("c1s7", 280, 65, {{
		steal(7, 3, 40), strike(6, 3, 2), smash(9, 6, 3, 55),
	}});
	// The Underwarden: rust and the tongs.
	add("c1m1", 440, 110, {
		{strike(8, 4, 2), bar(8, 3, 5), smash(9, 7, 4, 60)},
		{strike(6, 3, 2), bar(7, 3, 6), strike(5, 3, 2),
			smash(8, 6, 4, 60)},
	});
	// The Gatekeeper: rust, the gate, the lamps.
	add("c1s8", 660, 140, {
		{strike(8, 4, 2), seal(8, 3, 7), smash(9, 7, 4, 60)},
		{strike(6, 4, 2), dark(8, 3, 6), strike(5, 3, 2),
			smash(8, 7, 4, 65)},
		{seal(5, 3, 7), strike(5, 3, 3), dark(6, 3, 6),
			smash(7, 6, 5, 70)},
	});
	// The Slag Fist and the Anvil-Breaker: weight, and long warnings.
	add("c1m2", 440, 110, {
		{smash(11, 8, 4, 60), heavy(8, 3, 6)},
		{smash(9, 8, 5, 65), heavy(7, 3, 6), smash(9, 7, 4, 60)},
	});
	add("c1b2", 640, 140, {
		{smash(11, 8, 5, 65), heavy(8, 3, 6)},
		{smash(9, 8, 5, 65), heavy(7, 3, 6), strike(6, 4, 2)},
		{smash(8, 8, 6, 75), heavy(6, 3, 6), smash(8, 7, 5, 65)},
	});
	// The Lamplighter and the Rust Weaver: never still, never heavy.
	add("c1m3", 410, 110, {
		{seal(6, 3, 6), strike(6, 3, 1), bar(6, 3, 5),
			smash(8, 6, 3, 50)},
		{bar(5, 3, 5), strike(5, 3, 2), seal(5, 3, 6), strike(5, 3, 1),
			smash(7, 6, 3, 50)},
	});
	add("c1b3", 660, 140, {
		{seal(6, 3, 6), strike(6, 3, 2), steal(6, 3, 40),
			smash(8, 6, 3, 55)},
		{dark(5, 3, 6), strike(5, 3, 2), seal(5, 3, 6),
			smash(8, 6, 4, 60)},
		{steal(4, 3, 50), dark(5, 3, 6), strike(5, 3, 2), seal(4, 3, 6),
			smash(7, 6, 4, 60)},
	});

	// --- Chapter 2: The Deep Forge. ------------------------------------
	add("c2s1", 420, 60, {{
		strike(6, 3, 2), heavy(7, 3, 6), smash(8, 6, 4, 70),
	}});
	add("c2k1", 400, 60, {{
		barrage(5, 2, 3), strike(4, 2, 2), smash(7, 5, 4, 70),
	}});
	add("c2s10", 300, 60, {{
		guard(6, 3, 60), strike(6, 3, 3), smash(8, 6, 4, 80),
	}}, true);
	add("c2s3", 420, 60, {{
		mend(7, 4, 50), strike(5, 3, 2), barrage(5, 3, 3),
		smash(8, 6, 4, 70),
	}});
	add("c2s9", 420, 60, {{
		strike(5, 3, 2), bar(6, 3, 6), smash(8, 6, 4, 70),
	}});
	add("c2s4", 400, 60, {{
		steal(6, 3, 50), barrage(5, 3, 3), smash(8, 5, 4, 70),
	}});
	add("c2s5", 420, 60, {{
		guard(5, 3, 50), strike(5, 3, 2), strike(5, 3, 3),
		smash(8, 6, 5, 75),
	}});
	add("c2s6", 420, 65, {{
		strike(3, 2, 1), strike(3, 2, 1), strike(3, 2, 2),
		strike(3, 2, 1), smash(5, 6, 4, 70),
	}});
	add("c2s7", 400, 65, {{
		strike(6, 3, 2), fog(6, 3, 6), smash(8, 6, 4, 60),
	}});
	add("c2m1", 640, 95, {
		{chill(7, 3, 8), strike(5, 3, 2), smash(8, 6, 4, 75)},
		{fog(6, 3, 7), strike(5, 3, 3), chill(6, 3, 8),
			smash(7, 6, 5, 80)},
	});
	add("c2s8", 900, 130, {
		{chill(7, 3, 8), strike(5, 3, 3), smash(8, 6, 5, 80)},
		{steal(6, 3, 50), strike(5, 3, 3), pincer(6, 3, 6),
			smash(7, 6, 5, 85)},
		{pincer(5, 3, 7), steal(5, 2, 60), strike(4, 3, 4),
			chill(5, 3, 8), smash(6, 6, 6, 95)},
	});
	add("c2m2", 680, 95, {
		{smash(9, 8, 5, 80), heavy(6, 3, 7)},
		{smash(8, 7, 6, 90), heavy(5, 3, 7), smash(7, 7, 5, 80)},
	});
	add("c2b2", 940, 130, {
		{smash(9, 8, 6, 90), heavy(6, 3, 7)},
		{smash(8, 7, 6, 90), heavy(5, 3, 7), strike(5, 3, 3)},
		{smash(7, 7, 7, 105), heavy(5, 3, 7), smash(6, 7, 6, 90)},
	});
	add("c2m3", 620, 95, {
		{chill(5, 3, 7), strike(5, 3, 1), seal(5, 3, 6),
			smash(7, 5, 4, 70)},
		{fog(4, 3, 6), strike(4, 3, 2), chill(5, 3, 7), seal(5, 3, 6),
			smash(6, 5, 4, 70)},
	});
	add("c2b3", 860, 130, {
		{chill(5, 3, 7), strike(5, 3, 2), fog(5, 3, 6),
			smash(7, 5, 4, 75)},
		{steal(4, 3, 50), seal(5, 3, 6), strike(4, 3, 2),
			chill(5, 3, 7), smash(7, 5, 5, 80)},
		{fog(4, 2, 6), steal(4, 2, 50), seal(4, 3, 6), strike(4, 2, 3),
			chill(4, 3, 7), smash(6, 5, 5, 80)},
	});

	// --- Chapter 3: The White Heart. -----------------------------------
	add("c3s1", 560, 60, {{
		barrage(5, 3, 3), strike(5, 3, 3), smash(7, 5, 5, 90),
	}});
	add("c3s2", 480, 65, {{
		strike(5, 3, 3), bar(5, 3, 6), smash(7, 6, 5, 80),
	}});
	add("c3k1", 480, 60, {{
		strike(4, 2, 2), barrage(4, 2, 3), steal(4, 2, 50),
		smash(6, 5, 5, 90),
	}});
	add("c3s3", 390, 65, {{
		steal(5, 3, 60), strike(5, 3, 4), guard(5, 3, 80),
		smash(7, 5, 5, 100),
	}}, true);
	add("c3s4", 500, 65, {{
		strike(6, 3, 3), steal(5, 3, 60), smash(7, 6, 4, 80),
	}});
	add("c3s6", 500, 65, {{
		guard(5, 3, 70), strike(5, 3, 3), heavy(5, 3, 6),
		smash(7, 6, 5, 80),
	}});
	add("c3s7", 520, 60, {{
		steal(4, 2, 60), barrage(4, 2, 4), strike(4, 2, 3),
		smash(7, 5, 5, 90),
	}});
	add("c3s8", 540, 65, {{
		mend(6, 3, 70), chill(5, 3, 7), strike(4, 3, 3),
		smash(7, 5, 5, 90),
	}});
	add("c3m1", 860, 95, {
		{seal(5, 3, 7), strike(4, 3, 3), smash(7, 6, 6, 100)},
		{heavy(5, 3, 7), strike(4, 3, 4), seal(5, 3, 7),
			smash(6, 6, 6, 105)},
	});
	add("c3s9", 1250, 140, {
		{chill(5, 3, 8), strike(4, 3, 3), smash(7, 6, 6, 105)},
		{steal(4, 2, 60), strike(4, 2, 4), chill(5, 3, 8),
			smash(6, 6, 7, 115)},
		{strike(3, 2, 4), steal(4, 2, 70), chill(4, 3, 8),
			barrage(3, 2, 5), smash(5, 6, 8, 130)},
	});
	add("c3m2", 900, 95, {
		{smash(8, 7, 7, 105), heavy(5, 3, 7)},
		{smash(7, 7, 7, 110), heavy(4, 3, 7), smash(6, 6, 6, 100)},
	});
	add("c3b2", 1300, 140, {
		{smash(8, 7, 7, 110), heavy(5, 3, 8)},
		{smash(7, 7, 8, 120), heavy(4, 3, 8), strike(4, 3, 4)},
		{smash(6, 7, 9, 135), heavy(4, 3, 8), smash(5, 6, 7, 115)},
	});
	add("c3m3", 820, 95, {
		{steal(4, 2, 60), strike(4, 2, 2), bar(4, 3, 6),
			smash(6, 5, 5, 90)},
		{bar(4, 2, 6), strike(3, 2, 3), steal(4, 2, 60), fog(4, 3, 6),
			smash(6, 5, 5, 90)},
	});
	add("c3b3", 1180, 140, {
		{steal(4, 2, 60), strike(4, 2, 3), chill(4, 3, 7),
			smash(6, 5, 5, 95)},
		{pincer(4, 3, 6), strike(3, 2, 3), steal(4, 2, 60),
			chill(4, 3, 7), smash(6, 5, 6, 100)},
		{chill(3, 2, 7), steal(3, 2, 70), strike(3, 2, 4),
			pincer(4, 3, 6), bar(4, 2, 5), smash(5, 5, 6, 105)},
	});

	// --- The raids: three at once, and none of them much alone. --------
	const Round yap = {strike(9, 3, 1), smash(12, 7, 2, 40)};
	const Round bite = {barrage(10, 3, 2), smash(12, 7, 3, 45)};
	const Round howl = {heavy(12, 3, 5), strike(8, 3, 1),
		smash(12, 7, 2, 40)};
	add("c2r1", 170, 80, {yap});
	add("c2r1", 170, 80, {bite});
	add("c2r1", 190, 80, {howl});
	add("c3r1", 230, 80, {{strike(7, 3, 2), smash(10, 6, 3, 60)}});
	add("c3r1", 230, 80, {{barrage(8, 3, 3), smash(10, 6, 3, 60)}});
	add("c3r1", 260, 80, {{chill(10, 3, 6), strike(6, 3, 2),
		smash(10, 6, 4, 65)}});
	return rooms;
}

} // namespace

const Room& room_of (const std::string& stage) {
	static const std::map<std::string, Room> rooms = table();
	static const Room empty;
	const auto found = rooms.find(stage);
	return found != rooms.end() ? found->second : empty;
}

} // namespace bridge
} // namespace forcetris

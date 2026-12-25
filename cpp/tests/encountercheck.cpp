// The fight, graded by hand: what a clear is worth, when a wind-up breaks,
// that only one thing is ever held over the board, what each hunt card
// does, and that the foe table keeps the rules written at its head.
//
// No sim and no window - an Encounter is told about clears and frames and
// answers in numbers, so every figure here is one worked out on paper.
#include <cstdio>
#include <algorithm>
#include <set>
#include <string>
#include <vector>

#include "../bridge/encounter.hpp"
#include "forcetris/campaign.hpp"
#include "forcetris/temper.hpp"

using namespace forcetris;
using namespace forcetris::bridge;

namespace {

int failures = 0;

void check (const char* name, bool ok, const std::string& detail = "") {
	std::printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name,
		!ok && !detail.empty() ? " -- " : "", !ok ? detail.c_str() : "");
	if (!ok) {
		++failures;
	}
}

void same (const char* name, long got, long want) {
	check(name, got == want, "got " + std::to_string(got) + ", wanted "
		+ std::to_string(want));
}

Blow blow (int lines, int attack) {
	Blow out;
	out.lines = lines;
	out.attack = attack;
	return out;
}

// A foe with one act. No rest: the wind-up shows on the first tick.
FoeSpec foe (int hp, Act act, bool proud = false) {
	return {"test", hp, {{act}}, proud};
}

const Act kIdle{Intent::Strike, 100000, 50, 1, 0, 0};
const Act kSmash{Intent::Smash, 0, 200, 4, 0, 60};

Encounter bout (FoeSpec spec, const std::vector<std::string>& cards = {},
		Dials dials = {}) {
	return Encounter({std::move(spec)}, dials, cards_of(cards), 7);
}

// What one blow does to a big quiet foe.
int worth (const Blow& struck, const std::vector<std::string>& cards = {},
		bool proud = false) {
	Encounter fight = bout(foe(100000, kIdle, proud), cards);
	fight.strike(struck);
	return fight.damage();
}

void run (Encounter& fight, int frames) {
	for (int i = 0; i < frames; ++i) {
		fight.tick();
	}
}

int told (const std::vector<Happening>& all, Happening::Kind kind) {
	int count = 0;
	for (const Happening& what : all) {
		count += what.kind == kind ? 1 : 0;
	}
	return count;
}

Blow spun (int lines, int attack) {
	Blow out = blow(lines, attack);
	out.spin = true;
	return out;
}

// The marks one blow leaves on a big quiet foe.
Encounter::Foe left (const Blow& struck,
		const std::vector<std::string>& cards) {
	Encounter fight = bout(foe(100000, kIdle), cards);
	fight.strike(struck);
	return fight.foes()[0];
}

int burn (const Encounter& fight) { return fight.foes()[0].burn; }

// How often a card spoke, and what it said it did the last time.
int count (const std::vector<Happening>& all, const std::string& card) {
	return static_cast<int>(std::count_if(all.begin(), all.end(),
		[&card] (const Happening& what) {
			return what.kind == Happening::Kind::Proc && what.card == card;
		}));
}

int amount (const std::vector<Happening>& all, const std::string& card) {
	int out = -1;
	for (const Happening& what : all) {
		if (what.kind == Happening::Kind::Proc && what.card == card) {
			out = what.amount;
		}
	}
	return out;
}

} // namespace

int main () {
	// --- The damage, term by term. ----------------------------------------
	{
		same("a single is ten", worth(blow(1, 0)), 10);
		same("a double is forty", worth(blow(2, 1)), 40);
		same("a triple is seventy", worth(blow(3, 2)), 70);
		same("a quad is a hundred and twenty", worth(blow(4, 4)), 120);
		same("a lock that cleared nothing is nothing", worth(blow(0, 5)),
			0);
		Blow dug = blow(2, 1);
		dug.dug = 2;
		same("rubble adds five a row", worth(dug), 50);
		Blow hot = blow(4, 6);
		hot.overdrive = 1.5;
		same("Overdrive lifts the lines, and not the attack twice",
			worth(hot), 60 + 120);
		same("a proud foe takes a quad double", worth(blow(4, 4), {}, true),
			240);
		Blow spun = blow(1, 2);
		spun.spin = true;
		same("and a spin double, however small", worth(spun, {}, true),
			100);
		same("and a double by half", worth(blow(2, 1), {}, true), 20);
		same("and a triple as it comes", worth(blow(3, 2), {}, true), 70);
	}

	// --- The break. -------------------------------------------------------
	{
		// Sixty to break: fifty-nine is not sixty.
		Act near = kSmash;
		near.breaks = 61;
		Encounter shy = bout(foe(1000, near));
		run(shy, 1);
		check("a smash shows its gauge the moment it winds up",
			shy.gauge(0) == 0 && shy.foes()[0].winding);
		shy.strike(blow(2, 2));     // 60
		check("one short of the bar is not a break",
			shy.breaks() == 0 && shy.gauge(0) < 1000 && shy.gauge(0) > 900);
		Encounter exact = bout(foe(1000, kSmash));
		run(exact, 1);
		exact.take_happenings();
		exact.strike(blow(2, 2));
		check("landing on the bar exactly is", exact.breaks() == 1);
		same("and the foe is down for five seconds",
			exact.foes()[0].stun, 250);
		same("said once", told(exact.take_happenings(),
			Happening::Kind::Broken), 1);
		check("with no gauge left to read", exact.gauge(0) == -1);
		run(exact, 249);
		check("the blow it was winding never lands",
			exact.take_rows() == 0 && exact.foes()[0].stun == 1);
		Encounter past = bout(foe(1000, kSmash));
		run(past, 1);
		past.strike(blow(4, 4));
		check("and going past it breaks it once", past.breaks() == 1);
		same("the breaking blow itself is worth what it was",
			past.damage(), 120);
		past.strike(blow(1, 0));
		same("a staggered foe takes half as much again",
			past.damage(), 120 + 15);
		run(past, 250);
		past.strike(blow(1, 0));
		same("until it stands up", past.damage(), 120 + 15 + 10);
		// Two blows add up inside one wind-up, and not across two.
		Encounter twice = bout(foe(1000, kSmash));
		run(twice, 1);
		twice.strike(blow(2, 1));
		twice.strike(blow(2, 1));
		check("two blows fill the one gauge", twice.breaks() == 1);
		Encounter late = bout(foe(1000, kSmash));
		run(late, 1);
		late.strike(blow(2, 1));
		run(late, 200);
		same("a smash left alone lands its rows", late.take_rows(), 4);
		run(late, 1);
		late.strike(blow(2, 1));
		check("and the next one starts from an empty gauge",
			late.breaks() == 0);
	}

	// --- The shield, the mend, the drain, the volley. ---------------------
	{
		Encounter shell = bout(foe(1000, {Intent::Guard, 5000, 10, 50}));
		// Reach past the long rest rather than wait it out blind.
		run(shell, 5000 * 116 / 100 + 20);
		same("a guard stands up", shell.foes()[0].guard, 50);
		shell.strike(blow(2, 1));
		same("and eats a blow smaller than it", shell.foes()[0].hp, 1000);
		same("wearing down as it does", shell.foes()[0].guard, 10);
		shell.strike(blow(2, 1));
		same("then lets the rest through", shell.foes()[0].hp, 970);
		const auto said = shell.take_happenings();
		check("and says how much it ate", said.back().guarded == 10
			&& said.back().amount == 30);

		Encounter healer = bout(foe(1000, {Intent::Mend, 0, 50, 40}));
		healer.strike(blow(1, 0));
		run(healer, 60);
		same("a mend never passes full", healer.foes()[0].hp, 1000);
		Encounter thief = bout(foe(1000, {Intent::Steal, 0, 50, 80}), {},
			{1., 1., 1.4});
		run(thief, 60);
		same("a steal stops short of the whole gauge", thief.take_drain(),
			90);
		Encounter volley = bout(foe(1000,
			{Intent::Barrage, 400, 10, 3}));
		int rows = 0;
		int most = 0;
		for (int i = 0; i < 400 * 116 / 100 + 100; ++i) {
			volley.tick();
			const int now = volley.take_rows();
			most = std::max(most, now);
			rows += now;
			if (rows == 3) {
				break;
			}
		}
		check("a barrage is its rows, one at a time",
			rows == 3 && most == 1);
	}

	// --- One thing at a time over the board. ------------------------------
	{
		const auto holder = [] (Intent intent) {
			return foe(100000, {intent, 0, 30, 1, 120, 0});
		};
		Encounter room({holder(Intent::Dark), holder(Intent::Fog),
			holder(Intent::Seal)}, {}, {}, 11);
		std::set<Intent> met;
		bool one = true;
		bool balanced = true;
		int live = 0;
		for (int i = 0; i < 4000; ++i) {
			room.tick();
			int winding = 0;
			for (const Encounter::Foe& each : room.foes()) {
				winding += each.winding ? 1 : 0;
			}
			one = one && winding + (room.imposing() ? 1 : 0) <= 1;
			for (const Happening& what : room.take_happenings()) {
				if (what.kind == Happening::Kind::Effect) {
					live += what.on ? 1 : -1;
					balanced = balanced && live >= 0 && live <= 1;
					met.insert(what.intent);
				}
			}
		}
		check("three meddlers never hold, or even announce, two at once",
			one);
		check("each hold is lifted before the next one lands", balanced);
		check("and all three get their turn", met.size() == 3);

		Encounter brief = bout(foe(1000,
			{Intent::Bar, 0, 30, 0, 100, 0}));
		run(brief, 31);
		check("a hold takes", brief.imposing(Intent::Bar));
		run(brief, 99);
		check("for exactly as long as it said",
			brief.imposing(Intent::Bar));
		run(brief, 1);
		check("and lets go", !brief.imposing()
			&& !brief.imposing(Intent::Bar));
		Encounter cut = bout(foe(50, {Intent::Seal, 0, 30, 2, 500, 0}));
		run(cut, 31);
		check("a pincer takes both walls",
			cut.seals_left() && cut.seals_right());
		cut.strike(blow(4, 4));
		check("a dead hand holds nothing", cut.cleared()
			&& !cut.imposing() && !cut.seals_left());
	}

	// --- Phases, and the room. --------------------------------------------
	{
		FoeSpec boss{"test", 300, {{kIdle}, {kIdle}, {kIdle}}, false};
		Encounter fight = bout(boss);
		fight.strike(blow(3, 2));       // 230 left
		same("a boss over the line keeps its temper",
			fight.foes()[0].phase, 0);
		fight.strike(blow(3, 0));       // 200 left: two thirds exactly
		same("and turns on it", fight.foes()[0].phase, 1);
		fight.strike(blow(4, 4));       // 80 left
		same("and again", fight.foes()[0].phase, 2);
		same("saying so each time", told(fight.take_happenings(),
			Happening::Kind::Phase), 2);

		Encounter pack({foe(30, kIdle), foe(1000, kIdle), foe(30, kIdle)},
			{}, {}, 3);
		check("a target can be picked", pack.aim(2) && pack.target() == 2);
		pack.strike(blow(4, 4));
		check("the blow goes there and nowhere else",
			pack.foes()[2].down && pack.foes()[0].hp == 30);
		same("and the aim walks on by itself", pack.target(), 0);
		check("nobody aims at the fallen, or past the end",
			!pack.aim(2) && !pack.aim(3) && !pack.aim(-1));
		pack.strike(blow(4, 4));
		check("the room is not clear while one stands", !pack.cleared());
		for (int i = 0; i < 9; ++i) {
			pack.strike(blow(4, 4));
		}
		check("and is when none does", pack.cleared());
		const int total = pack.damage();
		pack.strike(blow(4, 4));
		pack.tick();
		same("an empty room takes no more damage", pack.damage(), total);
	}

	// --- The cards. -------------------------------------------------------
	{
		Encounter first = bout(foe(100000, kIdle), {"first_blood"});
		first.strike(blow(4, 4));
		first.strike(blow(4, 4));
		same("First Blood: the first clear three times over, once",
			first.damage(), 360 + 120);

		const auto last_legs = [] (int copies, int hp) {
			Encounter fight = bout(foe(1000, kIdle),
				std::vector<std::string>(static_cast<size_t>(copies),
					"executioner"));
			// Walked down in singles to the hit point.
			while (fight.foes()[0].hp > hp) {
				fight.strike(blow(1, 0));
			}
			fight.strike(blow(1, 0));
			return fight.cleared();
		};
		check("The Executioner: not at fifteen in a hundred",
			!last_legs(1, 150));
		check("but under it", last_legs(1, 140));
		check("and under twenty-five with two", last_legs(2, 240)
			&& !last_legs(1, 240) && !last_legs(0, 140));

		Blow parry = blow(1, 0);
		parry.cancelled = 3;
		same("Riposte: twenty for every row cancelled",
			worth(parry, {"riposte"}), 10 + 60);
		same("twice over for two", worth(parry, {"riposte", "riposte"}),
			10 + 120);
		same("and nothing for nothing", worth(blow(1, 0), {"riposte"}),
			10);

		Encounter levered = bout(foe(1000, kSmash), {"breaker"});
		run(levered, 1);
		levered.strike(blow(2, 1));     // 40, counted as 60
		check("The Breaker: forty fills a gauge of sixty",
			levered.breaks() == 1);

		Encounter rung = bout(foe(1000, kSmash),
			{"long_stun", "long_stun"});
		run(rung, 1);
		rung.strike(blow(4, 4));
		same("The Long Ring: two seconds more a copy",
			rung.foes()[0].stun, 450);

		Encounter spare = bout(foe(30, kIdle), {"overkill"});
		spare.strike(blow(3, 2));       // 40 over
		same("Overkill: an ember for every twenty over",
			spare.embers(), 2);
		Encounter huge = bout(foe(1, kIdle), {"overkill"});
		huge.strike(blow(4, 20));
		same("and never past ten a room", huge.embers(), 10);
		Encounter plain = bout(foe(1, kIdle));
		plain.strike(blow(4, 20));
		same("and none without the card", plain.embers(), 0);

		Encounter drain = bout(foe(100000, kIdle), {"heat_drain"});
		drain.strike(blow(3, 2));       // 70
		same("Heat Drain: nothing under a hundred", drain.take_shed(), 0);
		drain.strike(blow(3, 2));       // 140
		same("a row on the hundred", drain.take_shed(), 1);
		drain.strike(blow(3, 2));       // 210
		same("and the change is kept", drain.take_shed(), 1);

		Blow tall = blow(2, 1);
		tall.stack = 13;
		same("Last Stand: nothing at thirteen rows",
			worth(tall, {"last_stand"}), 40);
		tall.stack = 14;
		same("half as much again at fourteen",
			worth(tall, {"last_stand"}), 60);

		Encounter nailed({foe(1000, kIdle), foe(1000, kIdle)}, {},
			cards_of({"hobnails"}), 5);
		check("Hobnails: nobody is hurt at the door",
			nailed.foes()[0].hp == 1000 && nailed.foes()[1].hp == 1000
				&& nailed.take_happenings().empty());
		nailed.tick();
		check("and every foe has three cracks once it starts",
			nailed.foes()[0].hp == 1000 && nailed.foes()[0].crack == 3
				&& nailed.foes()[1].crack == 3);
		nailed.tick();
		same("once", nailed.foes()[0].crack, 3);
		Encounter brittle({foe(80, kIdle)}, {}, cards_of({"hobnails",
			"hair_trigger", "hair_trigger"}), 5);
		brittle.tick();
		check("and it may be the whole fight", brittle.cleared());
		const Act long_hold{Intent::Fog, 0, 10, 0, 100, 0};
		same("Coolant: a hold a third shorter",
			bout(foe(9, long_hold), {"coolant"}).foes()[0].act.hold, 70);
		same("and shorter again", bout(foe(9, long_hold),
			{"coolant", "coolant"}).foes()[0].act.hold, 40);
	}

	// --- Burn. ------------------------------------------------------------
	{
		// Stacks go on by way of The Downstacker, three a plain double.
		Encounter lit = bout(foe(100000, kIdle), {"downstacker"});
		lit.strike(blow(2, 1));
		same("The Downstacker: three burn on a double", burn(lit), 3);
		same("and the clear is worth what it was", lit.damage(), 40);
		run(lit, 49);
		same("nothing for the first second", lit.damage(), 40);
		run(lit, 1);
		same("then two a stack", lit.damage(), 46);
		same("and one stack cooler", burn(lit), 2);
		run(lit, 200);
		same("it burns itself out", lit.damage(), 40 + 6 + 4 + 2);
		same("to nothing", burn(lit), 0);
		const auto said = lit.take_happenings();
		same("one proc for the lot, and none for a tick",
			told(said, Happening::Kind::Proc), 1);
		same("each tick said as a burn", std::count_if(said.begin(),
			said.end(), [] (const Happening& what) {
				return what.kind == Happening::Kind::Damage
					&& what.from == Happening::From::Burn;
			}), 3);
		check("a single, a quad and a spin double leave nothing",
			left(blow(1, 0), {"downstacker"}).burn == 0
				&& left(blow(4, 4), {"downstacker"}).burn == 0
				&& left(spun(2, 4), {"downstacker"}).burn == 0);

		// Fed again halfway: the beat is the fire's, not the clear's.
		Encounter fed = bout(foe(100000, kIdle), {"downstacker"});
		fed.strike(blow(2, 1));
		run(fed, 25);
		fed.strike(blow(2, 1));
		run(fed, 25);
		same("feeding a fire does not put the tick off", fed.damage(),
			80 + 12);

		Encounter full = bout(foe(100000, kIdle),
			{"downstacker", "downstacker"});
		for (int i = 0; i < 3; ++i) {
			full.strike(blow(2, 1));
		}
		same("eighteen", burn(full), 18);
		full.take_happenings();
		full.strike(blow(2, 1));
		same("and twenty is the most there is", burn(full), 20);
		same("the card says what it really put on",
			amount(full.take_happenings(), "downstacker"), 2);
		full.strike(blow(2, 1));
		same("and nothing when there was no room",
			told(full.take_happenings(), Happening::Kind::Proc), 0);

		Blow chained = blow(1, 1);
		chained.combo = 2;
		same("Spark Rain: quiet at a combo of two",
			left(chained, {"spark_rain"}).burn, 0);
		chained.combo = 3;
		same("two burn from three up", left(chained,
			{"spark_rain"}).burn, 2);
		same("a copy", left(chained, {"spark_rain", "spark_rain"}).burn,
			4);
		Blow hot = blow(1, 0);
		same("White Heat: nothing outside Overdrive",
			left(hot, {"white_heat"}).burn, 0);
		hot.overdrive = 1.5;
		same("Overdrive burns a little by itself", left(hot, {}).burn, 1);
		same("three more with the card", left(hot, {"white_heat"}).burn, 4);
		Blow linked = blow(4, 5);
		same("The Long Span: nothing for the first",
			left(linked, {"stride_span"}).burn, 0);
		linked.b2b = 3;
		same("a stack a link", left(linked, {"stride_span"}).burn, 3);
		linked.b2b = 9;
		same("up to five", left(linked, {"stride_span"}).burn, 5);
		same("a copy", left(linked, {"stride_span", "stride_span"}).burn,
			10);

		Encounter flare = bout(foe(100000, kIdle), {"open_flare"});
		run(flare, 499);
		flare.strike(blow(1, 0));
		same("First Flare: three until ten seconds are up", burn(flare), 3);
		run(flare, 1);
		flare.strike(blow(1, 0));
		same("and none after", burn(flare), 3);

		Encounter hit = bout(foe(100000, kIdle), {"hard_quench"});
		hit.scorch(0);
		same("Hard Quench: nothing for nothing", burn(hit), 0);
		hit.scorch(3);
		same("two burn for every row that came up", burn(hit), 6);
		Encounter calm = bout(foe(100000, kIdle));
		calm.scorch(3);
		same("and none without the card", burn(calm), 0);

		const auto first_tick = [] (const std::vector<std::string>& cards) {
			Encounter fight = bout(foe(100000, kIdle), cards);
			fight.strike(blow(2, 1));
			run(fight, 50);
			return fight.damage() - 40;
		};
		same("The Thick Wick: half as much again",
			first_tick({"downstacker", "thick_wick"}), 9);
		same("a copy", first_tick({"downstacker", "thick_wick",
			"thick_wick", "thick_wick"}), 15);
		const auto cooled = [] (const std::vector<std::string>& cards,
				int ticks) {
			Encounter fight = bout(foe(100000, kIdle), cards);
			fight.strike(blow(2, 1));
			run(fight, 50 * ticks);
			return burn(fight);
		};
		check("Slow Burn: a stack every other tick",
			cooled({"downstacker", "slow_burn"}, 1) == 3
				&& cooled({"downstacker", "slow_burn"}, 2) == 2);
		check("every third with two",
			cooled({"downstacker", "slow_burn", "slow_burn"}, 2) == 3
			&& cooled({"downstacker", "slow_burn", "slow_burn"}, 3) == 2);

		// A shield stands in front of a fire like anything else.
		Encounter shell = bout(foe(1000, {Intent::Guard, 0, 10, 8}),
			{"downstacker"});
		run(shell, 11);
		same("a shield up", shell.foes()[0].guard, 8);
		shell.scorch(1);
		shell.strike(blow(2, 0));   // 20 on a shield of 8.
		same("a clear goes through it", shell.foes()[0].hp, 988);
		Encounter wall = bout(foe(1000, {Intent::Guard, 0, 10, 500}),
			{"downstacker"});
		run(wall, 11);
		wall.strike(blow(2, 1));
		run(wall, 49);
		const int guard = wall.foes()[0].guard;
		run(wall, 1);
		check("a shield eats the tick", wall.foes()[0].hp == 1000
			&& wall.foes()[0].guard <= guard);
		same("and the stack cools behind it", burn(wall), 2);

		// Burn is a swing: it banks towards a break, and it can kill.
		Act slow_smash = kSmash;
		slow_smash.breaks = 45;
		Encounter fuse = bout(foe(1000, slow_smash), {"downstacker"});
		run(fuse, 1);
		fuse.strike(blow(2, 1));
		check("forty is not forty-five", fuse.breaks() == 0);
		run(fuse, 50);
		same("a tick finishes the gauge", fuse.breaks(), 1);
		Encounter ash = bout(foe(46, kIdle), {"downstacker"});
		ash.strike(blow(2, 1));
		run(ash, 50);
		check("a burn can be what puts it down", ash.cleared()
			&& burn(ash) == 0);
		const int total = ash.damage();
		run(ash, 200);
		same("and stops there", ash.damage(), total);
		Encounter axe = bout(foe(1000, kIdle),
			{"downstacker", "executioner"});
		while (axe.foes()[0].hp > 170) {
			axe.strike(blow(1, 0));
		}
		axe.strike(blow(2, 0));     // 150 left: not under fifteen percent.
		axe.take_happenings();
		run(axe, 50);
		check("The Executioner lets the first tick by", !axe.cleared());
		run(axe, 50);
		check("and ends it on the next", axe.cleared());
		same("saying so", amount(axe.take_happenings(), "executioner"),
			144);
	}

	// --- Cracks. ----------------------------------------------------------
	{
		check("a quad and a spin leave one by themselves",
			left(blow(4, 4), {}).crack == 1
				&& left(spun(1, 2), {}).crack == 1
				&& left(blow(3, 2), {}).crack == 0);
		same("The Four Hammer: three more on a quad",
			left(blow(4, 4), {"four_hammer"}).crack, 4);
		same("and none on a triple",
			left(blow(3, 2), {"four_hammer"}).crack, 0);
		same("Every Twist: two more on a spin that clears",
			left(spun(1, 2), {"every_twist"}).crack, 3);
		same("and none on a plain clear",
			left(blow(2, 1), {"every_twist"}).crack, 0);
		Blow dug = blow(3, 0);
		dug.dug = 2;
		same("The Plonker: one a row of rubble",
			left(dug, {"plonking"}).crack, 2);
		same("a copy", left(dug, {"plonking", "plonking"}).crack, 4);
		same("The Blunt Edge: one on a double",
			left(blow(2, 1), {"plain_edge"}).crack, 1);
		same("and a triple", left(blow(3, 2), {"plain_edge"}).crack, 1);
		check("and nothing else", left(blow(1, 0), {"plain_edge"}).crack
			== 0 && left(blow(4, 4), {"plain_edge"}).crack == 1
			&& left(spun(2, 4), {"plain_edge"}).crack == 1);
		Encounter opening = bout(foe(100000, kIdle), {"opener"});
		run(opening, 999);
		opening.strike(blow(1, 0));
		same("The Opening: one until twenty seconds are up",
			opening.foes()[0].crack, 1);
		run(opening, 1);
		opening.strike(blow(1, 0));
		same("and none after", opening.foes()[0].crack, 1);

		// Five on the nose, and what comes of it.
		Encounter glass = bout(foe(100000, kIdle), {"plain_edge"});
		for (int i = 0; i < 4; ++i) {
			glass.strike(blow(2, 0));
		}
		check("four hold", glass.foes()[0].crack == 4
			&& glass.damage() == 80 && glass.crack_at() == 5);
		glass.take_happenings();
		glass.strike(blow(2, 0));
		same("the fifth goes off for eighty", glass.damage(), 100 + 80);
		same("and leaves none", glass.foes()[0].crack, 0);
		const auto said = glass.take_happenings();
		same("said once", told(said, Happening::Kind::Shatter), 1);
		check("with its damage right behind it",
			said.back().kind == Happening::Kind::Damage
				&& said.back().from == Happening::From::Shatter
				&& said[said.size() - 2].kind == Happening::Kind::Shatter
				&& said[said.size() - 2].amount == 80);
		same("six at once is still one shatter, with nothing over",
			left(blow(4, 0), {"four_hammer", "four_hammer"}).crack, 0);
		same("worth one", worth(blow(4, 0),
			{"four_hammer", "four_hammer"}), 40 + 80);
		same("a shatter takes the burn put on with it",
			worth(blow(2, 0), {"plain_edge", "plain_edge", "opener",
				"opener", "hair_trigger", "downstacker"}),
			20 + 80 + 5 * 3);
		// The trigger: five, four, three, and no lower.
		const std::string hair = "hair_trigger";
		check("The Hair Trigger: four, then three",
			bout(foe(9, kIdle), {hair}).crack_at() == 4
				&& bout(foe(9, kIdle), {hair, hair}).crack_at() == 3
				&& bout(foe(9, kIdle), {hair, hair, hair}).crack_at()
					== 3);
		same("three is enough with two", worth(blow(4, 0),
			{"four_hammer", hair, hair}), 40 + 80);
		same("four is enough with one",
			worth(blow(4, 0), {"four_hammer", hair}), 40 + 80);
		same("and three is not", left(spun(1, 0), {"every_twist", hair})
			.crack, 3);
		Encounter early = bout(foe(100000, kIdle),
			{"four_hammer", hair, hair});
		early.strike(blow(4, 0));
		same("and it says so", count(early.take_happenings(),
			"hair_trigger"), 1);

		// Against a shield and a gauge, as any blow.
		Encounter shell = bout(foe(1000, {Intent::Guard, 0, 10, 100}),
			{"four_hammer", hair, hair});
		run(shell, 11);
		shell.strike(blow(4, 0));       // 40, then 80, on 100.
		same("a shield takes a shatter too", shell.foes()[0].hp, 980);
		Act tall = kSmash;
		tall.breaks = 120;
		Encounter pop = bout(foe(1000, tall),
			{"four_hammer", hair, hair});
		run(pop, 1);
		pop.strike(blow(4, 0));
		same("and a shatter fills the gauge", pop.breaks(), 1);

		// The Breaker sets off what is there when the foe goes down.
		Act two = kSmash;
		two.breaks = 60;
		Encounter lever = bout(foe(1000, two),
			{"breaker", "plain_edge"});
		run(lever, 1);
		lever.strike(blow(2, 0));       // 20, banked as 30.
		check("one crack and half a gauge", lever.breaks() == 0
			&& lever.foes()[0].crack == 1);
		lever.take_happenings();
		lever.strike(blow(1, 1));       // 30, banked as 45.
		const auto rang = lever.take_happenings();
		check("The Breaker: a break sets the cracks off",
			lever.breaks() == 1
				&& told(rang, Happening::Kind::Shatter) == 1
				&& lever.foes()[0].crack == 0 && count(rang, "breaker")
					== 1);
		Encounter bare = bout(foe(1000, two), {"breaker"});
		run(bare, 1);
		bare.strike(blow(4, 4));
		same("and with none there is nothing to set off",
			told(bare.take_happenings(), Happening::Kind::Shatter), 0);

		// Three foes, and the aim moving between them.
		Encounter pack({foe(1000, kIdle), foe(1000, kIdle), foe(20, kIdle)},
			{}, cards_of({"downstacker", "plain_edge"}), 3);
		pack.strike(blow(2, 0));
		pack.aim(1);
		pack.strike(blow(2, 0));
		pack.strike(blow(2, 0));
		check("each foe keeps its own", pack.foes()[0].burn == 3
			&& pack.foes()[0].crack == 1 && pack.foes()[1].burn == 6
			&& pack.foes()[1].crack == 2);
		pack.aim(2);
		pack.strike(blow(2, 0));
		check("a foe the clear put down leaves its marks to nobody",
			pack.foes()[2].down && pack.foes()[2].burn == 0
				&& pack.foes()[2].crack == 0 && pack.target() == 0
				&& pack.foes()[0].burn == 3 && pack.foes()[0].crack == 1);
		run(pack, 50);
		check("and every fire burns, aimed at or not",
			pack.foes()[0].hp == 980 - 6 && pack.foes()[1].hp == 960 - 12);
	}

	// --- The cards that hit. ----------------------------------------------
	{
		const auto series = [] (const std::vector<std::string>& cards,
				int clears) {
			Encounter fight = bout(foe(100000, kIdle), cards);
			std::vector<int> each;
			for (int i = 0; i < clears; ++i) {
				const int was = fight.damage();
				fight.strike(blow(1, 0));
				each.push_back(fight.damage() - was);
			}
			return each;
		};
		using Each = std::vector<int>;
		check("The Heavy Hand: forty on every fourth clear",
			series({"heavy_hand"}, 8) == Each{10, 10, 10, 50, 10, 10, 10,
				50});
		check("every third with two", series({"heavy_hand", "heavy_hand"},
			6) == Each{10, 10, 50, 10, 10, 50});
		check("The Loaded Dice: every third clear double",
			series({"loaded_dice"}, 6) == Each{10, 10, 20, 10, 10, 20});
		check("every other with two", series({"loaded_dice",
			"loaded_dice"}, 4) == Each{10, 20, 10, 20});
		Encounter dice = bout(foe(100000, kIdle),
			{"loaded_dice", "loaded_dice", "downstacker", "plain_edge"});
		dice.strike(blow(2, 1));
		dice.strike(blow(2, 1));
		check("the burn and the cracks with it", burn(dice) == 9
			&& dice.foes()[0].crack == 3 && dice.damage() == 120);
		Blow parry = blow(1, 0);
		parry.cancelled = 1;
		Encounter answer = bout(foe(100000, kIdle),
			{"loaded_dice", "loaded_dice", "riposte"});
		answer.strike(blow(1, 0));
		answer.strike(parry);
		same("and what the clear struck back with", answer.damage(),
			10 + 20 + 40);
		same("dice, First Blood and Last Stand stack on the blow",
			[] {
				Blow tall = blow(1, 0);
				tall.stack = 14;
				return worth(tall, {"first_blood", "last_stand"});
			}(), 45);
		Encounter once = bout(foe(100000, kIdle),
			{"first_blood", "downstacker", "plain_edge"});
		once.strike(blow(2, 1));
		check("First Blood leaves the marks alone", once.damage() == 120
			&& burn(once) == 3 && once.foes()[0].crack == 1);
		same("and says what it added", amount(once.take_happenings(),
			"first_blood"), 80);
		Blow stride = blow(4, 4);
		same("The Strider: nothing for the first",
			worth(stride, {"striding"}), 120);
		stride.b2b = 2;
		same("twenty a link", worth(stride, {"striding"}), 160);
		stride.b2b = 5;
		same("to a hundred", worth(stride, {"striding"}), 220);
		stride.b2b = 12;
		same("and no further", worth(stride, {"striding"}), 220);
		same("a copy", worth(stride, {"striding", "striding"}), 320);

		Encounter bank({foe(1000, kIdle), foe(1000, kIdle), foe(50, kIdle)},
			{}, cards_of({"deep_bank"}), 3);
		bank.ignite();
		check("The Deep Bank: sixty to everybody",
			bank.foes()[0].hp == 940 && bank.foes()[1].hp == 940
				&& bank.foes()[2].down);
		bank.take_happenings();
		bank.ignite();
		same("and the fallen are left out",
			count(bank.take_happenings(), "deep_bank"), 2);
		Encounter unlit = bout(foe(1000, kIdle));
		unlit.ignite();
		same("and nothing without the card", unlit.damage(), 0);

		Encounter toll = bout(foe(1000, kIdle), {"dig_toll", "dig_toll"});
		Blow dug = blow(3, 0);
		dug.dug = 3;
		toll.strike(dug);
		same("The Toll: a row for every row dug, a copy", toll.take_toll(),
			6);
		same("asked for once", toll.take_toll(), 0);

		const Act slow{Intent::Strike, 0, 200, 1, 0, 0};
		Encounter cold = bout(foe(100000, slow), {"frostbrand"});
		same("Frostbrand: the warning is as long as it was",
			cold.foes()[0].act.windup, 200);
		run(cold, 1);
		cold.strike(blow(3, 2));
		same("a triple does not slow it", cold.left(0), 200);
		cold.strike(blow(4, 4));
		same("a quad stops it for a second", cold.left(0), 250);
		run(cold, 50);
		check("its wind-up standing still", cold.left(0) == 200
			&& cold.foes()[0].winding);
		cold.strike(spun(1, 2));
		cold.strike(spun(1, 2));
		same("two together are one second", cold.left(0), 250);
		run(cold, 249);
		same("and then it goes on", cold.take_rows(), 0);
		run(cold, 1);
		same("to land", cold.take_rows(), 1);

		check("one proc a card however many copies",
			[] {
				Encounter fight = bout(foe(100000, kIdle),
					{"downstacker", "downstacker", "plain_edge"});
				fight.strike(blow(2, 1));
				const auto all = fight.take_happenings();
				return count(all, "downstacker") == 1
					&& amount(all, "downstacker") == 6
					&& count(all, "plain_edge") == 1
					&& told(all, Happening::Kind::Proc) == 2;
			}());
		Encounter quiet = bout(foe(100000, kIdle));
		quiet.strike(blow(4, 4));
		run(quiet, 200);
		same("and none from an empty hand",
			told(quiet.take_happenings(), Happening::Kind::Proc), 0);
		// The build as a whole is more than its cards.
		const auto spent = [] (const std::vector<std::string>& cards) {
			Encounter fight = bout(foe(1000000, kIdle), cards);
			for (int i = 0; i < 1500; ++i) {
				if (i % 150 == 0) {
					Blow struck = blow(2, 1);
					struck.combo = i / 150 % 5;
					fight.strike(struck);
				}
				fight.tick();
			}
			return fight.damage();
		};
		const int base = spent({});
		int apart = 0;
		for (const char* id : {"downstacker", "spark_rain", "thick_wick",
				"slow_burn"}) {
			apart += spent({id}) - base;
		}
		const int together = spent({"downstacker", "spark_rain",
			"thick_wick", "slow_burn"}) - base;
		std::printf("     thirty seconds: bare %d, four cards apart +%d, "
			"together +%d\n", base, apart, together);
		check("four burn cards together are twice what they are apart",
			together >= 2 * apart);
	}

	// --- What the sim is still told. --------------------------------------
	{
		const std::vector<std::string> worn{"thick_wick", "spark",
			"heavy_hand", "heavy_hand", "glass_edge", "first_blood",
			"coolant", "every_twist"};
		check("a fight hands the sim only what it does not play itself",
			board_cards(worn) == std::vector<std::string>{"spark",
				"glass_edge", "first_blood", "coolant"});
		check("in the order it was taken, and nothing from nothing",
			board_cards({}).empty());
	}

	// --- The fire at the door. --------------------------------------------
	{
		const Act heavy_blow{Intent::Smash, 0, 200, 5, 0, 50};
		const auto at = [&] (int difficulty, bool endless, int ring) {
			return bout(foe(1000, heavy_blow), {},
				dials_for(difficulty, endless, ring)).foes()[0];
		};
		const Encounter::Foe mild = at(campaign::kMild, false, 0);
		const Encounter::Foe forged = at(campaign::kForged, false, 0);
		const Encounter::Foe white = at(campaign::kWhite, false, 0);
		const Encounter::Foe deep = at(campaign::kWhite, true, 5);
		check("mild is thinner, slower and softer", mild.max_hp == 800
			&& mild.act.windup == 250 && mild.act.power == 3);
		check("forged is the table as written", forged.max_hp == 1000
			&& forged.act.windup == 200 && forged.act.power == 5
			&& forged.act.breaks == 50);
		check("white is thicker and harder", white.max_hp == 1250
			&& white.act.windup == 200 && white.act.power == 7);
		check("and a ring is a fifth more", deep.max_hp == 2500
			&& deep.act.power == 9);
	}

	// --- The same fight twice. --------------------------------------------
	{
		const auto play = [] (unsigned seed) {
			Encounter fight(room_of("c1b3").foes, {}, cards_of(
				{"downstacker", "plain_edge", "slow_burn", "breaker"}),
				seed);
			std::string log;
			for (int i = 0; i < 6000; ++i) {
				if (i % 170 == 0) {
					fight.strike(blow(1 + i / 170 % 3, i / 170 % 2));
				}
				fight.tick();
				log += std::to_string(fight.take_rows());
				for (const Happening& what : fight.take_happenings()) {
					log += "/" + std::to_string(static_cast<int>(what.kind))
						+ ":" + std::to_string(i) + ":"
						+ std::to_string(static_cast<int>(what.intent))
						+ ":" + std::to_string(what.amount);
				}
				log += fight.seals_left() ? "L" : "";
			}
			return log;
		};
		check("one seed is one fight", play(41) == play(41));
		check("and another is another", play(41) != play(42));
	}

	// --- The table. -------------------------------------------------------
	{
		std::string wrong;
		std::set<std::string> kits;
		for (const campaign::Stage& stage : campaign::stages()) {
			const Room room = room_of(stage.id);
			const std::string id = stage.id;
			const bool fight = stage.mode != 3
				&& !(stage.mode == 4 && stage.survive_seconds > 0);
			if (fight == room.foes.empty()) {
				wrong += id + (fight ? " is empty; " : " is not a fight; ");
				continue;
			}
			if (!fight) {
				continue;
			}
			if (room.par <= 0) {
				wrong += id + " has no par; ";
			}
			if ((stage.raid != nullptr ? 3u : 1u) != room.foes.size()) {
				wrong += id + " miscounts its foes; ";
			}
			const size_t phases = stage.role == campaign::kBoss ? 3
				: stage.role == campaign::kMiniboss ? 2 : 1;
			std::string kit;
			for (const FoeSpec& spec : room.foes) {
				bool smashes = false;
				bool hides = false;
				bool smokes = false;
				if (spec.key != id || spec.hp <= 0
					|| spec.phases.size() != phases) {
					wrong += id + " is misbuilt; ";
				}
				for (const auto& round : spec.phases) {
					if (round.empty()) {
						wrong += id + " has an empty phase; ";
					}
					for (const Act& act : round) {
						kit += std::string(intent_id(act.intent)) + ",";
						smashes = smashes || (act.intent == Intent::Smash
							&& act.breaks > 0);
						hides = hides || act.intent == Intent::Dark;
						smokes = smokes || act.intent == Intent::Fog;
						if (act.windup < 100
							|| (holds_the_board(act.intent)
								&& act.hold < 100)
							|| (!holds_the_board(act.intent)
								&& act.power <= 0)) {
							wrong += id + " has a hollow act; ";
						}
						if ((act.intent == Intent::Dark && stage.dim)
							|| (act.intent == Intent::Fog && stage.fog)
							|| (act.intent == Intent::Chill
								&& stage.cold_iron)
							|| (act.intent == Intent::Seal
								&& stage.sealed != 0)) {
							wrong += id + " does what its room does; ";
						}
					}
				}
				if (!smashes) {
					wrong += id + " cannot be broken; ";
				}
				if ((hides || stage.dim) && (smokes || stage.fog)) {
					wrong += id + " is dark and smoky at once; ";
				}
			}
			kits.insert(kit);
		}
		check("every fight has a foe that keeps the table's rules",
			wrong.empty(), wrong);
		check("and they are not one foe in forty coats", kits.size() >= 30,
			std::to_string(kits.size()));
		bool proud = true;
		for (const char* id : {"c1s10", "c2s10", "c3s3"}) {
			proud = proud && room_of(id).foes[0].proud;
		}
		check("the points rooms are proud", proud);
		check("an unknown room is an empty one", room_of("nope").foes.empty());
	}

	std::printf("%s\n", failures == 0 ? "all encounter checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

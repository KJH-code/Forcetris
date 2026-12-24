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
		same("Riposte: ten for every row cancelled",
			worth(parry, {"riposte"}), 10 + 30);
		same("twice over for two", worth(parry, {"riposte", "riposte"}),
			10 + 60);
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

		Blow chained = blow(1, 1);
		chained.combo = 2;
		same("Spark Rain: quiet at a combo of two",
			worth(chained, {"spark_rain"}), 30);
		chained.combo = 3;
		same("fifteen from three up", worth(chained, {"spark_rain"}), 45);
		same("a copy", worth(chained, {"spark_rain", "spark_rain"}), 60);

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

		same("The Four Hammer: forty on a quad, a copy",
			worth(blow(4, 4), {"four_hammer", "four_hammer"}), 200);
		same("and nothing on a triple", worth(blow(3, 2), {"four_hammer"}),
			70);

		Encounter nailed({foe(1000, kIdle), foe(1000, kIdle)}, {},
			cards_of({"hobnails"}), 5);
		check("Hobnails: nobody is hurt at the door",
			nailed.foes()[0].hp == 1000 && nailed.foes()[1].hp == 1000
				&& nailed.take_happenings().empty());
		nailed.tick();
		check("and every foe is thirty down once it starts",
			nailed.foes()[0].hp == 970 && nailed.foes()[1].hp == 970);
		nailed.tick();
		check("once", nailed.foes()[0].hp == 970);
		Encounter brittle({foe(30, kIdle)}, {}, cards_of({"hobnails"}), 5);
		brittle.tick();
		check("and it may be the whole fight", brittle.cleared());
		const Act slow{Intent::Strike, 0, 200, 1, 0, 0};
		same("Frostbrand: a longer warning",
			bout(foe(9, slow), {"frostbrand"}).foes()[0].act.windup, 230);
		const Act long_hold{Intent::Fog, 0, 10, 0, 100, 0};
		same("Coolant: a hold a third shorter",
			bout(foe(9, long_hold), {"coolant"}).foes()[0].act.hold, 70);
		same("and shorter again", bout(foe(9, long_hold),
			{"coolant", "coolant"}).foes()[0].act.hold, 40);
		Blow twist = blow(2, 4);
		twist.spin = true;
		same("Every Twist: twenty on a spin that clears",
			worth(twist, {"every_twist"}), 120);
		same("and nothing on a plain clear",
			worth(blow(2, 1), {"every_twist"}), 40);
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
			Encounter fight(room_of("c1b3").foes, {}, {}, seed);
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
						+ std::to_string(static_cast<int>(what.intent));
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

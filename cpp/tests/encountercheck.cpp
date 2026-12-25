// The fight, graded by hand: what a clear is worth, when a wind-up breaks,
// that only one thing is ever held over the board, what each hunt card
// does, and that the foe table keeps the rules written at its head.
//
// No sim and no window - an Encounter is told about clears and frames and
// answers in numbers, so every figure here is one worked out on paper.
#include <cmath>
#include <cstdio>
#include <algorithm>
#include <set>
#include <string>
#include <tuple>
#include <utility>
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

// The same quiet foe in a room with terms of its own.
Encounter under (const Terms& terms, FoeSpec spec = foe(100000, kIdle),
		const std::vector<std::string>& cards = {}) {
	return Encounter({std::move(spec)}, {}, cards_of(cards), 7, terms);
}

Terms ruled (Rule rule) {
	Terms terms;
	terms.rule = rule;
	return terms;
}

int worth_in (Rule rule, const Blow& struck,
		const std::vector<std::string>& cards = {}, bool proud = false) {
	Encounter fight = under(ruled(rule), foe(100000, kIdle, proud), cards);
	fight.strike(struck);
	return fight.damage();
}

Terms armed (Weapon weapon, Rule rule = Rule::None) {
	Terms terms;
	terms.weapon = weapon;
	terms.rule = rule;
	return terms;
}

int worth_with (Weapon weapon, const Blow& struck,
		const std::vector<std::string>& cards = {}, bool proud = false,
		Rule rule = Rule::None) {
	Encounter fight = under(armed(weapon, rule),
		foe(100000, kIdle, proud), cards);
	fight.strike(struck);
	return fight.damage();
}

// Every frame's forecast, kept to: nobody strikes, so the first number
// told for a wind-up is the frame it lands on.
bool forecast_holds (std::vector<FoeSpec> specs, const Terms& terms,
		int frames) {
	Encounter fight(std::move(specs), {}, {}, 13, terms);
	std::vector<int> due(fight.foes().size(), -1);
	int landed = 0;
	for (int i = 0; i < frames; ++i) {
		fight.tick();
		for (const Happening& what : fight.take_happenings()) {
			const auto at = static_cast<size_t>(what.foe);
			if (what.kind == Happening::Kind::Windup) {
				due[at] = i + fight.left(at);
			} else if (what.kind == Happening::Kind::Act) {
				if (due[at] != i) {
					return false;
				}
				++landed;
			}
		}
	}
	return landed > 10;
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
		same("so nobody was smashed", exact.smashed(), 0);
		run(shy, 249);
		check("and the one left short of the bar does land",
			shy.take_rows() > 0 && shy.smashed() == 1);
		Encounter past = bout(foe(1000, kSmash));
		run(past, 1);
		past.strike(blow(4, 4));
		check("and going past it breaks it once", past.breaks() == 1);
		same("the breaking blow itself is worth what it was",
			past.damage(), 120);
		past.strike(blow(1, 0));
		same("a foe on the floor takes twice as much",
			past.damage(), 120 + 20);
		run(past, 250);
		past.strike(blow(1, 0));
		same("until it stands up", past.damage(), 120 + 20 + 10);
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
		same("and half the gauge with them", late.take_drain(), 50);
		same("and nothing is owed for it", late.take_breaks(), 0);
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
			[] {
				Dials dials;
				dials.power = 1.4;
				return dials;
			}());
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

	// --- What a break is worth. -------------------------------------------
	{
		Act slow = kSmash;
		slow.windup = 1000;
		Encounter pack({foe(1000, slow), foe(1000,
			{Intent::Barrage, 0, 100, 5, 0, 0})}, {}, {}, 5);
		int rows = 0;
		while (rows == 0) {
			pack.tick();
			rows += pack.take_rows();
		}
		// The first row of five is down. The smash is long since wound.
		check("a volley in the air", pack.foes()[0].winding && rows == 1);
		pack.strike(blow(2, 2));
		run(pack, 90);
		check("a break sweeps the rest of it away", pack.breaks() == 1
			&& pack.take_rows() == 0);
		same("and is told to the room once", pack.take_breaks(), 1);
		same("and only once", pack.take_breaks(), 0);
	}

	// --- The stance. ------------------------------------------------------
	{
		// Ten frames up, a hundred in the stance, and a strike behind it.
		const FoeSpec duelist{"test", 100000, {{
			{Intent::Counter, 0, 10, 0, 100, 0},
			{Intent::Strike, 20, 50, 3, 0, 0}}}, false};
		const auto standing = [&] () {
			Encounter fight = bout(duelist);
			run(fight, 11);
			fight.take_happenings();
			return fight;
		};
		Encounter bare = standing();
		same("a stance taken", bare.foes()[0].counter, 100);
		bare.strike(blow(1, 0));
		check("a single does half, and is not worth throwing back",
			bare.damage() == 5 && bare.take_rows() == 0
				&& told(bare.take_happenings(),
					Happening::Kind::Countered) == 0);
		const auto thrown = [&] (const Blow& struck) {
			Encounter fight = standing();
			fight.strike(struck);
			const auto said = fight.take_happenings();
			const int rows = fight.take_rows();
			int spoke = 0;
			for (const Happening& what : said) {
				spoke += what.kind == Happening::Kind::Countered
					? what.amount : 0;
			}
			return spoke == rows ? rows : -1;
		};
		same("fifty is nothing", thrown(blow(3, 1)), 0);
		same("sixty is a row", thrown(blow(2, 2)), 1);
		same("a quad is two", thrown(blow(4, 4)), 2);
		same("two hundred and twenty is three", thrown(blow(4, 9)), 3);
		same("two hundred and forty is four", thrown(blow(4, 10)), 4);
		same("and nothing is five", thrown(blow(4, 40)), 4);
		Encounter hurt = standing();
		hurt.strike(blow(4, 4));
		same("half of it goes in", hurt.damage(), 60);

		// What nobody can hold back is halved, and not thrown.
		Encounter ember = bout(duelist, {"hard_quench"});
		run(ember, 11);
		ember.scorch(10);
		same("a fire on it", burn(ember), 20);
		run(ember, 50);
		check("a burn does half and throws nothing",
			ember.damage() == 20 && ember.take_rows() == 0);
		Encounter burst = bout(duelist, {"deep_bank"});
		run(burst, 11);
		burst.ignite();
		check("nor does a card's own blow", burst.damage() == 30
			&& burst.take_rows() == 0);

		// It readies nothing while it stands there.
		Encounter still = standing();
		const int rest = still.foes()[0].rest;
		same("what is left counts the stance", still.left(0),
			100 + rest + 50);
		bool idle = true;
		for (int i = 0; i < 100; ++i) {
			still.tick();
			idle = idle && !still.foes()[0].winding
				&& still.foes()[0].rest == rest;
		}
		check("the next act waits for the stance to end", idle
			&& still.foes()[0].counter == 0);
		still.strike(blow(4, 4));
		check("and out of it a blow is a blow", still.damage() == 120
			&& still.take_rows() == 0);
		Encounter gone = bout({"test", 50, duelist.phases, false});
		run(gone, 11);
		gone.strike(blow(4, 4));
		check("the dead throw nothing", gone.cleared()
			&& gone.take_rows() == 0);
	}

	// --- The rage. --------------------------------------------------------
	{
		const auto raging = [] (int hold, int warn) {
			Encounter fight = bout({"test", 100000, {{
				{Intent::Rage, 0, 10, 0, hold, 0},
				{Intent::Strike, 0, warn, 3, 0, 0}}}, false});
			run(fight, 11);
			return fight;
		};
		Encounter hot = raging(1000, 160);
		same("in a rage", hot.foes()[0].rage, 1000);
		hot.strike(blow(4, 4));
		same("a quarter more goes in", hot.damage(), 150);
		same("a hundred and sixty frames are a hundred", hot.left(0), 100);
		same("and the bar is told so", hot.span(0), 100);
		int took = 0;
		while (hot.take_rows() == 0) {
			hot.tick();
			++took;
		}
		check("and a hundred it is, give or take the first",
			took >= 100 && took <= 101, std::to_string(took));

		// One that gives out half way: fifty frames at eight fifths is
		// eighty steps, and the other eighty go by one at a time.
		Encounter spent = raging(50, 160);
		same("a rage that gives out is reckoned with", spent.left(0),
			50 + 80);
		bool honest = true;
		run(spent, 1);
		for (int was = spent.left(0); was > 1; --was) {
			honest = honest && spent.left(0) == was
				&& spent.span(0) >= was;
			spent.tick();
		}
		check("and counted down a frame at a time to the end", honest
			&& spent.take_rows() == 0);
		run(spent, 1);
		same("where it lands", spent.take_rows(), 3);
		spent.strike(blow(1, 0));
		same("calm again it takes what it is given", spent.damage(), 10);

		// Another stance inside a rage is still a stance.
		Encounter both = bout({"test", 100000, {{
			{Intent::Rage, 0, 10, 0, 500, 0},
			{Intent::Counter, 0, 16, 0, 80, 0},
			{Intent::Strike, 0, 50, 3, 0, 0}}}, false});
		while (both.foes()[0].counter == 0) {
			both.tick();
		}
		same("a stance is as long in a rage", both.foes()[0].counter, 80);
		both.strike(blow(4, 4));
		check("both are felt at once", both.damage() == 75
			&& both.take_rows() == 2);
		run(both, 80);
		check("and it holds still for all of it",
			both.foes()[0].counter == 0 && !both.foes()[0].winding);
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

		// Between two tempers it reels, and drops what it was doing.
		const FoeSpec keeper{"test", 200, {{{Intent::Smash, 0, 150, 6, 0,
			900}}, {{Intent::Strike, 400, 50, 2, 0, 0}}}, false};
		Encounter turn = bout(keeper);
		run(turn, 100);
		check("a big one on its way", turn.foes()[0].winding
			&& turn.left(0) == 51);
		turn.strike(blow(4, 3));
		check("is dropped when it turns", turn.foes()[0].phase == 1
			&& !turn.foes()[0].winding && turn.breaks() == 0
			&& turn.take_breaks() == 0);
		check("it reels for two seconds, and is not stunned",
			turn.foes()[0].stagger == 100 && turn.foes()[0].stun == 0);
		same("then goes straight in, and the clock says so", turn.left(0),
			150);
		const int was = turn.damage();
		turn.strike(blow(1, 0));
		same("nothing hits harder for it", turn.damage() - was, 10);
		run(turn, 100);
		check("not a moment sooner", turn.foes()[0].stagger == 0
			&& !turn.foes()[0].winding);
		run(turn, 1);
		check("nor later", turn.foes()[0].winding
			&& turn.foes()[0].act.intent == Intent::Strike
			&& turn.take_rows() == 0);
		run(turn, 50);
		same("and it is the new round's blow that lands",
			turn.take_rows(), 2);

		// What it laid on the board goes with the round it laid it in.
		Encounter held = bout({"test", 300, {
			{{Intent::Heavy, 0, 10, 0, 900, 0}},
			{{Intent::Dark, 0, 50, 0, 100, 0}}}, false});
		run(held, 12);
		check("the air is heavy", held.imposing(Intent::Heavy));
		held.strike(blow(4, 9));
		check("and light again on the turn", held.foes()[0].phase == 1
			&& !held.imposing(Intent::Heavy));
		same("so the new round opens on time", held.left(0), 150);

		// In a rage the forecast runs at a rage's pace, whatever it is.
		Encounter mad = bout({"test", 9000, {{
			{Intent::Rage, 0, 10, 0, 900, 0},
			{Intent::Dark, 40, 80, 0, 100, 0}}}, false});
		run(mad, 12);
		const int told = mad.left(0);
		int took = 0;
		while (!mad.imposing(Intent::Dark) && took < 500) {
			run(mad, 1);
			++took;
		}
		check("a rage's own forecast holds for the board as well",
			std::abs(took - told) <= 1,
			std::to_string(told) + " " + std::to_string(took));

		Encounter calm = bout({"test", 200, {{
			{Intent::Rage, 0, 10, 0, 900, 0},
			{Intent::Counter, 0, 10, 0, 900, 0}}, {kIdle}}, false});
		run(calm, 40);
		check("a stance in a rage", calm.foes()[0].counter > 0
			&& calm.foes()[0].rage > 0);
		calm.strike(blow(4, 9));
		check("both go with the temper that had them",
			calm.foes()[0].phase == 1 && calm.foes()[0].counter == 0
				&& calm.foes()[0].rage == 0);
		Encounter down = bout({"test", 200, {{kSmash}, {kIdle}}, false});
		run(down, 1);
		down.strike(blow(4, 4));
		check("a break that turns it is both, side by side",
			down.breaks() == 1 && down.foes()[0].stun == 250
				&& down.foes()[0].stagger == 100
				&& down.left(0) == 250 + down.foes()[0].act.windup);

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
		check("a single and a quad leave nothing, a spin double does",
			left(blow(1, 0), {"downstacker"}).burn == 0
				&& left(blow(4, 4), {"downstacker"}).burn == 0
				&& left(spun(2, 4), {"downstacker"}).burn == 3);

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
			&& left(spun(1, 2), {"plain_edge"}).crack == 1);
		same("a spin double has the spin's own on top",
			left(spun(2, 4), {"plain_edge"}).crack, 2);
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

	// --- The blaze. -------------------------------------------------------
	{
		check("each fire lights it somewhere",
			blaze_start(campaign::kMild) == 1
				&& blaze_start(campaign::kForged) == 4
				&& blaze_start(campaign::kWhite) == 7);
		const Act big{Intent::Smash, 100, 200, 5, 0, 50};
		bool climbs = true;
		for (int at = 1; at <= 40; ++at) {
			const Dials low = dials_for(at - 1);
			const Dials high = dials_for(at);
			climbs = climbs && high.hp > low.hp
				&& high.boss_hp > low.boss_hp && high.tempo >= low.tempo
				&& high.power > low.power
				&& high.boss_power > low.boss_power
				&& high.breaks > low.breaks;
		}
		check("every step is harder than the last, past the top too",
			climbs);
		check("under nought is nought", dials_for(-3).hp
			== dials_for(0).hp);
		check("four is the table's own pace", dials_for(4).tempo == 1.
			&& dials_for(4).breaks == 1.);
		check("a room hardly thickens while people are learning",
			dials_for(6).hp / dials_for(1).hp < 1.5);
		check("and a watch does", dials_for(6).boss_hp
			/ dials_for(1).boss_hp > 3.);
		check("a warning can always be read", dials_for(99).tempo <= 2.2);
		// Told by hand, so that tuning a step is not breaking a test.
		const Dials told{2., 3., 1.25, 1.6, 1.2, 1.4};
		const auto met = [&] (const Dials& dials, size_t phases) {
			return bout({"test", 1000, std::vector<std::vector<Act>>(
				phases, {big}), false}, {}, dials).foes()[0];
		};
		const Encounter::Foe plain = met({}, 1);
		const Encounter::Foe room = met(told, 1);
		check("the dials are on the foe", room.max_hp == 2000
			&& room.act.windup == 160 && room.act.power == 8
			&& room.act.breaks == 70
			&& std::abs(room.rest * 1.25 - plain.rest) <= 1.);
		check("a foe with phases is on a watch's",
			met(told, 2).max_hp == 3000 && met(told, 3).max_hp == 3000
				&& met(told, 3).act.power == 6
				&& met(told, 3).act.windup == 160);

		// How a fight moves it. A strain of twelve is a step, nine is two:
		// rows at the tallest, and four more for each par.
		const auto after = [] (double seconds, int peak) {
			return blaze_after_fight(5, true, seconds, 60, peak, 0) - 5;
		};
		same("on par and ten tall is only won", after(60., 10), 0);
		same("one row lower and it was not enough of one",
			after(60., 9), 0);
		same("eight on par is a step", after(60., 8), 1);
		same("a hair over par at eight is not", after(60.2, 8), 0);
		same("ten in half of it is a step", after(30., 10), 1);
		same("eleven is not", after(30., 11), 0);
		same("eight in a quarter is two", after(15., 8), 2);
		same("nine is one", after(15., 9), 1);
		same("five in a quarter is three", after(15., 5), 3);
		same("six is two", after(15., 6), 2);
		same("a quick win up against the ceiling is still a scrape",
			after(5., 20), 0);
		same("a loss is one down", blaze_after_fight(5, false, 9., 60, 4,
			1), 4);
		same("the next at that door is two", blaze_after_fight(4, false,
			9., 60, 4, 2), 2);
		same("and the next", blaze_after_fight(2, false, 9., 60, 4, 3), 0);
		same("never under nought", blaze_after_fight(1, false, 9., 60, 4,
			2), 0);
		same("nor over twelve", blaze_after_fight(11, true, 5., 60, 4, 0),
			12);
		same("a watch on three stars is a step",
			blaze_after_watch(5, true, 3, 0), 6);
		same("on two it is only won", blaze_after_watch(5, true, 2, 0), 5);
		same("lost, it is a loss", blaze_after_watch(5, false, 0, 1), 4);
		same("twice, it is two", blaze_after_watch(5, false, 0, 2), 3);
		same("and twelve is the top there as well",
			blaze_after_watch(12, true, 3, 0), 12);

		// The endless one goes by height alone, and never back.
		same("the climb starts at white heat's", blaze_of_ring(0, 0), 7);
		bool rises = true;
		int was = 0;
		for (int ring = 0; ring < 30; ++ring) {
			for (int row = 0; row < campaign::kMapDepth; ++row) {
				rises = rises && blaze_of_ring(ring, row) >= was;
				was = blaze_of_ring(ring, row);
			}
		}
		check("it only goes up", rises);
		check("and past where the road stops", was > kBlazeTop);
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

	// --- What the room does to a clear. -----------------------------------
	{
		same("a spin room: a spin is two and a half",
			worth_in(Rule::Spin, spun(2, 4)), 250);
		same("and the rest is four fifths",
			worth_in(Rule::Spin, blow(2, 1)), 32);
		same("a quad room doubles a quad",
			worth_in(Rule::Quad, blow(4, 4)), 240);
		same("and leaves a double be", worth_in(Rule::Quad, blow(2, 1)),
			40);
		Encounter none = under(ruled(Rule::Quad), foe(1000, kSmash));
		run(none, 1);
		none.take_happenings();
		none.strike(blow(1, 0));
		const auto said = none.take_happenings();
		check("a single there is nothing, and says so", none.damage() == 0
			&& said.size() == 1
			&& said[0].kind == Happening::Kind::Damage
			&& said[0].amount == 0 && none.gauge(0) == 0);
		Encounter counts = under(ruled(Rule::Quad),
			foe(100000, kIdle), {"heavy_hand", "opener", "first_blood"});
		for (int i = 0; i < 4; ++i) {
			counts.strike(blow(1, 0));
		}
		check("it still counts as a clear, and leaves its cracks",
			counts.damage() == 0 && counts.foes()[0].crack == 4);
		check("but no card claims damage for it",
			count(counts.take_happenings(), "heavy_hand") == 0);
		counts.strike(blow(4, 4));
		check("and it does not draw first blood",
			count(counts.take_happenings(), "first_blood") == 1);

		Blow linked = blow(2, 1);
		same("a combo room with no combo is seven tenths",
			worth_in(Rule::Combo, linked), 28);
		linked.combo = 1;
		same("a link is a fifth more", worth_in(Rule::Combo, linked), 48);
		linked.combo = 10;
		same("ten are three times", worth_in(Rule::Combo, linked), 120);
		linked.combo = 15;
		same("and so are fifteen", worth_in(Rule::Combo, linked), 120);
		same("glass is double", worth_in(Rule::Glass, blow(2, 1)), 80);
		same("no hold is two fifths more",
			worth_in(Rule::NoHold, blow(2, 1)), 56);
		same("the heavy air three tenths",
			worth_in(Rule::Heavy, blow(2, 1)), 52);
		for (const Rule rule : {Rule::None, Rule::Brittle, Rule::Bellows,
				Rule::Dark, Rule::Tide}) {
			same("the rest leave a clear as it was",
				worth_in(rule, blow(2, 1)), 40);
		}
		Blow dug = blow(2, 1);
		dug.dug = 2;
		same("rubble in the tide is thirty a row on top",
			worth_in(Rule::Tide, dug), 110);
		// After the pride, before the dice.
		same("the rule comes after the foe's pride",
			worth_in(Rule::Quad, blow(4, 4), {}, true), 480);
		Encounter order = under(ruled(Rule::Glass), foe(100000, kIdle),
			{"first_blood"});
		order.strike(blow(2, 1));
		check("and before what multiplies it", order.damage() == 240
			&& amount(order.take_happenings(), "first_blood") == 160);
		Blow held = blow(2, 1);
		held.cancelled = 2;
		same("a card's own damage is not the room's to touch",
			worth_in(Rule::Glass, held, {"riposte"}), 80 + 40);
	}

	// --- What it does to the foe, and to the floor. -----------------------
	{
		Encounter tide = under(ruled(Rule::Tide));
		run(tide, 399);
		same("the tide is not in yet", tide.take_rows(), 0);
		run(tide, 1);
		same("eight seconds is a row", tide.take_rows(), 1);
		run(tide, 800);
		same("and sixteen more are two", tide.take_rows(), 2);

		const auto once = [] (Intent intent, int power) {
			return Act{intent, 1000, 50, power, 0, 0};
		};
		for (const auto& [intent, power, rows] : {
				std::tuple{Intent::Strike, 1, 2},
				std::tuple{Intent::Strike, 3, 5},
				std::tuple{Intent::Barrage, 2, 3},
				std::tuple{Intent::Smash, 4, 6}}) {
			Encounter fight = under(ruled(Rule::Glass),
				foe(100000, once(intent, power)));
			same("under glass it sends six tenths more, and says so",
				fight.foes()[0].act.power, rows);
			int sent = 0;
			for (int i = 0; i < 1300; ++i) {
				fight.tick();
				sent += fight.take_rows();
			}
			same("and that many arrive", sent, rows);
		}
		Encounter stance = under(ruled(Rule::Glass),
			foe(100000, {Intent::Counter, 0, 10, 0, 100, 0}));
		run(stance, 11);
		stance.strike(blow(2, 1));  // Eighty swung: a row, made two.
		same("and what a stance throws back too", stance.take_rows(), 2);

		Encounter thin = under(ruled(Rule::Brittle));
		check("brittle iron goes at three, and has two",
			thin.crack_at() == 3 && thin.foes()[0].crack == 2);
		thin.strike(blow(4, 4));
		check("so one quad sets it off, and no card is thanked for it",
			thin.damage() == 120 + 80 && thin.foes()[0].crack == 0
				&& count(thin.take_happenings(), "hair_trigger") == 0);
		for (const int copies : {1, 2}) {
			Encounter hair = under(ruled(Rule::Brittle),
				foe(100000, kIdle), std::vector<std::string>(
					static_cast<size_t>(copies), "hair_trigger"));
			check("a hair trigger on it goes at two and no lower",
				hair.crack_at() == 2 && hair.foes()[0].crack == 1);
			hair.strike(blow(4, 4));
			check("and it is the card that did it",
				hair.damage() == 200 && count(hair.take_happenings(),
					"hair_trigger") == 1);
		}

		Encounter blown = under(ruled(Rule::Bellows),
			foe(1000, {Intent::Strike, 0, 230, 1, 0, 0}));
		same("the bellows quicken the foe", blown.foes()[0].act.windup,
			200);
	}

	// --- The elite. -------------------------------------------------------
	{
		for (const char* id : {"c1s4", "c3r1"}) {
			const Room plain = room_of(id);
			const Cast cast = cast_for(RoomKind::Elite, id, id[1] - '1', 3);
			bool grown = cast.foes.size() == plain.foes.size()
				&& cast.queue.empty()
				&& cast.par == std::lround(plain.par * 1.6);
			for (size_t at = 0; grown && at < cast.foes.size(); ++at) {
				const FoeSpec& was = plain.foes[at];
				const FoeSpec& now = cast.foes[at];
				grown = now.crowned && !was.crowned && now.key == was.key
					&& now.hp == std::lround(was.hp * 1.6);
				for (size_t turn = 0; turn < was.phases[0].size();
						++turn) {
					const Act& old = was.phases[0][turn];
					const Act& act = now.phases[0][turn];
					grown = grown && act.intent == old.intent
						&& act.power == old.power
						&& act.windup == std::lround(old.windup / 1.15)
						&& act.rest == std::lround(old.rest / 1.15);
				}
			}
			check("an elite is its stage's foes, crowned", grown, id);
		}
		check("a stage with nobody in it has no elite",
			cast_for(RoomKind::Elite, "nope", 0, 3).foes.empty());
		const Cast same_room = cast_for(RoomKind::Bomb, "c1s4", 0, 3);
		check("a bomb is held by the stage's own foe",
			same_room.par == room_of("c1s4").par
				&& same_room.foes[0].hp == room_of("c1s4").foes[0].hp);
	}

	// --- The forecast, whatever the room. ---------------------------------
	{
		Terms wild = ruled(Rule::Bellows);
		wild.kind = RoomKind::Bomb;
		wild.place = 2;
		wild.timer = 700;
		wild.boom = 6;
		FoeSpec hot = cast_for(RoomKind::Elite, "c3s7", 2, 1).foes[0];
		hot.hp = 100000;
		check("an elite lands on the frame it said, bellows, bomb and all",
			forecast_holds({hot}, wild, 9000));
		std::vector<FoeSpec> pack
			= cast_for(RoomKind::Elite, "c3r1", 2, 1).foes;
		for (FoeSpec& each : pack) {
			each.hp = 100000;
		}
		check("and so does each of a pack",
			forecast_holds(pack, ruled(Rule::Bellows), 9000));
	}

	// --- The rush, dealt. -------------------------------------------------
	{
		std::string wrong;
		for (int chapter = 0; chapter < 3; ++chapter) {
			std::set<std::string> lines;
			const std::string first = "c" + std::to_string(chapter + 1)
				+ "s6";
			for (unsigned seed = 0; seed < 40; ++seed) {
				const Cast cast = cast_for(RoomKind::Rush, first, chapter,
					seed);
				const Cast again = cast_for(RoomKind::Rush, first, chapter,
					seed);
				std::set<std::string> keys{cast.foes[0].key};
				std::string line;
				int par = room_of(cast.foes[0].key).par;
				for (size_t at = 0; at < cast.queue.size(); ++at) {
					const FoeSpec& foe = cast.queue[at];
					keys.insert(foe.key);
					line += foe.key;
					par += room_of(foe.key).par;
					if (foe.key != again.queue[at].key
						|| foe.phases.size() != 1 || foe.hp <= 0
						|| foe.hp != std::lround(
							room_of(foe.key).foes[0].hp * 0.3)) {
						wrong += foe.key + " is misdealt; ";
					}
				}
				lines.insert(line);
				if (cast.foes.size() != 1 || cast.foes[0].key != first
					|| cast.queue.size() != 4 || keys.size() != 5
					|| cast.par != std::lround(par * 0.3)) {
					wrong += "seed " + std::to_string(seed) + "; ";
				}
			}
			if (lines.size() < 5) {
				wrong += "one line in " + std::to_string(chapter) + "; ";
			}
		}
		check("a rush is five of the chapter's, the door's own first",
			wrong.empty(), wrong);
		// Under a rule, nobody in the line who does the same already.
		wrong.clear();
		for (int chapter = 0; chapter < 3; ++chapter) {
			for (int id = 1; id < kRules; ++id) {
				const Rule rule = static_cast<Rule>(id);
				for (unsigned seed = 0; seed < 40; ++seed) {
					const Cast cast = cast_for(RoomKind::Rush, "", chapter,
						seed, rule);
					if (cast.queue.size() != 4 || !news_to(cast.foes, rule)
						|| !news_to(cast.queue, rule)) {
						wrong += std::to_string(chapter) + " "
							+ rule_id(rule) + "; ";
						break;
					}
				}
			}
		}
		check("a rush is dealt round its rule", wrong.empty(), wrong);
		const Cast odd = cast_for(RoomKind::Rush, "c2r1", 1, 9);
		check("a pack at the door is not one of them", odd.foes.size() == 1
			&& odd.queue.size() == 4 && odd.foes[0].key != "c2r1");
	}

	// --- The rush, fought. ------------------------------------------------
	{
		const auto line = [] (std::vector<int> hps,
				const std::vector<std::string>& cards = {},
				Terms terms = {}) {
			std::vector<FoeSpec> queue;
			for (const int hp : hps) {
				queue.push_back(foe(hp, kIdle));
			}
			terms.kind = RoomKind::Rush;
			return Encounter({foe(100, kIdle)}, {}, cards_of(cards), 7,
				terms, std::move(queue));
		};
		Encounter two = line({1000});
		two.strike(blow(4, 4));     // A hundred, and twenty over.
		check("the first is down and the room is not won",
			two.foes()[0].down && !two.cleared() && two.wave() == 0);
		same("only what it had is counted so far", two.damage(), 100);
		run(two, 44);
		check("nobody for most of a second", two.foes()[0].down
			&& two.left(0) == 0 && two.intent(0) == -1);
		two.strike(blow(2, 1));
		two.take_happenings();
		run(two, 1);
		const auto entry = two.take_happenings();
		check("then the next steps in and takes what was waiting",
			entry.size() == 2 && entry[0].kind == Happening::Kind::Next
				&& entry[0].amount == 1
				&& entry[1].from == Happening::From::Carry
				&& entry[1].amount == 60 && two.foes()[0].hp == 940
				&& two.wave() == 1);
		same("and it is counted once", two.damage(), 160);
		same("the best blow is a blow and not the heap", two.best_hit(),
			120);
		two.strike(blow(4, 50));
		check("the last one down is the room won", two.cleared()
			&& two.damage() == 160 + 1040);

		Encounter chain = line({50, 50, 50});
		chain.strike(blow(4, 9));   // 220: a hundred and two fifties over.
		run(chain, 45);
		check("a spill can put the next one down too",
			chain.wave() == 1 && chain.foes()[0].down);
		run(chain, 45);
		check("and the one after", chain.wave() == 2
			&& chain.foes()[0].down && !chain.cleared());
		run(chain, 45);
		check("until it runs out", chain.wave() == 3
			&& chain.foes()[0].hp == 30);

		Encounter marks = line({1000}, {"downstacker", "plain_edge",
			"hobnails", "first_blood"});
		run(marks, 1);
		check("hobnails under the first", marks.foes()[0].crack == 3);
		marks.strike(blow(2, 1));   // 120, with First Blood: down.
		run(marks, 45);
		const auto told_all = marks.take_happenings();
		check("nothing burning or cracked comes across, and hobnails are "
			"under the second as well", burn(marks) == 0
				&& marks.foes()[0].crack == 3
				&& count(told_all, "hobnails") == 2);
		marks.strike(blow(2, 1));
		same("first blood is the room's, and once",
			count(marks.take_happenings(), "first_blood"), 0);

		Encounter held({foe(50, {Intent::Seal, 0, 10, 2, 900, 0})}, {},
			{}, 7, {}, {foe(1000, kIdle)});
		run(held, 11);
		check("a wall up", held.imposing(Intent::Seal));
		held.strike(blow(4, 4));
		check("goes with whoever put it there", !held.imposing());

		Encounter deep = line({1000}, {"deep_bank", "riposte"});
		deep.strike(blow(4, 3));    // Exactly the hundred.
		Blow parry = blow(1, 0);
		parry.cancelled = 1;
		deep.strike(parry);
		deep.ignite();
		run(deep, 45);
		same("what the cards did in the gap waits as well",
			deep.foes()[0].hp, 1000 - 10 - 20 - 60);

		Terms glass = ruled(Rule::Brittle);
		Encounter thin = line({1000}, {}, glass);
		thin.strike(blow(4, 4));
		run(thin, 45);
		same("brittle holds for those who come later",
			thin.foes()[0].crack, 2);
	}

	// --- The bomb. --------------------------------------------------------
	{
		Terms bomb;
		bomb.kind = RoomKind::Bomb;
		bomb.timer = 1500;
		bomb.boom = 7;
		Encounter fight = under(bomb, foe(1000, kSmash));
		check("a clock on the wall", fight.timer() == 1500
			&& fight.timer_total() == 1500);
		run(fight, 1);
		fight.strike(blow(2, 2));
		check("a break", fight.breaks() == 1);
		run(fight, 249);
		same("does not stop it", fight.timer(), 1250);
		Encounter calm = under(bomb);
		run(calm, 1499);
		check("nothing until it is out", calm.take_rows() == 0
			&& calm.timer() == 1);
		const int before = calm.left(0);
		run(calm, 1);
		const auto said = calm.take_happenings();
		check("then it goes up, once, for what it said",
			told(said, Happening::Kind::Boom) == 1
				&& said.back().amount == 7 && calm.take_rows() == 7);
		check("and counts again from three quarters", calm.timer() == 1125
			&& calm.timer_total() == 1125);
		same("the foe's own blow is where it was", calm.left(0),
			before - 1);
		run(calm, 1125);
		same("then from three quarters of that", calm.timer(), 844);
		run(calm, 844);
		same("but never from under fifteen seconds", calm.timer(), 750);
		run(calm, 750);
		same("again and again", calm.timer(), 750);
		calm.strike(blow(4, 10000));
		run(calm, 600);
		check("the dead drop it", calm.cleared() && calm.timer() == 750);
		same("no clock, no number", under({}).timer(), -1);
	}

	// --- The vault. -------------------------------------------------------
	{
		Terms terms;
		terms.kind = RoomKind::Vault;
		terms.timer = kVaultFrames;
		const Cast cast = cast_for(RoomKind::Vault, "vault", 0, 5);
		check("a vault is one thing in three layers",
			cast.foes.size() == 1 && cast.foes[0].key == "vault"
				&& cast.foes[0].phases.size() == 3
				&& cast.foes[0].harmless());
		const double first = cast.foes[0].turn(0);
		const double second = cast.foes[0].turn(1);
		check("each thicker than the one over it", 1. - first > 0.
			&& first - second > 1. - first && second > first - second);
		Dials hard;
		hard.hp = 2.;
		hard.boss_hp = 9.;
		same("and thickens the way a room does",
			hard.hp_of(cast.foes[0]), 2);
		FoeSpec spec = cast.foes[0];
		spec.hp = 500;
		Encounter fight = under(terms, spec, {"frostbrand"});
		bool quiet = true;
		for (int i = 0; i < 1000; ++i) {
			fight.tick();
			quiet = quiet && fight.intent(0) == -1 && fight.left(0) == 0
				&& fight.span(0) == 0 && fight.gauge(0) == -1
				&& fight.take_rows() == 0 && !fight.imposing();
		}
		check("it does nothing at all", quiet
			&& fight.take_happenings().empty());
		same("no layer off", fight.layers(), 0);
		fight.strike(blow(4, 1));
		fight.strike(blow(4, 1));
		check("a layer off, and no reeling", fight.layers() == 1
			&& fight.foes()[0].stagger == 0);
		fight.strike(blow(4, 1));
		check("frost has nothing to slow", fight.layers() == 1
			&& count(fight.take_happenings(), "frostbrand") == 0);
		run(fight, 499);
		check("it stays for half a minute", !fight.spent()
			&& fight.timer() == 1);
		run(fight, 1);
		check("then it is over, and not won", fight.spent()
			&& !fight.cleared() && fight.timer() == 0
			&& fight.layers() == 1);
		const int was = fight.damage();
		fight.strike(blow(4, 4));
		run(fight, 10);
		check("and nothing more comes off it", fight.damage() == was);
		// Three T-spin doubles were once the whole of it, at any fire. Not at
		// the hottest one can set out on, whatever is in the hand.
		for (const int blaze : {7, 8}) {
			bool stood = true;
			for (const char* weapon : {"hammer", "awl", "chain", "torch"}) {
				Terms armed = terms;
				armed.weapon = weapon_of(weapon);
				Encounter box({cast.foes[0]}, dials_for(blaze), {}, 7, armed);
				for (int at = 0; at < 3; ++at) {
					Blow twist = blow(2, at > 0 ? 5 : 4);
					twist.b2b = twist.combo = at;
					twist.spin = true;
					box.strike(twist);
				}
				stood = stood && box.layers() > 0 && box.layers() < 3;
			}
			check("three T-spin doubles do not empty a hot one", stood);
		}
		Encounter open = under(terms, spec);
		open.strike(blow(4, 40));
		check("all three at once is all three", open.layers() == 3
			&& open.cleared() && !open.spent());
		same("nothing else has layers", under({}).layers(), 0);
	}

	// --- The place. -------------------------------------------------------
	{
		const auto at = [] (int place, const FoeSpec& spec) {
			Terms terms;
			terms.place = place;
			return under(terms, spec);
		};
		const FoeSpec quiet = foe(100000, kIdle);
		for (const int place : {1, 2, 3}) {
			Encounter fight = at(place, quiet);
			run(fight, 1249);
			check("the place takes its time", fight.device() == 1
				&& fight.take_happenings().empty());
			run(fight, 1);
			const auto said = fight.take_happenings();
			check("then strikes, and says so first", !said.empty()
				&& said[0].kind == Happening::Kind::Device
				&& said[0].foe == 0 && fight.device() == 1250);
			same("a crack from the yard", fight.foes()[0].crack,
				place == 1 ? 1 : 0);
			same("a burn from the forge", burn(fight), place == 2 ? 3 : 0);
			same("a stoke from the heart", fight.take_stoke(),
				place == 3 ? 10 : 0);
			same("and only once", fight.take_stoke(), 0);
		}
		same("no place, no device", under({}).device(), -1);
		Encounter five = at(1, quiet);
		run(five, 1250 * 5);
		check("the fifth bolt sets the cracks off", five.damage() == 80
			&& five.foes()[0].crack == 0);

		Terms terms;
		terms.place = 1;
		Encounter gap({foe(100, kIdle)}, {}, {}, 7, terms,
			{foe(1000, kIdle)});
		run(gap, 1240);
		gap.strike(blow(4, 3));
		run(gap, 44);
		check("with nobody to strike it waits", gap.device() == 0
			&& told(gap.take_happenings(), Happening::Kind::Device) == 0);
		run(gap, 1);
		check("for the next to stand", gap.device() == 1250
			&& gap.foes()[0].crack == 1);

		Encounter pack({foe(100, kIdle), foe(1000, kIdle)}, {}, {}, 7,
			terms);
		pack.aim(1);
		run(pack, 1250);
		check("it strikes whoever is aimed at", pack.foes()[0].crack == 0
			&& pack.foes()[1].crack == 1);
		Terms vault = terms;
		vault.kind = RoomKind::Vault;
		vault.timer = kVaultFrames;
		Encounter safe = under(vault, cast_for(RoomKind::Vault, "", 0, 1)
			.foes[0]);
		run(safe, 1250);
		same("a vault as well", safe.foes()[0].crack, 1);
	}

	// --- One seed, one fight, in any room. --------------------------------
	{
		const auto play = [] (unsigned seed, RoomKind kind, Rule rule) {
			Terms terms = ruled(rule);
			terms.kind = kind;
			terms.place = 1 + static_cast<int>(seed % 3u);
			terms.timer = kind == RoomKind::Bomb ? 1200
				: kind == RoomKind::Vault ? kVaultFrames : 0;
			terms.boom = 6;
			const Cast cast = cast_for(kind, "c2s4", 1, seed);
			Encounter fight(cast.foes, {}, cards_of({"downstacker",
				"overkill", "hobnails", "breaker"}), seed, terms,
				cast.queue);
			std::string log;
			for (int i = 0; i < 6000; ++i) {
				if (i % 190 == 0) {
					fight.strike(blow(1 + i / 190 % 4, i / 190 % 3));
				}
				fight.tick();
				log += std::to_string(fight.take_rows());
				for (const Happening& what : fight.take_happenings()) {
					log += "/" + std::to_string(static_cast<int>(what.kind))
						+ ":" + std::to_string(what.amount);
				}
			}
			return log + "=" + std::to_string(fight.damage());
		};
		bool one = true;
		for (int kind = 0; kind < kRoomKinds; ++kind) {
			for (int rule = 0; rule < kRules; ++rule) {
				const auto k = static_cast<RoomKind>(kind);
				const auto r = static_cast<Rule>(rule);
				one = one && play(5, k, r) == play(5, k, r);
			}
		}
		check("every kind of room under every rule plays the same twice",
			one);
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
								&& act.intent != Intent::Counter
								&& act.intent != Intent::Rage
								&& act.power <= 0)
							|| ((act.intent == Intent::Counter
								|| act.intent == Intent::Rage)
								&& act.hold < 100)) {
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
				std::set<Intent> before;
				for (size_t at = 0; at < spec.phases.size(); ++at) {
					const auto& round = spec.phases[at];
					if (at > 0 && !round.empty()
						&& before.count(round[0].intent) != 0) {
						wrong += id + " turns into what it was; ";
					}
					for (size_t turn = 0; turn < round.size(); ++turn) {
						const Intent does = round[turn].intent;
						before.insert(does);
						if (does == Intent::Counter) {
							const Act& next
								= round[(turn + 1) % round.size()];
							// A second on the table: two at the coolest blaze.
							if (next.rest > 50
								|| (next.intent != Intent::Strike
									&& next.intent != Intent::Barrage
									&& next.intent != Intent::Smash)) {
								wrong += id + " stands for nothing; ";
							}
						}
						if ((does == Intent::Counter
								|| does == Intent::Rage)
							&& phases == 1 && id.rfind("c1", 0) == 0) {
							wrong += id + " is too clever too soon; ";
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

	// --- The four weapons. ------------------------------------------------
	{
		bool named = weapon_of("") == Weapon::None
			&& weapon_of("sword") == Weapon::None;
		for (int at = 1; at < kWeapons; ++at) {
			const Weapon weapon = static_cast<Weapon>(at);
			named = named && weapon_of(weapon_id(weapon)) == weapon;
		}
		check("four weapons go by their names", named);

		// 10 a line and 20 an attack: a double with two attack is 60.
		same("a hammer hits for what it is worth",
			worth_with(Weapon::Hammer, blow(2, 2)), 60);
		same("an awl's spin is worth more",
			worth_with(Weapon::Awl, spun(2, 2)), 96);
		same("and nothing else is worth as much",
			worth_with(Weapon::Awl, blow(2, 2)), 51);
		same("a torch hits for less",
			worth_with(Weapon::Torch, blow(2, 2)), 42);
		Blow linked = blow(2, 2);
		same("a chain with no combo is slack",
			worth_with(Weapon::Chain, linked), 48);
		linked.combo = 1;
		same("a link is twelve", worth_with(Weapon::Chain, linked), 72);
		linked.combo = 10;
		same("ten of them are a hundred and twenty",
			worth_with(Weapon::Chain, linked), 180);
		linked.combo = 11;
		same("and so are eleven", worth_with(Weapon::Chain, linked), 180);
		linked.combo = 2;
		same("a link goes on where a card's does: before the pride",
			worth_with(Weapon::Chain, linked, {}, true), 42);
		same("a card's share is under the weapon",
			worth_with(Weapon::Awl, spun(2, 2), {"first_blood"}), 288);
		same("and the weapon is beside the rule",
			worth_with(Weapon::Awl, spun(2, 2), {}, false, Rule::Spin), 240);
		same("a rule that makes it nothing makes it nothing",
			worth_with(Weapon::Chain, blow(1, 0), {}, false, Rule::Quad), 0);

		// The gauge: a bar of sixty, and a clear worth forty.
		const auto gauge = [] (Weapon weapon,
				const std::vector<std::string>& cards) {
			Encounter fight = under(armed(weapon),
				foe(100000, {Intent::Smash, 0, 200, 4, 0, 1000}), cards);
			fight.tick();
			fight.strike(blow(2, 1));
			return fight.gauge(0);
		};
		same("a clear is its damage on the gauge",
			gauge(Weapon::Chain, {}), 32);
		same("and half as much again under a hammer",
			gauge(Weapon::Hammer, {}), 60);
		same("which goes with the breaker, not on it",
			gauge(Weapon::Hammer, {"breaker"}), 80);
		Encounter burnt = under(armed(Weapon::Hammer),
			foe(100000, {Intent::Smash, 0, 200, 4, 0, 1000}),
			{"white_heat"});
		burnt.tick();
		Blow hot = blow(1, 0);
		hot.overdrive = 1.5;
		burnt.strike(hot);
		const int before = burnt.gauge(0);
		run(burnt, 50);
		same("a burn has no hammer behind it", burnt.gauge(0) - before, 8);

		// A shield.
		const auto shielded = [] (Weapon weapon, const Blow& struck) {
			Encounter fight = under(armed(weapon),
				{"test", 100000, {{{Intent::Guard, 0, 1, 50, 0, 0},
					kIdle}}});
			run(fight, 3);
			fight.strike(struck);
			return std::pair{fight.foes()[0].guard, fight.damage()};
		};
		check("an awl's spin goes through a shield and leaves it standing",
			shielded(Weapon::Awl, spun(2, 2)) == std::pair{50, 96});
		check("its other clears do not",
			shielded(Weapon::Awl, blow(2, 2)) == std::pair{0, 1});
		check("and nor does anybody else's spin",
			shielded(Weapon::Hammer, spun(2, 2)) == std::pair{0, 10});

		// The torch.
		Encounter lit = under(armed(Weapon::Torch));
		lit.strike(blow(3, 0));
		same("a torch burns a stack a line", burn(lit), 3);
		same("and says no card did it", told(lit.take_happenings(),
			Happening::Kind::Proc), 0);
		for (int more = 0; more < 6; ++more) {
			lit.strike(blow(4, 0));
		}
		same("and no further than a burn goes", burn(lit), kBurnCap);
		Encounter thick = under(armed(Weapon::Torch), foe(100000, kIdle),
			{"thick_wick"});
		thick.strike(blow(4, 0));
		const int struck = thick.damage();
		run(thick, 50);
		same("the burn cards feed on it", thick.damage() - struck, 12);

		// Between two of a rush: the damage waits, the burn does not.
		Terms rush = armed(Weapon::Torch);
		rush.kind = RoomKind::Rush;
		Encounter line({foe(10, kIdle)}, {}, {}, 7, rush,
			{foe(1000, kIdle)});
		line.strike(blow(2, 0));        // 14 of 10: four over.
		line.strike(blow(2, 2));        // 42 more, at nobody yet.
		run(line, kNextFrames);
		same("a torch at nobody burns nobody", burn(line), 0);
		same("what it did carries on, and only once made less",
			1000 - line.foes()[0].hp, 46);
	}

	std::printf("%s\n", failures == 0 ? "all encounter checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

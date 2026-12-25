// The burst step, pinned against the one-per-frame drain it replaces: a
// frame carrying several events walks the piece through exactly the states
// the spread-out frames would have, so the placement is the same and only
// the wait is gone. And the session actually drains - a queue of presses
// is empty after one step, not six.
#include <cstdio>
#include <string>
#include <vector>

#include "forcetris/board.hpp"
#include "forcetris/replay.hpp"
#include "forcetris/sim.hpp"
#include "../gui/session.hpp"

using namespace forcetris;

namespace {

int failures = 0;

void check (const char* name, bool ok, const std::string& detail = "") {
	std::printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name,
		!ok && !detail.empty() ? " -- " : "", !ok ? detail.c_str() : "");
	if (!ok) {
		++failures;
	}
}

SimConfig base_config () {
	SimConfig config;
	config.forced_delay = 0.;
	config.finesse_rule = 0;
	config.sdf = 40;
	config.das_ms = 330;
	return config;
}

void wait_spawn (Sim& sim) {
	for (int i = 0; i < 100 && !sim.entry(); ++i) {
		sim.step(std::nullopt);
	}
}

// The same events played both ways: spread one per frame, and all in one
// burst frame. Returns the final boards for comparison, after settling
// whatever clear the drop started.
std::pair<std::vector<std::string>, std::vector<std::string>> both_ways (
		const std::vector<Event>& events) {
	std::vector<std::vector<std::string>> boards;
	for (int way = 0; way < 2; ++way) {
		Sim sim(base_config(), std::vector<int>{T, I, O, S, Z, J, L, T});
		wait_spawn(sim);
		if (way == 0) {
			for (const Event& event : events) {
				sim.step(event);
			}
		} else {
			sim.step(events);
		}
		for (int i = 0; i < 40; ++i) {
			sim.step(std::nullopt);
		}
		boards.push_back(sim.board().rows());
	}
	return {boards[0], boards[1]};
}

std::string join (const std::vector<std::string>& rows) {
	std::string out;
	for (const std::string& row : rows) {
		out += row + "\n";
	}
	return out;
}

// Frames from a lock to the next piece standing at the wall, with `way` held
// down since `held` frames before a hard drop - or all the way through a
// piece that settles by itself. O pieces, so left and right are alike.
int frames_to_wall (int das, int arr, int dcd, bool keep, bool gravity,
		Key way, int held) {
	SimConfig config = base_config();
	config.das_ms = das;
	config.arr_ms = arr;
	config.dcd_ms = dcd;
	config.keep_charge = keep;
	config.clear_delay = false;
	Sim sim(config, std::vector<int>(40, static_cast<int>(O)));
	wait_spawn(sim);
	Sim scout = sim;
	scout.step(Event{way, true});
	for (int i = 0; i < 40; ++i) {
		scout.step(std::nullopt);
	}
	const int wall = scout.piece().x;
	if (gravity) {
		// Put on the floor first, so what is timed is the lock.
		sim.step(Event{Key::Soft, true});
		sim.step(Event{Key::Soft, false});
	}
	sim.step(Event{way, true});
	for (int i = 1; i < held && !gravity; ++i) {
		sim.step(std::nullopt);
	}
	if (gravity) {
		for (int i = 0; i < 500 && sim.locked().empty(); ++i) {
			sim.step(std::nullopt);
		}
	} else {
		sim.step(Event{Key::Hard, true});
	}
	for (int i = 1; i < 60; ++i) {
		sim.step(std::nullopt);
		if (sim.entry() && sim.piece().x == wall) {
			return i;
		}
	}
	return -1;
}

// The hands of the web: a clock of their own, in milliseconds.
SimConfig live_config (int das, int arr, int sdf = 20) {
	SimConfig config = base_config();
	config.das_ms = das;
	config.arr_ms = arr;
	config.sdf = sdf;
	config.keep_charge = config.keep_keys = config.live_keys = true;
	config.clear_delay = false;
	config.lock_resets = 20;
	return config;
}

// The room's own clock over live hands: glide by the millisecond, and a frame
// every twentieth.
struct Room {
	Sim sim;
	int ms = 0;
	Room (const SimConfig& config, std::vector<int> pieces)
		: sim(config, std::move(pieces)) {
		wait_spawn(sim);
	}
	void run (int more) {
		for (; more > 0; --more) {
			sim.glide(1);
			if (++ms % 20 == 0) {
				sim.step(std::nullopt);
			}
		}
	}
	void press (Key key) {
		sim.touch(Event{key, true});
		sim.touch(Event{key, false});
	}
};

void live_hands () {
	// Every key between two frames, wherever in the frame it falls.
	{
		Room room(live_config(120, 20), std::vector<int>{T, I, O, S, Z, J, L, T});
		const long frame = room.sim.frame();
		const int from = room.sim.piece().x;
		room.sim.touch(Event{Key::Left, true});
		const bool moved = room.sim.piece().x == from - 1;
		room.sim.touch(Event{Key::Left, false});
		room.sim.touch(Event{Key::Cw, true});
		const bool turned = room.sim.piece().state == 1;
		room.sim.touch(Event{Key::Hold, true});
		const bool held = room.sim.stored() == T && room.sim.piece().form == I;
		room.sim.touch(Event{Key::Hard, true});
		check("a live key has done its work when it returns", moved && turned
			&& held && room.sim.locked().size() == 1
			&& room.sim.locked()[0].form == I);
		check("the lock is paid for and the next piece is in",
			room.sim.locked()[0].scored && room.sim.entry()
				&& room.sim.piece().form == O);
		check("and no clock has moved for it", room.sim.frame() == frame);
	}

	// Held from anywhere in a frame, and with any other keys pressed on the
	// way, a direction gets where it is going on the same millisecond.
	{
		bool same = true;
		std::string where;
		for (int offset = 0; offset < 20; ++offset) {
			for (const bool busy : {false, true}) {
				Room room(live_config(100, 25), std::vector<int>(9, O));
				room.run(offset);
				const int from = room.sim.piece().x;
				room.sim.touch(Event{Key::Left, true});
				for (int at = 1; at <= 160; ++at) {
					room.run(1);
					if (busy && at % 7 == 0) {
						room.press(Key::Cw);
					}
					// The step of the press, the charge, then one a while; O
					// has four columns to go and stops at the wall.
					const int steps = std::min(4,
						1 + (at < 100 ? 0 : 1 + (at - 100) / 25));
					const int gone = from - room.sim.piece().x;
					if (gone != steps) {
						same = false;
						where = std::to_string(offset) + " at "
							+ std::to_string(at) + ": " + std::to_string(gone)
							+ " for " + std::to_string(steps);
					}
				}
			}
		}
		check("a held direction keeps to the millisecond", same, where);
	}

	// Charged before the hold, there after it: the piece out of the box goes
	// with the hand at once.
	{
		Room room(live_config(100, 0), std::vector<int>{T, O, O, O, O, O});
		room.sim.touch(Event{Key::Right, true});
		room.run(130);
		const int wall = room.sim.piece().x;
		room.press(Key::Hold);
		check("a piece out of the hold goes where the hand is going",
			room.sim.piece().form == O && room.sim.piece().x >= wall);
	}

	// The box holds one like it: it is a fresh one all the same.
	{
		Room room(live_config(100, 20), std::vector<int>(9, T));
		room.press(Key::Hold);
		room.press(Key::Hard);
		const long before = room.sim.arrivals();
		room.press(Key::Left);
		room.press(Key::Hold);
		check("a piece can be held for another of its shape",
			room.sim.arrivals() == before + 1 && room.sim.hold_locked()
				&& room.sim.piece().x == kSpawnX);
		room.press(Key::Hold);
		check("once", room.sim.arrivals() == before + 1);
	}

	// A soft drop by its own clock: the first row there and then, the rest a
	// twentieth of the fall apart, and the fastest all the way down.
	{
		Room room(live_config(100, 20, 20), std::vector<int>(9, T));
		const int top = room.sim.piece().y;
		room.sim.touch(Event{Key::Soft, true});
		const int first = room.sim.piece().y;
		room.run(299);
		const int later = room.sim.piece().y;
		room.sim.touch(Event{Key::Soft, false});
		check("a soft drop starts with the key and keeps its pace",
			first == top + 1 && later == top + 10,
			std::to_string(first - top) + ", " + std::to_string(later - top));
		Room fast(live_config(100, 20, 40), std::vector<int>(9, T));
		fast.sim.touch(Event{Key::Soft, true});
		check("and at its fastest is on the floor with the key",
			fast.sim.piece().y == kHeight - 2
				|| fast.sim.board().dropped(fast.sim.piece()).y
					== fast.sim.piece().y);
		check("without locking it", fast.sim.locked().empty());
	}

	// Moved about on the floor a piece stays, but not for ever.
	{
		const auto stays = [] (int resets) {
			SimConfig config = live_config(100, 20, 40);
			config.lock_resets = resets;
			Room room(config, std::vector<int>(9, O));
			room.press(Key::Soft);
			int ms = 0;
			for (; room.sim.locked().empty() && ms < 60000; ms += 200) {
				room.press(ms / 200 % 2 ? Key::Left : Key::Right);
				room.run(200);
			}
			return ms;
		};
		const int none = stays(0);
		const int some = stays(20);
		check("a piece at rest locks in its time", none == 600,
			std::to_string(none));
		check("and gets it back twenty times over", some > 4000 && some < 6000,
			std::to_string(some));
	}

	// Two drops at once are two pieces, and the second is there to be seen.
	{
		Room room(live_config(100, 20), std::vector<int>(9, O));
		room.press(Key::Hard);
		room.press(Key::Hard);
		const size_t at_once = room.sim.locked().size();
		room.run(40);
		check("a piece nobody has seen is not dropped on the spot",
			at_once == 1 && room.sim.locked().size() == 2);
	}
}

} // namespace

int main () {
	live_hands();

	// A same-frame tap - down and up in one burst - moves exactly one cell,
	// like a tap spread over two frames does.
	{
		const std::vector<Event> tap
			= {{Key::Left, true}, {Key::Left, false}};
		Sim sim(base_config(), std::vector<int>{T, I, O, S, Z, J, L, T});
		wait_spawn(sim);
		const int before = sim.piece().x;
		sim.step(tap);
		check("a burst tap moves one cell", sim.piece().x == before - 1,
			std::to_string(sim.piece().x));
		const auto [spread, burst] = both_ways(tap);
		check("and lands where the spread tap lands", spread == burst);
	}

	// A whole placement in one frame: tap left, rotate, hard drop. The
	// board ends identical to the same presses one per frame.
	{
		const auto [spread, burst] = both_ways({
			{Key::Left, true}, {Key::Left, false},
			{Key::Cw, true}, {Key::Cw, false},
			{Key::Hard, true}, {Key::Hard, false}});
		check("tap-rotate-drop lands the same either way", spread == burst,
			join(burst));
		bool placed = false;
		for (const std::string& row : burst) {
			placed = placed || row.find_first_not_of('.') != std::string::npos;
		}
		check("and the piece really locked", placed);
	}

	// Opposite taps in one burst cancel the way they do across frames:
	// left commits before right reads the piece.
	{
		const auto [spread, burst] = both_ways({
			{Key::Left, true}, {Key::Left, false},
			{Key::Right, true}, {Key::Right, false},
			{Key::Hard, true}, {Key::Hard, false}});
		check("opposite taps land the same either way", spread == burst,
			join(burst));
	}

	// A wall run: more taps than the distance allows still stops at the
	// wall, both ways.
	{
		std::vector<Event> hammer;
		for (int i = 0; i < 8; ++i) {
			hammer.push_back({Key::Left, true});
			hammer.push_back({Key::Left, false});
		}
		hammer.push_back({Key::Hard, true});
		const auto [spread, burst] = both_ways(hammer);
		check("hammering into the wall lands the same either way",
			spread == burst, join(burst));
	}

	// A direction held through a lock. A full charge is not spent by the
	// piece it moved: the next one is against the wall on its second frame
	// at ARR 0, and never later than at any other setting.
	for (const bool gravity : {false, true}) {
		for (const Key way : {Key::Left, Key::Right}) {
			const std::string how = std::string(gravity ? "gravity"
				: "a hard drop") + (way == Key::Left ? ", left" : ", right");
			const auto wall = [gravity, way] (int arr, int dcd, bool keep) {
				return frames_to_wall(90, arr, dcd, keep, gravity, way, 30);
			};
			const int instant = wall(0, 0, true);
			check(("a kept charge walls the next piece at once: " + how).c_str(),
				instant == 2, std::to_string(instant));
			check(("and an ARR of zero is never the slow one: " + how).c_str(),
				instant <= wall(20, 0, true) && instant <= wall(40, 0, true)
					&& instant <= wall(0, 20, true));
			check(("which changes no other ARR, and not what DCD cuts: "
				+ how).c_str(), wall(20, 0, true) == wall(20, 0, false)
					&& wall(40, 0, true) == wall(40, 0, false)
					&& wall(11, 0, true) == wall(11, 0, false)
					&& wall(0, 20, true) == wall(0, 20, false));
			check(("10ms is no frames either: " + how).c_str(),
				wall(10, 0, true) == instant);
			check(("and off, it is charged again as the Python game does: "
				+ how).c_str(), wall(0, 0, false) > instant);
		}
	}
	{
		const int off = frames_to_wall(90, 0, 0, false, false, Key::Left, 30);
		check("four frames, where the game is graded", off == 4,
			std::to_string(off));
		bool same = true;
		for (int held = 1; held <= 4; ++held) {
			same = same
				&& frames_to_wall(90, 0, 0, true, false, Key::Left, held)
					== frames_to_wall(90, 0, 0, false, false, Key::Left,
						held);
		}
		check("a charge still filling is nobody's to keep", same);
	}

	// The session drains its whole queue in one frame: six queued events,
	// one step, and the piece shows all of them.
	{
		gui::Session session(base_config(), 7, replay::Meta{});
		for (int i = 0; i < 100 && !session.sim().entry(); ++i) {
			session.step();
		}
		session.key(Key::Left, true);
		session.key(Key::Left, false);
		session.key(Key::Cw, true);
		session.key(Key::Cw, false);
		session.key(Key::Hard, true);
		session.key(Key::Hard, false);
		const size_t locks = session.sim().locked().size();
		session.step();
		check("a queued burst lands in a single session step",
			session.sim().locked().size() == locks + 1,
			std::to_string(session.sim().locked().size()));
	}

	// --- The chaos cards that curse the hands. ------------------------------
	// Crossed Wires trades the two directions and the two rotations, and
	// nothing else - a hard drop under the curse is still a hard drop.
	{
		check("crossed wires trade the pairs",
			gui::crossed(Key::Left) == Key::Right
				&& gui::crossed(Key::Right) == Key::Left
				&& gui::crossed(Key::Ccw) == Key::Cw
				&& gui::crossed(Key::Cw) == Key::Ccw);
		check("and leave the rest of the hand alone",
			gui::crossed(Key::Hard) == Key::Hard
				&& gui::crossed(Key::Soft) == Key::Soft
				&& gui::crossed(Key::Hold) == Key::Hold
				&& gui::crossed(Key::Flip) == Key::Flip);
		// The swap has to be its own inverse, or the release of a held key
		// would arrive as a different key and stick it down forever.
		bool paired = true;
		for (const Key key : {Key::Left, Key::Right, Key::Soft, Key::Hard,
				Key::Hold, Key::Ccw, Key::Cw, Key::Flip}) {
			paired = paired && gui::crossed(gui::crossed(key)) == key;
		}
		check("crossing twice is not crossing at all", paired);
	}
	// The Loose Ratchet counts turns and overshoots every third one. Only
	// turns: walking the piece across the board must never trip it, or the
	// count would depend on how much the player shuffled.
	{
		int turns = 0;
		std::string pattern;
		for (int i = 0; i < 9; ++i) {
			pattern += gui::overshoots(turns, Key::Cw) ? "!" : ".";
		}
		check("every third turn goes one too far", pattern == "..!..!..!",
			pattern);
		int quiet = 0;
		bool tripped = false;
		for (const Key key : {Key::Left, Key::Right, Key::Soft, Key::Hard,
				Key::Hold, Key::Flip}) {
			for (int i = 0; i < 9; ++i) {
				tripped = tripped || gui::overshoots(quiet, key);
			}
		}
		check("and nothing but a turn is counted at all",
			!tripped && quiet == 0);
		// The two rotations share one ratchet: it is the hand that is
		// loose, not one key.
		int mixed = 0;
		const bool third = gui::overshoots(mixed, Key::Cw)
			|| gui::overshoots(mixed, Key::Ccw)
			|| gui::overshoots(mixed, Key::Cw);
		check("both rotations wind the same ratchet", third && mixed == 3);
	}

	// Sticky Tongs eat every fourth hold and nothing else. The pattern is
	// the promise on the card face, and only the hold key is counted at
	// all - a curse that swallowed a movement key would be a different
	// card, and a much crueller one.
	{
		int holds = 0;
		std::string pattern;
		for (int i = 0; i < 12; ++i) {
			pattern += gui::sticks(holds, Key::Hold) ? "!" : ".";
		}
		check("the tongs stick on every fourth hold",
			pattern == "...!...!...!", pattern);
		int quiet = 0;
		bool tripped = false;
		for (const Key key : {Key::Left, Key::Right, Key::Soft, Key::Hard,
				Key::Cw, Key::Ccw, Key::Flip}) {
			for (int i = 0; i < 8; ++i) {
				tripped = tripped || gui::sticks(quiet, key);
			}
		}
		check("and nothing but a hold is counted at all",
			!tripped && quiet == 0);
	}

	// --- Keys pressed with no piece to press them on. ----------------------
	{
		const auto quick = [] (bool keep, int are = 0) {
			SimConfig config = base_config();
			config.keep_keys = keep;
			config.keep_charge = true;
			config.clear_delay = false;
			config.are_ms = are;
			return config;
		};
		const std::vector<int> bag{T, T, T, T, T, T, T, T};
		// The turn and the step typed right behind a drop, in the frame of the
		// drop and in the one after it: all four of them count.
		for (const bool same : {true, false}) {
			for (const bool keep : {false, true}) {
				Sim sim(quick(keep), bag);
				wait_spawn(sim);
				const Piece fresh = sim.piece();
				std::vector<Event> drop{{Key::Hard, true}, {Key::Hard, false}};
				const std::vector<Event> after{{Key::Cw, true},
					{Key::Left, true}, {Key::Left, false}, {Key::Cw, false}};
				if (same) {
					drop.insert(drop.end(), after.begin(), after.end());
					sim.step(drop);
				} else {
					sim.step(drop);
					sim.step(after);
				}
				sim.step(std::nullopt);
				const bool took = sim.entry() && sim.locked().size() == 1
					&& sim.piece().state != fresh.state
					&& sim.piece().x < fresh.x;
				check(keep ? "a turn and a step right behind a drop are kept"
					: "and the graded game goes on losing the ones it lost",
					keep ? took : !took);
			}
		}
		{
			Sim sim(quick(true), bag);
			wait_spawn(sim);
			sim.step(Event{Key::Hard, true});
			check("the next piece is there on the frame of the lock",
				sim.entry() && sim.locked().size() == 1);
			Sim graded(quick(false), bag);
			wait_spawn(graded);
			graded.step(Event{Key::Hard, true});
			check("which the graded game never has", !graded.entry());
		}
		{
			// Three drops in one frame are three pieces, one to a frame: none
			// is lost and none is put down before anybody could see it.
			Sim sim(quick(true), bag);
			wait_spawn(sim);
			const std::vector<Event> three{{Key::Hard, true},
				{Key::Hard, false}, {Key::Hard, true}, {Key::Hard, false},
				{Key::Hard, true}, {Key::Hard, false}};
			std::vector<size_t> downs;
			sim.step(three);
			downs.push_back(sim.locked().size());
			for (int i = 0; i < 4; ++i) {
				sim.step(std::nullopt);
				downs.push_back(sim.locked().size());
			}
			check("a burst of drops is one piece a frame",
				downs == std::vector<size_t>{1, 2, 3, 3, 3});
		}
		{
			// Hold right behind a drop, and the turn after it on what came out.
			Sim sim(quick(true), std::vector<int>{T, L, J, S, Z, O, I, T});
			wait_spawn(sim);
			sim.step(std::vector<Event>{{Key::Hard, true}, {Key::Hard, false},
				{Key::Hold, true}, {Key::Hold, false}, {Key::Cw, true},
				{Key::Cw, false}});
			sim.step(std::nullopt);
			check("a hold behind a drop holds the next one",
				sim.entry() && sim.stored() >= 0 && sim.locked().size() == 1);
		}
		{
			// Pressed while there was nothing and let go of again: one cell,
			// and no charge left running.
			Sim sim(quick(true, 200), bag);
			wait_spawn(sim);
			sim.step(Event{Key::Hard, true});
			sim.step(Event{Key::Hard, false});
			sim.step(Event{Key::Left, true});
			sim.step(Event{Key::Left, false});
			wait_spawn(sim);
			const int x = sim.piece().x;
			for (int i = 0; i < 25; ++i) {
				sim.step(std::nullopt);
			}
			Sim plain(quick(true, 200), bag);
			wait_spawn(plain);
			check("a tap in the wait is one step of the piece that follows",
				x == plain.piece().x - 1 && sim.piece().x == x,
				std::to_string(x));
		}
		{
			// Held from before the piece: it runs off the charge it has built,
			// and no later than one that was pressed on the piece itself.
			Sim sim(quick(true), bag);
			wait_spawn(sim);
			sim.step(std::vector<Event>{{Key::Hard, true}, {Key::Hard, false},
				{Key::Left, true}});
			int frames = 0;
			const int start = sim.piece().x;
			while (sim.piece().x > start - 2 && frames < 60) {
				sim.step(std::nullopt);
				++frames;
			}
			Sim late(quick(true), bag);
			wait_spawn(late);
			late.step(Event{Key::Hard, true});
			late.step(Event{Key::Left, true});
			int after = 0;
			while (late.piece().x > start - 2 && after < 60) {
				late.step(std::nullopt);
				++after;
			}
			check("and a held one goes on from the charge it has",
				frames < 60 && frames <= after,
				std::to_string(frames) + " " + std::to_string(after));
		}
		for (const int are : {0, 200}) {
			// Drops hammered out before a piece is there put none down, at the
			// start of a game or in the wait between two.
			Sim sim(quick(true, are), bag);
			for (int i = 0; i < 4; ++i) {
				sim.step(Event{Key::Hard, true});
				sim.step(Event{Key::Hard, false});
			}
			wait_spawn(sim);
			for (int i = 0; i < 6; ++i) {
				sim.step(std::nullopt);
			}
			check("drops before the first piece are not saved up",
				sim.entry() && sim.locked().empty());
			sim.step(Event{Key::Hard, true});
			if (are > 0) {
				sim.step(Event{Key::Hard, true});
				wait_spawn(sim);
				sim.step(std::nullopt);
				check("nor are those in the wait after one",
					sim.entry() && sim.locked().size() == 1);
			}
		}
		for (const int are : {0, 100}) {
			// With a direction held to the wall, a drop on the frame after the
			// piece came in finds it at the wall already.
			SimConfig config = quick(true, are);
			config.arr_ms = 0;
			Sim sim(config, std::vector<int>(30, static_cast<int>(O)));
			sim.step(Event{Key::Left, true});
			wait_spawn(sim);
			const int wall = sim.piece().x;
			sim.step(Event{Key::Hard, true});
			wait_spawn(sim);
			const int again = sim.piece().x;
			for (int i = 0; i < 20; ++i) {
				sim.step(std::nullopt);
			}
			check("a held direction takes the piece along as it comes in",
				again == sim.piece().x && wall == again,
				std::to_string(wall) + " " + std::to_string(again) + " "
					+ std::to_string(sim.piece().x));
		}
		{
			// The line that wins it: a drop one frame later puts down nothing.
			for (const bool keep : {false, true}) {
				SimConfig config = quick(keep);
				config.gametype = 3;
				config.cheese_total = 1;
				Sim sim(config, std::vector<int>(30, static_cast<int>(I)));
				sim.feed_garbage(1);
				wait_spawn(sim);
				sim.step(std::vector<Event>{{Key::Cw, true}, {Key::Cw, false},
					{Key::Left, true}});
				for (int i = 0; i < 40; ++i) {
					sim.step(std::nullopt);
				}
				sim.step(Event{Key::Hard, true});
				sim.step(Event{Key::Hard, true});
				for (int i = 0; i < 4; ++i) {
					sim.step(std::nullopt);
				}
				check("a drop behind the winning one puts nothing down",
					sim.won() && sim.locked().size() == 1,
					std::to_string(sim.locked().size()));
			}
		}
		{
			// A piece that cannot come in ends it on the frame it tries to,
			// with the books closed and nothing typed left to do anything.
			Sim sim(quick(true), std::vector<int>(60, static_cast<int>(O)));
			wait_spawn(sim);
			bool live = true;
			for (int i = 0; i < 60 && live; ++i) {
				live = sim.step(std::vector<Event>{{Key::Hard, true},
					{Key::Hard, false}, {Key::Cw, true}, {Key::Cw, false}});
			}
			const bool shut = !live && sim.shut_out();
			const size_t downs = sim.locked().size();
			for (int i = 0; i < 10; ++i) {
				sim.step(std::nullopt);
			}
			check("a block out in the frame of a lock is still the end",
				shut && sim.locked().size() == downs);
			gui::Session session(quick(true), 7, replay::Meta{});
			for (int i = 0; i < 400 && !session.over(); ++i) {
				session.key(Key::Hard, true);
				session.key(Key::Hard, false);
				session.step();
			}
			const auto kept = session.finish(true);
			check("and the last piece down is in the replay",
				session.sim().shut_out() && kept && kept->placements.size()
					== session.sim().locked().size(),
				std::to_string(kept ? kept->placements.size() : 0) + " of "
					+ std::to_string(session.sim().locked().size()));
		}
	}

	if (failures > 0) {
		std::printf("\n%d check(s) failed.\n", failures);
		return 1;
	}
	std::printf("\nAll checks passed.\n");
	return 0;
}

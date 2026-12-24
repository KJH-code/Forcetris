// Arcade's rising floor, timed to the frame: the graded game's clock when
// nobody touches the knobs, and the earlier, quickening one when they do.
// The traces grade the first against the Python engine; it is spelled out
// here as well so a change to the second that leaks into it says so by name.
#include <cstdio>
#include <optional>
#include <string>
#include <vector>

#include "forcetris/board.hpp"
#include "forcetris/sim.hpp"

using namespace forcetris;

namespace {

int failures = 0;

void check (const char* name, const std::vector<int>& got,
		const std::vector<int>& want) {
	const bool ok = got == want;
	std::printf("%s %s", ok ? "PASS" : "FAIL", name);
	if (!ok) {
		std::printf(" -- got");
		for (const int frame : got) {
			std::printf(" %d", frame);
		}
	}
	std::printf("\n");
	failures += ok ? 0 : 1;
}

SimConfig arcade (int lines) {
	SimConfig config;
	config.forced_delay = 0.;
	config.finesse_rule = 0;
	config.gametype = 2;
	config.start_lines = lines;
	return config;
}

SimConfig rising (int lines) {
	SimConfig config = arcade(lines);
	config.rise_from = 1;
	config.rise_first = 200;
	config.rise_period = 180;
	config.rise_step = 10;
	return config;
}

// The frames the first rows came up on, nobody at the keys.
std::vector<int> rows (const SimConfig& config, size_t count) {
	Sim sim(config, std::vector<int>(60, 1));
	for (int i = 0; i < 20; ++i) {
		sim.feed_garbage(i % 10);
	}
	std::vector<int> out;
	int standing = 0;
	for (int frame = 1; frame <= 1000 && out.size() < count; ++frame) {
		sim.step(std::nullopt);
		if (sim.board().garbage_rows() > standing) {
			standing = sim.board().garbage_rows();
			out.push_back(frame);
		}
	}
	return out;
}

} // namespace

int main () {
	// The defaults: the old wait, and the old table.
	check("the plain game's floor stays down at level one",
		rows(arcade(0), 1), {});
	check("and one line short of level sixty-four",
		rows(arcade(629), 1), {});
	check("at sixty-four it rises on its old clock",
		rows(arcade(640), 3), {301, 602, 903});
	check("quicker at a hundred and twenty-eight",
		rows(arcade(1930), 3), {301, 542, 783});

	// The knobs.
	check("asked to, it rises at level one, on the frame it was told",
		rows(rising(0), 3), {200, 380, 560});
	check("ten lines on, a step sooner",
		rows(rising(10), 3), {200, 370, 540});
	check("seventy lines on, a step off the floor of the clock",
		rows(rising(70), 3), {200, 310, 420});
	check("at eighty it is there", rows(rising(80), 3), {200, 300, 400});
	check("and no level takes it lower",
		rows(rising(5000), 4), {200, 300, 400, 500});

	SimConfig late = rising(20);
	late.rise_from = 4;
	check("below the level asked for, nothing", rows(late, 1), {});
	late.start_lines = 30;
	check("on it, the whole period and no step yet",
		rows(late, 3), {200, 380, 560});
	SimConfig hasty = rising(0);
	hasty.rise_period = 1;
	check("a period under the floor is the floor",
		rows(hasty, 3), {200, 300, 400});
	SimConfig instant = rising(0);
	instant.rise_first = 1;
	check("a first row can come on the first frame",
		rows(instant, 2), {1, 181});

	std::printf("%s\n", failures == 0 ? "all rise checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

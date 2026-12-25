// The foe table, measured: bots of every rank against every fight, and how
// it went. Nothing in foes.cpp is set by eye - this is what it is set by.
//
//   foe_balance [games] [chapter 1-3] [blaze 0-12]        the table
//   foe_balance --check                                   ctest's short one
//   foe_balance --climb [chapter 1-3] [fire 0-2] [climbs] [ranks] [first]
//                                                         whole chapters,
//                         by somebody who has beaten a boss, or has not
//   foe_balance --rising [games]                          the quick modes
//   foe_balance --bunker [games]                          with a rising floor
//   ... weapon=<id>                                       anywhere among them:
//                         what the first and the third are fought with
//
// In the table, each room is fought with the build a climb would have brought to it: one
// hand of spoils per row below, the card picked the way a bot of that rank
// picks. Rooms at the gate are fought bare, bosses with a climb's worth.
//
// The climb is the real thing: a save on disk, a road picked at random, the
// cards the draft deals and the blaze moving under it. Every fire is climbed
// by the gentle one's rule - a lost room is fought again, six times at most -
// so that what is measured is the blaze and not the lives.
//
// A bot never plays for the break - it does not know the gauge is there -
// so its break rate is a floor under a person's, not a guess at it.
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <random>
#include <string>
#include <utility>
#include <vector>

#include "../bridge/game.hpp"
#include "forcetris/temper.hpp"

using namespace forcetris;

namespace {

// Long enough that whoever is going to win has.
constexpr int kGiveUp = 50 * 60 * 6;
// The rising floor has no win to wait for, only a point to stop watching.
constexpr int kRisingGiveUp = 50 * 60 * 15;

bridge::Weapon wielded = bridge::Weapon::Hammer;

struct Row {
	int games = 0;
	int wins = 0;
	int broke = 0;
	int stuck = 0;
	std::vector<double> kills;      // Seconds, of the games won.

	double rate () const { return games > 0 ? 100. * wins / games : 0.; }
	double breaks () const { return games > 0 ? 100. * broke / games : 0.; }
	double median () {
		if (kills.empty()) {
			return 0.;
		}
		std::sort(kills.begin(), kills.end());
		return kills[kills.size() / 2];
	}
};

// Somewhere for a game to keep its history. Even a rehearsal writes one and
// reads it back at every door, so a folder kept from one run to the next is
// slower every time.
struct Folder {
	const std::filesystem::path at = std::filesystem::temp_directory_path()
		/ ("forcetris-foes-" + std::to_string(std::random_device{}()));
	Folder () { empty(); }
	~Folder () { clear(); }
	Folder (const Folder&) = delete;
	Folder& operator= (const Folder&) = delete;
	void clear () const {
		std::error_code ignored;
		std::filesystem::remove_all(at, ignored);
	}
	void empty () const {
		clear();
		std::filesystem::create_directories(at / "data");
	}
};

// Which row of the map a stage stands on, near enough.
int depth_of (int chapter, int index) {
	const campaign::Stage& stage
		= campaign::stages()[static_cast<size_t>(index)];
	if (stage.role == campaign::kBoss) {
		return campaign::kMapDepth - 1;
	}
	if (stage.role == campaign::kMiniboss) {
		return campaign::kMapDepth - 2;
	}
	const std::vector<int> rooms = campaign::chapter_rooms(chapter);
	const int at = static_cast<int>(
		std::find(rooms.begin(), rooms.end(), index) - rooms.begin());
	return at * (campaign::kMapDepth - 2)
		/ std::max(1, static_cast<int>(rooms.size()) - 1);
}

std::vector<std::string> build_for (int rank, int depth, unsigned seed) {
	std::vector<std::string> build;
	std::mt19937 rng(seed);
	for (int hand = 1; hand <= depth; ++hand) {
		const auto offers = temper::offer(seed, hand, build, 0, true);
		const int pick = temper::bot_pick(offers, rank, rng);
		if (pick >= 0) {
			build.push_back(offers[static_cast<size_t>(pick)]);
		}
	}
	return build;
}

Row measure (int stage, int chapter, int rank, int blaze, int games) {
	const Folder folder;
	bridge::Game game(folder.at.string(), 1);
	game.call("{\"cmd\":\"autopilot\",\"rank\":" + std::to_string(rank)
		+ "}");
	Row row;
	for (int at = 0; at < games; ++at) {
		const unsigned seed = 7001u * static_cast<unsigned>(at + 1)
			+ 131u * static_cast<unsigned>(stage);
		game.rehearse(stage, campaign::kMild,
			build_for(rank, depth_of(chapter, stage), seed), seed, blaze,
			bridge::RoomKind::Battle, bridge::Rule::None, wielded);
		int spent = 0;
		while (spent < kGiveUp) {
			const int ran = game.tick(500);
			spent += ran;
			game.events();
			if (ran < 500) {
				break;
			}
		}
		const bridge::Encounter* fight = game.encounter();
		++row.games;
		row.broke += fight->breaks() > 0 ? 1 : 0;
		if (fight->cleared()) {
			++row.wins;
			row.kills.push_back(game.session()->seconds());
		} else if (spent >= kGiveUp) {
			++row.stuck;
		}
	}
	return row;
}

// One fight of a climb, in the order they came.
struct Bout {
	int order = 0;
	bool won = false;
	bool watch = false;         // A miniboss or a boss.
	bool boss = false;
	std::string kind;
	int blaze = 0;
	int booms = 0;
	int layers = 0;             // Off a vault.
	int embers = 0;
	double seconds = 0.;
};

struct Climbs {
	std::vector<Bout> bouts;
	int games = 0;
	int topped = 0;             // Climbs that took the boss...
	std::vector<double> whole;  // ...and the minutes they were in rooms.
};

constexpr int kTries = 6;

Climbs climb (int chapter, int rank, int difficulty, int games,
		bool first = false) {
	using nlohmann::json;
	Climbs out;
	const Folder folder;
	for (int at = 0; at < games; ++at) {
		const unsigned seed = 9176u * static_cast<unsigned>(at + 1)
			+ 31u * static_cast<unsigned>(rank);
		folder.empty();
		std::ofstream(folder.at / "data" / "campaign.dat")
			<< "stage c1s1 1\ndifficulty mild\nrun_chapter " << chapter
			<< "\nrun_seed " << seed << "\nbridge_blaze " << seed << " "
			<< bridge::blaze_start(difficulty) << " -1 0\nbridge_road "
			<< seed << " " << bridge::kRoadRows << (first ? " 1\n" : " 0\n")
			<< "bridge_weapon " << seed << " "
			<< bridge::weapon_id(wielded) << "\n";
		bridge::Game game(folder.at.string(), seed);
		const auto send = [&game] (const json& command) {
			return json::parse(game.call(command.dump()))["state"];
		};
		std::mt19937 rng(seed);
		json now = send({{"cmd", "autopilot"}, {"rank", rank}});
		int order = 0;
		int tries = 0;
		double seconds = 0.;
		++out.games;
		while (!now["run"].is_null()) {
			if (now["phase"] == "result") {
				if (now["result"]["won"] == false && ++tries >= kTries) {
					break;
				}
				const bool again = now["result"]["canRetry"];
				tries = again ? tries : 0;
				now = send({{"cmd", again ? "retry" : "leave_room"}});
			} else if (now["phase"] == "room") {
				Bout bout;
				bout.blaze = now["room"]["blaze"];
				bout.boss = now["room"]["role"] == "boss";
				bout.watch = now["room"]["role"] != "room";
				bout.kind = now["room"]["kind"];
				const bool vault = bout.kind == "vault";
				const bool fight = now["room"]["goal"] == "fight" && !vault;
				int spent = 0;
				bool on = true;
				while (spent < kGiveUp * 2 && on) {
					on = game.tick(500) == 500;
					spent += 500;
					for (const json& event : json::parse(game.events())) {
						bout.booms += event["t"] == "boom" ? 1 : 0;
					}
				}
				now = send({{"cmd", "state"}});
				const bool stuck = now["phase"] == "room";
				bout.won = !stuck && now["result"]["won"] == true;
				bout.seconds = game.session()->seconds();
				seconds += bout.seconds;
				if (!stuck) {
					bout.embers = now["result"]["embers"];
				}
				if (vault) {
					bout.layers = stuck ? 0
						: now["result"]["vault"]["layers"].get<int>();
					out.bouts.push_back(bout);
				}
				if (fight) {
					bout.order = ++order;
					out.bouts.push_back(bout);
					if (bout.won && bout.boss) {
						++out.topped;
						out.whole.push_back(seconds / 60.);
					}
				}
				if (stuck) {
					// Walked out of, which is a loss like the others.
					if (++tries >= kTries) {
						break;
					}
					now = send({{"cmd", "retry"}});
				}
			} else if (!now["draft"].is_null()) {
				const int pick = temper::bot_pick(now["draft"]["offers"]
					.get<std::vector<std::string>>(), rank, rng);
				now = pick >= 0 ? send({{"cmd", "draft_take"}, {"at", pick}})
					: send({{"cmd", "draft_skip"}});
			} else if (!now["visit"].is_null()) {
				if (now["visit"].value("canDraw", false)) {
					now = send({{"cmd", "forge_draw"}});
				} else {
					now = send({{"cmd", "leave_visit"}});
				}
			} else {
				std::vector<int> doors;
				for (const json& node : now["run"]["map"]) {
					if (node["pickable"] == true) {
						doors.push_back(node["at"]);
					}
				}
				now = send({{"cmd", "enter_node"},
					{"node", doors[rng() % doors.size()]}});
			}
		}
	}
	return out;
}

double middle (std::vector<double> of) {
	std::sort(of.begin(), of.end());
	return of.empty() ? 0. : of[of.size() / 2];
}

// Fights by their place in the climb, a room fought again counting again.
void climb_table (int chapter, int difficulty, int games,
		const std::string& ranks, bool first) {
	constexpr int kShown = 8;
	std::printf("chapter %d from the %s fire with the %s, %d climbs a rank%s: "
		"win%%@blaze by fight,\nmedian seconds to kill from the "
		"fourth on\n%-4s", chapter + 1,
		campaign::difficulty_name(difficulty), bridge::weapon_id(wielded),
		games, first ? ", no boss beaten yet" : "", "rank");
	for (int at = 1; at <= kShown; ++at) {
		std::printf("  %6d%s", at, at == kShown ? "+" : " ");
	}
	std::printf("  |  4th on  room  mini  boss  boss won  topped"
		"  minutes\n");
	std::string kinds;
	for (const char digit : ranks) {
		const Climbs run = climb(chapter, digit - '0', difficulty, games,
			first);
		std::printf("%-4s", bot::ranks()[static_cast<size_t>(digit - '0')]
			.name);
		const auto tally = [&run] (auto wanted) {
			Row row;
			double blaze = 0.;
			for (const Bout& bout : run.bouts) {
				if (wanted(bout)) {
					++row.games;
					row.wins += bout.won ? 1 : 0;
					blaze += bout.blaze;
					if (bout.won) {
						row.kills.push_back(bout.seconds);
					}
				}
			}
			return std::pair{row, row.games > 0 ? blaze / row.games : 0.};
		};
		for (int at = 1; at <= kShown; ++at) {
			const auto [row, blaze] = tally([at] (const Bout& bout) {
				return at == kShown ? bout.order >= at : bout.order == at;
			});
			std::printf("  %3.0f@%-4.1f", row.rate(), blaze);
		}
		const auto late = tally([] (const Bout& bout) {
			return bout.order >= 4; });
		const auto rooms = tally([] (const Bout& bout) {
			return bout.order >= 4 && !bout.watch; });
		const auto minis = tally([] (const Bout& bout) {
			return bout.watch && !bout.boss; });
		const auto bosses = tally([] (const Bout& bout) {
			return bout.boss; });
		std::printf("  |   %3.0f%%  %4.0fs %4.0fs %4.0fs    %3.0f%%"
			"      %d/%d  %5.1f\n", late.first.rate(),
			middle(rooms.first.kills), middle(minis.first.kills),
			middle(bosses.first.kills), bosses.first.rate(), run.topped,
			run.games, middle(run.whole));
		std::fflush(stdout);
		for (const char* kind : {"battle", "elite", "rush", "bomb",
				"vault"}) {
			const auto of = [kind] (const Bout& bout) {
				return bout.kind == kind; };
			const auto [row, blaze] = tally(of);
			int extra = 0;
			std::vector<double> purses;
			for (const Bout& bout : run.bouts) {
				if (of(bout)) {
					extra += bout.booms + bout.layers;
					if (bout.won) {
						purses.push_back(bout.embers);
					}
				}
			}
			char line[160];
			std::snprintf(line, sizeof line, "%-4s  %-6s  %5d  %5.0f%%"
				"  %5.1f  %6.0fs  %6.0f", bot::ranks()[
					static_cast<size_t>(digit - '0')].name, kind, row.games,
				row.rate(), blaze, middle(row.kills), middle(purses));
			kinds += line;
			if (std::string(kind) == "bomb") {
				kinds += "  " + std::to_string(extra) + " went off";
			} else if (std::string(kind) == "vault" && row.games > 0) {
				std::snprintf(line, sizeof line, "  %.1f layers",
					1. * extra / row.games);
				kinds += line;
			}
			kinds += "\n";
		}
	}
	std::printf("\nby the kind of room, seconds and embers in the middle"
		" of the won\n%-4s  %-6s  %5s  %6s  %5s  %7s  %6s\n%s", "rank",
		"kind", "rooms", "won", "blaze", "seconds", "embers",
		kinds.c_str());
}

int check () {
	int failures = 0;
	const auto held = [&failures] (const char* what, double got,
			double floor) {
		const bool ok = got >= floor;
		std::printf("%s %s: %.0f%% (floor %.0f%%)\n", ok ? "PASS" : "FAIL",
			what, got, floor);
		failures += ok ? 0 : 1;
	};
	// Floors set well under the tuned figures, so a run of bad bags does
	// not fail a build and a broken row still does.
	held("F takes the first room on the gentle fire",
		measure(0, 0, 0, bridge::blaze_start(campaign::kMild), 30).rate(), 85.);
	Row rooms;
	Row bosses;
	for (int at = 0; at < campaign::chapters()[0].stages; ++at) {
		const campaign::Stage& stage
			= campaign::stages()[static_cast<size_t>(at)];
		if (bridge::room_of(stage.id).foes.empty()) {
			continue;
		}
		const bool boss = stage.role == campaign::kBoss;
		Row& into = boss ? bosses : rooms;
		const Row row = measure(at, 0, 1, bridge::blaze_start(campaign::kMild),
			boss ? 5 : 2);
		into.games += row.games;
		into.wins += row.wins;
	}
	held("E takes chapter one's rooms", rooms.rate(), 80.);
	held("E takes chapter one's bosses", bosses.rate(), 55.);
	// The blaze itself: it finds a middling hand and a good one each a
	// different height, and neither is left to stroll or to drown there.
	double heights[2] = {0., 0.};
	int which = 0;
	for (const int rank : {2, 6}) {
		Row late;
		for (const Bout& bout
			: climb(0, rank, campaign::kForged, 8).bouts) {
			if (bout.order >= 4) {
				++late.games;
				late.wins += bout.won ? 1 : 0;
				heights[which] += bout.blaze;
			}
		}
		heights[which++] /= std::max(1, late.games);
		const std::string who = bot::ranks()[static_cast<size_t>(rank)]
			.name;
		held((who + " wins from the fourth fight on").c_str(), late.rate(),
			50.);
	}
	const bool apart = heights[1] >= heights[0] + 1.5;
	std::printf("%s the blaze tells them apart: D at %.1f, S at %.1f\n",
		apart ? "PASS" : "FAIL", heights[0], heights[1]);
	failures += apart ? 0 : 1;
	return failures == 0 ? 0 : 1;
}

// How long each rank keeps its head above the quick mode's rising floor.
int rising (const char* mode, int games) {
	// These games do settle, so they get a folder of their own to do it in.
	for (const char* name : {"FORCETRIS_CAMPAIGN", "FORCETRIS_CAREER",
			"FORCETRIS_PROFILE", "FORCETRIS_HISCORE"}) {
		unsetenv(name);
	}
	const Folder folder;
	std::printf("%s, %d games a rank: seconds survived\n"
		"%-4s  %6s  %6s  %6s  %6s  %s\n", mode, games, "rank", "10%", "median",
		"90%", "lines", "still up at 15 min");
	for (int rank = 0; rank <= 6; ++rank) {
		bridge::Game game(folder.at.string(), 5);
		game.call("{\"cmd\":\"autopilot\",\"rank\":" + std::to_string(rank)
			+ "}");
		std::vector<double> lasted;
		std::vector<int> lines;
		int standing = 0;
		for (int at = 0; at < games; ++at) {
			game.call(std::string("{\"cmd\":\"quick\",\"mode\":\"") + mode
				+ "\"}");
			int spent = 0;
			while (spent < kRisingGiveUp) {
				const int ran = game.tick(500);
				spent += ran;
				game.events();
				if (ran < 500) {
					break;
				}
			}
			standing += spent >= kRisingGiveUp ? 1 : 0;
			lasted.push_back(game.session()->seconds());
			lines.push_back(game.session()->sim().lines_cleared());
			game.call("{\"cmd\":\"leave_room\"}");
		}
		std::sort(lasted.begin(), lasted.end());
		std::sort(lines.begin(), lines.end());
		std::printf("%-4s  %5.0fs  %5.0fs  %5.0fs  %6d  %d\n",
			bot::ranks()[static_cast<size_t>(rank)].name,
			lasted[lasted.size() / 10], lasted[lasted.size() / 2],
			lasted[lasted.size() * 9 / 10], lines[lines.size() / 2],
			standing);
		std::fflush(stdout);
	}
	return 0;
}

} // namespace

int main (int argc, char** argv) {
	for (int at = 1; at < argc; ++at) {
		if (std::strncmp(argv[at], "weapon=", 7) == 0) {
			wielded = bridge::weapon_of(argv[at] + 7);
			if (wielded == bridge::Weapon::None) {
				std::printf("no such weapon: %s\n", argv[at] + 7);
				return 1;
			}
			std::rotate(argv + at, argv + at + 1, argv + argc);
			--argc;
			break;
		}
	}
	if (argc > 1 && (std::strcmp(argv[1], "--rising") == 0
			|| std::strcmp(argv[1], "--bunker") == 0)) {
		return rising(argv[1] + 2,
			argc > 2 ? std::max(1, std::atoi(argv[2])) : 40);
	}
	if (argc > 1 && std::strcmp(argv[1], "--check") == 0) {
		return check();
	}
	if (argc > 1 && std::strcmp(argv[1], "--climb") == 0) {
		for (const char* name : {"FORCETRIS_CAMPAIGN", "FORCETRIS_CAREER",
				"FORCETRIS_PROFILE", "FORCETRIS_HISCORE"}) {
			unsetenv(name);
		}
		climb_table(argc > 2 ? std::clamp(std::atoi(argv[2]), 1, 3) - 1 : 0,
			argc > 3 ? std::clamp(std::atoi(argv[3]), 0, 2)
				: campaign::kMild,
			argc > 4 ? std::max(1, std::atoi(argv[4])) : 20,
			argc > 5 ? argv[5] : "0123456789",
			argc > 6 && std::strcmp(argv[6], "first") == 0);
		return 0;
	}
	const int games = argc > 1 ? std::max(1, std::atoi(argv[1])) : 60;
	const int chapter = argc > 2 ? std::clamp(std::atoi(argv[2]), 1, 3) - 1
		: 0;
	const int blaze = std::max(0, argc > 3 ? std::atoi(argv[3]) : 1);
	// Ranks as a string of digits, for a quicker look at one of them.
	const std::string ranks = argc > 4 ? argv[4] : "01235";
	const std::string only = argc > 5 ? argv[5] : "";
	std::printf("chapter %d at blaze %d with the %s, %d games a cell: "
		"win%% / median seconds to kill / broke%%\n", chapter + 1,
		blaze, bridge::weapon_id(wielded), games);
	std::printf("%-6s %-5s", "stage", "role");
	for (const char rank : ranks) {
		std::printf("  %14s", bot::ranks()[static_cast<size_t>(
			rank - '0')].name);
	}
	std::printf("\n");
	const int base = campaign::chapter_base(chapter);
	for (int at = 0; at < campaign::chapters()[
			static_cast<size_t>(chapter)].stages; ++at) {
		const campaign::Stage& stage
			= campaign::stages()[static_cast<size_t>(base + at)];
		if (bridge::room_of(stage.id).foes.empty()
			|| (!only.empty() && only != stage.id)) {
			continue;
		}
		std::printf("%-6s %-5s", stage.id,
			stage.role == campaign::kBoss ? "boss"
				: stage.role == campaign::kMiniboss ? "mini"
				: stage.raid != nullptr ? "raid" : "room");
		for (const char rank : ranks) {
			Row row = measure(base + at, chapter, rank - '0', blaze,
				games);
			std::printf("  %3.0f%% %4.0fs %2.0f%%%s", row.rate(),
				row.median(), row.breaks(), row.stuck > 0 ? "*" : " ");
			std::fflush(stdout);
		}
		std::printf("\n");
	}
	return 0;
}

// The whole game, played through the door the page uses.
//
// Everything here goes in as JSON and comes back as JSON or as the frame
// array, the way the browser does it; the Game itself is only touched to
// swap the calendar and to walk into a chosen room. The shapes are held
// against web/src/core/types.ts by reading the file: when the two disagree
// that file is right, so this is the test that says so.
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "../bridge/game.hpp"
#include "../bridge/wasm.hpp"
#include "forcetris/campaign.hpp"
#include "forcetris/temper.hpp"

using namespace forcetris;
using nlohmann::json;
namespace fs = std::filesystem;

namespace {

int failures = 0;
std::string root;
std::string types;

void check (const std::string& name, bool ok,
		const std::string& detail = "") {
	std::printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name.c_str(),
		!ok && !detail.empty() ? " -- " : "", !ok ? detail.c_str() : "");
	if (!ok) {
		++failures;
	}
}

// --- The door. -------------------------------------------------------------

json send (const json& command) {
	return json::parse(fc_call(command.dump().c_str()));
}
json send (const char* name) { return send(json{{"cmd", name}}); }
json state () { return send("state")["state"]; }
bool refused (const json& reply, const char* error) {
	return !reply["ok"].get<bool>() && reply.value("error", "") == error;
}

// A room's opening count, in frames.
constexpr int kRoomCountdown = 60;

std::map<std::string, std::pair<int, int>> spots;

void boot (unsigned seed) {
	fc_boot(root.c_str(), seed);
	spots.clear();
	const json layout = json::parse(fc_layout());
	for (const auto& [name, spot] : layout.items()) {
		spots[name] = {spot["at"].get<int>(), spot["len"].get<int>()};
	}
}

int read (const char* name, int at = 0) {
	return fc_frame()[spots.at(name).first + at];
}

std::string save_file () { return root + "/data/campaign.dat"; }

void fresh () {
	std::error_code ignored;
	fs::remove_all(root, ignored);
	fs::create_directories(root + "/data");
}

void write (const std::string& path, const std::string& text) {
	fs::create_directories(fs::path(path).parent_path());
	std::ofstream(path) << text;
}

bool holds (const json& list, const char* what) {
	return std::find(list.begin(), list.end(), what) != list.end();
}

std::string slurp (const std::string& path) {
	std::ifstream in(path);
	return {std::istreambuf_iterator<char>(in),
		std::istreambuf_iterator<char>()};
}

void pilot (int rank) { send({{"cmd", "autopilot"}, {"rank", rank}}); }

// Every event seen so far, checked for shape as it goes by.
std::map<std::string, std::set<std::string>> seen;
std::string crooked;

std::vector<json> drain () {
	const json all = json::parse(fc_events());
	std::vector<json> out(all.begin(), all.end());
	for (const json& event : out) {
		std::set<std::string>& keys = seen[event["t"]];
		for (const auto& [key, value] : event.items()) {
			keys.insert(key);
		}
		if (event["t"] == "clear") {
			const size_t rows = event["rows"].size();
			const bool square = event["cells"].size() == rows * 10
				&& rows > 0 && (event["cascade"].get<bool>()
					|| rows == event["lines"].get<size_t>());
			bool inside = true;
			for (const json& row : event["rows"]) {
				inside = inside && row >= -1 && row < 22;
			}
			if (!square || !inside) {
				crooked = event.dump();
			}
		}
	}
	return out;
}

// Ticks until the room is over, or gives up. Counts events by kind.
std::map<std::string, int> play (int limit = 50 * 60 * 15) {
	std::map<std::string, int> count;
	for (int spent = 0; spent < limit;) {
		const int ran = fc_tick(50);
		spent += ran;
		for (const json& event : drain()) {
			++count[event["t"]];
		}
		if (ran < 50) {
			break;
		}
	}
	return count;
}

// --- A save stood up on a chosen node. -------------------------------------

struct Stand {
	unsigned seed = 0;
	int node = -1;
	std::vector<int> path;
};

// A road to the first node `wanted` accepts, whichever seed has one.
template <typename Wanted>
Stand find_road (bool endless, int ring, Wanted wanted) {
	for (unsigned seed = 1; seed < 5000; ++seed) {
		const auto map = endless ? campaign::build_endless_map(ring, seed)
			: campaign::build_map(0, seed);
		for (size_t at = 0; at < map.size(); ++at) {
			if (!wanted(map[at], static_cast<int>(at), seed)) {
				continue;
			}
			std::vector<int> path{static_cast<int>(at)};
			while (map[static_cast<size_t>(path.back())].depth > 0) {
				for (size_t from = 0; from < map.size(); ++from) {
					const auto& next = map[from].next;
					if (std::find(next.begin(), next.end(), path.back())
						!= next.end()) {
						path.push_back(static_cast<int>(from));
						break;
					}
				}
			}
			Stand stand{seed, static_cast<int>(at), {}};
			stand.path.assign(path.rbegin(), path.rend() - 1);
			return stand;
		}
	}
	return {};
}

// The same on the ten-row road: a door `wanted` accepts, and the line that
// says which road it is on.
template <typename Wanted>
Stand find_door (int chapter, bool first, Wanted wanted) {
	for (unsigned seed = 1; seed < 5000; ++seed) {
		const auto road = bridge::build_road(chapter, seed, first);
		for (size_t at = 0; at < road.size(); ++at) {
			if (!wanted(road[at])) {
				continue;
			}
			Stand stand{seed, static_cast<int>(at), {}};
			for (int here = stand.node; road[static_cast<size_t>(here)]
					.depth > 0;) {
				int from = 0;
				while (!std::count(road[static_cast<size_t>(from)].next
						.begin(), road[static_cast<size_t>(from)].next.end(),
						here)) {
					++from;
				}
				stand.path.insert(stand.path.begin(), from);
				here = from;
			}
			return stand;
		}
	}
	return {};
}

std::string road_line (const Stand& stand, bool first = false) {
	return "bridge_road " + std::to_string(stand.seed) + " 10 "
		+ (first ? "1" : "0") + "\n";
}

void stand_on (const Stand& stand, const std::string& extra) {
	std::string text = "# forcetris campaign 1\nrun_chapter 0\nrun_seed "
		+ std::to_string(stand.seed) + "\nrun_depth "
		+ std::to_string(stand.path.size()) + "\n";
	if (!stand.path.empty()) {
		text += "run_path ";
		for (size_t i = 0; i < stand.path.size(); ++i) {
			text += (i > 0 ? "," : "") + std::to_string(stand.path[i]);
		}
		text += "\n";
	}
	fresh();
	write(save_file(), text + extra);
	boot(5);
}

// --- Reading the contract. -------------------------------------------------

std::string bare (const std::string& text) {
	std::string out;
	for (size_t i = 0; i < text.size(); ++i) {
		if (text.compare(i, 2, "//") == 0) {
			while (i < text.size() && text[i] != '\n') {
				++i;
			}
		}
		if (i < text.size()) {
			out += text[i];
		}
	}
	return out;
}

// The names declared directly inside the braces opening at `at`.
std::set<std::string> names_in (const std::string& text, size_t at) {
	std::set<std::string> names;
	int depth = 0;
	bool fresh_field = true;
	for (size_t i = at; i < text.size(); ++i) {
		const char c = text[i];
		if (c == '{' || c == '[' || c == '<' || c == '(') {
			++depth;
			fresh_field = depth == 1;
		} else if (c == '}' || c == ']' || c == '>' || c == ')') {
			if (--depth == 0) {
				break;
			}
		} else if (c == ';' && depth == 1) {
			fresh_field = true;
		} else if (depth == 1 && fresh_field
			&& (std::isalpha(static_cast<unsigned char>(c)) || c == '_')) {
			std::string name;
			while (std::isalnum(static_cast<unsigned char>(text[i]))
				|| text[i] == '_') {
				name += text[i++];
			}
			names.insert(name);
			fresh_field = false;
			--i;
		}
	}
	return names;
}

std::set<std::string> contract (const std::string& interface) {
	const std::string text = bare(types);
	const size_t at = text.find("export interface " + interface + " ");
	return at == std::string::npos ? std::set<std::string>{}
		: names_in(text, text.find('{', at));
}

std::string listed (const std::set<std::string>& names) {
	std::string out;
	for (const std::string& name : names) {
		out += name + " ";
	}
	return out;
}

void shaped (const std::string& interface, const json& object) {
	std::set<std::string> got;
	if (object.is_object()) {
		for (const auto& [key, value] : object.items()) {
			got.insert(key);
		}
	}
	const std::set<std::string> want = contract(interface);
	check(interface + " has exactly the fields the page reads",
		!want.empty() && got == want,
		"got " + listed(got) + "/ wanted " + listed(want));
}

// The board's own frame, held to the file that reads it.
void check_layout () {
	boot(1);
	const size_t from = types.find("export interface FrameFields {");
	const size_t to = types.find("\n}", from);
	std::string wrong;
	int at = 0;
	size_t count = 0;
	bool foes = false;
	size_t line_at = types.find('\n', from) + 1;
	while (line_at < to) {
		const size_t end = types.find('\n', line_at);
		const std::string line = types.substr(line_at, end - line_at);
		line_at = end + 1;
		foes = foes || line.find("Per foe, len MAX_FOES") != line.npos;
		const size_t colon = line.find(": number;");
		if (colon == std::string::npos) {
			continue;
		}
		const size_t start = line.find_first_not_of("\t ");
		const std::string name = line.substr(start, colon - start);
		int len = 1;
		if (const size_t told = line.find("len "); told != line.npos) {
			len = std::atoi(line.c_str() + told + 4);
		} else if (foes && name.rfind("foe", 0) == 0
			&& name != "foeCount") {
			len = 3;
		}
		++count;
		const auto spot = spots.find(name);
		if (spot == spots.end() || spot->second.second != len
			|| spot->second.first != at) {
			wrong += name + " ";
		}
		at += len;
	}
	check("the frame is laid out as types.ts reads it",
		wrong.empty() && count == spots.size() && count > 50, wrong);
}

} // namespace

int main (int argc, char** argv) {
	if (argc < 3) {
		std::printf("usage: bridgecheck <scratch folder> <types.ts>\n");
		return 1;
	}
	root = argv[1];
	types = slurp(argv[2]);
	// The saves are this test's own whatever the shell was set up for.
	for (const char* name : {"FORCETRIS_CAMPAIGN", "FORCETRIS_CAREER",
			"FORCETRIS_PROFILE", "FORCETRIS_HISCORE"}) {
		unsetenv(name);
	}

	// --- Before anything. -------------------------------------------------
	{
		check("a call before the boot is refused, not fatal",
			!json::parse(fc_call("{}"))["ok"].get<bool>()
				&& fc_tick(5) == 0 && fc_frame() == nullptr);
		fresh();
		check_layout();
		const json first = state();
		check("a bare folder is a first run", first["firstRun"] == true
			&& first["phase"] == "idle" && first["run"].is_null());
		shaped("CoreState", first);
		shaped("ChapterState", first["chapters"][0]);
		shaped("AnvilItem", first["anvil"][0]);
		check("no room draws an empty frame", read("phase") == 0
			&& read("form") == -1 && read("board") == -1
			&& read("foeIntent") == -1 && read("next", 4) == -1);
		check("and has nothing to tick", fc_tick(10) == 0);
		bool sane = true;
		for (const char* junk : {"", "{", "[]", "7", "null", "{\"cmd\":7}",
				"{\"cmd\":\"dance\"}", "{\"cmd\":\"enter_node\"}",
				"{\"cmd\":\"quick\",\"mode\":\"chess\"}",
				"{\"cmd\":\"quick\",\"mode\":\"duel\",\"rank\":99}",
				"{\"cmd\":\"quick\",\"mode\":\"duel\",\"firstTo\":0}",
				"{\"cmd\":\"new_run\",\"chapter\":9,\"difficulty\":0}",
				"{\"cmd\":\"new_run\",\"chapter\":0,\"difficulty\":3}",
				"{\"cmd\":\"handling\",\"handling\":{\"das\":\"x\"}}",
				"{\"cmd\":\"anvil_buy\",\"id\":\"gold\"}",
				"{\"cmd\":\"autopilot\",\"rank\":10}"}) {
			sane = sane && refused(json::parse(fc_call(junk)), "bad_args");
		}
		check("nonsense is bad_args, every kind of it", sane
			&& state()["phase"] == "idle");
		bool early = true;
		for (const char* name : {"abandon_run", "draft_reroll",
				"draft_extra", "draft_skip", "forge_draw", "forge_life",
				"event_accept", "leave_visit", "use_tool", "retry",
				"leave_room"}) {
			early = early && refused(send(name), "not_now");
		}
		early = early && refused(send({{"cmd", "pause"}, {"on", true}}),
			"not_now") && refused(send({{"cmd", "aim"}, {"foe", 0}}),
			"not_now") && refused(send({{"cmd", "draft_take"}, {"at", 0}}),
			"not_now") && refused(send({{"cmd", "enter_node"}, {"node", 0}}),
			"not_now") && refused(send({{"cmd", "name_score"},
				{"name", "A"}}), "not_now");
		check("and everything out of turn is not_now", early);
		check("a shut chapter is locked", refused(send({{"cmd", "new_run"},
				{"chapter", 1}, {"difficulty", 0}}), "locked")
			&& refused(send({{"cmd", "new_run"}, {"chapter", 0},
				{"difficulty", 2}, {"endless", true}}), "locked"));
		check("an empty purse is poor", refused(send({{"cmd", "anvil_buy"},
			{"id", "wick"}}), "poor"));
		check("a tool nobody bought is locked", refused(send(
				{{"cmd", "tool_equip"}, {"id", "tool_cull"}}), "locked")
			&& refused(send({{"cmd", "tool_equip"}, {"id", "wick"}}),
				"bad_args"));
	}

	// --- The first room of all. -------------------------------------------
	{
		bool early = true;
		bool staged = true;
		bool door = true;
		for (unsigned seed = 1; seed <= 60; ++seed) {
			fresh();
			boot(seed);
			const json now = send("first_run")["state"];
			door = door && now["room"]["stage"] == "c1s1"
				&& now["room"]["hints"] == true
				&& now["run"]["difficulty"] == 0
				&& now["run"]["chapter"] == 0
				&& now["firstRun"] == false;
			bool found = false;
			for (int i = 2; i < 4; ++i) {
				found = found || read("next", i) == 0;
			}
			// A hold reaches the second as easily as the first.
			found = found && read("next", 0) != 0 && read("next", 1) != 0;
			early = early && found;
			for (int y = 0; y < 22; ++y) {
				for (int x = 0; x < 10; ++x) {
					const int want = y >= 18 && x < 9 ? 7 : -1;
					staged = staged && read("board", y * 10 + x) == want;
				}
			}
		}
		check("the first run opens on the first room, whatever the seed",
			door);
		check("with four rows waiting on one column", staged);
		check("and the long piece third or fourth, never sooner",
			early);

		// The quad it is all there for, by hand.
		fresh();
		boot(3);
		json now = send("first_run")["state"];
		shaped("RoomInfo", now["room"]);
		shaped("FoeInfo", now["room"]["foes"][0]);
		shaped("RunState", now["run"]);
		shaped("MapNode", now["run"]["map"][0]);
		check("the countdown is a second and a fifth",
			read("phase") == 1 && read("countdown") == 60);
		check("the foe says what it is about to do, from the first frame",
			read("foeCount") == 1 && read("foeIntent") == 0
				&& read("foeLeft") > read("foeSpan"));
		fc_tick(60);
		check("and then it is play", read("phase") == 2);
		const auto tap = [] (Key key) {
			fc_key(static_cast<int>(key), 1);
			fc_tick(1);
			fc_key(static_cast<int>(key), 0);
			fc_tick(1);
		};

		// Left stays down under a tap of right: the piece comes back to where
		// it was and no further, then charges and runs to the wall.
		while (read("form") < 0) {
			fc_tick(1);
		}
		const int leftward = static_cast<int>(Key::Left);
		const int rightward = static_cast<int>(Key::Right);
		const int born = read("pieceCells");
		fc_key(leftward, 1);
		fc_tick(1);
		fc_key(rightward, 1);
		fc_tick(1);
		const int turned = read("pieceCells");
		fc_key(rightward, 0);
		fc_carry(leftward);
		fc_tick(2);
		check("a direction carried on makes no step of its own",
			turned == born && read("pieceCells") == born);
		fc_tick(30);
		check("and still charges and runs", read("pieceCells") < born - 1);
		fc_key(leftward, 0);
		fc_carry(static_cast<int>(Key::Hard));
		fc_carry(99);
		const int settled = read("pieceCells");
		fc_tick(10);
		check("only a direction can be carried", read("pieceCells") == settled
			&& read("pieces") == 0);

		std::vector<json> told;
		for (int piece = 0; piece < 4; ++piece) {
			while (read("form") < 0) {
				fc_tick(1);
			}
			const bool last = read("form") == 0;
			if (last) {
				tap(Key::Cw);
			}
			for (int i = 0; i < 9; ++i) {
				tap(last ? Key::Right : Key::Left);
			}
			drain();
			tap(Key::Hard);
			told = drain();
			if (last) {
				break;
			}
		}
		json clear;
		json damage;
		for (const json& event : told) {
			clear = event["t"] == "clear" ? event : clear;
			damage = event["t"] == "damage" ? event : damage;
		}
		check("the long piece goes in and four rows go",
			clear.is_object() && clear["lines"] == 4
				&& clear["rows"] == json({18, 19, 20, 21})
				&& clear["cells"][9] == 0 && clear["cells"][0] == 7);
		const int full = read("foeMaxHp");
		check("and the foe takes a hundred and forty",
			damage.is_object() && damage["amount"] == 140
				&& damage["tier"] == 2 && damage["hp"] == full - 140
				&& read("foeHp") == full - 140 && read("goalNow") == 140
				&& read("goalTotal") == full);

		// Pausing.
		send({{"cmd", "pause"}, {"on", true}});
		check("a paused room does not run", fc_tick(100) == 0
			&& read("paused") == 1);
		fc_key(static_cast<int>(Key::Hard), 1);
		const int pieces = read("pieces");
		send({{"cmd", "pause"}, {"on", false}});
		fc_tick(2);
		check("and a key pressed into the pause is not saved up",
			read("pieces") == pieces);
		check("menus wait for the room", refused(send({{"cmd", "quick"},
			{"mode", "sprint"}}), "not_now")
			&& refused(send("first_run"), "not_now"));
		check("mild charges nothing for a second try",
			send("retry")["ok"] == true && state()["run"]["lives"] == 0
				&& read("countdown") == 60 && read("board", 189) == -1
				&& read("board", 180) == 7);

		pilot(3);
		const auto count = play();
		now = state();
		shaped("ResultState", now["result"]);
		check("a bot takes it from there", now["phase"] == "result"
			&& now["result"]["won"] == true && read("phase") == 3
			&& count.at("end") == 1 && count.at("down") == 1);
		check("with a star and slag to show", now["stars"]["c1s1"] >= 1
			&& now["slag"] > 0 && now["result"]["slag"] == now["slag"]
			&& now["result"]["stars"] >= 1);
		check("a won room cannot be fought again",
			now["result"]["canRetry"] == false
				&& refused(send("retry"), "not_now"));
		check("the save says so", now["dirty"] == true
			&& state()["dirty"] == false);
		check("the spoils are owed", now["run"]["owed"] == true
			&& now["draft"].is_null() && now["run"]["depth"] == 1);

		const json left = send("leave_room")["state"];
		shaped("DraftState", left["draft"]);
		check("and dealt on the way out", left["phase"] == "idle"
			&& left["draft"]["offers"].size() == 3
			&& left["run"]["owed"] == false);
		check("the map waits for the hand", refused(send(
			{{"cmd", "enter_node"}, {"node", 0}}), "not_now"));
		boot(99);
		const json again = state();
		check("a tab closed on the hand opens on the same hand",
			again["draft"]["offers"] == left["draft"]["offers"]
				&& again["run"]["embers"] == left["run"]["embers"]
				&& again["run"]["map"] == left["run"]["map"]
				&& again["firstRun"] == false);
		const std::string card = again["draft"]["offers"][1];
		const json took = send({{"cmd", "draft_take"}, {"at", 1}})["state"];
		check("taking one closes it", took["draft"].is_null()
			&& took["run"]["tempers"] == json({card}));
		boot(100);
		check("and it stays taken", state()["draft"].is_null()
			&& state()["run"]["tempers"] == json({card})
			&& state()["run"]["depth"] == 1);
		int shut = -1;
		int open = -1;
		const json doors = state()["run"]["map"];
		for (const json& node : doors) {
			(node["pickable"] == true ? open : shut) = node["at"];
		}
		check("a door off the path is locked", open >= 0
			&& refused(send({{"cmd", "enter_node"}, {"node", shut}}),
				"locked")
			&& refused(send({{"cmd", "enter_node"}, {"node", 999}}),
				"bad_args"),
			std::to_string(open) + " " + send({{"cmd", "enter_node"},
				{"node", shut}}).value("error", "none") + " "
				+ send({{"cmd", "enter_node"}, {"node", 999}})
					.value("error", "none"));
		check("walking away ends the climb",
			send("abandon_run")["state"]["run"].is_null());
	}

	// --- The first hand bites. --------------------------------------------
	{
		const std::set<std::string> bite{
			"heavy_hand", "first_blood", "four_hammer", "breaker"};
		bool always = true;
		bool distinct = true;
		for (unsigned seed = 1; seed <= 80; ++seed) {
			fresh();
			write(save_file(), "run_chapter 0\nrun_seed "
				+ std::to_string(seed) + "\nrun_depth 1\nrun_path 0\n"
				"run_embers 100\nbridge_owed " + std::to_string(seed)
				+ "\n");
			boot(seed);
			for (int roll = 0; roll < 3; ++roll) {
				const json hand = state()["draft"]["offers"];
				bool has = false;
				std::set<std::string> each;
				for (const json& id : hand) {
					has = has || bite.count(id) == 1;
					each.insert(id);
				}
				always = always && has;
				distinct = distinct && each.size() == 3;
				send("draft_reroll");
			}
		}
		check("the first hand holds a card that hits harder, rerolls too",
			always);
		check("and never the same card twice", distinct);

		// The till.
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nrun_embers 45\nbridge_owed 9\n");
		boot(1);
		const json hand = state()["draft"];
		const int reroll = hand["rerollCost"];
		const int extra = hand["extraCost"];
		check("a second pick is bought once", hand["canExtra"] == true
			&& send("draft_extra")["state"]["run"]["embers"] == 45 - extra
			&& refused(send("draft_extra"), "not_now")
			&& state()["draft"]["extra"] == true);
		check("a purse too thin to reroll says so",
			45 - extra >= reroll || refused(send("draft_reroll"), "poor"));
		const json one = send({{"cmd", "draft_take"}, {"at", 0}})["state"];
		check("the hand stays for the second card",
			one["draft"]["offers"].size() == 2
				&& one["draft"]["canReroll"] == false
				&& one["draft"]["skipPays"] == 0);
		check("and closes behind it", send({{"cmd", "draft_take"},
				{"at", 1}})["state"]["draft"].is_null()
			&& state()["run"]["tempers"].size() == 2);
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nbridge_owed 9\n");
		boot(1);
		const int solace = state()["draft"]["skipPays"];
		check("passing pays its solace", solace > 0
			&& send("draft_skip")["state"]["run"]["embers"] == solace);
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nbridge_owed 8\n");
		boot(1);
		check("another climb's hand is not collected",
			state()["draft"].is_null());
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 700\n");
		boot(1);
		check("a path off the map is no climb rather than a crash",
			state()["run"].is_null() && state()["ok"].is_null());
	}

	// --- The two stops. ---------------------------------------------------
	{
		const Stand forge = find_road(false, 0,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.kind == 2;
			});
		const json enter{{"cmd", "enter_node"}, {"node", forge.node}};
		stand_on(forge, "difficulty forged\nrun_lives 2\nrun_embers 400\n"
			"run_tempers bellows,crossed_wires,collapse\n");
		json now = send(enter)["state"];
		shaped("ForgeVisit", now["visit"]);
		const json shop = now["visit"];
		check("the smith's oil is the map's price",
			shop["hotCost"] == now["run"]["oilCosts"]["hot"]
				&& shop["frostCost"] == now["run"]["oilCosts"]["frost"]);
		check("a forge knows what it can work", shop["copyable"]
				== json({"bellows"})
			&& shop["meltable"] == json({"bellows", "crossed_wires",
				"collapse"}));
		int purse = now["run"]["embers"];
		const auto pays = [&purse] (const json& reply, const json& cost) {
			purse -= cost.get<int>();
			return reply["ok"] == true
				&& reply["state"]["run"]["embers"] == purse;
		};
		check("a copy", pays(send({{"cmd", "forge_copy"},
			{"temper", "bellows"}}), shop["copyCost"]));
		check("but not of a card at its cap, or of a curse",
			refused(send({{"cmd", "forge_copy"}, {"temper", "collapse"}}),
				"not_now")
			&& refused(send({{"cmd", "forge_copy"},
				{"temper", "crossed_wires"}}), "not_now")
			&& refused(send({{"cmd", "forge_copy"}, {"temper", "spark"}}),
				"bad_args"));
		check("a melt", pays(send({{"cmd", "forge_melt"},
			{"temper", "collapse"}}), shop["meltCost"]));
		check("a curse burnt off, for more", shop["curseCost"]
				> shop["meltCost"]
			&& pays(send({{"cmd", "forge_melt"},
				{"temper", "crossed_wires"}}), shop["curseCost"]));
		check("a life, once", pays(send("forge_life"), shop["lifeCost"])
			&& state()["run"]["lives"] == 3
			&& refused(send("forge_life"), "not_now"));
		check("an oil, one coat", pays(send({{"cmd", "forge_oil"},
				{"oil", "frost"}}), shop["frostCost"])
			&& refused(send({{"cmd", "forge_oil"}, {"oil", "frost"}}),
				"not_now")
			&& refused(send({{"cmd", "forge_oil"}, {"oil", "olive"}}),
				"bad_args"));
		check("a hand, free and once", send("forge_draw")["state"]["draft"]
				["offers"].size() == 3
			&& refused(send("leave_visit"), "not_now")
			&& send("draft_skip")["ok"] == true
			&& refused(send("forge_draw"), "not_now"));
		check("a forge is no event", refused(send("event_accept"),
			"not_now"));
		check("and out", send("leave_visit")["state"]["visit"].is_null());
		boot(6);
		check("what was bought is still bought after a reboot",
			state()["run"]["oils"] == json({"frost"})
				&& state()["run"]["tempers"] == json({"bellows", "bellows"})
				&& state()["run"]["lives"] == 3
				&& state()["visit"].is_null());

		stand_on(forge, "difficulty mild\nrun_tempers bellows\n");
		send(enter);
		check("a broke smith's customer is poor", refused(send(
				{{"cmd", "forge_copy"}, {"temper", "bellows"}}), "poor")
			&& refused(send({{"cmd", "forge_melt"},
				{"temper", "bellows"}}), "poor")
			&& refused(send({{"cmd", "forge_oil"}, {"oil", "hot"}}),
				"poor"));
		check("and mild sells no lives", refused(send("forge_life"),
			"not_now"));

		const char* ids[] = {"scrap_dealer", "tithe", "stray_spark",
			"quench_trough"};
		for (int id = 0; id < 4; ++id) {
			const Stand road = find_road(false, 0,
				[id] (const campaign::MapNode& node, int at,
						unsigned seed) {
					return node.kind == 3 && static_cast<int>((seed
						^ (0x9e3779b9u * static_cast<unsigned>(at + 1)))
						% 4) == id;
				});
			stand_on(road, "slag 1\nrun_embers 9\nrun_tempers bellows\n");
			now = send({{"cmd", "enter_node"}, {"node", road.node}})["state"];
			if (id == 0) {
				shaped("EventVisit", now["visit"]);
			}
			bool right = now["visit"]["id"] == ids[id]
				&& now["visit"]["canAccept"] == (id != 1);
			const json reply = send("event_accept");
			const json& run = reply["state"]["run"];
			const json& visit = reply["state"]["visit"];
			if (id == 0) {
				right = right && run["embers"] == 23;
			} else if (id == 1) {
				right = right && refused(reply, "poor")
					&& run["embers"] == 9;
			} else if (id == 2) {
				right = right && run["tempers"].size() == 2
					&& visit["gained"] == run["tempers"][1];
			} else {
				right = right && run["tempers"].empty()
					&& visit["gained"] == "bellows";
			}
			right = right && (id == 1 || (visit["done"] == true
				&& refused(send("event_accept"), "not_now")));
			right = right && send("leave_visit")["ok"] == true;
			check(std::string("the event ") + ids[id], right,
				reply.dump());
		}
	}

	// --- Oil, off the map. ------------------------------------------------
	{
		const auto oil = [] (const char* id) {
			return send({{"cmd", "forge_oil"}, {"oil", id}});
		};
		const Stand gate = find_road(false, 0,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.depth == 0 && node.stage > 0;
			});
		fresh();
		boot(5);
		check("no climb, no oil", refused(oil("hot"), "not_now"));

		stand_on(gate, "difficulty forged\nrun_embers 400\n");
		const json costs = state()["run"]["oilCosts"];
		const int hot = costs["hot"];
		const int frost = costs["frost"];
		check("the map says what oil costs", hot > 0 && frost > 0
			&& costs.size() == 2);
		json now = oil("hot")["state"]["run"];
		check("and sells it, with no smith in sight",
			now["oils"] == json({"hot"}) && now["embers"] == 400 - hot);
		check("one coat, and the other kind beside it",
			refused(oil("hot"), "not_now") && oil("frost")["ok"] == true
				&& refused(oil("frost"), "not_now")
				&& state()["run"]["embers"] == 400 - hot - frost);
		check("and only oil", refused(oil("olive"), "bad_args")
			&& refused(send({{"cmd", "forge_oil"}}), "bad_args")
			&& refused(send("forge_life"), "not_now")
			&& refused(send("forge_draw"), "not_now")
			&& refused(send({{"cmd", "forge_melt"},
				{"temper", "bellows"}}), "not_now")
			&& refused(send({{"cmd", "forge_copy"},
				{"temper", "bellows"}}), "not_now"));
		boot(6);
		check("it is still on after a reboot",
			state()["run"]["oils"] == json({"hot", "frost"}));
		send({{"cmd", "enter_node"}, {"node", gate.node}});
		check("nobody sells it inside a room",
			state()["run"]["oils"].empty()
				&& refused(oil("hot"), "not_now")
				&& state()["run"]["embers"] == 400 - hot - frost);

		for (const auto& [id, cost] : {std::pair{"hot", hot},
				std::pair{"frost", frost}}) {
			stand_on(gate, "difficulty forged\nrun_embers "
				+ std::to_string(cost) + "\n");
			check(std::string("the exact price buys ") + id,
				oil(id)["state"]["run"]["embers"] == 0);
			stand_on(gate, "difficulty forged\nrun_embers "
				+ std::to_string(cost - 1) + "\n");
			check(std::string("one ember short does not buy ") + id,
				refused(oil(id), "poor")
					&& state()["run"]["embers"] == cost - 1
					&& state()["run"]["oils"].empty());
		}

		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nrun_embers 400\nbridge_owed 9\n");
		boot(1);
		check("nor over a hand of cards", !state()["draft"].is_null()
			&& refused(oil("hot"), "not_now")
			&& send("draft_skip")["ok"] == true
			&& oil("hot")["ok"] == true);
	}

	// --- What dying costs. ------------------------------------------------
	{
		// Nobody at the keys: the pieces stack where they fall.
		const auto lose = [] (const char* fire, int lives) {
			const Stand gate = find_road(false, 0,
				[] (const campaign::MapNode& node, int, unsigned) {
					return node.depth == 0 && node.stage > 0;
				});
			stand_on(gate, std::string("difficulty ") + fire
				+ "\nrun_embers 50\nrun_lives " + std::to_string(lives)
				+ "\n");
			send({{"cmd", "enter_node"}, {"node", gate.node}});
			play();
			return state();
		};
		const json white = lose("white", 0);
		check("white heat ends the climb with the room",
			white["result"]["won"] == false
				&& white["result"]["runOver"] == true
				&& white["result"]["runWon"] == false
				&& white["run"].is_null() && read("phase") == 4
				&& white["result"]["canRetry"] == false);
		check("with a grade on it, and the embers rendered to slag",
			white["result"]["verdict"]["deaths"] == 1
				&& white["result"]["verdict"]["grade"].is_string()
				&& white["slag"] >= 20
				&& white["result"]["slag"] == white["slag"]);
		check("and nothing to go back to", refused(send("retry"), "not_now")
			&& send("leave_room")["state"]["phase"] == "idle");
		boot(7);
		check("not even after a reboot", state()["run"].is_null());

		const json forged = lose("forged", 1);
		check("forged spends a life", forged["run"]["lives"] == 0
			&& forged["run"]["deaths"] == 1
			&& forged["result"]["canRetry"] == true);
		const json second{{"cmd", "retry"}, {"from", "result"}};
		check("and the retry is already paid for",
			send(second)["state"]["run"]["lives"] == 0
				&& state()["phase"] == "room");
		// The other half of a double press on the result.
		check("pressed twice it is not a surrender",
			refused(send(second), "not_now")
				&& refused(send({{"cmd", "leave_room"},
					{"from", "result"}}), "not_now")
				&& state()["phase"] == "room"
				&& state()["run"]["lives"] == 0
				&& state()["run"]["deaths"] == 1);
		fc_tick(100);
		const json gone = send("retry")["state"];
		check("walking out with none left is the end of it",
			gone["phase"] == "result" && gone["result"]["runOver"] == true
				&& gone["result"]["verdict"]["deaths"] == 2
				&& gone["run"].is_null());
		const json mild = lose("mild", 0);
		check("mild charges nothing", mild["run"]["deaths"] == 1
			&& mild["run"]["lives"] == 0
			&& mild["result"]["canRetry"] == true);
		check("the door is still open", send("leave_room")["state"]["run"]
			["depth"] == 0 && state()["draft"].is_null());
	}

	// --- The blaze. -------------------------------------------------------
	{
		const auto fights = [] (const campaign::MapNode& node) {
			return node.depth == 0 && node.stage > 0
				&& !bridge::room_of(campaign::stages()[
					static_cast<size_t>(node.stage)].id).foes.empty();
		};
		// An entrance with two fights at it, to lose at one and then the
		// other.
		Stand gate;
		int other = -1;
		for (unsigned seed = 1; other < 0 && seed < 5000; ++seed) {
			const auto map = campaign::build_map(0, seed);
			gate = {seed, -1, {}};
			for (size_t at = 0; at < map.size(); ++at) {
				if (fights(map[at])) {
					(gate.node < 0 ? gate.node : other)
						= static_cast<int>(at);
				}
			}
		}
		const std::string head = "bridge_blaze "
			+ std::to_string(gate.seed) + " ";
		const auto lit = [] { return state()["run"]["blaze"].get<int>(); };
		const auto enter = [] (int node) {
			return send({{"cmd", "enter_node"}, {"node", node}})["state"];
		};
		const auto from_to = [] (const json& now) {
			const json& moved = now["result"]["blaze"];
			return moved.is_null() ? std::pair{-1, -1}
				: std::pair{moved["from"].get<int>(),
					moved["to"].get<int>()};
		};
		using Move = std::pair<int, int>;

		std::string wrong;
		for (const auto& [fire, start] : {std::pair{"mild", 1},
				std::pair{"forged", 4}, std::pair{"white", 7}}) {
			stand_on(gate, std::string("difficulty ") + fire + "\n");
			const json run = state()["run"];
			if (run["blaze"] != start || run["blazeStart"] != start) {
				wrong += std::string(fire) + " ";
			}
		}
		check("a save from before the blaze is at its fire's own",
			wrong.empty(), wrong);
		for (const auto& [line, want] : std::map<std::string, int>{
				{head + "9 -1 0", 9}, {head + "0 -1 0", 0},
				{head + "44 -1 0", 12}, {head + "-3 -1 0", 0},
				{"bridge_blaze 1" + std::to_string(gate.seed) + " 9 -1 0",
					4}, {"bridge_blaze", 4}, {head + "x", 4},
				{head + "9", 4}}) {
			stand_on(gate, "difficulty forged\n" + line + "\n");
			if (lit() != want) {
				wrong += line + " -> " + std::to_string(lit()) + "; ";
			}
		}
		check("the line is read, clamped, and only by its own climb",
			wrong.empty(), wrong);

		stand_on(gate, "difficulty mild\n" + head + "8 -1 0\n");
		json now = enter(gate.node);
		const bridge::Dials hot = bridge::dials_for(8);
		const std::string where = now["room"]["stage"];
		const bridge::Room& cast = bridge::room_of(where);
		check("the room is fought at it", now["room"]["blaze"] == 8
			&& now["room"]["foes"][0]["maxHp"] == static_cast<int>(
				std::lround(cast.foes[0].hp * hot.hp))
			&& now["room"]["par"] == static_cast<int>(
				std::lround(cast.par * hot.hp)));
		play();
		now = state();
		check("a loss takes one off", from_to(now) == Move{8, 7}
			&& now["run"]["blaze"] == 7);
		now = send("retry")["state"];
		check("the retry is fought there, and moves nothing itself",
			now["room"]["blaze"] == 7 && now["run"]["blaze"] == 7);
		boot(8);
		check("a tab closed mid-fight costs nothing", lit() == 7);
		enter(gate.node);
		play();
		check("the second loss at a door is two, over a reload too",
			from_to(state()) == Move{7, 5});
		send("leave_room");
		check("leaving the result is not another", lit() == 5);
		boot(9);
		enter(other);
		play();
		check("another door starts the count again",
			from_to(state()) == Move{5, 4});
		send("leave_room");
		enter(other);
		fc_tick(100);
		send("leave_room");
		check("walking out is a loss, and counts as the second", lit() == 2
			&& state()["run"]["deaths"] == 4);
		enter(other);
		now = send("retry")["state"];
		check("so is starting over", now["room"]["blaze"] == 0
			&& now["run"]["blaze"] == 0 && now["run"]["deaths"] == 5);
		send("leave_room");
		check("and there is a floor", lit() == 0);
		send("abandon_run");
		check("the line goes with the climb",
			slurp(save_file()).find("bridge_blaze") == std::string::npos);
		now = send({{"cmd", "new_run"}, {"chapter", 0}, {"difficulty", 1}})
			["state"];
		check("and the next one starts from its own fire",
			now["run"]["blaze"] == 4 && now["run"]["blazeStart"] == 4);

		// Out of lives, the walk out is the loss that ends it - once.
		stand_on(gate, "difficulty forged\nrun_lives 0\n" + head
			+ "6 -1 0\n");
		enter(gate.node);
		now = send("leave_room")["state"];
		check("a last walk out is one loss",
			now["result"]["runOver"] == true && from_to(now) == Move{6, 5}
				&& now["run"].is_null());

		// A dig, which the blaze does nothing to and which moves it all
		// the same. Every step over the start is a tenth on the pay.
		const Stand pit = find_road(false, 0,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.stage == 2;
			});
		const auto dug = [&pit] (int blaze) {
			stand_on(pit, "difficulty mild\nbridge_blaze "
				+ std::to_string(pit.seed) + " " + std::to_string(blaze)
				+ " -1 0\n");
			pilot(6);
			send({{"cmd", "enter_node"}, {"node", pit.node}});
			play();
			return state();
		};
		const campaign::Stage& hole = campaign::stages()[2];
		const auto paid = [&hole] (const json& told, int percent) {
			const json& result = told["result"];
			const int earned = temper::embers_of(result["lines"],
				result["attack"]);
			return result["embers"] == earned + earned * percent / 100
				&& result["slag"] == campaign::slag_award(hole, true, true,
					result["stars"], 0) * (100 + percent) / 100;
		};
		now = dug(1);
		check("a dig on three stars is a step up",
			now["result"]["stars"] == 3 && from_to(now) == Move{1, 2}
				&& now["run"]["blaze"] == 2);
		check("at the start the pay is the pay", paid(now, 0));
		check("five over it, half as much again", paid(dug(6), 50),
			state()["result"].dump());
		check("under it, no less", paid(dug(0), 0));
		check("and twelve is the top", from_to(dug(12)) == Move{12, 12});

		// A strong hand in a fight.
		stand_on(gate, "difficulty mild\n");
		pilot(8);
		enter(gate.node);
		play();
		now = state();
		check("a foe beaten hollow is two steps", now["result"]["won"]
			== true && from_to(now) == Move{1, 3}
			&& now["run"]["blaze"] == 3);
		boot(10);
		check("written down", lit() == 3);
		pilot(-1);

		// The endless one is nobody's to move.
		const Stand ring = find_road(true, 6,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.depth == 0 && node.stage > 0
					&& campaign::stages()[static_cast<size_t>(node.stage)]
						.mode == 0;
			});
		stand_on(ring, "difficulty white\nrun_endless 1\nrun_ring 6\n"
			"run_lives 3\nbridge_blaze " + std::to_string(ring.seed)
			+ " 2 -1 0\n");
		const int height = bridge::blaze_of_ring(6, 0);
		now = enter(ring.node);
		check("the endless climb goes by its rings", now["run"]["blaze"]
				== height && now["room"]["blaze"] == height
			&& now["run"]["blazeStart"] == height);
		play();
		now = state();
		check("and a loss there moves nothing", now["result"]["won"]
				== false && now["result"]["blaze"].is_null()
			&& now["run"]["blaze"] == height);
		send("retry");
		send("leave_room");
		check("nor a walk out", lit() == height);

		// No road, no blaze.
		fresh();
		boot(4);
		now = send({{"cmd", "quick"}, {"mode", "sprint"}})["state"];
		check("a quick game has none", now["room"]["blaze"] == -1);
		bridge::Game game(root, 3);
		const auto ask = [&game] {
			return json::parse(game.call("{\"cmd\":\"state\"}"))["state"];
		};
		game.rehearse(1, campaign::kForged, {}, 12);
		check("a rehearsal is at its fire's own",
			ask()["room"]["blaze"] == 4);
		game.rehearse(1, campaign::kForged, {}, 12, 0);
		check("or at whatever it is told", ask()["room"]["blaze"] == 0);
		while (game.tick(500) == 500) {}
		check("and settles nothing", ask()["result"]["blaze"].is_null()
			&& ask()["run"].is_null());
	}

	// --- What a break does to the board. ----------------------------------
	{
		fresh();
		bridge::Game game(root, 3);
		// Nobody at the keys, so what is sent waits on a piece that takes
		// its time; and the rows that do come up burn, which breaks a
		// smash with no clear to eat the queue first.
		int pack = 0;
		while (std::string(campaign::stages()[static_cast<size_t>(pack)]
			.id) != "c2r1") {
			++pack;
		}
		const auto at = [&game] (const char* name) {
			return game.frame()[spots.at(name).first];
		};
		int broken = 0;
		int swept = 0;
		int smashed = 0;
		int dug = 0;
		bool even = true;
		bool clean = true;
		bool fed = true;
		bool drained = true;
		for (unsigned seed = 1; seed <= 24; ++seed) {
			game.rehearse(pack, campaign::kForged,
				{"hard_quench", "hard_quench", "breaker", "slow_burn"},
				seed, 6);
			int flow = 0;
			int pending = 0;
			const auto rubble = [&game] {
				return game.session()->sim().board().garbage_rows();
			};
			int owed = 0;
			int stood = rubble();
			while (game.tick(1) == 1) {
				bool broke = false;
				bool smash = false;
				int came = 0;
				int gone = 0;
				for (const json& event : json::parse(game.events())) {
					broke = broke || event["t"] == "broken";
					smash = smash || (event["t"] == "act"
						&& event["intent"] == "smash");
					came += event["t"] == "incoming"
						? event["rows"].get<int>() : 0;
					gone += event["t"] == "cancel"
						? event["rows"].get<int>() : 0;
					if (event["t"] == "broken") {
						owed = 4;
					}
					if (event["t"] == "swept") {
						// One row of it, and only ever for a break.
						even = even && owed > 0 && rubble() == stood - 1;
						--owed;
						++dug;
					}
				}
				stood = rubble();
				if (broke && at("phase") == 2) {
					++broken;
					swept += pending > 0 && gone > 0 ? 1 : 0;
					clean = clean && at("pending") == came;
					fed = fed && at("flow") >= 250;
				}
				if (smash && at("phase") == 2) {
					smashed += flow > 1 ? 1 : 0;
					drained = drained && at("flow") <= flow / 2 + 1;
				}
				flow = at("flow");
				pending = at("pending");
			}
		}
		check("a break empties the queue", broken > 0 && swept > 0
			&& clean, std::to_string(broken) + " " + std::to_string(swept));
		check("and burns rubble out from under the stack, four at most",
			dug > broken && even, std::to_string(dug));
		check("and puts a quarter on the gauge", fed);
		check("a smash that lands takes half of it", smashed > 0
			&& drained);
	}

	// --- Climbs from before the road was ten rows tall. -------------------
	{
		// The page is out there with these in it. Every one goes on up the
		// map it set out on, and finishes on it.
		const auto as_was = [] (const json& run,
				const std::vector<campaign::MapNode>& map) {
			const char* kinds[] = {"battle", "boss", "forge", "event",
				"miniboss"};
			bool same = run.is_object() && run["rows"] == 6
				&& run["map"].size() == map.size();
			for (size_t at = 0; same && at < map.size(); ++at) {
				const json& node = run["map"][at];
				same = node["kind"] == kinds[map[at].kind]
					&& node["stage"] == (map[at].stage < 0 ? ""
						: campaign::stages()[static_cast<size_t>(
							map[at].stage)].id)
					&& node["next"] == json(map[at].next)
					&& node["depth"] == map[at].depth
					&& node["lane"] == map[at].lane && node["rule"] == "";
			}
			return same;
		};
		std::string wrong;
		for (int chapter = 0; chapter < 3; ++chapter) {
			for (unsigned seed = 1; seed <= 40; ++seed) {
				const auto map = campaign::build_map(chapter, seed * 977u);
				std::vector<int> path;
				for (int depth = 0; depth < campaign::kMapDepth; ++depth) {
					std::string text = "stage c1s8 2\nstage c2s8 1\n"
						"difficulty forged\nrun_chapter "
						+ std::to_string(chapter) + "\nrun_seed "
						+ std::to_string(seed * 977u) + "\nrun_depth "
						+ std::to_string(depth) + "\nrun_embers 31\n"
						"run_lives 2\nrun_tempers bellows\n";
					for (size_t at = 0; at < path.size(); ++at) {
						text += (at == 0 ? "run_path " : ",")
							+ std::to_string(path[at])
							+ (at + 1 == path.size() ? "\n" : "");
					}
					fresh();
					write(save_file(), text);
					boot(5);
					const json run = state()["run"];
					bool same = as_was(run, map) && run["depth"] == depth
						&& run["embers"] == 31 && run["lives"] == 2
						&& run["tempers"] == json({"bellows"})
						&& run["place"] == chapter + 1;
					int on = -1;
					for (size_t at = 0; at < map.size(); ++at) {
						const bool open = map[at].depth == depth
							&& (depth == 0 || std::count(
								map[static_cast<size_t>(path.back())].next
									.begin(),
								map[static_cast<size_t>(path.back())].next
									.end(), static_cast<int>(at)) > 0);
						on = open ? static_cast<int>(at) : on;
						same = same && run["map"][at]["pickable"] == open;
					}
					if (!same) {
						wrong = std::to_string(chapter) + "/"
							+ std::to_string(seed) + "@"
							+ std::to_string(depth);
					}
					path.push_back(on);
				}
			}
		}
		check("a six-row save opens on its own map, at every height",
			wrong.empty(), wrong);
		wrong.clear();
		for (int ring = 0; ring < 9; ++ring) {
			fresh();
			write(save_file(), "difficulty white\nrun_seed 77\nrun_depth 0\n"
				"run_endless 1\nrun_ring " + std::to_string(ring) + "\n");
			boot(5);
			if (!as_was(state()["run"], campaign::build_endless_map(ring,
					77))) {
				wrong += std::to_string(ring) + " ";
			}
		}
		check("and an endless climb on its own rings", wrong.empty(), wrong);
		check("prices and all", [] {
			campaign::Run run;
			run.active = true;
			run.chapter = 1;
			run.seed = 9;
			run.depth = 3;
			fresh();
			write(save_file(), "run_chapter 1\nrun_seed 9\nrun_depth 3\n"
				"run_path 0,2,5\n");
			boot(5);
			return state()["run"]["oilCosts"]["hot"]
				== campaign::priced(temper::kHotOilCost, run);
		}());

		// The hand left on the table, as the old line says it.
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nbridge_owed 9\n");
		boot(1);
		json now = state();
		check("a hand owed on the old line is one card",
			now["draft"]["picks"] == 1 && now["draft"]["offers"].size() == 3
				&& now["draft"]["canReroll"] == false
				&& now["run"]["rows"] == 6
				&& send({{"cmd", "draft_take"}, {"at", 0}})["state"]["draft"]
					.is_null());

		// Closed on the way out of a forge, and carried on to the top.
		const Stand smithy = find_road(false, 0,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.kind == 2;
			});
		stand_on(smithy, "difficulty mild\n");
		send({{"cmd", "enter_node"}, {"node", smithy.node}});
		send("forge_draw");
		check("the old climb writes no road line", slurp(save_file())
			.find("bridge_road") == std::string::npos);
		boot(6);
		now = state();
		const int height = static_cast<int>(smithy.path.size()) + 1;
		check("a tab closed in a forge comes out of it with the hand",
			now["visit"].is_null() && now["run"]["depth"] == height
				&& now["draft"]["offers"].size() == 3
				&& as_was(now["run"], campaign::build_map(0, smithy.seed)));
		pilot(7);
		json last;
		for (int step = 0; step < 200 && !now["run"].is_null(); ++step) {
			boot(100 + static_cast<unsigned>(step));
			pilot(7);
			now = state();
			if (!now["draft"].is_null()) {
				now = send("draft_skip")["state"];
				continue;
			}
			for (const json& node : now["run"]["map"]) {
				if (node["pickable"] == true) {
					send({{"cmd", "enter_node"}, {"node", node["at"]}});
					break;
				}
			}
			play();
			now = state();
			last = now["result"].is_null() ? last : now["result"];
		}
		check("and ends where a six-row climb ends", last["runWon"] == true
			&& last["verdict"]["rows"] == 6, last.dump());

		// Somebody else's line says nothing about this climb.
		fresh();
		write(save_file(), "run_chapter 0\nrun_seed 9\nrun_depth 1\n"
			"run_path 0\nbridge_road 8 10 1\n");
		boot(1);
		check("nor does another climb's line move it",
			as_was(state()["run"], campaign::build_map(0, 9)));
		wrong.clear();
		for (const char* line : {"bridge_road", "bridge_road 9",
				"bridge_road 9 6 0", "bridge_road 9 ten 1",
				"bridge_road 9 10"}) {
			fresh();
			write(save_file(), std::string("run_chapter 0\nrun_seed 9\n")
				+ line + "\n");
			boot(1);
			if (!as_was(state()["run"], campaign::build_map(0, 9))) {
				wrong += std::string(line) + "; ";
			}
		}
		check("nor one that is broken", wrong.empty(), wrong);
	}

	// --- The ten-row road, written down. ----------------------------------
	{
		fresh();
		boot(31);
		json now = send({{"cmd", "new_run"}, {"chapter", 0},
			{"difficulty", 1}})["state"];
		check("a new climb is ten rows", now["run"]["rows"] == 10
			&& now["run"]["place"] == 1
			&& slurp(save_file()).find(" 10 1\n") != std::string::npos);
		boot(32);
		check("over a reboot as well", state()["run"] == now["run"]);
		send("abandon_run");
		check("and its line goes with it", slurp(save_file())
			.find("bridge_road") == std::string::npos);
		write(save_file(), "stage c1b2 1\nstage c2s8 1\n");
		boot(33);
		send({{"cmd", "new_run"}, {"chapter", 1}, {"difficulty", 1}});
		check("a boss beaten is written down too", slurp(save_file())
			.find(" 10 0\n") != std::string::npos
			&& state()["run"]["place"] == 2);
		send("abandon_run");
		now = send({{"cmd", "new_run"}, {"chapter", 0}, {"difficulty", 1},
			{"endless", true}})["state"];
		bool newer = false;
		for (const json& node : now["run"]["map"]) {
			newer = newer || node["rule"] != "" || node["kind"] == "elite";
		}
		check("a new endless climb has the newer rooms, in six rows",
			newer && now["run"]["rows"] == 6);
		boot(34);
		check("and keeps them", state()["run"] == now["run"]);

		// High up, where the older reader cuts the depth down.
		const Stand top = find_door(0, false, [] (const bridge::Door& door) {
			return door.kind == bridge::RoomKind::Boss;
		});
		stand_on(top, "difficulty forged\n" + road_line(top));
		now = state();
		check("nine rows up is nine rows up", now["run"]["depth"] == 9
			&& now["run"]["map"][static_cast<size_t>(top.node)]["pickable"]
				== true);
		campaign::Run six;
		six.active = true;
		six.depth = 5;
		check("at the price of the sixth of six",
			now["run"]["oilCosts"]["frost"]
				== campaign::priced(temper::kFrostOilCost, six));
		// Paths nobody could have walked.
		Stand bad = top;
		std::swap(bad.path[2], bad.path[3]);
		stand_on(bad, road_line(top));
		const bool crooked_path = state()["run"].is_null();
		bad = top;
		bad.path.push_back(top.node);
		stand_on(bad, road_line(top));
		const bool finished = state()["run"].is_null();
		bad = top;
		bad.path[8] = 900;
		stand_on(bad, road_line(top));
		check("a path the road does not have is no climb", crooked_path
			&& finished && state()["run"].is_null());
		// A grade is on the road's scale, and told in its rows.
		stand_on(top, "difficulty white\nrun_seconds 900\nrun_deaths 1\n"
			+ road_line(top));
		now = send("abandon_run")["state"];
		check("given up, it is over", now["run"].is_null());
		stand_on(top, "difficulty white\nrun_lives 0\nrun_seconds 900\n"
			+ road_line(top));
		pilot(-1);
		send({{"cmd", "enter_node"}, {"node", top.node}});
		const json fell = send("leave_room")["state"]["result"];
		six.difficulty = campaign::kWhite;
		six.seconds = 540;
		six.deaths = 1;
		check("nine rows are graded as five and told as nine",
			fell["verdict"]["rows"] == 9 && fell["verdict"]["seconds"] == 900
				&& fell["verdict"]["score"]
					== campaign::grade_run(six, false).score
				&& fell["verdict"]["grade"]
					== campaign::grade_run(six, false).grade,
			fell.dump());
	}

	// --- The newer rooms, each played to its end. -------------------------
	{
		using bridge::RoomKind;
		using bridge::Rule;
		const auto pay = [] (const json& told, int percent) {
			return temper::embers_of(told["result"]["lines"],
				told["result"]["attack"]) * percent / 100;
		};
		const auto walk = [&] (RoomKind kind, const std::string& extra,
				Rule rule = Rule::None) {
			const Stand door = find_door(0, false,
				[&] (const bridge::Door& at) {
					return at.kind == kind
						&& (rule == Rule::None ? at.rule == Rule::None
								|| kind == RoomKind::Elite
							: at.rule == rule);
				});
			stand_on(door, extra + road_line(door));
			pilot(8);
			return send({{"cmd", "enter_node"}, {"node", door.node}})
				["state"];
		};
		const auto left = [] {
			return send("leave_room")["state"];
		};

		// A crown: two cards out of one hand, whatever the tab does.
		json now = walk(RoomKind::Elite, "difficulty mild\n");
		check("an elite is one of the chapter's, under a rule",
			now["room"]["kind"] == "elite" && now["room"]["rule"] != ""
				&& now["room"]["place"] == 1 && now["room"]["role"] == "room"
				&& now["room"]["foes"].size() == 1
				&& holds(now["room"]["foes"][0]["traits"], "crowned")
				&& now["room"]["queue"].empty(), now["room"].dump());
		const std::string crown_rule = now["room"]["rule"];
		play();
		now = state();
		check("and pays its rule's share", now["result"]["won"] == true
			&& now["result"]["embers"] == pay(now,
				crown_rule == "dark" ? 200 : 125), now["result"].dump());
		now = left();
		const json hand = now["draft"]["offers"];
		check("and two cards", now["draft"]["picks"] == 2
			&& hand.size() == 3);
		boot(41);
		check("both still there after a reload",
			state()["draft"]["picks"] == 2
				&& state()["draft"]["offers"] == hand);
		now = send({{"cmd", "draft_take"}, {"at", 1}})["state"];
		const json rest = now["draft"];
		check("one taken, one to take", rest["picks"] == 1
			&& rest["offers"] == json({hand[0], hand[2]})
			&& rest["canReroll"] == false && rest["skipPays"] == 0);
		boot(42);
		now = state();
		check("and that one after a reload, from the same hand",
			now["draft"]["picks"] == 1
				&& now["draft"]["offers"] == rest["offers"]
				&& now["draft"]["canReroll"] == false
				&& now["draft"]["skipPays"] == 0
				&& refused(send("draft_reroll"), "not_now"));
		now = send({{"cmd", "draft_take"}, {"at", 0}})["state"];
		check("then it is closed", now["draft"].is_null()
			&& now["run"]["tempers"] == json({hand[1], hand[0]}));
		boot(43);
		check("for good", state()["draft"].is_null()
			&& state()["run"]["tempers"].size() == 2);
		// With a third bought on top, the whole hand goes.
		const Stand crown = find_door(0, false,
			[] (const bridge::Door& door) {
				return door.kind == RoomKind::Elite;
			});
		Stand past = crown;
		past.path.push_back(crown.node);
		stand_on(past, "run_embers 400\n" + road_line(crown)
			+ "bridge_owed " + std::to_string(crown.seed) + " 2\n");
		send("draft_extra");
		for (int taken = 0; taken < 3; ++taken) {
			boot(44);
			if (taken == 0) {
				// Not paid for until the first card is in the hand.
				check("a pick bought and not used is not charged",
					state()["draft"]["picks"] == 2
						&& state()["run"]["embers"] == 400);
				send("draft_extra");
			}
			send({{"cmd", "draft_take"}, {"at", 0}});
		}
		std::set<std::string> each;
		const json all = state()["run"]["tempers"];
		for (const json& id : all) {
			each.insert(id);
		}
		check("three out of three, over three reloads", each.size() == 3
			&& state()["draft"].is_null(), all.dump());
		// A hand paid for is the hand that comes back, and what was bought
		// with it is not for sale again.
		stand_on(past, "run_embers 400\n" + road_line(crown)
			+ "bridge_owed " + std::to_string(crown.seed) + " 2\n");
		send("draft_reroll");
		send("draft_reroll");
		send("draft_extra");
		send({{"cmd", "draft_take"}, {"at", 0}});
		const json mine = state();
		boot(44);
		check("a hand rolled again is still that hand after a reload",
			state()["draft"] == mine["draft"]
				&& state()["run"]["embers"] == mine["run"]["embers"]
				&& mine["draft"]["picks"] == 2
				&& refused(send("draft_extra"), "not_now"),
			state()["draft"].dump() + " " + mine["draft"].dump());

		// Five of them, one after another.
		now = walk(RoomKind::Rush, "difficulty mild\n");
		check("a rush says who is behind the first",
			now["room"]["kind"] == "rush" && read("wave") == 0
				&& now["room"]["queue"].size() == 4
				&& now["room"]["queue"][0]["maxHp"] > 0
				&& now["room"]["foes"][0]["key"] == now["room"]["stage"],
			now["room"].dump());
		shaped("FoeInfo", now["room"]["queue"][0]);
		const json company = now["room"];
		auto count = play();
		now = state();
		check("and is won when the last of them is down",
			now["result"]["won"] == true
				&& count["next"] == 4 && count["down"] == 5
				&& read("wave") == 4,
			now["result"].dump());
		check("and is told the same from beginning to end",
			now["room"]["queue"] == company["queue"]
				&& now["room"]["foes"] == company["foes"]);
		check("half as much again, on the frame as on the result",
			now["result"]["embers"] == pay(now, 150)
				&& read("embers") == now["result"]["embers"]);
		check("one card, like any other room", left()["draft"]["picks"]
			== 1);

		// Against the clock.
		now = walk(RoomKind::Bomb, "difficulty mild\n");
		const int par = now["room"]["par"];
		const int fuse = std::max(25, par) * 50;
		check("a bomb is set to the room's par", par > 0
			&& read("timer") == fuse && read("timerTotal") == fuse);
		play();
		now = state();
		const bool quick = now["result"]["seconds"].get<double>() * 100.
			<= fuse;
		check("and pays double for the first half of it",
			now["result"]["won"] == true
				&& now["result"]["embers"] == pay(now, quick ? 200 : 100),
			now["result"].dump());
		check("it had a place around it", read("device") >= 0);
		// Left to itself it goes off, for its blaze's worth of rows, and
		// counts again from less.
		now = walk(RoomKind::Bomb, "difficulty mild\n");
		pilot(-1);
		int boomed = 0;
		int again = 0;
		for (int at = 0; at < 50 * 200 && fc_tick(1) == 1 && !boomed;
				++at) {
			for (const json& event : drain()) {
				boomed = event["t"] == "boom" ? event["rows"].get<int>()
					: boomed;
			}
			again = read("timerTotal");
		}
		check("a bomb nobody stops goes off", boomed == 3 && again > 0
			&& again < std::max(25, now["room"]["par"].get<int>()) * 50,
			std::to_string(boomed) + " " + std::to_string(again));

		// Under a rule both count, added up before anything is rounded.
		now = walk(RoomKind::Rush, "difficulty mild\n", Rule::Combo);
		play();
		now = state();
		check("a rule's quarter goes on top", now["room"]["rule"] == "combo"
			&& (now["result"]["won"] == false
				|| now["result"]["embers"] == temper::embers_of(
					now["result"]["lines"], now["result"]["attack"])
						* (100 + 25 + 50) / 100),
			now["result"].dump());

		// The vault, by a strong hand, by nobody, and walked out of.
		const auto opened = [&] (const std::string& extra, int rank) {
			walk(RoomKind::Vault, extra);
			pilot(rank);
			return state();
		};
		now = opened("difficulty white\nrun_lives 0\nrun_oils hot\n", 8);
		check("a vault has no stage and is no fight to lose",
			now["room"]["stage"] == "vault" && now["room"]["kind"] == "vault"
				&& now["room"]["goal"] == "fight" && now["room"]["par"] == 0
				&& now["room"]["rule"] == "" && now["room"]["role"] == "room"
				&& read("timer") == bridge::kVaultFrames
				&& read("board", 210) == -1);
		check("and wastes no oil", now["run"]["oils"] == json({"hot"}));
		for (const json& node : now["run"]["map"]) {
			if (node["kind"] == "vault") {
				check("nor is it anybody's on the map", node["stage"]
					== "vault" && node["goal"] == "fight"
					&& node["rule"] == "");
				break;
			}
		}
		const int depth = now["run"]["depth"];
		const int blaze = now["run"]["blaze"];
		const int lit = now["run"]["blaze"].get<int>()
			- now["run"]["blazeStart"].get<int>();
		const auto paid_for = [depth] (int layers, bool laden) {
			campaign::Run six;
			six.active = true;
			six.depth = depth * 6 / 10;
			return campaign::priced(10, six) * (layers < 1 ? 0
				: layers == 3 && laden ? 2 : 1);
		};
		const auto settled = [&] (const json& told, bool hot) {
			const json& result = told["result"];
			const int layers = result["vault"]["layers"];
			json oils = hot ? json({"hot"}) : json::array();
			if (layers == 3) {
				oils.push_back(result["vault"]["oil"]);
			}
			return result["won"] == true && result["stars"] == 0
				&& result["slag"] == 0 && result["blaze"].is_null()
				&& result["runOver"] == false && result["canRetry"] == false
				&& result["stage"] == "vault"
				&& result["embers"] == paid_for(layers, false)
				&& read("embers") == result["embers"]
				&& told["run"]["embers"] == result["embers"]
				&& told["run"]["depth"] == depth + 1
				&& told["run"]["blaze"] == blaze && lit == 0
				&& told["run"]["deaths"] == 0
				&& told["run"]["oils"] == oils
				&& (layers == 3) == (result["vault"]["oil"] != "")
				&& told["run"]["owed"] == (layers >= 2)
				&& read("phase") == 3 && told["stars"].empty();
		};
		play();
		now = state();
		shaped("ResultState", now["result"]);
		check("a strong hand has all three layers off",
			now["result"]["vault"]["layers"] == 3);
		check("what comes off it is kept", settled(now, true),
			now["result"].dump());
		check("the oil is the other one", now["result"]["vault"]["oil"]
			== (now["result"]["vault"]["layers"] == 3 ? "frost" : ""));
		const bool card = now["result"]["vault"]["layers"] >= 2;
		now = left();
		check("two layers are a card", now["draft"].is_null() != card);
		boot(45);
		check("and it is all written down",
			state()["run"]["depth"] == depth + 1
				&& state()["draft"].is_null() != card);
		now = opened("difficulty white\nrun_lives 0\n", -1);
		check("a vault does nothing, and says so", read("foeIntent") == -1
			&& read("foeMaxHp") == now["room"]["foes"][0]["maxHp"]);
		play();
		check("nobody at the keys, and still nobody loses",
			settled(state(), false)
				&& state()["result"]["vault"]["layers"] == 0, state()["result"].dump());
		opened("difficulty white\nrun_lives 0\n", -1);
		fc_tick(30);
		now = send("leave_room")["state"];
		check("walked out of, it is over and costs nothing",
			now["phase"] == "result" && settled(now, false)
				&& now["result"]["vault"]["layers"] == 0);
		opened("difficulty white\nrun_lives 0\n", -1);
		now = send("retry")["state"];
		check("and there is no second go at one", now["phase"] == "result"
			&& settled(now, false) && refused(send("retry"), "not_now"));
		opened("difficulty white\nrun_oils hot,frost\n", 8);
		play();
		now = state();
		check("with both oils on, the last layer pays instead",
			now["result"]["vault"]["oil"] == ""
				&& now["run"]["oils"] == json({"hot", "frost"})
				&& now["result"]["embers"] == paid_for(
					now["result"]["vault"]["layers"], true),
			now["result"].dump());
		pilot(-1);
	}

	// --- What the place does. ---------------------------------------------
	{
		const char* ids[] = {"lightning", "crucible", "heart"};
		std::string wrong;
		bool stoked = false;
		for (int chapter = 0; chapter < 3; ++chapter) {
			fresh();
			bridge::Game game(root, 3);
			const auto at = [&game] (const char* name) {
				return game.frame()[spots.at(name).first];
			};
			game.rehearse(campaign::chapter_base(chapter),
				campaign::kMild, {}, 12);
			const int due = at("device");
			int struck = 0;
			for (int frame = 0; frame < kRoomCountdown + due + 2
					&& struck == 0; ++frame) {
				const int flow = at("flow");
				game.tick(1);
				for (const json& event : json::parse(game.events())) {
					if (event["t"] == "device") {
						++struck;
						stoked = stoked || (chapter == 2
							&& at("flow") == flow + 100);
						if (event["id"] != ids[chapter]) {
							wrong += event.dump();
						}
					}
				}
			}
			if (due != bridge::kDeviceFrames || struck != 1) {
				wrong += std::to_string(chapter) + ": "
					+ std::to_string(due) + " " + std::to_string(struck)
					+ "; ";
			}
		}
		check("each place strikes in its own way, on its time",
			wrong.empty(), wrong);
		check("and the heart puts a tenth on the gauge", stoked);
		boot(1);
		send({{"cmd", "quick"}, {"mode", "sprint"}});
		check("a quick game is nowhere in particular",
			state()["room"]["place"] == 0 && read("device") == -1
				&& read("timer") == -1
				&& state()["room"]["kind"] == "battle");
	}

	// --- The rules that are the board's. ----------------------------------
	{
		using bridge::RoomKind;
		using bridge::Rule;
		fresh();
		bridge::Game game(root, 3);
		const auto at = [&game] (const char* name) {
			return game.frame()[spots.at(name).first];
		};
		const auto rules = [&game] {
			return game.session()->sim().config();
		};
		const auto play_under = [&game] (int stage, Rule rule) {
			game.rehearse(stage, campaign::kForged, {}, 12, -1,
				RoomKind::Battle, rule);
		};
		play_under(1, Rule::None);
		const SimConfig plain = rules();
		check("no rule, nothing said", at("dim") == 0 && at("heavy") == 0
			&& at("holdBarred") == 0);
		play_under(1, Rule::Dark);
		check("a dark room is dark", at("dim") == 1);

		play_under(1, Rule::Bellows);
		check("bellows fill it twice as fast",
			rules().flow_gain_line == 2. * plain.flow_gain_line
				&& rules().flow_gain_attack == 2. * plain.flow_gain_attack
				&& rules().flow_ignite == plain.flow_ignite);

		play_under(1, Rule::NoHold);
		const auto spawned = [&] {
			while (at("form") < 0 && game.tick(1) == 1) {}
		};
		game.tick(kRoomCountdown + 1);
		spawned();
		game.key(static_cast<int>(Key::Hold), true);
		game.tick(1);
		game.key(static_cast<int>(Key::Hold), false);
		game.tick(1);
		check("a room with no hold has none", at("holdBarred") == 1
			&& at("hold") == -1);
		play_under(1, Rule::None);
		game.tick(kRoomCountdown + 1);
		spawned();
		game.key(static_cast<int>(Key::Hold), true);
		game.tick(1);
		check("and any other has", at("holdBarred") == 0
			&& at("hold") >= 0);

		// c1s5's foe leans on the well too, and it is no heavier for it.
		int joints = 0;
		while (std::string(campaign::stages()[static_cast<size_t>(joints)]
			.id) != "c1s5") {
			++joints;
		}
		play_under(joints, Rule::Heavy);
		const int weight = std::max(6, plain.fall_delay / 2);
		bool steady = rules().fall_delay == weight;
		int leaned = 0;
		while (game.tick(1) == 1) {
			steady = steady && rules().fall_delay == weight
				&& at("heavy") == 1;
			leaned += game.encounter()->imposing(bridge::Intent::Heavy);
		}
		check("heavy air is twice as heavy, and never more",
			steady && leaned > 0 && weight < plain.fall_delay);
	}

	// --- What the foes do to the board. -----------------------------------
	{
		// Straight into the rooms that meddle, with nobody playing: every
		// hold must show on the frame, one at a time, and leave no trace.
		const char* flags[] = {"dim", "fog", "holdBarred", "heavy",
			"coldIron", "sealed"};
		const std::map<std::string, std::set<std::string>> want{
			{"c1s8", {"sealed", "dim"}}, {"c1m1", {"holdBarred"}},
			{"c1m2", {"heavy"}}, {"c2m1", {"coldIron"}},
			{"c2s7", {"fog"}}, {"c1s5", {"heavy"}}};
		for (const auto& [id, expected] : want) {
			fresh();
			bridge::Game game(root, 3);
			int index = 0;
			while (campaign::stages()[static_cast<size_t>(index)].id
				!= id) {
				++index;
			}
			if (id == "c1s8") {
				// Its lamps go out in the second phase, and nobody gets
				// there by standing still.
				game.call("{\"cmd\":\"autopilot\",\"rank\":2}");
			}
			game.rehearse(index, campaign::kForged, {}, 12);
			const auto at = [&game] (const char* name) {
				return game.frame()[spots.at(name).first];
			};
			std::map<std::string, int> base;
			for (const char* flag : flags) {
				base[flag] = at(flag);
			}
			std::set<std::string> met;
			bool alone = true;
			bool clean = true;
			bool barred = true;
			while (game.tick(1) == 1) {
				if (at("phase") > 2) {
					break;      // Over, and nobody left to lift anything.
				}
				std::set<std::string> up;
				for (const char* flag : flags) {
					if (at(flag) != base[flag]) {
						up.insert(flag);
					}
				}
				alone = alone && up.size() <= 1;
				met.insert(up.begin(), up.end());
				// A wall may be late, waiting on a piece. It may never
				// outstay the hold.
				clean = clean && (game.encounter()->imposing()
					|| up.empty());
				if (up.count("holdBarred") == 1 && at("form") >= 0) {
					const int held = at("hold");
					game.key(static_cast<int>(Key::Hold), true);
					game.key(static_cast<int>(Key::Hold), false);
					game.tick(1);
					barred = barred && at("hold") == held;
				}
				const int gravity = game.session()->sim().config()
					.fall_delay;
				clean = clean && gravity > 0;
			}
			check(id + " holds what it should", std::includes(met.begin(),
				met.end(), expected.begin(), expected.end()), listed(met));
			check(id + " one thing at a time, and puts it back",
				alone && clean && barred);
		}
		// A pack: three foes, and the player's to aim at.
		fresh();
		bridge::Game game(root, 3);
		int index = 0;
		while (std::string(campaign::stages()[static_cast<size_t>(index)]
			.id) != "c2r1") {
			++index;
		}
		game.rehearse(index, campaign::kMild, {}, 12);
		const json aimed = json::parse(game.call(
			"{\"cmd\":\"aim\",\"foe\":2}"));
		check("a raid is three foes and an aim", aimed["ok"] == true
			&& aimed["state"]["room"]["foes"].size() == 3
			&& game.frame()[spots.at("target").first] == 2
			&& json::parse(game.call("{\"cmd\":\"aim\",\"foe\":3}"))["error"]
				== "bad_args");
		// Every Twist must not cost the player the spins it promises.
		game.rehearse(4, campaign::kMild, {"every_twist"}, 12);
		const int rule = game.session()->sim().config().spin_rule;
		index = 0;
		while (std::string(campaign::stages()[static_cast<size_t>(index)]
			.id) != "c2s3") {
			++index;
		}
		game.rehearse(index, campaign::kMild, {"every_twist"}, 12);
		check("Every Twist leaves the room its own spin rule", rule == 2
			&& game.session()->sim().config().spin_rule == 3);
		// Rooms with nobody in them.
		game.rehearse(2, campaign::kMild, {}, 12);
		const json dig = json::parse(game.call("{\"cmd\":\"state\"}"));
		check("a dig has no foes", dig["state"]["room"]["foes"].empty()
			&& dig["state"]["room"]["goal"] == "dig"
			&& game.frame()[spots.at("foeCount").first] == 0
			&& game.frame()[spots.at("goalTotal").first] == 10);
	}

	// --- The Anvil. -------------------------------------------------------
	{
		fresh();
		write(save_file(), "slag 400\nstage c1s1 1\nsomething new\n");
		boot(2);
		check("a level bought", send({{"cmd", "anvil_buy"},
			{"id", "wick"}})["state"]["slag"] == 375);
		const json now = send({{"cmd", "anvil_buy"},
			{"id", "tool_shear"}})["state"];
		check("the first tool bought is carried", now["tool"] == "tool_shear"
			&& refused(send({{"cmd", "anvil_buy"}, {"id", "tool_shear"}}),
				"not_now"));
		check("it can be put down and picked up", send({{"cmd",
				"tool_equip"}, {"id", ""}})["state"]["tool"] == ""
			&& send({{"cmd", "tool_equip"}, {"id", "tool_shear"}})
				["state"]["tool"] == "tool_shear");
		boot(3);
		check("and it is all there after a reboot, strangers included",
			state()["slag"] == 285 && state()["tool"] == "tool_shear"
				&& slurp(save_file()).find("something new")
					!= std::string::npos);

		const Stand gate = find_road(false, 0,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.depth == 0 && node.stage == 1;
			});
		stand_on(gate, "forge tool_shear 1\ntool tool_shear\n"
			"stage c1s1 1\nrun_oils hot\n");
		send({{"cmd", "enter_node"}, {"node", gate.node}});
		check("oil is spent at the door",
			state()["run"]["oils"].empty());
		check("no tool in the countdown", read("tool") == 1
			&& refused(send("use_tool"), "not_now"));
		fc_tick(70);
		drain();
		check("one charge", send("use_tool")["ok"] == true
			&& read("tool") == 2 && refused(send("use_tool"), "not_now"));
		check("told", [] {
			for (const json& event : drain()) {
				if (event["t"] == "tool") {
					return event["ok"] == true
						&& event["id"] == "tool_shear";
				}
			}
			return false;
		}());
	}

	// --- Who is shown the keys. -------------------------------------------
	{
		const auto told = [] (const json& command) {
			const json now = send(command)["state"];
			const bool hints = now["room"]["hints"];
			send("leave_room");
			return hints;
		};
		const json sprint{{"cmd", "quick"}, {"mode", "sprint"}};
		fresh();
		boot(5);
		bool every = true;
		for (const char* mode : {"daily", "sprint", "endless", "rising",
				"dig", "bunker", "duel"}) {
			every = every && told({{"cmd", "quick"}, {"mode", mode}});
		}
		check("the first game shows the keys, whichever it is", every);
		boot(6);
		check("walking out of one teaches nobody", told(sprint)
			&& state()["firstRun"] == true);
		pilot(6);
		send({{"cmd", "quick"}, {"mode", "dig"}});
		play();
		check("a retry after a game on record has no hints",
			send("retry")["state"]["room"]["hints"] == false);
		send("leave_room");
		boot(7);
		check("nor has the next one, reload or not", !told(sprint));
		check("and Start still means the first room",
			state()["firstRun"] == true
				&& send("first_run")["state"]["room"]["stage"] == "c1s1"
				&& state()["room"]["hints"] == true);
		boot(8);
		check("until there is a climb to go back to",
			state()["firstRun"] == false && !state()["run"].is_null());
		send("abandon_run");
		check("given up with nothing won, it is the first room again",
			state()["firstRun"] == true);
		fresh();
		write(save_file(), "stage c1s1 1\n");
		boot(9);
		check("one star ends all of it", state()["firstRun"] == false
			&& !told(sprint));
	}

	// --- A key between two frames, and a curse that got at it. ------------
	{
		fresh();
		boot(12);
		send({{"cmd", "quick"}, {"mode", "endless"}});
		check("the clock stops at the end of the frame",
			fc_run(7) == 7 && fc_run(100) == 13 && read("countdown") == 59);
		fc_tick(kRoomCountdown);
		while (read("form") < 0) {
			fc_tick(1);
		}
		fc_run(3);
		const int frame = read("frame");
		const int first = read("form");
		const auto down = [] (Key key) {
			fc_key(static_cast<int>(key), 1);
			fc_key(static_cast<int>(key), 0);
		};
		drain();
		down(Key::Hard);
		const std::vector<json> told = drain();
		check("a drop between two frames is a lock and the next piece",
			told.size() >= 2 && told[told.size() - 2]["t"] == "lock"
				&& told[told.size() - 2]["form"] == first
				&& told.back()["t"] == "spawn"
				&& read("form") == told.back()["form"]
				&& read("pieces") == 1 && read("frame") == frame,
			json(told).dump() + " " + std::to_string(first));
		check("and the clock goes on from where it was", fc_run(100) == 17);
		fc_key(static_cast<int>(Key::Soft), 1);
		check("a held soft drop can be seen", read("soft") == 1);
		fc_key(static_cast<int>(Key::Soft), 0);
		check("and let go", read("soft") == 0);

		bridge::Game game(root, 5);
		std::map<std::string, int> spots;
		const json layout = json::parse(game.layout());
		for (const auto& [name, where] : layout.items()) {
			spots[name] = where["at"];
		}
		game.rehearse(1, campaign::kForged,
			{"turning_rack", "sticky_tongs", "loose_ratchet"}, 3, 0);
		game.tick(kRoomCountdown + 1);
		const auto at = [&] (const char* name) {
			return game.frame()[spots.at(name)];
		};
		std::map<std::string, int> owned;
		std::string wrong;
		int turns = 0;
		int holds = 0;
		const auto tap = [&] (Key key) {
			const int box = at("hold");
			game.events();
			game.key(static_cast<int>(key), true);
			game.key(static_cast<int>(key), false);
			bool cleared = false;
			std::map<std::string, int> now;
			for (const json& event : json::parse(game.events())) {
				cleared = cleared || event["t"] == "clear";
				if (event["t"] == "proc") {
					++now[event["card"].get<std::string>()];
				}
			}
			for (const auto& [card, times] : now) {
				owned[card] += times;
			}
			if (key == Key::Hard && (cleared && box >= 0)
					!= (now["turning_rack"] == 1)) {
				wrong = "a clear with something in the box";
			}
			if (key == Key::Hard && box != at("hold")
					&& now["turning_rack"] != 1) {
				wrong = "the box changed and nobody said so";
			}
			if (key == Key::Hold) {
				if (now["sticky_tongs"] != (++holds % 4 == 0)) {
					wrong = "a hold that stuck";
				}
			}
			if (key == Key::Cw && now["loose_ratchet"] != (++turns % 3 == 0)) {
				wrong = "a turn too far";
			}
		};
		// Rows filled by a planner's own hand would never be cursed: it types
		// past the curses. So a flat stack by hand, over and over.
		for (int piece = 0; piece < 400 && at("phase") == 2
				&& (owned["turning_rack"] < 1 || owned["sticky_tongs"] < 1
					|| owned["loose_ratchet"] < 1); ++piece) {
			const Sim& sim = game.session()->sim();
			int best = 1 << 20;
			int state = 0;
			int col = 0;
			for (int turned = 0; turned < 4; ++turned) {
				for (int x = -2; x < kWidth; ++x) {
					Piece one{sim.piece().form, turned, x, 1};
					if (sim.board().collides(one)) {
						continue;
					}
					one = sim.board().dropped(one);
					Board after = sim.board();
					after.paste(one);
					int cost = 0;
					for (int c = 0; c < kWidth; ++c) {
						bool roof = false;
						for (int y = 0; y < kHeight; ++y) {
							const bool full = after.at(c, y) >= 0;
							cost += full ? (kHeight - y) : roof ? 60 : 0;
							roof = roof || full;
						}
					}
					if (cost < best) {
						best = cost;
						state = turned;
						col = x;
					}
				}
			}
			if (piece % 5 == 0) {
				tap(Key::Hold);
				continue;
			}
			for (int i = 0; i < 8 && at("pieceState") != state; ++i) {
				tap(Key::Cw);
			}
			for (int i = 0; i < 12; ++i) {
				const int x = game.session()->sim().piece().x;
				if (x != col) {
					tap(x < col ? Key::Right : Key::Left);
				}
			}
			tap(Key::Hard);
			game.run(20);
			game.run(20);
		}
		check("a curse says so every time it gets at the hands",
			wrong.empty() && owned["turning_rack"] > 0
				&& owned["sticky_tongs"] > 0 && owned["loose_ratchet"] > 0,
			wrong + " " + json(owned).dump());
	}

	// --- The hand, changed over a paused board. ---------------------------
	{
		const auto hand = [] (int das, int arr, int sdf, int are) {
			return json{{"cmd", "handling"}, {"handling", {{"das", das},
				{"arr", arr}, {"dcd", 0}, {"sdf", sdf}, {"are", are}}}};
		};
		const auto wall = [] () {
			fc_key(static_cast<int>(Key::Left), 1);
			int frames = 0;
			while (read("pieceCells") > 0 && read("pieceCells", 2) > 0
				&& read("pieceCells", 4) > 0 && read("pieceCells", 6) > 0
				&& frames < 200) {
				fc_tick(1);
				++frames;
			}
			fc_key(static_cast<int>(Key::Left), 0);
			fc_tick(1);
			return frames;
		};
		const auto next_piece = [] () {
			fc_key(static_cast<int>(Key::Hard), 1);
			fc_key(static_cast<int>(Key::Hard), 0);
			do {
				fc_tick(1);
			} while (read("form") < 0);
		};
		fresh();
		boot(12);
		send(hand(400, 100, 6, 0));
		send({{"cmd", "quick"}, {"mode", "endless"}});
		fc_tick(kRoomCountdown);
		while (read("form") < 0) {
			fc_tick(1);
		}
		const int slow = wall();
		next_piece();
		send({{"cmd", "pause"}, {"on", true}});
		send(hand(60, 0, 40, 0));
		send({{"cmd", "pause"}, {"on", false}});
		const int quick = wall();
		check("a new hand is on the board in play", slow == 25 && quick == 3,
			std::to_string(slow) + " then " + std::to_string(quick));
		const int pieces = read("pieces");
		fc_key(static_cast<int>(Key::Soft), 1);
		fc_tick(2);
		fc_key(static_cast<int>(Key::Soft), 0);
		bool down = true;
		for (int i = 0; i < 8; ++i) {
			down = down && read("pieceCells", i) == read("ghostCells", i);
		}
		check("soft drop with it", down && read("pieces") == pieces);

		// What a card or a room did to the fall is not the hand's to undo.
		bridge::Game game(root, 3);
		game.rehearse(1, campaign::kMild, {"counterweight", "glass_edge"},
			12);
		const SimConfig before = game.session()->sim().config();
		game.call(hand(60, 0, 20, 100).dump());
		SimConfig after = game.session()->sim().config();
		check("and nothing of a card's goes with it",
			after.das_ms == 60 && after.arr_ms == 0 && after.sdf == 20
				&& after.are_ms == 100
				&& after.fall_delay == before.fall_delay
				&& after.attack_scale == before.attack_scale
				&& after.keep_charge);

		// The rival sat down to the old rules and keeps them, next round too.
		const auto rounds = [&hand] (int are) {
			boot(31);
			send(hand(140, 30, 20, 0));
			send({{"cmd", "quick"}, {"mode", "duel"}, {"rank", 7},
				{"firstTo", 2}});
			bool over = false;
			for (int i = 0; i < 50 * 300 && !over; ++i) {
				fc_tick(1);
				for (const json& event : drain()) {
					over = over || event["t"] == "round";
				}
			}
			send(hand(140, 30, 20, are));
			std::vector<int> boards;
			for (int i = 0; i < 450; ++i) {
				fc_tick(1);
				for (int cell = 0; cell < 220; ++cell) {
					boards.push_back(read("duelBoard", cell));
				}
			}
			const bool second = read("duelWins", 1) == 1;
			send("leave_room");
			return second && over ? boards : std::vector<int>{};
		};
		const std::vector<int> still = rounds(0);
		check("a duel's rival plays on as it was", !still.empty()
			&& still == rounds(500));
		boot(1);
		send(hand(167, 33, 6, 0));
	}

	// --- Hobnails. --------------------------------------------------------
	{
		fresh();
		bridge::Game game(root, 3);
		game.rehearse(1, campaign::kForged, {"hobnails"}, 12);
		const auto at = [&game] (const char* name) {
			return game.frame()[spots.at(name).first];
		};
		const int full = at("foeMaxHp");
		bool whole = at("foeHp") == full;
		for (int i = 0; i < kRoomCountdown; ++i) {
			game.tick(1);
			whole = whole && at("foeHp") == full;
		}
		check("the countdown hurts nobody", whole && at("phase") == 2
			&& json::parse(game.events()).empty());
		game.tick(1);
		int opened = 0;
		for (const json& event : json::parse(game.events())) {
			opened += event["t"] == "proc" && event["card"] == "hobnails"
				&& event["what"] == "crack" && event["amount"] == 3
				&& event["foe"] == 0;
		}
		check("and the first frame of play cracks it, once and out loud",
			opened == 1 && at("foeHp") == full && at("foeCrack") == 3
				&& at("foeCrackAt") == 5);
	}

	// --- Whose card it is: the sim's, or the fight's. ---------------------
	{
		fresh();
		bridge::Game game(root, 3);
		const std::vector<std::string> worn{"every_twist", "plonking",
			"plain_edge", "opener", "hair_trigger", "downstacker",
			"white_heat", "stride_span", "open_flare", "hard_quench",
			"thick_wick", "slow_burn", "heavy_hand", "loaded_dice",
			"striding", "deep_bank", "dig_toll"};
		const auto rules = [&game] (int stage,
				const std::vector<std::string>& cards) {
			game.rehearse(stage, campaign::kMild, cards, 12);
			return game.session()->sim().config();
		};
		const auto reading = [] (const SimConfig& now) {
			return std::vector<double>{1. * now.spin_rule,
				1. * now.plonk_dig, 1. * now.plain_rows,
				1. * now.opener_rows, 1. * now.opener_ms,
				1. * now.flash_finesse, now.flow_flash_gain,
				now.overdrive_mult, 1. * now.stride_chain,
				now.flow_gain_attack, now.flow_gain_line,
				now.flow_gain_taken, now.overdrive_refill, now.flow_keep,
				now.attack_scale, 1. * now.crit_every, now.flow_cap,
				now.flow_gain_dig};
		};
		check("in a fight the sim hears nothing of them",
			reading(rules(1, worn)) == reading(rules(1, {})));
		// Stage 2 is a dig: nobody there to feel any of it.
		std::string mute;
		for (const std::string& id : worn) {
			// The one the room's own spin rule has always overruled.
			if (id != "every_twist"
				&& reading(rules(2, {id})) == reading(rules(2, {}))) {
				mute += id + " ";
			}
		}
		check("in a dig every one does what it always did", mute.empty(),
			mute);
		check("and the rest reach the sim in both",
			rules(1, {"glass_edge", "spark"}).attack_scale > 1.5
				&& rules(1, {"spark"}).flow_gain_line
					> rules(1, {}).flow_gain_line
				&& rules(2, {"glass_edge"}).attack_scale > 1.5);

		// Played out: the cards speak, and what they say is well made.
		std::map<std::string, int> spoke;
		std::map<std::string, int> beside;
		bool sound = true;
		const std::set<std::string> kinds{"damage", "burn", "crack",
			"rows", "gauge", "rule"};
		const std::vector<std::string> build{"downstacker", "plain_edge",
			"opener", "hard_quench", "heavy_hand", "loaded_dice",
			"heat_drain", "dig_toll", "thick_wick", "slow_burn", "gamble",
			"floor_sweep", "floor_sweep"};
		game.call("{\"cmd\":\"autopilot\",\"rank\":2}");
		// A long room with a lot sent into it, or the rarer ones never get
		// their moment.
		int long_room = 0;
		while (std::string(campaign::stages()[static_cast<size_t>(
				long_room)].id) != "c2s8") {
			++long_room;
		}
		for (unsigned seed = 1; seed <= 12; ++seed) {
			game.rehearse(long_room, campaign::kForged, build, seed);
			while (game.tick(1) == 1) {
				for (const json& event : json::parse(game.events())) {
					beside[event["t"]] += 1;
					if (event["t"] == "proc") {
						const std::string card = event["card"];
						spoke[card] += 1;
						sound = sound && kinds.count(event["what"]) == 1
							&& std::count(build.begin(), build.end(),
								card) > 0
							&& (event["what"] == "rule"
								|| event["amount"] > 0);
					}
				}
			}
		}
		std::string silent;
		for (const char* id : {"downstacker", "plain_edge", "opener",
				"hard_quench", "heavy_hand", "loaded_dice", "heat_drain",
				"dig_toll", "gamble", "floor_sweep"}) {
			silent += spoke[id] > 0 ? "" : std::string(id) + " ";
		}
		check("a card at work says so", silent.empty(), silent);
		check("and says it properly", sound);
		check("cracks go off on the board as well",
			beside["shatter"] > 0);
		check("a fire that only burns says nothing",
			spoke["thick_wick"] == 0 && spoke["slow_burn"] == 0);
	}

	// --- Quick Play. ------------------------------------------------------
	{
		fresh();
		boot(11);
		send({{"cmd", "handling"}, {"handling", {{"das", 9000}, {"arr", 0},
			{"dcd", 0}, {"sdf", 1}, {"are", 0}}}});
		const std::map<std::string, std::string> goals{
			{"sprint", "score"}, {"endless", "endless"},
			{"rising", "endless"}, {"dig", "dig"}, {"bunker", "endless"},
			{"duel", "duel"}};
		bool all = true;
		for (const auto& [mode, goal] : goals) {
			const json now = send({{"cmd", "quick"}, {"mode", mode}})
				["state"];
			all = all && now["phase"] == "room"
				&& now["room"]["mode"] == mode
				&& now["room"]["goal"] == goal
				&& now["room"]["stage"] == ""
				&& read("countdown") == (mode == "duel" ? 150 : 60);
			fc_tick(400);
			const int clock = read("clock");
			fc_tick(50);
			all = all && read("clock") - clock
				== (mode == "sprint" ? -1000 : 1000);
			all = all && send("retry")["ok"] == true
				&& send("leave_room")["state"]["phase"] == "idle";
		}
		check("every quick mode starts, ticks, restarts and leaves", all);
		// The rising floor has to be seen rising, by someone who has only
		// just sat down - and again after a restart.
		const auto first_row = [] (const char* mode, bool again) {
			send({{"cmd", "quick"}, {"mode", mode}});
			if (again) {
				send("retry");
			}
			fc_tick(kRoomCountdown);
			drain();
			int found = -1;
			for (int at = 1; at <= 30 * 50 && found < 0; ++at) {
				fc_tick(1);
				for (const json& event : drain()) {
					if (event["t"] == "rise") {
						found = at;
					}
				}
			}
			send("leave_room");
			return found;
		};
		const int row = first_row("rising", false);
		check("the rising floor rises a quarter of a minute in",
			row >= 14 * 50 && row <= 16 * 50, std::to_string(row));
		check("and does after a restart", first_row("rising", true) == row);
		check("and nowhere it was not asked to",
			first_row("endless", false) == -1);
		check("and handling is clamped, not refused", send("state")["ok"]
			== true);

		pilot(6);
		send({{"cmd", "quick"}, {"mode", "dig"}});
		play();
		json now = state();
		check("a dig can be finished", now["result"]["won"] == true
			&& now["result"]["place"] == 0
			&& read("goalNow") == read("goalTotal"));
		check("a name must fit the plate", refused(send({{"cmd",
				"name_score"}, {"name", "ninechars"}}), "bad_args")
			&& refused(send({{"cmd", "name_score"}, {"name", ""}}),
				"bad_args")
			&& refused(send({{"cmd", "name_score"},
				{"name", "\xec\x9d\xb4"}}), "bad_args"));
		check("and goes on once", send({{"cmd", "name_score"},
				{"name", "EIGHT888"}})["ok"] == true
			&& refused(send({{"cmd", "name_score"}, {"name", "B"}}),
				"not_now"));
		const json records = send("records")["state"]["records"];
		shaped("RecordsState", records);
		check("the table has it", records["tables"]["dig"].size() == 1
			&& records["tables"]["dig"][0]["name"] == "EIGHT888"
			&& records["tables"].size() == 6
			&& !records["tables"].contains("daily")
			&& records["recent"][0]["mode"] == "dig"
			&& records["totals"]["games"] == 1);
		check("and the records leave with the reply",
			state()["records"].is_null());

		send({{"cmd", "quick"}, {"mode", "duel"}, {"rank", 0},
			{"firstTo", 2}});
		check("a duel puts a second board up", read("duelTo") == 2
			&& state()["room"]["foes"][0]["rank"] == 0);
		const auto count = play();
		now = state();
		check("two rounds and a verdict", count.at("round") >= 2
			&& now["result"]["duel"]["won"] == 2
			&& now["result"]["won"] == true
			&& read("duelWins") == 2);
		check("and stars on the ladder", now["ladder"]["F"] >= 1);
	}

	// --- The daily. -------------------------------------------------------
	{
		fresh();
		bridge::Game game(root, 8);
		std::tm noon{};
		noon.tm_year = 126;
		noon.tm_mon = 1;
		noon.tm_mday = 27;
		noon.tm_hour = 12;
		noon.tm_isdst = -1;
		const std::time_t start = std::mktime(&noon);
		int day = 0;
		game.clock = [&day, start] {
			return start + static_cast<std::time_t>(day) * 86400;
		};
		const auto daily = [&game] () {
			return json::parse(game.call(
				"{\"cmd\":\"quick\",\"mode\":\"daily\"}"));
		};
		const auto leave = [&game] () {
			return json::parse(game.call("{\"cmd\":\"leave_room\"}"))
				["state"]["daily"];
		};
		check("a daily starts", daily()["ok"] == true);
		const std::vector<int> bag(game.session()->sim().queue().begin(),
			game.session()->sim().queue().end());
		check("cannot be restarted", refused(json::parse(game.call(
			"{\"cmd\":\"retry\"}")), "not_now"));
		json told = leave();
		check("and is spent by leaving", told["done"] == true
			&& told["streak"] == 1 && refused(daily(), "not_now"));
		bridge::Game other(root + "/other", 12345);
		other.clock = game.clock;
		other.call("{\"cmd\":\"quick\",\"mode\":\"daily\"}");
		check("everybody gets the same pieces", bag == std::vector<int>(
			other.session()->sim().queue().begin(),
			other.session()->sim().queue().end()));
		// Across the end of a February.
		for (day = 1; day <= 3; ++day) {
			daily();
			told = leave();
		}
		check("a day after a day is a streak", told["streak"] == 4);
		day = 4;
		check("still standing the next morning", json::parse(game.call(
			"{\"cmd\":\"state\"}"))["state"]["daily"]
			== json({{"done", false}, {"score", 0}, {"streak", 4}}));
		day = 5;
		check("and gone the morning after", json::parse(game.call(
			"{\"cmd\":\"state\"}"))["state"]["daily"]["streak"] == 0);
		daily();
		bridge::Game later(root, 1);
		later.clock = game.clock;
		check("then it starts over, and is written down",
			leave()["streak"] == 1 && json::parse(later.call(
				"{\"cmd\":\"state\"}"))["state"]["daily"]["done"] == true);
	}

	// --- What it is fought with, and a room sent on. ----------------------
	{
		fresh();
		boot(8);
		const auto set_out = [] (const char* weapon) {
			json order{{"cmd", "new_run"}, {"chapter", 0},
				{"difficulty", 0}};
			if (weapon != nullptr) {
				order["weapon"] = weapon;
			}
			return send(order);
		};
		check("a hammer to begin with", state()["weapon"] == "hammer");
		bool strange = refused(send({{"cmd", "new_run"}, {"chapter", 0},
			{"difficulty", 0}, {"weapon", 3}}), "bad_args");
		for (const char* id : {"", "sword", "Hammer", "hammer "}) {
			strange = strange && refused(set_out(id), "bad_args");
		}
		check("a weapon nobody makes is bad_args", strange
			&& state()["run"].is_null());
		json now = set_out("awl")["state"];
		check("a climb is set out on with one", now["weapon"] == "awl"
			&& now["run"]["weapon"] == "awl");
		int door = -1;
		for (const json& node : now["run"]["map"]) {
			if (node["pickable"] == true && node["goal"] == "fight") {
				door = node["at"];
			}
		}
		now = send({{"cmd", "enter_node"}, {"node", door}})["state"];
		check("and the room has it", now["room"]["weapon"] == "awl"
			&& now["room"]["dare"] == false);
		boot(9);
		check("a closed tab does not lose it", state()["weapon"] == "awl"
			&& state()["run"]["weapon"] == "awl");
		send("abandon_run");
		check("the climb's own goes with the climb",
			slurp(save_file()).find("bridge_weapon") == std::string::npos
				&& state()["weapon"] == "awl");
		check("nobody asked is the last one carried", set_out(nullptr)
			["state"]["run"]["weapon"] == "awl");
		send("abandon_run");
		check("the first room is a hammer's", send("first_run")["state"]
			["room"]["weapon"] == "hammer" && state()["run"]["weapon"]
			== "hammer");
		send("leave_room");
		send("abandon_run");
		now = send({{"cmd", "quick"}, {"mode", "endless"}})["state"];
		check("a quick game has nobody to use one on",
			now["room"]["weapon"] == "" && now["room"]["dare"] == false);
		send("leave_room");

		const Stand stand = find_door(0, false,
			[] (const bridge::Door& at) { return at.depth == 0; });
		const std::string seed = std::to_string(stand.seed);
		bool held = true;
		for (const auto& [lines, run, last] : std::vector<std::array<
				std::string, 3>>{
				{"", "hammer", "hammer"},
				{"bridge_weapon " + seed + " torch\nbridge_arm chain\n",
					"torch", "chain"},
				{"bridge_weapon 1" + seed + " torch\n", "hammer", "hammer"},
				{"bridge_weapon " + seed + " sword\nbridge_arm sword\n",
					"hammer", "hammer"},
				{"bridge_weapon " + seed + "\nbridge_arm\n", "hammer",
					"hammer"}}) {
			stand_on(stand, "stage c1s1 1\n" + road_line(stand) + lines);
			held = held && state()["run"]["weapon"] == run
				&& state()["weapon"] == last;
		}
		check("a save that does not say is a hammer's", held);

		// A game sent on, as the page is told of it.
		fresh();
		boot(12);
		pilot(3);
		send({{"cmd", "quick"}, {"mode", "sprint"}});
		play();
		const std::string code = state()["result"]["code"];
		check("a finished game has a code for a link", !code.empty()
			&& code.size() <= 300 && code.find_first_not_of(
				"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
				"0123456789_-") == std::string::npos, code);
		now = send({{"cmd", "dare"}, {"code", code}})["state"];
		shaped("DareInfo", now["dare"]);
		check("read on top of a result it changes nothing",
			now["phase"] == "result" && now["result"]["dared"].is_null());
		send("dare_go");
		play();
		now = state();
		shaped("ResultState", now["result"]);
		check("and answered it is told against the mark",
			now["result"]["dared"]["theirs"] == now["dare"]["mark"]
				&& now["result"]["dared"]["by"] == "score"
				&& now["result"]["dared"]["mine"] == now["result"]["score"]);
		check("with nothing to put a name to", refused(send(
			{{"cmd", "name_score"}, {"name", "A"}}), "not_now"));
		send("leave_room");
	}

	// --- A chapter, climbed. ----------------------------------------------
	{
		fresh();
		boot(21);
		pilot(5);
		send({{"cmd", "new_run"}, {"chapter", 0}, {"difficulty", 0}});
		check("one climb at a time", refused(send({{"cmd", "new_run"},
			{"chapter", 0}, {"difficulty", 0}}), "not_now"));
		std::set<std::string> kinds;
		json now = state();
		json last;
		for (int step = 0; step < 200 && !now["run"].is_null(); ++step) {
			if (step % 5 == 4 && now["phase"] == "idle"
				&& now["visit"].is_null()) {
				boot(1000 + static_cast<unsigned>(step));
				pilot(5);
				now = state();
			}
			if (now["phase"] == "result") {
				now = send(now["result"]["canRetry"] == true
					? "retry" : "leave_room")["state"];
			} else if (now["phase"] == "room") {
				play();
				now = state();
				last = now["result"];
			} else if (!now["draft"].is_null()) {
				now = send({{"cmd", "draft_take"}, {"at", 0}})["state"];
			} else if (!now["visit"].is_null()) {
				send(now["visit"]["kind"] == "forge" ? "forge_draw"
					: "event_accept");
				if (!state()["draft"].is_null()) {
					send({{"cmd", "draft_take"}, {"at", 2}});
				}
				now = send("leave_visit")["state"];
			} else {
				for (const json& node : now["run"]["map"]) {
					if (node["pickable"] == true) {
						kinds.insert(node["kind"]);
						now = send({{"cmd", "enter_node"},
							{"node", node["at"]}})["state"];
						break;
					}
				}
			}
		}
		check("a bot climbs chapter one, closing the tab as it goes",
			last.is_object() && last["runWon"] == true
				&& last["runOver"] == true
				&& last["verdict"]["rows"] == bridge::kRoadRows,
			last.dump());
		now = send("leave_room")["state"];
		check("and the second chapter is open",
			now["chapters"][1]["open"] == true
				&& now["chapters"][2]["open"] == false
				&& kinds.count("boss") == 1);
		check("the history has the climb in it", send("records")["state"]
			["records"]["totals"]["games"] >= 4);

		// And up the endless one, where a ring turns and takes its due.
		const Stand gate = find_road(true, 1,
			[] (const campaign::MapNode& node, int, unsigned) {
				return node.depth == campaign::kMapDepth - 1;
			});
		stand_on(gate, "difficulty white\nrun_endless 1\nrun_ring 1\n"
			"run_lives 9\nstage c2s8 1\n");
		pilot(7);
		now = send({{"cmd", "enter_node"}, {"node", gate.node}})["state"];
		for (int tries = 0; tries < 8; ++tries) {
			play();
			now = state();
			if (now["result"]["won"] == true) {
				break;
			}
			send("retry");
		}
		check("a ring climbed is a ring higher", now["run"]["ring"] == 2
			&& now["run"]["depth"] == 0 && now["endless"]["best"] == 12
			&& now["result"]["runOver"] == false);
		check("with a curse laid on it", now["result"]["curse"] != ""
			&& now["run"]["tempers"] == json({now["result"]["curse"]}));
		check("and the keeper pays", send("leave_room")["state"]["draft"]
			["offers"].size() == 3);

		// Bytes that are not text, in every place that keeps an id.
		fresh();
		write(save_file(), "slag 5\nstage kindling 1\nstage kind\xe9ing 1\n"
			"forge \xff 1\ntool \xfe\ndifficulty forged\nrun_chapter 0\n"
			"run_seed 77\nrun_depth 0\nrun_tempers \xff\xfe,wick\n"
			"run_oils \xc3\n\x80\x81 7\n");
		write(root + "/data/career.dat", "stage \xc3 2\n");
		write(root + "/data/profile.dat",
			"game v=1 played=\xe9 mode=\xff pieces=5\n");
		boot(5);
		const json odd = json::parse(fc_call("{\"cmd\":\"records\"}"),
			nullptr, false);
		check("a save with broken bytes in it still opens",
			odd.is_object() && odd["state"]["slag"] == 5
				&& odd["state"]["stars"]["kindling"] == 1
				&& odd["state"]["run"].is_object()
				&& odd["state"]["records"].is_object());

		check("a wiped save is a first run", send("wipe_save")["state"]
				["firstRun"] == true && state()["run"].is_null()
			&& state()["slag"] == 0);
		boot(4);
		check("for good", state()["firstRun"] == true
			&& send("records")["state"]["records"]["totals"]["games"]
				== 0);
	}

	// --- Everything that was ever said. -----------------------------------
	{
		check("every clear named its rows and their cells",
			crooked.empty(), crooked);
		const std::string text = bare(types);
		const size_t from = text.find("export type CoreEvent");
		std::string wrong;
		for (const auto& [name, keys] : seen) {
			const size_t at = text.find("t: '" + name + "'", from);
			const std::set<std::string> want = at == std::string::npos
				? std::set<std::string>{}
				: names_in(text, text.rfind('{', at));
			if (want != keys) {
				wrong += name + ": " + listed(keys) + "/ "
					+ listed(want) + "; ";
			}
		}
		check("and every event is one types.ts knows",
			wrong.empty() && seen.size() >= 15,
			wrong + std::to_string(seen.size()) + " kinds");
	}

	std::error_code ignored;
	fs::remove_all(root, ignored);
	std::printf("%s\n", failures == 0 ? "all bridge checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

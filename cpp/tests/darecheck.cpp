// A won room in a link, and what comes back when somebody opens it.
//
// Three promises. The same keys in the same room come out the same, to the
// frame, on a save that has nothing in common with the one it was won on.
// Nothing of the save it is answered on moves. And whatever a stranger types
// after the '#', no room opens that the road could not have had.
//
//   darecheck <scratch folder>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iterator>
#include <map>
#include <optional>
#include <random>
#include <set>
#include <string>
#include <vector>

#include "../bridge/dare.hpp"
#include "../bridge/game.hpp"
#include "../bridge/road.hpp"
#include "forcetris/bot.hpp"
#include "forcetris/campaign.hpp"
#include "forcetris/temper.hpp"

using namespace forcetris;
using namespace forcetris::bridge;
using nlohmann::json;
namespace fs = std::filesystem;

namespace {

int failures = 0;
fs::path root;

void check (const std::string& name, bool ok,
		const std::string& detail = "") {
	std::printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name.c_str(),
		!ok && !detail.empty() ? " -- " : "", !ok ? detail.c_str() : "");
	std::fflush(stdout);
	failures += ok ? 0 : 1;
}

const std::string kLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	"abcdefghijklmnopqrstuvwxyz0123456789-_";

// A code with a check on it that is right, whatever the rest of it says.
std::string sealed (std::string body) {
	const unsigned check = dare_check(body);
	for (int at = 5; at >= 0; --at) {
		// Thirty-two bits, right against the end of thirty-six.
		body += kLetters[check >> at * 6 & 63];
	}
	return body;
}

// --- A save, and the game on it. -------------------------------------------

fs::path folder (const std::string& name, const std::string& save) {
	const fs::path at = root / name;
	std::error_code ignored;
	fs::remove_all(at, ignored);
	fs::create_directories(at / "data");
	std::ofstream(at / "data" / "campaign.dat") << save;
	return at;
}

// Every byte of every file under a folder.
std::map<std::string, std::string> bytes (const fs::path& at) {
	std::map<std::string, std::string> out;
	for (const auto& entry : fs::recursive_directory_iterator(at)) {
		if (entry.is_regular_file()) {
			std::ifstream in(entry.path(), std::ios::binary);
			out[entry.path().string()] = {std::istreambuf_iterator<char>(in),
				std::istreambuf_iterator<char>()};
		}
	}
	return out;
}

json send (Game& game, const json& command) {
	return json::parse(game.call(command.dump()));
}
json send (Game& game, const char* name) {
	return send(game, json{{"cmd", name}});
}
json state (Game& game) { return send(game, "state")["state"]; }
bool refused (const json& reply, const char* error) {
	return reply["ok"] == false && reply.value("error", "") == error;
}

// The planner's hands want these; they are the player's own to have.
void settle_in (Game& game) {
	send(game, {{"cmd", "handling"}, {"handling", {{"das", 330},
		{"arr", 33}, {"dcd", 17}, {"sdf", 40}, {"are", 0}}}});
}

// --- The hands. ------------------------------------------------------------

// What was pressed and when, in frames since the door shut.
struct Press {
	int at = 0;
	int key = 0;
	bool down = false;
};
struct Hands {
	std::vector<Press> presses;
	int tool = -1;              // The frame the tool went off on.
	bool crossed = false;
};

// The frame as the page sees it, less the purse: a challenge has none.
unsigned long long look (Game& game) {
	static const std::pair<int, int> purse = [&game] {
		const json at = json::parse(game.layout())["embers"];
		return std::pair{at["at"].get<int>(), at["len"].get<int>()};
	}();
	int length = 0;
	for (const Field& field : frame_fields()) {
		length += field.len;
	}
	const std::int32_t* view = game.frame();
	unsigned long long hash = 14695981039346656037ull;
	for (int at = 0; at < length; ++at) {
		hash = (hash ^ static_cast<unsigned>(at == purse.first ? 0
			: view[at])) * 1099511628211ull;
	}
	return hash;
}

constexpr int kGiveUp = 50 * 60 * 8;

// A bot at the page's own keys, taken down as it goes. `rest`: when it puts
// its hands in its pockets.
std::vector<unsigned long long> play (Game& game, Hands& hands, int rank,
		unsigned seed, int rest = kGiveUp) {
	bot::Driver driver(seed, bot::ranks()[static_cast<size_t>(rank)]);
	std::vector<unsigned long long> seen;
	for (int at = 0; at < kGiveUp; ++at) {
		if (game.frame()[1] == 2 && at < rest) {
			if (const auto typed = driver.next(game.session()->sim())) {
				const Key key = hands.crossed ? gui::crossed(typed->key)
					: typed->key;
				hands.presses.push_back({at, static_cast<int>(key),
					typed->down});
				game.key(static_cast<int>(key), typed->down);
			}
			if (hands.tool < 0 && at % 50 == 0
				&& send(game, "use_tool")["ok"] == true) {
				hands.tool = at;
			}
		}
		if (game.tick(1) == 0) {
			break;
		}
		seen.push_back(look(game));
	}
	game.events();
	return seen;
}

std::vector<unsigned long long> redo (Game& game, const Hands& hands) {
	std::vector<unsigned long long> seen;
	size_t next = 0;
	for (int at = 0; at < kGiveUp; ++at) {
		for (; next < hands.presses.size() && hands.presses[next].at == at;
				++next) {
			game.key(hands.presses[next].key, hands.presses[next].down);
		}
		if (hands.tool == at) {
			send(game, "use_tool");
		}
		if (game.tick(1) == 0) {
			break;
		}
		seen.push_back(look(game));
	}
	game.events();
	return seen;
}

// Everybody else's save: further on than any of the ones below, with metal,
// a tool, a build, a weapon and oils of its own, half way up a climb.
const std::string kOther = "slag 777\nstage c1s1 3\nstage c1s8 2\n"
	"stage c2s8 1\nforge wick 1\nforge bank 4\nforge bellows 2\n"
	"forge sense 4\nforge tool_flare 1\ntool tool_flare\n"
	"difficulty forged\nrun_chapter 1\nrun_seed 4242\nrun_lives 2\n"
	"run_embers 90\nrun_tempers spark,heavy_hand,breaker\n"
	"run_oils hot,frost\nbridge_blaze 4242 9 -1 0\n"
	"bridge_road 4242 10 0\nbridge_weapon 4242 torch\nbridge_arm chain\n";

// --- A road to a chosen door. ----------------------------------------------

struct Stand {
	unsigned seed = 0;
	int node = -1;
	std::string lines;          // The climb, as far as the door.
};

Stand walk (const std::vector<Door>& doors, unsigned seed, int node) {
	std::vector<int> path;
	for (int here = node; doors[static_cast<size_t>(here)].depth > 0;) {
		int from = 0;
		while (!std::count(doors[static_cast<size_t>(from)].next.begin(),
				doors[static_cast<size_t>(from)].next.end(), here)) {
			++from;
		}
		path.insert(path.begin(), from);
		here = from;
	}
	std::string lines = "run_seed " + std::to_string(seed) + "\nrun_depth "
		+ std::to_string(path.size()) + "\n";
	for (size_t at = 0; at < path.size(); ++at) {
		lines += (at == 0 ? "run_path " : ",") + std::to_string(path[at]);
	}
	return {seed, node, lines + (path.empty() ? "" : "\n")};
}

Stand find_door (int chapter, int ring,
		const std::function<bool(const Door&)>& wanted) {
	for (unsigned seed = 1; seed < 5000; ++seed) {
		const std::vector<Door> doors = ring >= 0 ? build_ring(ring, seed)
			: build_road(chapter, seed, false);
		for (size_t at = 0; at < doors.size(); ++at) {
			if (wanted(doors[at])) {
				Stand out = walk(doors, seed, static_cast<int>(at));
				out.lines += "bridge_road " + std::to_string(seed)
					+ (ring >= 0 ? " 6 0\n" : " 10 0\n")
					+ (ring >= 0 ? "run_endless 1\nrun_ring "
						+ std::to_string(ring) + "\ndifficulty white\n"
						: "difficulty mild\nrun_chapter "
						+ std::to_string(chapter) + "\n");
				return out;
			}
		}
	}
	return {};
}

// --- The same room twice. --------------------------------------------------

// What a room's board is played by, as far as a build or the anvil moves
// it: some of it takes longer to show than a short game lasts.
std::vector<double> rules_of (Game& game) {
	const SimConfig& at = game.session()->sim().config();
	return {at.flow_keep, at.flow_gain_dig, at.flow_gain_line,
		at.flow_gain_attack, at.flow_gain_taken, at.flow_cap,
		at.flow_ignite, at.overdrive_secs, at.overdrive_mult,
		at.overdrive_refill, at.attack_scale, at.garbage_scale,
		1. * at.fall_delay, 1. * at.cheese_period, 1. * at.cheese_total,
		1. * at.cheese_holes, 1. * at.cheese_messiness, 1. * at.sealed,
		1. * at.cold_iron, 1. * at.spin_rule, 1. * at.cleartype,
		1. * at.kicks, 1. * at.fuse, at.fuse_base};
}

struct Won {
	json room;
	json result;
	std::vector<double> rules;
	Hands hands;
	std::vector<unsigned long long> seen;
	bool won = false;
};

// One room won by hand, on a save stood up at its door. A loss is not
// fought again but stood up again, so that the oils are still on.
Won win (const std::string& name, const std::string& save, int node) {
	Won out;
	for (unsigned seed = 1; seed <= 12 && !out.won; ++seed) {
		Game game(folder(name, save).string(), seed);
		settle_in(game);
		const json now = node < 0 ? send(game, "first_run")
			: send(game, {{"cmd", "enter_node"}, {"node", node}});
		if (now["ok"] == false) {
			std::printf("     %s: %s\n", name.c_str(),
				now.value("error", "").c_str());
			return out;
		}
		out.room = now["state"]["room"];
		out.rules = rules_of(game);
		out.hands = {};
		out.hands.crossed = save.find("crossed_wires") != save.npos;
		out.seen = play(game, out.hands, 8, seed);
		out.result = state(game)["result"];
		out.won = out.result.is_object() && out.result["won"] == true;
	}
	return out;
}

void answered (const std::string& name, const Won& first,
		const std::function<bool(const Dare&)>& in_it) {
	if (!first.won) {
		check(name + ": there was a win to send", false);
		return;
	}
	const std::string code = first.result["code"];
	Dare told;
	check(name + ": there is a game in it to compare",
		first.hands.presses.size() > 20 && first.seen.size() > 200
			&& (first.room["tool"] == "" || first.hands.tool >= 0),
		std::to_string(first.hands.presses.size()) + " presses, "
			+ std::to_string(first.seen.size()) + " frames");
	check(name + ": the win has a code, and the room is in it",
		read_dare(code, told) == Reading::Good && in_it(told), code);

	// Somebody else's save, somebody else's luck.
	const fs::path at = folder("other", kOther);
	Game game(at.string(), 987654);
	settle_in(game);
	const auto before = bytes(at);
	json now = send(game, {{"cmd", "dare"}, {"code", code}});
	const json card = now["state"]["dare"];
	bool ok = now["ok"] == true && card["mark"] == (card["by"] == "time"
		? first.result["seconds"] : first.result["score"]);
	now = send(game, "dare_go");
	json room = now["state"]["room"];
	json was = first.room;
	for (const char* theirs : {"dare", "hints"}) {
		room.erase(theirs);
		was.erase(theirs);
	}
	check(name + ": it opens the very same room", ok && now["ok"] == true
		&& now["state"]["room"]["dare"] == true && room == was
		&& rules_of(game) == first.rules,
		room.dump() + " / " + was.dump());

	for (const char* turn : {"the first time", "and again"}) {
		const auto seen = redo(game, first.hands);
		now = state(game);
		const json& result = now["result"];
		bool same = result.is_object() && seen == first.seen;
		for (const char* field : {"won", "seconds", "score", "pieces",
				"lines", "attack", "damage", "bestHit", "breaks",
				"maxCombo", "code"}) {
			same = same && result[field] == first.result[field];
		}
		check(name + ": the same keys are the same game, " + turn, same,
			std::to_string(seen.size()) + " frames against "
			+ std::to_string(first.seen.size()));
		check(name + ": and as good is not better",
			result["dared"].is_object() && result["dared"]["beat"] == false
				&& result["dared"]["mine"] == result["dared"]["theirs"]
				&& result["canRetry"] == true && result["stars"] == 0
				&& result["slag"] == 0 && result["embers"] == 0
				&& result["place"] == -1 && result["blaze"].is_null());
		send(game, {{"cmd", "retry"}, {"from", "result"}});
	}

	// The same game against a mark one worse than it.
	told.mark += told.road() ? 1 : -1;
	send(game, "leave_room");
	send(game, {{"cmd", "dare"}, {"code", write_dare(told)}});
	send(game, "dare_go");
	redo(game, first.hands);
	check(name + ": one better is",
		state(game)["result"]["dared"]["beat"] == true);
	check(name + ": and the save never moved", bytes(at) == before
		&& state(game)["dirty"] == false);
}

// --- Codes. ----------------------------------------------------------------

std::vector<std::string> some_cards (std::mt19937& rng, size_t want,
		bool endless, int ring) {
	std::vector<std::string> out;
	std::vector<const temper::Temper*> all;
	for (const auto* table : {&temper::pool(), &temper::hunt()}) {
		for (const temper::Temper& card : *table) {
			all.push_back(&card);
		}
	}
	for (int tries = 0; out.size() < want && tries < 4000; ++tries) {
		const temper::Temper& card = *all[rng() % all.size()];
		if (std::count(out.begin(), out.end(), card.id) < card.stacks) {
			out.push_back(card.id);
		}
	}
	for (int at = 0; endless && at < temper::curses_by(ring); ++at) {
		out.push_back(temper::curse_at(7, at));
	}
	return out;
}

// Any door there is, with anything there could be behind it.
Dare from_door (const Door& door, int ring, std::mt19937& rng) {
	Dare out;
	out.stage = door.stage;
	out.kind = door.kind;
	out.rule = door.rule;
	out.endless = ring >= 0;
	out.ring = std::max(0, ring);
	out.blaze = ring >= 0 ? blaze_of_ring(ring, door.depth)
		: static_cast<int>(rng() % (kBlazeTop + 1));
	out.staged = ring < 0 && door.stage == 0 && rng() % 2 == 0;
	out.pieces = rng();
	if (std::string(dare_goal(out)) == "fight") {
		out.foes = rng();
		out.weapon = static_cast<Weapon>(1 + rng() % (kWeapons - 1));
	}
	out.draw = door.kind == RoomKind::Rush ? rng() : 0;
	out.tempers = some_cards(rng, rng() % 24, out.endless, out.ring);
	const size_t tool = rng() % (campaign::tools().size() + 1);
	out.tool = tool == 0 ? "" : campaign::tools()[tool - 1];
	out.wick = static_cast<int>(rng() % 6);
	out.bank = static_cast<int>(rng() % 5);
	out.bellows = static_cast<int>(rng() % 5);
	out.hot = rng() % 2 == 0;
	out.frost = rng() % 2 == 0;
	out.mark = 1 + rng() % 30000;
	return out;
}

void check_codes () {
	std::mt19937 rng(11);
	std::vector<std::string> codes;
	std::string wrong;
	size_t longest = 0;
	int doors = 0;
	const auto through = [&] (const std::vector<Door>& map, int ring) {
		for (const Door& door : map) {
			if (door.stage < 0) {
				continue;       // A stop, or a vault.
			}
			const Dare one = from_door(door, ring, rng);
			const std::string code = write_dare(one);
			const bool watch = std::string(dare_goal(one)) == "survive";
			Dare back;
			if (watch ? !code.empty()
				: read_dare(code, back) != Reading::Good || !(back == one)) {
				wrong += std::string(campaign::stages()[
					static_cast<size_t>(one.stage)].id) + " "
					+ kind_id(one.kind) + " " + rule_id(one.rule) + "; ";
			}
			++doors;
			longest = std::max(longest, code.size());
			if (!code.empty() && doors % 97 == 0) {
				codes.push_back(code);
			}
		}
	};
	for (unsigned seed = 1; seed <= 60; ++seed) {
		for (int chapter = 0; chapter < 3; ++chapter) {
			through(build_road(chapter, seed, seed % 2 == 0), -1);
			through(doors_of(campaign::build_map(chapter, seed)), -1);
		}
		for (int ring = 0; ring < 12; ++ring) {
			through(build_ring(ring, seed), ring);
		}
	}
	check("every door there is but the watches goes into a code and back",
		wrong.empty() && doors > 5000, wrong.substr(0, 400));
	for (const char* mode : {"sprint", "endless", "rising", "dig",
			"bunker"}) {
		Dare quick;
		quick.mode = mode;
		quick.pieces = rng();
		quick.mark = 123456789012ll;
		const std::string code = write_dare(quick);
		Dare back;
		wrong += read_dare(code, back) == Reading::Good && back == quick
			? "" : mode;
		codes.push_back(code);
	}
	check("and every quick game with a score", wrong.empty(), wrong);

	Door rush;
	rush.kind = RoomKind::Rush;
	rush.stage = 0;
	Dare full = from_door(rush, -1, rng);
	full.tempers = some_cards(rng, 20, false, 0);
	const std::string twenty = write_dare(full);
	full.tempers = some_cards(rng, 1000, false, 0);
	const std::string every = write_dare(full);
	std::printf("     a rush with 20 cards: %zu letters; with all %zu: %zu;"
		" the longest door above: %zu\n", twenty.size(),
		full.tempers.size(), every.size(), longest);
	check("twenty cards fit in 160 letters", !twenty.empty()
		&& twenty.size() <= 160);
	check("and every card there is in 300", !every.empty()
		&& every.size() <= kDareLongest);
	codes.push_back(twenty);

	// One letter wrong, a letter short, a letter over: all of them.
	bool caught = true;
	long tried = 0;
	const auto bad = [&] (const std::string& code) {
		Dare out;
		++tried;
		caught = caught && read_dare(code, out) == Reading::Bad;
	};
	for (const std::string& code : codes) {
		for (size_t at = 0; at < code.size(); ++at) {
			std::string other = code;
			for (const char letter : kLetters + "%. \n") {
				other[at] = letter;
				if (letter != code[at]) {
					bad(other);
				}
			}
			bad(code.substr(0, at));
			bad(code.substr(at + 1));
			bad(code.substr(0, at) + code.substr(at + 1));
		}
		for (const char letter : kLetters) {
			bad(code + letter);
		}
	}
	bad("");
	bad(std::string(1 << 20, 'A'));
	bad(std::string("AAAA\0AAAAAAAAAA", 15));
	check("one letter wrong, short or over is a bad code", caught
		&& tried > 100000, std::to_string(tried));

	// Another version's, and another table's, are told from a broken one.
	const std::string body = twenty.substr(0, twenty.size() - 6);
	Dare out;
	bool old = read_dare(sealed(body), out) == Reading::Good;
	for (size_t at = 0; at < 4; ++at) {
		std::string other = body;
		other[at] = other[at] == 'z' ? 'y' : 'z';
		old = old && read_dare(sealed(other), out) == Reading::Old;
	}
	check("a code from another version is an old one", old);
}

// Rooms nobody could have won, one thing wrong with each.
void check_rooms () {
	std::mt19937 rng(5);
	const auto stage = [] (const std::string& id) {
		const auto& all = campaign::stages();
		return static_cast<int>(std::find_if(all.begin(), all.end(),
			[&id] (const campaign::Stage& at) { return id == at.id; })
			- all.begin());
	};
	Dare good;
	good.stage = stage("c1s2");
	good.weapon = Weapon::Awl;
	good.blaze = 4;
	good.mark = 1000;
	check("a plain room stands", dare_stands(good)
		&& !write_dare(good).empty());
	std::string opened;
	const auto no = [&] (const char* what,
			const std::function<void(Dare&)>& spoil) {
		Dare one = good;
		spoil(one);
		if (dare_stands(one) || !write_dare(one).empty()) {
			opened += std::string(what) + "; ";
		}
	};
	no("no stage", [] (Dare& d) { d.stage = -1; });
	no("past the stages", [] (Dare& d) {
		d.stage = static_cast<int>(campaign::stages().size()); });
	no("a boss in a plain room", [&] (Dare& d) { d.stage = stage("c1s8"); });
	no("a room at the top", [] (Dare& d) { d.kind = RoomKind::Boss; });
	no("a forge", [] (Dare& d) { d.kind = RoomKind::Forge; });
	no("an event", [] (Dare& d) { d.kind = RoomKind::Event; });
	no("a vault", [] (Dare& d) { d.kind = RoomKind::Vault; });
	no("a crowned pack", [&] (Dare& d) { d.stage = stage("c2r1");
		d.kind = RoomKind::Elite; d.rule = Rule::Glass; });
	no("a crown and no rule", [] (Dare& d) { d.kind = RoomKind::Elite; });
	no("a rule on a boss", [&] (Dare& d) { d.stage = stage("c1s8");
		d.kind = RoomKind::Boss; d.rule = Rule::Glass; });
	no("a tide under a bomb", [] (Dare& d) { d.kind = RoomKind::Bomb;
		d.rule = Rule::Tide; });
	no("a blaze under nought", [] (Dare& d) { d.blaze = -1; });
	no("a blaze over the top", [] (Dare& d) { d.blaze = kBlazeTop + 1; });
	no("a ring on the road", [] (Dare& d) { d.ring = 1; });
	no("a ring at another's blaze", [] (Dare& d) { d.endless = true; });
	no("a ring past the top", [] (Dare& d) { d.endless = true; d.ring = 12;
		d.blaze = blaze_of_ring(12, 0); });
	no("no weapon", [] (Dare& d) { d.weapon = Weapon::None; });
	no("a staged second room", [] (Dare& d) { d.staged = true; });
	no("a draw for one foe", [] (Dare& d) { d.draw = 1; });
	no("an unknown card", [] (Dare& d) { d.tempers = {"gold"}; });
	no("one card too often", [] (Dare& d) {
		d.tempers.assign(static_cast<size_t>(
			temper::find("spark")->stacks + 1), "spark"); });
	no("a curse on the road", [] (Dare& d) {
		d.tempers = {"crossed_wires"}; });
	no("a curse a ring early", [] (Dare& d) { d.endless = true; d.ring = 1;
		d.blaze = 7; d.tempers = {"crossed_wires"}; });
	no("a tool that is a wick", [] (Dare& d) { d.tool = "wick"; });
	no("a sixth wick", [] (Dare& d) { d.wick = 6; });
	no("a fifth bank", [] (Dare& d) { d.bank = 5; });
	no("bellows under nought", [] (Dare& d) { d.bellows = -1; });
	no("no mark", [] (Dare& d) { d.mark = 0; });
	no("a mark under nought", [] (Dare& d) { d.mark = -5; });
	no("a mark past counting", [] (Dare& d) { d.mark = 1ll << 48; });
	no("a daily", [] (Dare& d) { d = {}; d.mode = "daily"; d.mark = 1; });
	no("a duel", [] (Dare& d) { d = {}; d.mode = "duel"; d.mark = 1; });
	no("a quick game with cards", [] (Dare& d) { d = {}; d.mode = "dig";
		d.mark = 1; d.tempers = {"spark"}; });
	for (size_t at = 0; at < campaign::stages().size(); ++at) {
		if (std::string(goal_of(campaign::stages()[at])) != "fight") {
			no("a weapon and nobody to hit", [at] (Dare& d) {
				d.stage = static_cast<int>(at); });
			no("a rule and nobody to hit", [at] (Dare& d) {
				d.stage = static_cast<int>(at); d.weapon = Weapon::None;
				d.rule = Rule::Combo; });
		}
	}
	check("a room the road never had is not one", opened.empty(), opened);

	// Noise. First as it comes, then with everything but the values right,
	// which is what somebody who had read this file would send.
	const fs::path at = folder("noise", kOther);
	Game game(at.string(), 3);
	std::string strange;
	int opens = 0;
	const auto look_in = [&] (const std::string& code) {
		Dare out;
		if (read_dare(code, out) != Reading::Good) {
			return;
		}
		++opens;
		if (!dare_stands(out) || write_dare(out) != code) {
			strange = code;
		}
		// And into it, for a second or so of it.
		if (opens % 64 == 1) {
			send(game, {{"cmd", "dare"}, {"code", code}});
			if (send(game, "dare_go")["ok"] == false) {
				strange = code;
			}
			game.tick(120);
			game.frame();
			game.events();
			send(game, "leave_room");
		}
	};
	for (int left = 1000000; left > 0; --left) {
		std::string code(rng() % 90, '\0');
		for (char& letter : code) {
			letter = left % 2 == 0 ? static_cast<char>(rng() & 255)
				: kLetters[rng() & 63];
		}
		look_in(code);
	}
	check("a million handfuls of noise open nothing", opens == 0);
	const std::string head = write_dare(good).substr(0, 4);
	for (int left = 300000; left > 0; --left) {
		std::string code = head;
		for (size_t more = 6 + rng() % 60; more > 0; --more) {
			code += kLetters[rng() & 63];
		}
		look_in(sealed(code));
	}
	// Noise is hardly ever a room: good ones with a letter or two changed
	// and the check put right are, often enough to look into.
	const std::vector<Door> road = build_road(0, 5, false);
	for (int left = 100000; left > 0; --left) {
		const Door& door = road[rng() % road.size()];
		std::string code = door.stage < 0 ? std::string()
			: write_dare(from_door(door, -1, rng));
		if (code.empty()) {
			continue;
		}
		code.resize(code.size() - 6);
		for (size_t some = 1 + rng() % 2; some > 0; --some) {
			code[4 + rng() % (code.size() - 4)] = kLetters[rng() & 63];
		}
		look_in(sealed(code));
	}
	std::printf("     %d forged codes opened a room, all of them real\n",
		opens);
	check("and nothing forged opens a room that could not be",
		strange.empty() && opens > 1000, strange);
}

// --- The climb it is answered in the middle of. ----------------------------

// All a menu shows of the climb, less what the challenge itself is.
json climb_of (json now) {
	for (const char* mine : {"dare", "dirty", "room", "result", "phase"}) {
		now.erase(mine);
	}
	return now;
}

void left_alone (const std::string& name, Game& game, const fs::path& at,
		const std::string& code, const json& after) {
	const auto before = bytes(at);
	const json was = climb_of(state(game));
	bool kept = send(game, {{"cmd", "dare"}, {"code", code}})["ok"] == true
		&& send(game, "dare_go")["ok"] == true;
	const json card = state(game)["dare"];
	kept = kept && climb_of(state(game)) == was;
	game.tick(200);
	// Begun again and walked out of, neither of which costs a thing.
	kept = kept && send(game, "retry")["ok"] == true
		&& state(game)["phase"] == "room";
	game.tick(200);
	kept = kept && climb_of(state(game)) == was;
	kept = kept && send(game, "leave_room")["ok"] == true
		&& climb_of(state(game)) == after && state(game)["phase"] == "idle"
		&& state(game)["dare"] == card;
	check(name + ": walking out of it costs nothing", kept);
	send(game, "dare_go");
	Hands none;
	redo(game, none);
	json now = state(game);
	check(name + ": and nor does losing it", now["phase"] == "result"
		&& now["result"]["won"] == false && now["result"]["code"] == ""
		&& now["result"]["runOver"] == false
		&& now["result"]["verdict"].is_null()
		&& now["result"]["dared"]["beat"] == false
		&& climb_of(now) == after, now["result"].dump());
	now = send(game, {{"cmd", "leave_room"}, {"from", "result"}})["state"];
	check(name + ": the climb is where it was, byte for byte",
		climb_of(now) == after && now["phase"] == "idle"
			&& now["dare"] == card && bytes(at) == before);
}

void check_climb (const std::string& code) {
	// On the map, with a build, two oils and lives to lose.
	{
		const fs::path at = folder("map", kOther);
		Game game(at.string(), 6);
		left_alone("on the map", game, at, code, climb_of(state(game)));
	}
	// A hand on the table.
	{
		const fs::path at = folder("hand", kOther
			+ "bridge_owed 4242\n");
		Game game(at.string(), 6);
		const json was = climb_of(state(game));
		check("with a hand out: there is one", was["draft"].is_object());
		left_alone("with a hand out", game, at, code, was);
	}
	// Inside a forge, with its own hand still to come.
	{
		const Stand stand = find_door(0, -1, [] (const Door& door) {
			return door.kind == RoomKind::Forge; });
		const fs::path at = folder("forge", stand.lines
			+ "stage c1s1 1\nrun_embers 50\n");
		Game game(at.string(), 6);
		send(game, {{"cmd", "enter_node"}, {"node", stand.node}});
		const json was = climb_of(state(game));
		check("in a forge: it is open", was["visit"].is_object());
		left_alone("in a forge", game, at, code, was);
	}
	// On the result of a room just won, before its hand is dealt.
	{
		const Stand stand = find_door(0, -1, [] (const Door& door) {
			return door.depth == 0; });
		bool won = false;
		for (unsigned seed = 1; seed <= 12 && !won; ++seed) {
			const fs::path at = folder("won", stand.lines
				+ "stage c1s1 1\nbridge_blaze "
				+ std::to_string(stand.seed) + " 0 -1 0\n");
			Game game(at.string(), seed);
			settle_in(game);
			send(game, {{"cmd", "enter_node"}, {"node", stand.node}});
			Hands hands;
			play(game, hands, 8, seed);
			won = state(game)["result"]["won"] == true;
			if (!won) {
				continue;
			}
			check("on a result: a hand is owed",
				state(game)["run"]["owed"] == true);
			// What leaving the result would have come to.
			Game twin(at.string(), 1);
			const json after = climb_of(state(twin));
			check("on a result: which is a hand on the table",
				after["draft"].is_object());
			const auto before = bytes(at);
			send(game, {{"cmd", "dare"}, {"code", code}});
			const bool went = send(game, "dare_go")["ok"] == true;
			const json now = send(game, "leave_room")["state"];
			check("on a result: the climb goes on from it", went
				&& climb_of(now) == after && bytes(at) == before);
		}
		check("on a result: there was one", won);
	}
	// Nobody has played at all.
	{
		const fs::path at = folder("new", "");
		Game game(at.string(), 6);
		left_alone("on an empty save", game, at, code,
			climb_of(state(game)));
		check("on an empty save: Start is still the first room",
			state(game)["firstRun"] == true);
	}
	// The order things may be done in.
	{
		Game game(folder("order", kOther).string(), 6);
		check("nothing on the table is nothing to answer",
			refused(send(game, "dare_go"), "not_now")
				&& state(game)["dare"].is_null());
		check("a code is words", refused(send(game, "dare"), "bad_args")
			&& refused(send(game, {{"cmd", "dare"}, {"code", 7}}),
				"bad_args"));
		send(game, {{"cmd", "dare"}, {"code", code}});
		const json card = state(game)["dare"];
		std::string body = code.substr(0, code.size() - 6);
		body[0] = 'z';
		check("a bad one leaves the good one where it is",
			refused(send(game, {{"cmd", "dare"},
				{"code", code.substr(1)}}), "bad_code")
				&& refused(send(game, {{"cmd", "dare"},
					{"code", sealed(body)}}), "old_code")
				&& state(game)["dare"] == card && card.is_object());
		send(game, {{"cmd", "quick"}, {"mode", "endless"}});
		check("not while something is running",
			refused(send(game, "dare_go"), "not_now"));
		send(game, "leave_room");
		send(game, "dare_go");
		check("nor on top of itself", refused(send(game, "dare_go"),
			"not_now") && refused(send(game, {{"cmd", "leave_room"},
				{"from", "result"}}), "not_now"));
		send(game, "dare_drop");
		check("put away under a room it goes on being answered",
			state(game)["dare"].is_null()
				&& send(game, "retry")["ok"] == true
				&& state(game)["room"]["dare"] == true);
		send(game, "leave_room");
		check("and then is gone", refused(send(game, "dare_go"),
			"not_now"));
	}
}

} // namespace

int main (int argc, char** argv) {
	if (argc < 2) {
		std::printf("usage: darecheck <scratch folder>\n");
		return 1;
	}
	root = argv[1];
	for (const char* name : {"FORCETRIS_CAMPAIGN", "FORCETRIS_CAREER",
			"FORCETRIS_PROFILE", "FORCETRIS_HISCORE"}) {
		unsetenv(name);
	}
	check_codes();
	check_rooms();

	// --- The same room twice, by everything that could tell them apart. ---
	const std::string starred = "stage c1s1 1\n";
	const auto cool = [] (const Stand& stand, int blaze) {
		return "bridge_blaze " + std::to_string(stand.seed) + " "
			+ std::to_string(blaze) + " -1 0\n";
	};
	const Won first = win("first", "", -1);
	answered("the staged room", first, [] (const Dare& dare) {
		return dare.staged && dare.weapon == Weapon::Hammer; });

	Stand stand = find_door(0, -1, [] (const Door& door) {
		return door.kind == RoomKind::Battle && door.depth > 0
			&& door.stage >= 0 && lone_fight(campaign::stages()[
				static_cast<size_t>(door.stage)]); });
	answered("metal, a tool and both oils", win("kitted", stand.lines
		+ starred + "forge wick 3\nforge bank 2\nforge bellows 4\n"
		"forge sense 2\nforge tool_shear 1\ntool tool_shear\n"
		"run_oils hot,frost\nrun_tempers spark,first_blood,spark,riposte\n"
		+ cool(stand, 2) + "bridge_weapon " + std::to_string(stand.seed)
		+ " chain\n", stand.node), [] (const Dare& dare) {
			return dare.wick == 3 && dare.bank == 2 && dare.bellows == 4
				&& dare.tool == "tool_shear" && dare.hot && dare.frost
				&& dare.weapon == Weapon::Chain
				&& dare.tempers.size() == 4; });

	stand = find_door(0, -1, [] (const Door& door) {
		return door.kind == RoomKind::Rush; });
	answered("a rush over a low fire", win("rush", stand.lines + starred
		+ cool(stand, 1) + "bridge_weapon " + std::to_string(stand.seed)
		+ " torch\n", stand.node), [] (const Dare& dare) {
			return dare.kind == RoomKind::Rush && dare.draw != 0
				&& dare.blaze == 1 && dare.weapon == Weapon::Torch; });

	stand = find_door(1, -1, [] (const Door& door) {
		return door.kind == RoomKind::Bomb && door.rule != Rule::None
			&& door.rule != Rule::NoHold; });
	answered("a bomb in the second chapter", win("bomb", stand.lines
		+ starred + "stage c1s8 1\nrun_tempers four_hammer,opener\n"
		+ cool(stand, 6) + "bridge_weapon " + std::to_string(stand.seed)
		+ " awl\n", stand.node), [] (const Dare& dare) {
			return dare.kind == RoomKind::Bomb && dare_place(dare) == 2
				&& dare.rule != Rule::None; });

	stand = find_door(2, -1, [] (const Door& door) {
		return door.kind == RoomKind::Elite && door.rule != Rule::NoHold; });
	answered("a crown in the third", win("elite", stand.lines + starred
		+ "run_tempers breaker,long_stun\n" + cool(stand, 0), stand.node),
		[] (const Dare& dare) { return dare.kind == RoomKind::Elite
			&& dare_place(dare) == 3; });

	for (const RoomKind kind : {RoomKind::Miniboss, RoomKind::Boss}) {
		stand = find_door(0, -1, [kind] (const Door& door) {
			return door.kind == kind; });
		answered(kind_id(kind), win("watch", stand.lines + starred
			+ cool(stand, 0), stand.node), [kind] (const Dare& dare) {
				return dare.kind == kind; });
	}

	stand = find_door(1, -1, [] (const Door& door) {
		return door.stage >= 0 && std::string(goal_of(campaign::stages()[
			static_cast<size_t>(door.stage)])) == "dig"; });
	answered("a dig", win("dig", stand.lines + starred + "run_oils hot\n"
		+ cool(stand, 5), stand.node), [] (const Dare& dare) {
			return dare.weapon == Weapon::None && dare.hot; });

	stand = find_door(0, 2, [] (const Door& door) {
		return door.kind == RoomKind::Battle && door.depth == 1
			&& door.stage >= 0 && lone_fight(campaign::stages()[
				static_cast<size_t>(door.stage)]); });
	answered("a ring up, with a curse on", win("ring", stand.lines + starred
		+ "run_tempers heavy_hand,crossed_wires,breaker,four_hammer\n",
		stand.node), [] (const Dare& dare) {
			return dare.endless && dare.ring == 2
				&& dare_place(dare) == 3; });

	// --- The quick games, lost or run out: the score is what is sent. ----
	for (const char* mode : {"sprint", "endless", "rising", "dig",
			"bunker"}) {
		Game game(folder("quick", "").string(), 17);
		settle_in(game);
		Won out;
		out.room = send(game, {{"cmd", "quick"}, {"mode", mode}})
			["state"]["room"];
		out.rules = rules_of(game);
		out.seen = play(game, out.hands, 4, 9, 1500);
		out.result = state(game)["result"];
		out.won = out.result.is_object();
		answered(std::string("quick ") + mode, out,
			[mode] (const Dare& dare) { return dare.mode == mode; });
	}

	// --- What cannot be sent. ---------------------------------------------
	{
		const auto code_of = [] (Game& game) {
			Hands none;
			redo(game, none);
			const json result = state(game)["result"];
			return result.is_object() ? result["code"].get<std::string>()
				: std::string("still going");
		};
		Game lost(folder("lost", "").string(), 3);
		send(lost, "first_run");
		check("a fight lost has no code", code_of(lost).empty());
		Game daily(folder("daily", "").string(), 3);
		send(daily, {{"cmd", "quick"}, {"mode", "daily"}});
		check("nor a daily", code_of(daily).empty());
		Game duel(folder("duel", "").string(), 3);
		send(duel, {{"cmd", "quick"}, {"mode", "duel"}, {"rank", 6}});
		check("nor a duel", code_of(duel).empty());
		const Stand vault = find_door(0, -1, [] (const Door& door) {
			return door.kind == RoomKind::Vault; });
		Game open(folder("vault", vault.lines + starred).string(), 3);
		const json now = send(open, {{"cmd", "enter_node"},
			{"node", vault.node}});
		check("nor a vault, though there is something in it to hit",
			now["state"]["room"]["weapon"] == "hammer"
				&& code_of(open).empty());
		int watch = 0;
		while (std::string(goal_of(campaign::stages()[
				static_cast<size_t>(watch)])) != "survive") {
			++watch;
		}
		bool held = false;
		for (unsigned seed = 1; seed <= 8 && !held; ++seed) {
			Game out(folder("watch", "").string(), seed);
			send(out, {{"cmd", "autopilot"}, {"rank", 8}});
			out.rehearse(watch, campaign::kMild, {}, seed, 0);
			const bool bare = state(out)["room"]["weapon"] == "";
			out.tick(kGiveUp);
			const json result = state(out)["result"];
			held = bare && result.is_object() && result["won"] == true
				&& result["code"] == "";
		}
		check("nor a watch, even one held", held);
	}

	// --- Out of a battle log: every room there is, won or not. ------------
	const auto logged = [&] (const std::string& name, const std::string& save,
			const std::function<json(Game&)>& enter) {
		Game game(folder("logged", save).string(), 21);
		settle_in(game);
		const json now = enter(game)["state"]["room"];
		if (!now.is_object()) {
			check(name + ": there is a room to log", false);
			return;
		}
		Hands hands;
		hands.crossed = save.find("crossed_wires") != save.npos;
		const auto rules = rules_of(game);
		const auto seen = play(game, hands, 5, 9, 1500);
		const json result = state(game)["result"];

		const fs::path at = folder("other", kOther);
		Game other(at.string(), 987654);
		settle_in(other);
		const auto before = bytes(at);
		// As it comes back out of a file.
		const json again = send(other, {{"cmd", "rebuild"},
			{"kit", json::parse(now["kit"].dump())}});
		const json& room = again["state"]["room"];
		bool same = again["ok"] == true && rules_of(other) == rules;
		for (const char* field : {"stage", "kind", "rule", "foes", "queue",
				"place", "par", "blaze", "weapon", "tool", "tempers",
				"kit"}) {
			same = same && room[field] == now[field];
		}
		check(name + ": the log opens the very same room", same,
			room.dump() + " / " + now.dump());
		const auto redone = redo(other, hands);
		const json told = state(other)["result"];
		same = redone == seen && seen.size() > 200
			&& hands.presses.size() > 20 && told.is_object();
		for (const char* field : {"won", "seconds", "score", "pieces",
				"lines", "attack", "damage", "bestHit", "breaks",
				"maxCombo"}) {
			same = same && told[field] == result[field];
		}
		check(name + ": and the same keys the same game", same,
			std::to_string(redone.size()) + " frames against "
			+ std::to_string(seen.size()));
		check(name + ": on a save that never moved", bytes(at) == before);
	};
	const auto door = [] (int node) {
		return [node] (Game& game) { return send(game,
			{{"cmd", "enter_node"}, {"node", node}}); };
	};
	logged("a fight given up on", "", [] (Game& game) {
		return send(game, "first_run"); });
	for (int chapter = 0; chapter < 3; ++chapter) {
		stand = find_door(chapter, -1, [] (const Door& at) {
			return at.kind == RoomKind::Vault; });
		logged("a vault in chapter " + std::to_string(chapter + 1),
			stand.lines + starred + "stage c1s8 1\nstage c2s8 1\n"
			+ cool(stand, 5) + "run_tempers breaker,four_hammer\n",
			door(stand.node));
	}
	stand = find_door(1, -1, [] (const Door& at) {
		return at.stage >= 0 && std::string(goal_of(campaign::stages()[
			static_cast<size_t>(at.stage)])) == "survive"; });
	logged("a watch", stand.lines + starred + cool(stand, 4),
		door(stand.node));
	stand = find_door(0, 15, [] (const Door& at) {
		return at.kind == RoomKind::Battle && at.stage >= 0
			&& lone_fight(campaign::stages()[
				static_cast<size_t>(at.stage)]); });
	logged("a ring no link goes to", stand.lines + starred
		+ "run_tempers heavy_hand,crossed_wires\n", door(stand.node));
	logged("a daily", "", [] (Game& game) { return send(game,
		{{"cmd", "quick"}, {"mode", "daily"}}); });
	{
		Game game(folder("bent", "").string(), 3);
		const json good = send(game, "first_run")["state"]["room"]["kit"];
		send(game, "leave_room");
		std::string opened;
		const auto no = [&] (const char* field, const json& value) {
			json bent = good;
			bent[field] = value;
			if (!refused(send(game, {{"cmd", "rebuild"}, {"kit", bent}}),
					"bad_args")) {
				opened += std::string(field) + " " + value.dump() + "; ";
				send(game, "leave_room");
			}
		};
		no("stage", -1);
		no("stage", 100000);
		no("stage", "c1s1");
		no("kind", "vault");
		no("kind", "forge");
		no("kind", "attic");
		no("rule", "none");
		no("weapon", "");
		no("weapon", "spoon");
		no("mode", "duel");
		no("mode", "chess");
		no("ring", 3);
		no("blaze", -1);
		no("wick", 99);
		no("tool", "spoon");
		no("tempers", 7);
		no("place", 2);
		json torn = good;
		torn.erase("foes");
		check("a log that was tampered with opens nothing", opened.empty()
			&& refused(send(game, {{"cmd", "rebuild"}, {"kit", torn}}),
				"bad_args")
			&& refused(send(game, {{"cmd", "rebuild"}, {"kit", 5}}),
				"bad_args")
			&& refused(send(game, "rebuild"), "bad_args")
			&& send(game, {{"cmd", "rebuild"}, {"kit", good}})["ok"]
				== true, opened);
		check("a duel has no kit to log", send(
			(send(game, "leave_room"), game), {{"cmd", "quick"},
				{"mode", "duel"}, {"rank", 2}})["state"]["room"]["kit"]
			.is_null());
	}

	if (first.won) {
		check_climb(first.result["code"]);
	}

	std::error_code ignored;
	fs::remove_all(root, ignored);
	std::printf("%s\n", failures == 0 ? "all dare checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

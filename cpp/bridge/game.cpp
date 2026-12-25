#include "game.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <filesystem>
#include <map>
#include <sstream>
#include <utility>

#include "forcetris/hiscore.hpp"
#include "forcetris/munch.hpp"
#include "forcetris/profile.hpp"
#include "forcetris/rating.hpp"
#include "forcetris/replay.hpp"
#include "forcetris/temper.hpp"

namespace forcetris {
namespace bridge {

using nlohmann::json;

namespace {

constexpr int kFrame = 20;       // Milliseconds in a frame.
constexpr int kFoes = 3;
constexpr int kPreviews = 5;
constexpr int kCells = kWidth * kHeight;
constexpr int kRoomCountdown = 60;
constexpr int kDuelCountdown = 150;
constexpr int kRoundLinger = 150;
constexpr int kMatchLinger = 100;
// A screen that stops draining must not grow the heap for ever.
constexpr size_t kEventCap = 4096;

// The six lines this side adds to the older files. Both files keep a line
// they do not know, so an older build carries these through untouched.
constexpr const char* kOwedLine = "bridge_owed";
constexpr const char* kBlazeLine = "bridge_blaze";
constexpr const char* kRoadLine = "bridge_road";
constexpr const char* kWeaponLine = "bridge_weapon";
constexpr const char* kArmLine = "bridge_arm";
constexpr const char* kStreakLine = "daily_streak";

// A bomb is never shorter than this, however quick its room should be.
constexpr int kBombSeconds = 25;
constexpr int kBombRows = 4;
constexpr int kBombRowsLow = 3; // Under a blaze of two.
constexpr int kBombRowsTop = 10;
// A rush is long and a bomb is on top of its foe: over a low fire, neither
// sends as much as a room does. From here up they do.
constexpr int kFullBlaze = 3;
constexpr double kLowPower = 0.55;
// A layer of a vault, at the first door's prices: about what a fight pays.
constexpr int kVaultEmbers = 10;
constexpr int kVaultLayers = 3;

struct QuickMode {
	const char* id;         // What the screen calls it.
	const char* table;      // The name its scores were always kept under.
	int gametype;
};
constexpr QuickMode kQuick[] = {
	{"sprint", "blaze", 1},
	{"endless", "ignition", 0},
	{"rising", "inferno", 2},
	{"dig", "meltdown", 3},
	{"bunker", "bunker", 4},
	{"duel", "duel", 5},
	{"daily", "ignition", 0},
};

// The rising floor, for someone who picked it to see a floor rise: the first
// row a quarter of a minute in, then sooner with every ten lines. Measured
// with foe_balance --rising.
constexpr int kRiseFirst = 15 * 50;
constexpr int kRisePeriod = 425;
constexpr int kRiseStep = 16;

// Holding out: a row every five seconds to begin with, and every one of them
// has the next come a little sooner, until nobody holds out. Measured with
// foe_balance --bunker.
constexpr double kBunkerHaste = 0.98;

const QuickMode* quick_mode (const std::string& id) {
	for (const QuickMode& mode : kQuick) {
		if (id == mode.id) {
			return &mode;
		}
	}
	return nullptr;
}

const campaign::Stage& stage_at (int index) {
	return campaign::stages()[static_cast<size_t>(index)];
}

const char* event_id (int event) {
	static const char* ids[] = {
		"scrap_dealer", "tithe", "stray_spark", "quench_trough",
	};
	return ids[event];
}

const char* device_id (int place) {
	static const char* ids[] = {"lightning", "crucible", "heart"};
	return ids[std::clamp(place, 1, 3) - 1];
}

// Twice the weight, floored where a piece can still be played.
int weighed (int fall_delay) {
	return std::min(fall_delay, std::max(6, fall_delay / 2));
}

bool holds (const std::vector<std::string>& list, const std::string& id) {
	return std::find(list.begin(), list.end(), id) != list.end();
}

int count_of (const std::vector<std::string>& list, const std::string& id) {
	return static_cast<int>(std::count(list.begin(), list.end(), id));
}

// A cell the way the frame view spells it. The board must come unsealed: a
// sealed column reads as solid wall, and the wall is a field of its own.
int cell_of (const Board& bare, int x, int y) {
	const int form = bare.at(x, y);
	return form >= 0 && bare.iron_row(y) ? form + 16 : form;
}

Board unsealed (Board board) {
	board.set_sealed(0);
	return board;
}

int stack_of (const Board& board) {
	const Board bare = unsealed(board);
	for (int y = 0; y < kHeight; ++y) {
		for (int x = 0; x < kWidth; ++x) {
			if (bare.at(x, y) >= 0) {
				return kHeight - y;
			}
		}
	}
	return 0;
}

// The outermost columns still open: a room that is already narrow has its
// walls further in, and sealing a wall would be a blow that does nothing.
int edge_mask (int walls, bool left, bool right) {
	int mask = 0;
	if (left) {
		for (int x = 0; x < kWidth; ++x) {
			if ((walls >> x & 1) == 0) {
				mask |= 1 << x;
				break;
			}
		}
	}
	if (right) {
		for (int x = kWidth - 1; x >= 0; --x) {
			if ((walls >> x & 1) == 0) {
				mask |= 1 << x;
				break;
			}
		}
	}
	return mask;
}

bool whole_number (const json& command, const char* name, int& out) {
	const auto at = command.find(name);
	if (at == command.end() || !at->is_number()) {
		return false;
	}
	const double value = at->get<double>();
	if (!(value >= -1e9 && value <= 1e9) || value != std::floor(value)) {
		return false;
	}
	out = static_cast<int>(value);
	return true;
}

bool word (const json& command, const char* name, std::string& out) {
	const auto at = command.find(name);
	if (at == command.end() || !at->is_string()) {
		return false;
	}
	out = at->get<std::string>();
	return true;
}

// A line this side keeps in somebody else's file.
std::string kept (const std::vector<std::string>& lines, const char* key) {
	const std::string head = std::string(key) + " ";
	for (const std::string& line : lines) {
		if (line.rfind(head, 0) == 0) {
			return line.substr(head.size());
		}
	}
	return {};
}

void keep (std::vector<std::string>& lines, const char* key,
		const std::string& value) {
	const std::string head = std::string(key) + " ";
	lines.erase(std::remove_if(lines.begin(), lines.end(),
		[&head] (const std::string& line) {
			return line.rfind(head, 0) == 0;
		}), lines.end());
	if (!value.empty()) {
		lines.push_back(head + value);
	}
}

std::string day_of (std::time_t when) {
	char stamp[16] = "";
	if (std::tm* local = std::localtime(&when)) {
		std::strftime(stamp, sizeof stamp, "%Y-%m-%d", local);
	}
	return stamp;
}

// The day before a date, reckoned at noon so no clock change can make a
// day twenty-three hours long and lose one.
std::string day_before (const std::string& date) {
	std::tm when{};
	int year = 0;
	if (std::sscanf(date.c_str(), "%d-%d-%d", &year, &when.tm_mon,
			&when.tm_mday) != 3) {
		return {};
	}
	when.tm_year = year - 1900;
	when.tm_mon -= 1;
	when.tm_mday -= 1;
	when.tm_hour = 12;
	when.tm_isdst = -1;
	return day_of(std::mktime(&when));
}

} // namespace

const std::vector<Field>& frame_fields () {
	static const std::vector<Field> fields = {
		{"frame", 1}, {"phase", 1}, {"countdown", 1}, {"paused", 1},
		{"form", 1}, {"pieceState", 1}, {"pieceCells", 8},
		{"ghostCells", 8}, {"pieceId", 1}, {"soft", 1},
		{"hold", 1}, {"holdLocked", 1},
		{"next", kPreviews}, {"lines", 1}, {"score", 1}, {"pieces", 1},
		{"combo", 1}, {"b2b", 1}, {"surge", 1}, {"pending", 1},
		{"flow", 1}, {"overdrive", 1}, {"overdriveTotal", 1}, {"fuse", 1},
		{"clock", 1}, {"goalNow", 1}, {"goalTotal", 1}, {"sealed", 1},
		{"coldIron", 1}, {"dim", 1}, {"fog", 1}, {"holdBarred", 1},
		{"heavy", 1}, {"tool", 1}, {"stack", 1}, {"embers", 1},
		{"timer", 1}, {"timerTotal", 1}, {"wave", 1}, {"device", 1},
		{"target", 1}, {"board", kCells},
		{"foeCount", 1}, {"foeHp", kFoes}, {"foeMaxHp", kFoes},
		{"foePhase", kFoes}, {"foeIntent", kFoes}, {"foePower", kFoes},
		{"foeLeft", kFoes}, {"foeSpan", kFoes}, {"foeBreak", kFoes},
		{"foeStun", kFoes}, {"foeGuard", kFoes}, {"foeDown", kFoes},
		{"foeBurn", kFoes}, {"foeCrack", kFoes}, {"foeCrackAt", kFoes},
		{"foeCounter", kFoes}, {"foeRage", kFoes},
		{"duelBoard", kCells}, {"duelWins", 2}, {"duelTo", 1},
		{"duelPending", 1},
	};
	return fields;
}

Game::Game (const std::string& root, unsigned seed)
	: root_(root), seeds_(seed != 0 ? seed : std::random_device{}()) {
	json layout = json::object();
	int at = 0;
	for (const Field& field : frame_fields()) {
		layout[field.name] = {{"at", at}, {"len", field.len}};
		at += field.len;
	}
	layout_ = layout.dump();
	view_.assign(static_cast<size_t>(at), 0);
	load();
}

const Encounter* Game::encounter () const {
	return room_ && room_->encounter ? &*room_->encounter : nullptr;
}

const gui::Session* Game::session () const {
	return room_ && room_->session ? &*room_->session : nullptr;
}

// --- The files. ------------------------------------------------------------

void Game::load () {
	campaign_ = campaign::load(campaign::path(root_));
	career_ = career::load(career::path(root_));
	stand_map();
	// A hand that was owed when the tab closed is still owed.
	if (owed().left > 0) {
		deal();
	}
}

// Whether any room on the road was ever won.
bool Game::starred () const {
	return std::any_of(campaign_.stars.begin(), campaign_.stars.end(),
		[] (const auto& entry) { return entry.second > 0; });
}

// Somebody whose hands do not know the keys yet: no room won, and not one
// game in the history. A game too short to be kept there does not count,
// and neither does one walked out of.
bool Game::green () const {
	return !starred() && profile::load(profile::path(root_)).empty();
}

bool Game::unbeaten () const {
	return std::none_of(campaign_.stars.begin(), campaign_.stars.end(),
		[] (const auto& entry) {
			return entry.second > 0 && std::any_of(
				campaign::stages().begin(), campaign::stages().end(),
				[&entry] (const campaign::Stage& stage) {
					return stage.role == campaign::kBoss
						&& entry.first == stage.id;
				});
		});
}

int Game::place () const {
	const campaign::Run& run = campaign_.run;
	return 1 + (run.endless ? run.ring % 3 : run.chapter);
}

campaign::Run Game::scaled () const {
	campaign::Run run = campaign_.run;
	run.depth = run.depth * campaign::kMapDepth / rows_;
	run.seconds = run.seconds * campaign::kMapDepth / rows_;
	return run;
}

namespace {

bool leads (const Door& from, int to) {
	return std::find(from.next.begin(), from.next.end(), to)
		!= from.next.end();
}

} // namespace

void Game::stand_map () {
	campaign::Run& run = campaign_.run;
	map_.clear();
	rows_ = campaign::kMapDepth;
	if (!run.active) {
		return;
	}
	// No line, or another climb's, is a climb from before there was one:
	// it is on the map it set out on, and finishes there.
	std::istringstream in(kept(campaign_.unknown, kRoadLine));
	unsigned seed = 0;
	int rows = 0;
	int first = 0;
	const bool laid = in >> seed >> rows >> first && seed == run.seed
		&& rows == (run.endless ? campaign::kMapDepth : kRoadRows);
	if (laid) {
		rows_ = rows;
		map_ = run.endless ? build_ring(run.ring, run.seed)
			: build_road(run.chapter, run.seed, first != 0);
		// The file's reader knows no road this tall and cuts the depth
		// down to its own. The path is what was really climbed.
		run.depth = static_cast<int>(run.path.size());
	} else {
		map_ = doors_of(run.endless
			? campaign::build_endless_map(run.ring, run.seed)
			: campaign::build_map(run.chapter, run.seed));
	}
	bool sound = run.depth < rows_
		&& std::all_of(run.path.begin(), run.path.end(), [this] (int at) {
			return at >= 0 && at < static_cast<int>(map_.size());
		});
	for (size_t at = 0; laid && sound && at < run.path.size(); ++at) {
		const int here = run.path[at];
		sound = at == 0 ? map_[static_cast<size_t>(here)].depth == 0
			: leads(map_[static_cast<size_t>(run.path[at - 1])], here);
	}
	if (!sound) {
		// A path that is not on the map leads nowhere. Better no climb
		// than one with no door to take.
		run = campaign::Run{};
		map_.clear();
	}
}

void Game::save_campaign () {
	campaign::save(campaign::path(root_), campaign_);
	dirty_ = true;
}

void Game::save_career () {
	career::save(career::path(root_), career_);
	dirty_ = true;
}

void Game::wipe () {
	namespace fs = std::filesystem;
	std::error_code ignored;
	const fs::path scores = hiscore::folder(root_);
	fs::remove(campaign::path(root_), ignored);
	fs::remove(career::path(root_), ignored);
	fs::remove(profile::path(root_), ignored);
	fs::remove(scores / "fusescore.dat", ignored);
	// The mirror too, or the table heals itself straight back.
	fs::remove(scores / "back" / "fusescore.bak", ignored);
	room_.reset();
	result_ = nullptr;
	draft_.reset();
	visit_.reset();
	pilot_.reset();
	events_.clear();
	load();
	dirty_ = true;
}

// --- Commands. -------------------------------------------------------------

namespace {

// A save can hold bytes that are not text: ids are carried through as they
// were found. The page gets a mark in their place rather than no reply.
std::string written (const json& told) {
	return told.dump(-1, ' ', false, json::error_handler_t::replace);
}

} // namespace

std::string Game::call (const std::string& text) {
	want_records_ = false;
	// Parsed without exceptions: a page that sends nonsense gets told so
	// rather than taking the heap down with it.
	const json command = json::parse(text, nullptr, false);
	const std::string error = obey(command);
	json reply;
	reply["ok"] = error.empty();
	if (!error.empty()) {
		reply["error"] = error;
	}
	reply["state"] = state();
	return written(reply);
}

std::string Game::obey (const json& command) {
	std::string name;
	if (!command.is_object() || !word(command, "cmd", name)) {
		return "bad_args";
	}
	const bool playing = room_ && !room_->over;
	if (name == "state") {
		return {};
	}
	if (name == "handling") {
		const auto at = command.find("handling");
		if (at == command.end() || !at->is_object()) {
			return "bad_args";
		}
		Handling wanted;
		if (!whole_number(*at, "das", wanted.das)
			|| !whole_number(*at, "arr", wanted.arr)
			|| !whole_number(*at, "dcd", wanted.dcd)
			|| !whole_number(*at, "sdf", wanted.sdf)
			|| !whole_number(*at, "are", wanted.are)) {
			return "bad_args";
		}
		handling_.das = std::clamp(wanted.das, 0, 500);
		handling_.arr = std::clamp(wanted.arr, 0, 200);
		handling_.dcd = std::clamp(wanted.dcd, 0, 200);
		handling_.sdf = std::clamp(wanted.sdf, 5, 40);
		handling_.are = std::clamp(wanted.are, 0, 500);
		if (playing) {
			// The settings are open over a paused board as often as not,
			// and that board is where the change is about to be judged.
			SimConfig rules = room_->session->sim().config();
			grip(rules);
			room_->session->sim_mutable().impose_handling(rules);
		}
		return {};
	}
	if (name == "records") {
		want_records_ = true;
		return {};
	}
	if (name == "wipe_save") {
		wipe();
		return {};
	}
	if (name == "autopilot") {
		int rank = -1;
		return whole_number(command, "rank", rank) ? autopilot(rank)
			: "bad_args";
	}
	if (name == "abandon_run") {
		if (!campaign_.run.active) {
			return "not_now";
		}
		if (room_ && room_->mode == "road" && !room_->dare) {
			room_.reset();
			result_ = nullptr;
		}
		end_run(false);
		return {};
	}

	// --- A room in play. ----------------------------------------------
	if (name == "pause") {
		const auto on = command.find("on");
		if (on == command.end() || !on->is_boolean()) {
			return "bad_args";
		}
		if (!playing) {
			return "not_now";
		}
		room_->paused = on->get<bool>();
		if (room_->paused) {
			// The page stops hearing releases the moment a menu is up, so
			// every key is let go here or the piece comes back running.
			for (int at = 0; at <= static_cast<int>(Key::Flip); ++at) {
				room_->session->key(static_cast<Key>(at), false);
			}
		}
		return {};
	}
	if (name == "use_tool") {
		return use_tool();
	}
	if (name == "aim") {
		int foe = -1;
		if (!whole_number(command, "foe", foe)) {
			return "bad_args";
		}
		if (!playing || !room_->encounter) {
			return "not_now";
		}
		return room_->encounter->aim(foe) ? "" : "bad_args";
	}
	std::string from;
	if ((name == "retry" || name == "leave_room") && playing
			&& word(command, "from", from) && from == "result") {
		// Pressed on a result that has already given way to the next room.
		// Taken at its word it would be a surrender, and cost a life.
		return "not_now";
	}
	if (name == "retry") {
		return retry();
	}
	if (name == "leave_room") {
		return leave_room();
	}
	if (name == "name_score") {
		std::string who;
		return word(command, "name", who) ? name_score(who) : "bad_args";
	}

	// Read whenever the link is opened: a room being played has its own.
	if (name == "dare") {
		std::string code;
		return word(command, "code", code) ? dare(code) : "bad_args";
	}
	if (name == "dare_drop") {
		dare_.reset();
		return {};
	}

	// --- Everything below belongs to the menus. -----------------------
	if (playing) {
		return "not_now";
	}
	if (name == "dare_go") {
		return dare_ ? answer(*dare_) : "not_now";
	}
	if (name == "rebuild") {
		const auto kit = command.find("kit");
		return kit != command.end() ? rebuild(*kit) : "bad_args";
	}
	if (name == "first_run") {
		return first_run();
	}
	if (name == "new_run") {
		int chapter = 0;
		int difficulty = 0;
		const auto climb = command.find("endless");
		const bool endless = climb != command.end() && climb->is_boolean()
			&& climb->get<bool>();
		if (!whole_number(command, "chapter", chapter)
			|| !whole_number(command, "difficulty", difficulty)) {
			return "bad_args";
		}
		Weapon chosen = arm();
		if (command.contains("weapon")) {
			std::string id;
			if (!word(command, "weapon", id)
				|| weapon_of(id) == Weapon::None) {
				return "bad_args";
			}
			chosen = weapon_of(id);
		}
		return new_run(chapter, difficulty, endless, chosen);
	}
	if (name == "quick") {
		std::string mode;
		int rank = 0;
		int first_to = 1;
		if (!word(command, "mode", mode)
			|| (command.contains("rank")
				&& !whole_number(command, "rank", rank))
			|| (command.contains("firstTo")
				&& !whole_number(command, "firstTo", first_to))) {
			return "bad_args";
		}
		return quick(mode, rank, first_to);
	}
	if (name == "anvil_buy" || name == "tool_equip") {
		std::string id;
		if (!word(command, "id", id)) {
			return "bad_args";
		}
		return name == "anvil_buy" ? anvil_buy(id) : tool_equip(id);
	}
	if (name == "enter_node") {
		int node = -1;
		return whole_number(command, "node", node) ? enter_node(node)
			: "bad_args";
	}
	if (name.rfind("draft_", 0) == 0) {
		return draft_command(name, command);
	}
	if (name.rfind("forge_", 0) == 0) {
		return forge_command(name, command);
	}
	if (name == "event_accept") {
		return event_accept();
	}
	if (name == "leave_visit") {
		if (!visit_ || draft_) {
			return "not_now";
		}
		visit_.reset();
		return {};
	}
	return "bad_args";
}

// --- The run. --------------------------------------------------------------

int Game::price (int base) const {
	return campaign::priced(base, scaled());
}

void Game::begin_run (int chapter, int difficulty, bool endless,
		unsigned seed, Weapon weapon) {
	campaign::Run& run = campaign_.run;
	run = campaign::Run{};
	run.active = true;
	run.chapter = chapter;
	run.seed = seed;
	run.endless = endless;
	// The climb is always white heat: one death ends it.
	run.difficulty = endless ? campaign::kWhite : difficulty;
	const auto level = [this] (const char* id) {
		const auto found = campaign_.forge.find(id);
		return found != campaign_.forge.end() ? found->second : 0;
	};
	// Bought lives ride on every fire; only forged brings its own.
	run.lives = (run.difficulty == campaign::kForged
		? campaign::kForgedLives : 0) + level("lifeblood");
	run.embers = 12 * level("warchest");
	// A result still on the screen gives way: its own doors lead here.
	room_.reset();
	result_ = nullptr;
	draft_.reset();
	visit_.reset();
	verdict_.reset();
	keep(campaign_.unknown, kRoadLine, std::to_string(seed) + " "
		+ std::to_string(endless ? campaign::kMapDepth : kRoadRows) + " "
		+ (!endless && unbeaten() ? "1" : "0"));
	keep(campaign_.unknown, kWeaponLine, std::to_string(seed) + " "
		+ weapon_id(weapon));
	keep(campaign_.unknown, kArmLine, weapon_id(weapon));
	stand_map();
	owe(campaign::free_drafts(campaign_.forge) > 0 ? 1 : 0);
	keep(campaign_.unknown, kBlazeLine, {});
	if (!run.endless) {
		bank({blaze_start(run.difficulty), -1, 0});
	}
	save_campaign();
}

std::string Game::new_run (int chapter, int difficulty, bool endless,
		Weapon weapon) {
	if (difficulty < campaign::kMild || difficulty > campaign::kWhite
		|| chapter < 0
		|| chapter >= static_cast<int>(campaign::chapters().size())) {
		return "bad_args";
	}
	if (campaign_.run.active) {
		return "not_now";
	}
	if (endless ? !campaign::endless_open(campaign_)
		: !campaign::chapter_open(campaign_, chapter)) {
		return "locked";
	}
	begin_run(endless ? 0 : chapter, difficulty, endless, seeds_(), weapon);
	if (owed().left > 0) {
		deal();
	}
	return {};
}

std::string Game::first_run () {
	if (campaign_.run.active) {
		return "not_now";
	}
	// The first room is a particular room, and which rooms stand at the
	// entrance is the seed's business - so the seed is chosen. The bound is
	// only there to be a bound.
	unsigned seed = seeds_();
	int door = -1;
	for (int tries = 0; tries < 10000 && door < 0; ++tries, ++seed) {
		const auto doors = build_road(0, seed, unbeaten());
		for (size_t at = 0; at < doors.size(); ++at) {
			if (doors[at].depth == 0 && doors[at].stage == 0) {
				door = static_cast<int>(at);
				break;
			}
		}
		if (door >= 0) {
			break;
		}
	}
	if (door < 0) {
		return "not_now";
	}
	begin_run(0, campaign::kMild, false, seed, Weapon::Hammer);
	start_door(map_[static_cast<size_t>(door)], door, road_fire(),
		campaign_.run.tempers, draw_of(door), weapon());
	return {};
}

void Game::end_run (bool won) {
	campaign::Run& run = campaign_.run;
	if (!run.active) {
		return;
	}
	// Graded as the road the grades were set on, and told as the one it was.
	verdict_ = campaign::grade_run(scaled(), won);
	if (!run.endless) {
		verdict_->rows = run.depth;
	}
	verdict_->seconds = std::max(0, run.seconds);
	campaign_.slag += (run.embers / 5)
		* campaign::slag_percent(run.difficulty) / 100;
	run = campaign::Run{};
	map_.clear();
	draft_.reset();
	visit_.reset();
	owe(0);
	keep(campaign_.unknown, kBlazeLine, {});
	keep(campaign_.unknown, kRoadLine, {});
	keep(campaign_.unknown, kWeaponLine, {});
	save_campaign();
}

bool Game::pickable (int node) const {
	const campaign::Run& run = campaign_.run;
	if (!run.active || node < 0 || node >= static_cast<int>(map_.size())
		|| map_[static_cast<size_t>(node)].depth != run.depth) {
		return false;
	}
	if (run.path.empty()) {
		return true;
	}
	return leads(map_[static_cast<size_t>(run.path.back())], node);
}

std::string Game::enter_node (int node) {
	if (!campaign_.run.active || draft_ || visit_ || room_) {
		return "not_now";
	}
	if (node < 0 || node >= static_cast<int>(map_.size())) {
		return "bad_args";
	}
	if (!pickable(node)) {
		return "locked";
	}
	const Door& at = map_[static_cast<size_t>(node)];
	campaign::Run& run = campaign_.run;
	if (at.kind != RoomKind::Forge && at.kind != RoomKind::Event) {
		start_door(at, node, road_fire(), run.tempers, draw_of(node),
			weapon());
		return {};
	}
	// A stop is spent on the way in and saved spent, so a tab closed
	// mid-visit can never farm a forge twice.
	run.path.push_back(node);
	run.depth += 1;
	Visit visit;
	visit.node = node;
	if (at.kind == RoomKind::Event) {
		visit.event = static_cast<int>((run.seed
			^ (0x9e3779b9u * static_cast<unsigned>(node + 1))) % 4);
	}
	visit_ = visit;
	save_campaign();
	return {};
}

// --- The spoils. -----------------------------------------------------------

// A hand owed is written down until it is closed. The seed is on the line
// so a hand owed to one climb can never be collected by the next. Alone it
// is one card out of an untouched hand, which is all it used to say.
void Game::owe (int left, int taken, unsigned salt, bool extra) {
	std::string line;
	if (left > 0) {
		line = std::to_string(campaign_.run.seed);
		if (left > 1 || taken > 0) {
			line += " " + std::to_string(left);
		}
		if (taken > 0) {
			line += " " + std::to_string(taken);
		}
		if (taken > 0 && (salt > 0 || extra)) {
			line += " " + std::to_string(salt) + (extra ? " 1" : " 0");
		}
	}
	keep(campaign_.unknown, kOwedLine, line);
}

Game::Owed Game::owed () const {
	std::istringstream in(kept(campaign_.unknown, kOwedLine));
	unsigned seed = 0;
	if (!campaign_.run.active || !(in >> seed)
		|| seed != campaign_.run.seed) {
		return {};
	}
	Owed out{1, 0};
	int told = 0;
	if (in >> told) {
		out.left = std::clamp(told, 1, 3);
	}
	if (in >> told) {
		out.taken = std::clamp(told, 0,
			static_cast<int>(campaign_.run.tempers.size()));
	}
	int extra = 0;
	if (in >> out.salt >> extra) {
		out.extra = extra != 0;
	} else {
		out.salt = 0;
	}
	return out;
}

// --- The blaze. ------------------------------------------------------------

// The seed is on this line too: what one climb was lit to says nothing
// about the next. No line is a save from before there was one, and that
// climb is at whatever its fire starts at.
Game::Blaze Game::blaze () const {
	const campaign::Run& run = campaign_.run;
	Blaze out;
	if (run.endless) {
		out.now = blaze_of_ring(run.ring, run.depth);
		return out;
	}
	out.now = blaze_start(run.difficulty);
	std::istringstream in(kept(campaign_.unknown, kBlazeLine));
	unsigned seed = 0;
	Blaze told;
	if (in >> seed >> told.now >> told.node >> told.losses
		&& seed == run.seed) {
		out.now = std::clamp(told.now, 0, kBlazeTop);
		out.node = told.node;
		out.losses = std::clamp(told.losses, 0, 99);
	}
	return out;
}

void Game::bank (const Blaze& blaze) {
	keep(campaign_.unknown, kBlazeLine, std::to_string(campaign_.run.seed)
		+ " " + std::to_string(blaze.now) + " " + std::to_string(blaze.node)
		+ " " + std::to_string(blaze.losses));
}

Game::Fire Game::road_fire () const {
	const campaign::Run& run = campaign_.run;
	return {run.difficulty, run.endless, run.ring, blaze().now};
}

// No line, another climb's, or a weapon this build has never heard of: a
// hammer, which is what every climb before there was a choice was.
Weapon Game::weapon () const {
	std::istringstream in(kept(campaign_.unknown, kWeaponLine));
	unsigned seed = 0;
	std::string id;
	const bool ours = campaign_.run.active && in >> seed >> id
		&& seed == campaign_.run.seed;
	return ours && weapon_of(id) != Weapon::None ? weapon_of(id)
		: Weapon::Hammer;
}

Weapon Game::arm () const {
	const Weapon last = weapon_of(kept(campaign_.unknown, kArmLine));
	return last != Weapon::None ? last : Weapon::Hammer;
}

json Game::move_blaze (bool won, int stars) {
	const Room& room = *room_;
	if (!campaign_.run.active || campaign_.run.endless || room.node < 0) {
		// A record is only one if every climb is alike, and a rehearsal is
		// nobody's climb.
		return nullptr;
	}
	Blaze held = blaze();
	const int from = held.now;
	const int tries = won ? 0
		: (held.node == room.node ? held.losses : 0) + 1;
	held.now = room.encounter
		? blaze_after_fight(from, won, room.session->sim().frame() * 0.02,
			room.par, room.peak, tries)
		: blaze_after_watch(from, won, stars, tries);
	held.node = won ? -1 : room.node;
	held.losses = tries;
	bank(held);
	return {{"from", from}, {"to", held.now}};
}

void Game::deal (unsigned salt) {
	const campaign::Run& run = campaign_.run;
	if (!run.active) {
		return;
	}
	Draft hand = draft_ ? *draft_ : Draft{};
	if (!draft_) {
		const Owed due = owed();
		hand.picks = std::max(1, due.left);
		hand.taken = due.taken;
		hand.extra = due.extra;
		salt = due.salt;
	}
	// A hand somebody has already taken from is laid out as it was dealt,
	// and what they took goes from it.
	const std::vector<std::string> before(run.tempers.begin(),
		run.tempers.end() - hand.taken);
	hand.salt = salt;
	hand.heat = run.depth;
	// The ring is stirred in so a climb does not meet the same six hands
	// on every floor; ring nought leaves the seed what it always was.
	hand.seed = run.seed
		^ (0x9e3779b9u * static_cast<unsigned>(run.depth + 1))
		^ (0xc2b2ae35u * static_cast<unsigned>(run.ring));
	hand.lead = !run.endless && run.depth == 1 && !visit_;
	hand.offers = temper::offer(hand.seed, hand.heat, before, salt,
		true);
	if (hand.lead) {
		// The first hand of a climb always holds a card that makes the
		// next number bigger. Somebody who has just learned to hit things
		// should be able to choose to hit them harder.
		static const std::vector<std::string> kBite = {
			"heavy_hand", "first_blood", "four_hammer", "breaker",
		};
		const bool bites = std::any_of(kBite.begin(), kBite.end(),
			[&hand] (const std::string& id) {
				return holds(hand.offers, id);
			});
		for (size_t step = 0; !bites && step < kBite.size(); ++step) {
			const std::string& id
				= kBite[(hand.seed / 7 + salt + step) % kBite.size()];
			if (count_of(before, id) < temper::find(id)->stacks
				&& !hand.offers.empty()) {
				hand.offers.back() = id;
				break;
			}
		}
	}
	for (size_t at = before.size(); at < run.tempers.size(); ++at) {
		const auto gone = std::find(hand.offers.begin(), hand.offers.end(),
			run.tempers[at]);
		if (gone != hand.offers.end()) {
			hand.offers.erase(gone);
		}
	}
	if (hand.offers.empty()) {
		// The pool ran dry. Nothing is owed that cannot be paid.
		draft_.reset();
		owe(0);
		return;
	}
	draft_ = std::move(hand);
}

void Game::close_draft () {
	draft_.reset();
	owe(0);
	save_campaign();
}

namespace {

// Whether one more pick would have a card to be spent on.
bool spare_card (const std::vector<std::string>& offers, int picks) {
	return static_cast<int>(offers.size()) > picks;
}

} // namespace

std::string Game::draft_command (const std::string& name,
		const json& command) {
	campaign::Run& run = campaign_.run;
	if (!draft_ || !run.active) {
		return "not_now";
	}
	if (name == "draft_take") {
		int at = -1;
		if (!whole_number(command, "at", at) || at < 0
			|| at >= static_cast<int>(draft_->offers.size())) {
			return "bad_args";
		}
		run.tempers.push_back(draft_->offers[static_cast<size_t>(at)]);
		draft_->offers.erase(draft_->offers.begin() + at);
		draft_->taken += 1;
		if (--draft_->picks <= 0 || draft_->offers.empty()) {
			close_draft();
			return {};
		}
		// Settled card by card: a reload deals what is left of this hand,
		// and never the whole of it again.
		owe(draft_->picks, draft_->taken, draft_->salt, draft_->extra);
		save_campaign();
		return {};
	}
	if (name == "draft_reroll") {
		const int cost = price(temper::kRerollCost);
		if (draft_->taken > 0) {
			return "not_now";
		}
		if (run.embers < cost) {
			return "poor";
		}
		run.embers -= cost;
		deal(draft_->salt + 1);
		return {};
	}
	if (name == "draft_extra") {
		const int cost = price(temper::kExtraPickCost);
		if (draft_->extra || !spare_card(draft_->offers, draft_->picks)) {
			return "not_now";
		}
		if (run.embers < cost) {
			return "poor";
		}
		run.embers -= cost;
		draft_->extra = true;
		draft_->picks += 1;
		return {};
	}
	if (name == "draft_skip") {
		if (draft_->taken == 0) {
			run.embers += price(temper::kSkipSolace);
		}
		close_draft();
		return {};
	}
	return "bad_args";
}

// --- The two stops. --------------------------------------------------------

std::string Game::forge_command (const std::string& name,
		const json& command) {
	campaign::Run& run = campaign_.run;
	// Oils were always sold off the map as well: they are for the next room,
	// and the next room is chosen there. The rest needs the smith.
	const bool smith = visit_ && visit_->event < 0;
	if (!run.active || room_ || draft_ || (!smith && name != "forge_oil")) {
		return "not_now";
	}
	const auto pay = [&run] (int cost) {
		if (run.embers < cost) {
			return false;
		}
		run.embers -= cost;
		return true;
	};
	if (name == "forge_draw") {
		if (visit_->drawn) {
			return "not_now";
		}
		visit_->drawn = true;
		owe(1);
		deal();
		save_campaign();
		return {};
	}
	if (name == "forge_melt" || name == "forge_copy") {
		std::string id;
		if (!word(command, "temper", id)) {
			return "bad_args";
		}
		const temper::Temper* card = temper::find(id);
		const auto at = std::find(run.tempers.begin(), run.tempers.end(),
			id);
		if (card == nullptr || at == run.tempers.end()) {
			return "bad_args";
		}
		const bool cursed = card->family == temper::Family::Chaos;
		if (name == "forge_melt") {
			if (!pay(price(cursed ? temper::kCurseCost
					: temper::kRemoveCost))) {
				return "poor";
			}
			run.tempers.erase(at);
		} else {
			if (cursed || count_of(run.tempers, id) >= card->stacks) {
				return "not_now";
			}
			if (!pay(price(temper::kDuplicateCost))) {
				return "poor";
			}
			run.tempers.push_back(id);
		}
		save_campaign();
		return {};
	}
	if (name == "forge_life") {
		if (run.difficulty == campaign::kMild || visit_->life
			|| run.lives >= 9) {
			return "not_now";
		}
		if (!pay(price(temper::kLifeCost))) {
			return "poor";
		}
		run.lives += 1;
		visit_->life = true;
		save_campaign();
		return {};
	}
	if (name == "forge_oil") {
		std::string oil;
		if (!word(command, "oil", oil) || (oil != "hot" && oil != "frost")) {
			return "bad_args";
		}
		if (holds(run.oils, oil)) {
			return "not_now";
		}
		if (!pay(price(oil == "hot" ? temper::kHotOilCost
				: temper::kFrostOilCost))) {
			return "poor";
		}
		run.oils.push_back(oil);
		save_campaign();
		return {};
	}
	return "bad_args";
}

std::string Game::event_accept () {
	campaign::Run& run = campaign_.run;
	if (!visit_ || visit_->event < 0 || visit_->done || !run.active) {
		return "not_now";
	}
	switch (visit_->event) {
		case 0:
			run.embers += 14;
			break;
		case 1:
			if (run.embers < 10) {
				return "poor";
			}
			run.embers -= 10;
			campaign_.slag += 8;
			break;
		case 2: {
			const std::vector<std::string> hand = temper::offer(
				run.seed ^ 0x27d4eb2fu, run.depth, run.tempers, 0, true);
			if (!hand.empty()) {
				run.tempers.push_back(hand.front());
				visit_->gained = hand.front();
			} else {
				run.embers += 6;
			}
			break;
		}
		default:
			if (!run.tempers.empty()) {
				visit_->gained = run.tempers.back();
				run.tempers.pop_back();
			} else {
				run.embers += 4;
			}
			break;
	}
	visit_->done = true;
	save_campaign();
	return {};
}

// --- Between runs. ---------------------------------------------------------

std::string Game::anvil_buy (const std::string& id) {
	const campaign::Upgrade* sold = campaign::upgrade(id);
	if (sold == nullptr) {
		return "bad_args";
	}
	const auto held = campaign_.forge.find(id);
	const int level = held != campaign_.forge.end() ? held->second : 0;
	if (level >= sold->levels) {
		return "not_now";
	}
	const int cost = campaign::upgrade_cost(*sold, level + 1);
	if (campaign_.slag < cost) {
		return "poor";
	}
	campaign_.slag -= cost;
	campaign_.forge[id] = level + 1;
	if (campaign::is_tool(id) && campaign::carried_tool(campaign_).empty()) {
		// The first one bought is carried without asking: a tool in the
		// rack with no hand on it looks like a buy that failed.
		campaign_.tool = id;
	}
	save_campaign();
	return {};
}

std::string Game::tool_equip (const std::string& id) {
	if (!id.empty()) {
		if (!campaign::is_tool(id)) {
			return "bad_args";
		}
		const auto held = campaign_.forge.find(id);
		if (held == campaign_.forge.end() || held->second <= 0) {
			return "locked";
		}
	}
	campaign_.tool = id;
	save_campaign();
	return {};
}

std::string Game::today () const { return day_of(clock()); }

int Game::streak () const {
	std::istringstream in(kept(career_.unknown, kStreakLine));
	std::string date;
	int days = 0;
	in >> date >> days;
	if (date.empty()) {
		// A career from before anybody counted: the last day played is a
		// day.
		date = career_.daily_date;
		days = date.empty() ? 0 : 1;
	}
	const std::string now = today();
	return date == now || date == day_before(now) ? std::max(0, days) : 0;
}

std::string Game::quick (const std::string& mode, int rank, int first_to) {
	if (quick_mode(mode) == nullptr || rank < 0
		|| rank >= static_cast<int>(bot::ranks().size())
		|| first_to < 1 || first_to > 3) {
		return "bad_args";
	}
	std::optional<unsigned> seed;
	if (mode == "daily") {
		const std::string now = today();
		if (career_.daily_date == now) {
			return "not_now";
		}
		// Burned before the first piece falls: walking out costs the
		// attempt, which is what makes it a daily.
		const int days = streak() + 1;
		career_.daily_date = now;
		career_.daily_score = -1;
		keep(career_.unknown, kStreakLine,
			now + " " + std::to_string(days));
		save_career();
		seed = 2166136261u;
		for (const char letter : now) {
			seed = (*seed ^ static_cast<unsigned char>(letter)) * 16777619u;
		}
	}
	start_quick(mode, rank, first_to, seed);
	return {};
}

std::string Game::name_score (const std::string& name) {
	if (!room_ || !room_->over || result_.is_null() || named_
		|| result_["place"].get<int>() < 0) {
		return "not_now";
	}
	const bool fine = std::all_of(name.begin(), name.end(),
		[] (char letter) { return letter >= ' ' && letter <= '~'; });
	if (name.empty() || name.size() > 8 || !fine) {
		return "bad_args";
	}
	const Sim& sim = room_->session->sim();
	hiscore::Entry entry;
	std::copy(name.begin(), name.end(), entry.name.begin());
	entry.score = static_cast<std::uint64_t>(
		std::max<long long>(0, sim.final_score()));
	entry.lines = static_cast<std::uint32_t>(
		std::max(0, sim.final_lines()));
	entry.timer = static_cast<std::uint32_t>(room_->gametype == 1
		? std::max(0L, (static_cast<long>(sim.config().timer_ms)
			- sim.timer_ms()) / 10)
		: std::max(0L, sim.timer_ms() / 10));
	hiscore::submit_fuse(hiscore::folder(root_),
		quick_mode(room_->mode)->table, entry);
	named_ = true;
	dirty_ = true;
	return {};
}

std::string Game::autopilot (int rank) {
	if (rank < -1 || rank >= static_cast<int>(bot::ranks().size())) {
		return "bad_args";
	}
	pilot_rank_ = rank;
	seat_pilot();
	return {};
}

// A fresh pair of hands for the board in play. They type into the same
// session a person's keys reach.
void Game::seat_pilot () {
	pilot_.reset();
	if (pilot_rank_ >= 0 && room_ && !room_->over) {
		pilot_.emplace(seeds_(),
			bot::ranks()[static_cast<size_t>(pilot_rank_)]);
	}
}

// --- Setting a room up. ----------------------------------------------------

// The hand on the board: the player's settings, or what the pilot needs.
void Game::grip (SimConfig& rules) const {
	rules.das_ms = handling_.das;
	rules.arr_ms = handling_.arr;
	rules.dcd_ms = handling_.dcd;
	rules.sdf = handling_.sdf;
	rules.are_ms = handling_.are;
	if (pilot_rank_ >= 0) {
		// The planner types taps and counts on a soft drop being one
		// press; at a person's settings its tucks land rows too high.
		rules.das_ms = 330;
		rules.sdf = 40;
	}
}

SimConfig Game::base_rules () const {
	// The board every game off the trainer is played on: no forced drop,
	// no fuse, the gauge live. The settings sell feel and never rulebook.
	SimConfig rules;
	grip(rules);
	rules.keep_charge = true;
	rules.keep_keys = true;
	rules.live_keys = true;
	rules.lock_resets = 20;
	rules.finesse_rule = 1;
	rules.forced_delay = 0.;
	rules.fuse = false;
	rules.kicks = true;
	rules.spin_rule = 2;
	rules.cleartype = 0;
	rules.clear_delay = false;
	rules.flow_rail = true;
	return rules;
}

namespace {

replay::Meta meta_for (const SimConfig& rules, const std::string& name,
		std::time_t now) {
	replay::Meta meta;
	char stamp[32] = "";
	if (std::tm* local = std::localtime(&now)) {
		std::strftime(stamp, sizeof stamp, "%Y-%m-%dT%H:%M:%S", local);
	}
	meta.played = stamp;
	meta.gametype = name;
	meta.forced_delay = rules.forced_delay;
	meta.finesse = rules.finesse_rule;
	meta.spinrule = rules.spin_rule;
	meta.cleartype = rules.cleartype;
	meta.das = rules.das_ms;
	meta.arr = rules.arr_ms;
	meta.dcd = rules.dcd_ms;
	meta.sdf = rules.sdf;
	meta.are = rules.are_ms;
	return meta;
}

json foe_json (const FoeSpec& foe, const Dials& dials) {
	json traits = json::array();
	if (foe.proud) {
		traits.push_back("proud");
	}
	if (foe.crowned) {
		traits.push_back("crowned");
	}
	json turns = json::array();
	for (size_t at = 0; at + 1 < foe.phases.size(); ++at) {
		turns.push_back(foe.turn(at));
	}
	return {{"key", foe.key}, {"maxHp", std::max(1, static_cast<int>(
			std::lround(foe.hp * dials.hp_of(foe))))},
		{"phases", foe.phases.size()}, {"turns", turns},
		{"traits", traits}, {"rank", -1}};
}

} // namespace

unsigned Game::draw_of (int node) const {
	const campaign::Run& run = campaign_.run;
	return run.seed ^ (0x9e3779b9u * static_cast<unsigned>(node + 1))
		^ (0xc2b2ae35u * static_cast<unsigned>(run.ring));
}

void Game::start_door (const Door& door, int node, const Fire& fire,
		const std::vector<std::string>& worn, unsigned draw, Weapon weapon) {
	Dare kit;
	kit.stage = door.stage;
	kit.kind = door.kind;
	kit.rule = door.rule;
	kit.endless = fire.endless;
	kit.ring = fire.endless ? fire.ring : 0;
	kit.blaze = fire.blaze;
	// Nobody has ever finished anything here: the first room of all is
	// staged, whichever door it was reached by. Asked before the room is
	// built, and true again on every retry until it is won.
	kit.staged = door.stage == 0 && node >= 0 && !fire.endless
		&& !starred();
	kit.draw = draw;
	const bool vault = door.kind == RoomKind::Vault;
	if (vault) {
		kit.place = node >= 0 ? place() : 1;
	}
	if (vault || std::string(goal_of(stage_at(door.stage))) == "fight") {
		kit.weapon = weapon;
	}
	kit.tempers = worn;
	kit.tool = campaign::carried_tool(campaign_);
	const auto level = [this] (const char* id) {
		const auto found = campaign_.forge.find(id);
		return found != campaign_.forge.end() ? found->second : 0;
	};
	kit.wick = level("wick");
	kit.bank = level("bank");
	kit.bellows = level("bellows");
	campaign::Run& run = campaign_.run;
	if (node >= 0 && !vault && !run.oils.empty()) {
		// One coat, one fight - spent, and saved spent, as the doors
		// close. Nothing in a vault is worth wasting one on.
		kit.hot = holds(run.oils, "hot");
		kit.frost = holds(run.oils, "frost");
		run.oils.clear();
		save_campaign();
	}
	open_room(std::move(kit), door, node, fire, false);
}

void Game::open_room (Dare kit, const Door& door, int node,
		const Fire& fire, bool dared) {
	const bool vault = door.kind == RoomKind::Vault;
	// Nothing on the floor and nothing strange about it: a vault is kept
	// in a room like the first one.
	const campaign::Stage& stage = stage_at(vault ? 0 : door.stage);
	result_ = nullptr;
	named_ = false;
	curse_.clear();
	verdict_.reset();
	fire_ = fire;
	const bool staged = kit.staged;
	const std::vector<std::string>& worn = kit.tempers;
	room_.emplace();
	Room& room = *room_;
	room.mode = "road";
	room.goal = goal_of(stage);
	room.door = door;
	room.stage = door.stage;
	room.node = node;
	// Whose foes these are, which up the endless climb is not whose walls.
	const int chapter = door.stage >= 0
		? campaign::spot_of(static_cast<size_t>(door.stage)).chapter
		: kit.place - 1;
	room.place = node >= 0 ? place() : fire.endless ? 1 + fire.ring % 3
		: chapter + 1;
	room.hints = staged || green();
	room.dim = stage.dim || door.rule == Rule::Dark;
	room.fog = stage.fog;
	room.tempers = worn;
	room.bonus = dared ? 0
		: campaign::ember_bonus_percent(campaign_.forge);
	room.tool = kit.tool;
	room.countdown = kRoomCountdown;
	const bool fight = room.goal == "fight";
	room.gametype = fight ? 5 : stage.mode;
	room.par = stage.par_seconds;
	room.blaze = fire.blaze;
	Dials dials = dials_for(fire.blaze);
	if ((door.kind == RoomKind::Rush || door.kind == RoomKind::Bomb)
			&& fire.blaze < kFullBlaze) {
		dials.power *= kLowPower + (1. - kLowPower)
			* std::max(0, fire.blaze) / kFullBlaze;
	}
	Cast cast;
	if (fight) {
		// The clock stretches with the foe, so the second star asks the
		// same of everybody.
		cast = cast_for(door.kind, vault ? "" : stage.id, chapter, kit.draw,
			door.rule);
		room.par = vault || cast.foes.empty() ? 0
			: static_cast<int>(std::lround(
				cast.par * dials.hp_of(cast.foes.front())));
	}
	if (node >= 0 && !fire.endless) {
		room.heat = 10 * std::max(0,
			fire.blaze - blaze_start(fire.difficulty));
	}
	if (vault) {
		room.trove = price(kVaultEmbers);
		const char* const oils[] = {"hot", "frost"};
		for (const unsigned at : {kit.draw % 2, 1 - kit.draw % 2}) {
			if (room.oil.empty() && !holds(campaign_.run.oils, oils[at])) {
				room.oil = oils[at];
			}
		}
	}

	SimConfig rules = base_rules();
	rules.gametype = room.gametype;
	if (fight) {
		// What a foe throws arrives the way a duel's garbage does: one
		// hole, and mostly the same one.
		rules.cheese_holes = 1;
		rules.cheese_messiness = 30;
	}
	rules = campaign::stage_config(stage, rules, {{"wick", kit.wick},
		{"bank", kit.bank}, {"bellows", kit.bellows}});
	// Every Twist was written when the plain rule scored fewer spins. The
	// board now honours them all by default, so what the card does to the
	// rule is only a loss: the rule stays the room's own, and the encounter
	// pays the card in cracks instead.
	const int spins = rules.spin_rule;
	// Against a foe the cards it can feel are the encounter's to play, and
	// the sim is told of the rest.
	rules = temper::tempered(rules, fight ? board_cards(worn) : worn);
	rules.spin_rule = spins;
	room.crossed = holds(worn, "crossed_wires");
	room.ratchet = holds(worn, "loose_ratchet");
	room.sticky = holds(worn, "sticky_tongs");
	if (fire.endless) {
		rules = campaign::endless_scaled(rules, fire.ring);
		rules = campaign::endless_press(rules, fire.ring);
		rules = campaign::endless_toll(rules, fire.ring);
	}
	if (kit.hot) {
		rules.attack_scale += 0.5;
	}
	if (fight) {
		// The foe is the finish line; the recipe's old ones would end the
		// room with something still standing in it.
		rules.line_quota = 0;
		rules.score_quota = 0;
		rules.survive_ms = 0;
	}
	if (door.rule == Rule::Bellows) {
		rules.flow_gain_line *= 2.;
		rules.flow_gain_attack *= 2.;
		rules.flow_gain_dig *= 2.;
		rules.flow_gain_taken *= 2.;
		rules.flow_flash_gain *= 2.;
	}
	room.rules = rules;
	if (door.rule == Rule::Heavy) {
		// On the board and not in the room's own rules: a foe that leans on
		// the well as well does not make it twice as heavy again.
		rules.fall_delay = weighed(rules.fall_delay);
	}
	room.sealed = rules.sealed;
	room.cold = rules.cold_iron;
	room.gravity = rules.fall_delay;

	const replay::Meta meta = meta_for(rules, "campaign", clock());
	while (true) {
		if (!dared) {
			kit.pieces = seeds_();
		}
		room.session.emplace(rules, kit.pieces, meta);
		// The first quad anybody lands should be inside the first minute,
		// so the staged room deals bags until the long piece comes early -
		// but not in the first two. On an untouched board it is a perfect
		// clear, and one hold away is as good as first: the first foe
		// anyone meets would be dead before it moved.
		const auto& queue = room.session->sim().queue();
		const auto at = std::find(queue.begin(), queue.end(),
			static_cast<int>(I)) - queue.begin();
		if (dared || !staged || at == 2 || at == 3) {
			break;
		}
	}
	const std::vector<std::string> rows = staged
		? std::vector<std::string>(4, "777777777.")
		: campaign::board_rows(stage);
	if (!rows.empty()) {
		room.session->sim_mutable().seed(Board::from_rows(rows));
	}
	if (stage.pressure) {
		room.session->sim_mutable().set_pressure(true);
	}
	if (fight) {
		Cards cards = cards_of(worn);
		// Frost oil is a coat of the same brand.
		cards.frostbrand += kit.frost ? 1 : 0;
		Terms terms;
		terms.kind = door.kind;
		terms.rule = door.rule;
		terms.place = room.place;
		terms.weapon = kit.weapon;
		if (vault) {
			terms.timer = kVaultFrames;
		} else if (door.kind == RoomKind::Bomb) {
			terms.timer = 50 * std::max(kBombSeconds, room.par);
			terms.boom = fire.blaze < 2 ? kBombRowsLow
				: std::min(kBombRowsTop, kBombRows + fire.blaze / 2);
		}
		for (const FoeSpec& foe : cast.foes) {
			room.foes.push_back(foe_json(foe, dials));
		}
		for (const FoeSpec& foe : cast.queue) {
			room.queue.push_back(foe_json(foe, dials));
		}
		if (!dared) {
			kit.foes = seeds_();
		}
		room.encounter.emplace(std::move(cast.foes), dials, cards,
			kit.foes, terms, std::move(cast.queue));
	}
	if (door.kind != RoomKind::Rush) {
		kit.draw = 0;       // Of no account to anybody else.
	}
	if (dared) {
		room.dare = kit;
	}
	room.kit = std::move(kit);
	seat_pilot();
}

void Game::rehearse (int stage, int difficulty,
		const std::vector<std::string>& tempers, unsigned seed, int blaze,
		RoomKind kind, Rule rule, Weapon weapon) {
	seeds_.seed(seed);
	Door door;
	door.kind = kind;
	door.stage = kind == RoomKind::Vault ? -1 : stage;
	door.rule = rule;
	if (kind == RoomKind::Battle) {
		const int role = stage_at(stage).role;
		door.kind = role == campaign::kBoss ? RoomKind::Boss
			: role == campaign::kMiniboss ? RoomKind::Miniboss : kind;
	}
	start_door(door, -1, {difficulty, false, 0,
		blaze < 0 ? blaze_start(difficulty) : blaze}, tempers, seed, weapon);
}

// --- Somebody else's room. -------------------------------------------------

std::string Game::dare (const std::string& code) {
	Dare told;
	const Reading how = read_dare(code, told);
	if (how != Reading::Good) {
		return how == Reading::Old ? "old_code" : "bad_code";
	}
	dare_ = std::move(told);
	return {};
}

std::string Game::answer (const Dare& dare) {
	// By value: retry hands over the room this is about to replace.
	const Dare kit = dare;
	if (!kit.road()) {
		start_quick(kit.mode, 0, 1, kit.pieces);
		room_->dare = kit;
		return {};
	}
	Door door;
	door.kind = kit.kind;
	door.stage = kit.stage;
	door.rule = kit.rule;
	open_room(kit, door, -1, {campaign::kMild, kit.endless, kit.ring,
		kit.blaze}, true);
	return {};
}

namespace {

json kit_json (const Dare& kit) {
	return {{"mode", kit.mode}, {"stage", kit.stage},
		{"kind", kind_id(kit.kind)}, {"rule", rule_id(kit.rule)},
		{"endless", kit.endless}, {"ring", kit.ring}, {"blaze", kit.blaze},
		{"staged", kit.staged}, {"pieces", kit.pieces}, {"foes", kit.foes},
		{"draw", kit.draw}, {"weapon", weapon_id(kit.weapon)},
		{"tempers", kit.tempers}, {"tool", kit.tool}, {"wick", kit.wick},
		{"bank", kit.bank}, {"bellows", kit.bellows}, {"hot", kit.hot},
		{"frost", kit.frost}, {"place", kit.place}};
}

// Which of `count` things goes by that name, or -1.
template <typename Name>
int named (const std::string& id, int count, Name name) {
	for (int at = 0; at < count; ++at) {
		if (id == name(at)) {
			return at;
		}
	}
	return -1;
}

} // namespace

std::string Game::rebuild (const json& told) {
	Dare kit;
	int kind = -1;
	int rule = -1;
	int weapon = -1;
	try {
		kind = named(told.at("kind").get<std::string>(), kRoomKinds,
			[] (int at) { return kind_id(static_cast<RoomKind>(at)); });
		rule = named(told.at("rule").get<std::string>(), kRules,
			[] (int at) { return rule_id(static_cast<Rule>(at)); });
		weapon = named(told.at("weapon").get<std::string>(), kWeapons,
			[] (int at) { return weapon_id(static_cast<Weapon>(at)); });
		told.at("mode").get_to(kit.mode);
		told.at("stage").get_to(kit.stage);
		told.at("endless").get_to(kit.endless);
		told.at("ring").get_to(kit.ring);
		told.at("blaze").get_to(kit.blaze);
		told.at("staged").get_to(kit.staged);
		told.at("pieces").get_to(kit.pieces);
		told.at("foes").get_to(kit.foes);
		told.at("draw").get_to(kit.draw);
		told.at("tempers").get_to(kit.tempers);
		told.at("tool").get_to(kit.tool);
		told.at("wick").get_to(kit.wick);
		told.at("bank").get_to(kit.bank);
		told.at("bellows").get_to(kit.bellows);
		told.at("hot").get_to(kit.hot);
		told.at("frost").get_to(kit.frost);
		told.at("place").get_to(kit.place);
	} catch (const json::exception&) {
		return "bad_args";
	}
	const QuickMode* quick = kit.road() ? nullptr : quick_mode(kit.mode);
	if (kind < 0 || rule < 0 || weapon < 0
		|| (!kit.road() && (quick == nullptr || quick->gametype == 5))) {
		return "bad_args";
	}
	kit.kind = static_cast<RoomKind>(kind);
	kit.rule = static_cast<Rule>(rule);
	kit.weapon = static_cast<Weapon>(weapon);
	return dare_builds(kit) ? answer(kit) : "bad_args";
}

void Game::start_quick (const std::string& mode, int rank, int first_to,
		std::optional<unsigned> seed) {
	const QuickMode& picked = *quick_mode(mode);
	result_ = nullptr;
	named_ = false;
	curse_.clear();
	verdict_.reset();
	fire_ = Fire{};
	quick_rank_ = rank;
	quick_first_to_ = first_to;
	room_.emplace();
	Room& room = *room_;
	room.mode = mode;
	room.kit.mode = mode;
	room.hints = green();
	room.gametype = picked.gametype;
	room.goal = picked.gametype == 5 ? "duel" : picked.gametype == 3 ? "dig"
		: picked.gametype == 1 ? "score" : "endless";
	room.rules = base_rules();
	room.rules.gametype = picked.gametype;
	if (picked.gametype == 1) {
		room.rules.timer_ms = 3 * 60 * 1000;
	}
	if (picked.gametype == 2) {
		room.rules.rise_from = 1;
		room.rules.rise_first = kRiseFirst;
		room.rules.rise_period = kRisePeriod;
		room.rules.rise_step = kRiseStep;
	}
	if (picked.gametype == 4) {
		room.rules.cheese_haste = kBunkerHaste;
	}
	if (picked.gametype == 5) {
		room.rules.cheese_holes = 1;
		room.rules.cheese_messiness = 30;
		room.versus.emplace(rank, first_to);
		deal_round();
		return;
	}
	room.countdown = kRoomCountdown;
	room.sealed = room.rules.sealed;
	room.gravity = room.rules.fall_delay;
	room.kit.pieces = seed ? *seed : seeds_();
	room.session.emplace(room.rules, room.kit.pieces,
		meta_for(room.rules, picked.table, clock()));
	seat_pilot();
}

void Game::deal_round () {
	Room& room = *room_;
	// The hand may have changed since the match began. It is the player's
	// alone: the rival goes on under the rules it sat down to.
	SimConfig mine = room.rules;
	grip(mine);
	const replay::Meta meta = meta_for(room.rules, "duel", clock());
	room.session.emplace(mine, seeds_(), meta_for(mine, "duel", clock()));
	// The rival types a frame at a time and has no use for hands of its own.
	SimConfig theirs = room.rules;
	theirs.live_keys = false;
	theirs.lock_resets = 0;
	room.versus->begin_round(seeds_(), meta, theirs,
		temper::blade_for(room.versus->rank_index));
	room.countdown = kDuelCountdown;
	room.locks = 0;
	room.dug = 0;
	room.burning = false;
	seat_pilot();
}

// --- The keys. -------------------------------------------------------------

void Game::key (int code, bool down) {
	if (code < 0 || code > static_cast<int>(Key::Flip) || !room_
		|| room_->over || (room_->paused && down)) {
		return;
	}
	Room& room = *room_;
	Key key = static_cast<Key>(code);
	if (room.crossed) {
		key = gui::crossed(key);
	}
	// Only ever the press is swallowed: hold is edge-triggered, so an
	// orphan release does nothing, and a swallowed one would stick.
	if (down && key == Key::Hold && (room.door.rule == Rule::NoHold
			|| (room.encounter
				&& room.encounter->imposing(Intent::Bar)))) {
		return;
	}
	if (down && room.sticky && gui::sticks(room.holds, key)) {
		tell_curse("sticky_tongs");
		return;
	}
	if (down && room.ratchet && gui::overshoots(room.turns, key)) {
		tell_curse("loose_ratchet");
		type(key, true, false);
		type(key, false, false);
	}
	type(key, down, false);
}

// Heard at once and not when the next frame comes round, with all it leads to.
void Game::type (Key key, bool down, bool carried) {
	Room& room = *room_;
	if (room.countdown > 0 || room.linger > 0) {
		room.session->key(key, down, carried);
		return;
	}
	if (down && room.encounter && room.encounter->cleared()) {
		return;     // Won already. The next frame says so.
	}
	const Before before = look();
	room.session->touch(key, down, carried);
	read_step(before);
}

void Game::carry (int code) {
	if (!room_ || room_->over || room_->paused) {
		return;
	}
	Key key = static_cast<Key>(code);
	if (key != Key::Left && key != Key::Right) {
		return;
	}
	type(room_->crossed ? gui::crossed(key) : key, true, true);
}

std::string Game::use_tool () {
	if (!room_ || room_->over || room_->paused || room_->countdown > 0
		|| room_->tool.empty() || room_->tool_spent) {
		return "not_now";
	}
	Room& room = *room_;
	Sim& sim = room.session->sim_mutable();
	bool worked = false;
	if (room.tool == "tool_shear") {
		worked = sim.shear_floor(1) > 0;
	} else if (room.tool == "tool_cull") {
		const int shed = sim.shed_garbage(4);
		worked = shed > 0;
		if (worked) {
			emit({{"t", "cancel"}, {"rows", shed}});
		}
	} else if (room.tool == "tool_flare") {
		const double before = sim.flow();
		sim.stoke_flow(sim.config().flow_cap * 0.5);
		worked = sim.flow() > before;
	}
	emit({{"t", "tool"}, {"id", room.tool}, {"ok", worked}});
	if (!worked) {
		// A charge is not spent on air.
		return "not_now";
	}
	room.tool_spent = true;
	return {};
}

// --- The frame loop. -------------------------------------------------------

void Game::emit (json event) {
	if (events_.size() >= kEventCap) {
		events_.erase(events_.begin(), events_.begin() + kEventCap / 2);
	}
	events_.push_back(std::move(event));
}

std::string Game::events () {
	json out = json::array();
	for (json& event : events_) {
		out.push_back(std::move(event));
	}
	events_.clear();
	return written(out);
}

int Game::run (int ms) {
	if (!room_ || room_->over || room_->paused) {
		return 0;
	}
	Room& room = *room_;
	const int ran = std::clamp(ms, 0, kFrame - room.part);
	if (room.countdown <= 0 && room.linger <= 0) {
		room.session->glide(ran);
	}
	room.part += ran;
	if (room.part == kFrame) {
		room.part = 0;
		step_room();
	}
	return ran;
}

int Game::tick (int frames) {
	int ran = 0;
	while (ran < frames && room_ && !room_->over && !room_->paused) {
		run(kFrame);
		++ran;
	}
	return ran;
}

void Game::step_room () {
	Room& room = *room_;
	if (room.linger > 0) {
		// A duel's round is decided and both boards stand.
		if (--room.linger > 0) {
			return;
		}
		if (room.versus->phase == gui::VersusMatch::Phase::MatchOver) {
			finish(room.versus->player_wins > room.versus->bot_wins);
		} else {
			record_round(room.versus->round_draw ? -1
				: room.versus->round_player_won ? 1 : 0);
			room.versus->round += 1;
			deal_round();
		}
		return;
	}
	if (room.countdown > 0) {
		--room.countdown;
		return;
	}
	if (pilot_) {
		// Straight into the session, past the curses and the barred hold:
		// the planner cannot be told about either, and a plan typed into
		// half a keyboard is not a weaker player, it is a broken one.
		const auto typed = pilot_->next(room.session->sim());
		if (typed) {
			room.session->key(typed->key, typed->down);
		}
	}
	const Before before = look();
	const bool live = room.session->step();
	read_step(before);
	if (room.encounter) {
		if (room.encounter->cleared()) {
			finish(true);
		} else if (!live) {
			// Nobody loses to a vault. What is off it is off it.
			finish(vault());
		} else {
			fight_frame();
			if (room.encounter->spent()) {
				finish(true);
			}
		}
	} else if (room.versus) {
		duel_frame();
	} else if (!live) {
		finish(room.session->sim().won());
	}
}

Game::Before Game::look () {
	Room& room = *room_;
	const Sim& sim = room.session->sim();
	Before before;
	before.board = sim.board();
	before.pending = sim.pending_garbage();
	before.garbage = sim.board().garbage_rows();
	before.stack = stack_of(sim.board());
	room.peak = std::max(room.peak, before.stack);
	before.flow = sim.flow();
	before.locks = sim.locked().size();
	before.arrivals = sim.arrivals();
	before.cheese_left = sim.cheese_left();
	before.cheese_risen = sim.cheese_risen();
	return before;
}

// Everything the step did, told from the outside: the sim is graded and
// says nothing it did not always say, so what happened is read off the
// difference it made.
void Game::read_step (const Before& before) {
	Room& room = *room_;
	const Sim& sim = room.session->sim();
	bool hard = false;
	int burnt = 0;
	for (const std::string& cue : room.session->take_cues()) {
		burnt += cue == "burn" ? 1 : 0;
		hard = hard || cue == "drop" || cue == "forced";
		emit({{"t", "cue"}, {"name", cue}});
	}
	// Overdrive takes a row of rubble with every clear and says the same
	// word for it; one more than that is the sweep.
	if (burnt > (sim.overdrive() || room.burning ? 1 : 0)) {
		tell_card("floor_sweep");
	}
	const bool guttered = room.burning && !sim.overdrive();
	if (sim.overdrive() != room.burning) {
		room.burning = sim.overdrive();
		room.ignited = room.ignited || room.burning;
		emit({{"t", "overdrive"}, {"on", room.burning}});
		if (room.encounter && room.burning) {
			room.encounter->ignite();
			for (const Happening& what
				: room.encounter->take_happenings()) {
				tell(what);
			}
		}
	}

	// The floor's own rows. Under the dig and the flood they are pushed
	// between a lock and its clear, which moves the rows that clear.
	int rose = 0;
	if (room.gametype == 3) {
		rose = before.cheese_left - sim.cheese_left();
	} else if (room.gametype == 4) {
		rose = sim.cheese_risen() - before.cheese_risen;
	} else if (room.gametype == 2) {
		// Only the net change shows, so a row that rose on the frame
		// another was dug is read off both.
		const int dug = sim.downstack() - room.dug;
		rose = std::clamp(
			sim.board().garbage_rows() - before.garbage + dug, 0, 1);
	}

	const auto& locked = sim.locked();
	for (; room.locks < locked.size() && locked[room.locks].scored;
			++room.locks) {
		const Locked& lock = locked[room.locks];
		const Piece landed{lock.form, lock.state, lock.x, lock.y};
		json cells = json::array();
		for (const Offset cell : cells_of(landed)) {
			cells.push_back(cell.x);
			cells.push_back(cell.y);
		}
		emit({{"t", "lock"}, {"form", lock.form}, {"cells", cells},
			{"forced", lock.forced}, {"hard", hard}});
		const int dug = std::max(0, lock.downstack - room.dug);
		room.dug = lock.downstack;
		const int queued = before.pending - sim.pending_garbage();
		if (lock.lines <= 0) {
			if (queued > 0) {
				rose += queued;
				if (room.encounter) {
					// Told with the frame's own happenings, just below.
					room.encounter->scorch(queued);
				}
				if (sim.flow() < before.flow && !guttered) {
					tell_card("gamble");
				}
			}
			continue;
		}
		Board stood = before.board;
		stood.paste(landed);
		const Board bare = unsealed(stood);
		json rows = json::array();
		json gone = json::array();
		for (int y = 0; y < kHeight; ++y) {
			bool full = true;
			for (int x = 0; x < kWidth && full; ++x) {
				full = stood.at(x, y) >= 0;
			}
			// Under cold iron only what froze earlier goes; the rows this
			// lock filled are only now freezing.
			if (!full || (sim.config().cold_iron && !stood.iron_row(y))) {
				continue;
			}
			rows.push_back(y - (room.gametype == 2 ? 0 : rose));
			for (int x = 0; x < kWidth; ++x) {
				gone.push_back(cell_of(bare, x, y));
			}
		}
		emit({{"t", "clear"}, {"rows", rows}, {"cells", gone},
			{"lines", lock.lines}, {"form", lock.form}, {"spin", lock.spin},
			{"b2b", std::max(0, lock.b2b - 1)},
			{"combo", std::max(0, lock.combo - 1)},
			{"perfect", lock.perfect}, {"attack", lock.attack},
			{"cascade", lock.last_link > 0 && lock.lines > lock.last_link}});
		if (sim.config().hold_churn && sim.stored() >= 0) {
			tell_curse("turning_rack");
		}
		if (queued > 0) {
			emit({{"t", "cancel"}, {"rows", queued}});
		}
		if (room.encounter) {
			Blow blow;
			blow.lines = lock.lines;
			blow.attack = lock.attack;
			blow.dug = dug;
			blow.combo = std::max(0, lock.combo - 1);
			blow.b2b = std::max(0, lock.b2b - 1);
			blow.spin = lock.spin != 0;
			blow.cancelled = std::max(0, queued);
			blow.stack = before.stack;
			blow.overdrive = sim.overdrive()
				? sim.config().overdrive_mult : 1.;
			room.encounter->strike(blow);
			for (const Happening& what
				: room.encounter->take_happenings()) {
				tell(what);
			}
			if (lock.last_link > 0 && lock.lines > lock.last_link) {
				tell_card(sim.config().cleartype == 2 ? "linked_chain"
					: "collapse");
			}
		}
	}
	if (rose > 0) {
		emit({{"t", "rise"}, {"rows", rose}});
	}

	// A spawn, or a swap out of the hold - the view tells pieces apart by
	// the number, and a swapped-in piece is a different piece.
	if (sim.entry() && sim.arrivals() != before.arrivals) {
		++room.piece;
		emit({{"t", "spawn"}, {"form", sim.piece().form}});
	}
}

namespace {

const char* from_id (Happening::From from) {
	switch (from) {
		case Happening::From::Riposte: return "riposte";
		case Happening::From::Opening: return "opening";
		case Happening::From::Burn: return "burn";
		case Happening::From::Shatter: return "shatter";
		case Happening::From::Card: return "card";
		case Happening::From::Carry: return "carry";
		default: return "clear";
	}
}

const char* what_id (Happening::What what) {
	switch (what) {
		case Happening::What::Damage: return "damage";
		case Happening::What::Burn: return "burn";
		case Happening::What::Crack: return "crack";
		case Happening::What::Rows: return "rows";
		case Happening::What::Gauge: return "gauge";
		default: return "rule";
	}
}

} // namespace

void Game::tell (const Happening& what) {
	switch (what.kind) {
		case Happening::Kind::Damage: {
			const int size = what.amount + what.guarded;
			const int tier = size >= 250 ? 3 : size >= 120 ? 2
				: size >= 60 ? 1 : 0;
			emit({{"t", "damage"}, {"foe", what.foe},
				{"amount", what.amount}, {"tier", tier},
				{"from", from_id(what.from)},
				{"guarded", what.guarded}, {"weak", what.weak},
				{"hp", what.hp}});
			break;
		}
		case Happening::Kind::Windup:
		case Happening::Kind::Act:
			emit({{"t", what.kind == Happening::Kind::Act
					? "act" : "windup"},
				{"foe", what.foe}, {"intent", intent_id(what.intent)},
				{"power", what.power}, {"frames", what.frames}});
			break;
		case Happening::Kind::Broken:
			emit({{"t", "broken"}, {"foe", what.foe},
				{"frames", what.frames}});
			break;
		case Happening::Kind::Phase:
			emit({{"t", "phase"}, {"foe", what.foe},
				{"phase", what.phase}});
			break;
		case Happening::Kind::Down:
			emit({{"t", "down"}, {"foe", what.foe},
				{"overkill", what.amount}});
			break;
		case Happening::Kind::Effect:
			emit({{"t", "effect"}, {"id", intent_id(what.intent)},
				{"on", what.on}, {"frames", what.frames}});
			break;
		case Happening::Kind::Proc:
			emit({{"t", "proc"}, {"card", what.card}, {"foe", what.foe},
				{"what", what_id(what.what)}, {"amount", what.amount}});
			break;
		case Happening::Kind::Shatter:
			emit({{"t", "shatter"}, {"foe", what.foe},
				{"amount", what.amount}});
			break;
		case Happening::Kind::Countered:
			emit({{"t", "countered"}, {"foe", what.foe},
				{"rows", what.amount}});
			break;
		case Happening::Kind::Next:
			emit({{"t", "next"}, {"foe", what.foe}, {"at", what.amount}});
			break;
		case Happening::Kind::Boom:
			emit({{"t", "boom"}, {"rows", what.amount}});
			break;
		case Happening::Kind::Device:
			emit({{"t", "device"}, {"id", device_id(room_->place)},
				{"foe", what.foe}});
			break;
	}
}

void Game::tell_card (const char* card) {
	if (room_->encounter && holds(room_->tempers, card)) {
		Happening did;
		did.kind = Happening::Kind::Proc;
		did.foe = room_->encounter->target();
		did.card = card;
		tell(did);
	}
}

// A curse just had its way with the hands. Said every time and in every room:
// what nobody owns up to looks like a broken game.
void Game::tell_curse (const char* card) {
	emit({{"t", "proc"}, {"card", card},
		{"foe", room_->encounter ? room_->encounter->target() : 0},
		{"what", "rule"}, {"amount", 0}});
}

// The foe's half of a frame, and what it asks of the board.
void Game::fight_frame () {
	Room& room = *room_;
	Encounter& fight = *room.encounter;
	Sim& sim = room.session->sim_mutable();
	if (const int shed = fight.take_shed(); shed > 0) {
		if (const int gone = sim.shed_garbage(shed); gone > 0) {
			emit({{"t", "cancel"}, {"rows", gone}});
			emit({{"t", "proc"}, {"card", "heat_drain"},
				{"foe", fight.target()}, {"what", "rows"},
				{"amount", gone}});
		}
	}
	if (const int toll = fight.take_toll(); toll > 0) {
		if (const int gone = sim.shed_garbage(toll); gone > 0) {
			emit({{"t", "cancel"}, {"rows", gone}});
			emit({{"t", "proc"}, {"card", "dig_toll"},
				{"foe", fight.target()}, {"what", "rows"},
				{"amount", gone}});
		}
	}
	fight.tick();
	for (const Happening& what : fight.take_happenings()) {
		tell(what);
	}
	// After the tick, because a burn can break one as well as a clear can;
	// before the rows, because what is sent from here on is new.
	if (const int broke = fight.take_breaks(); broke > 0) {
		if (const int gone = sim.shed_garbage(sim.pending_garbage());
				gone > 0) {
			emit({{"t", "cancel"}, {"rows", gone}});
		}
		sim.stoke_flow(sim.config().flow_ignite * kBreakGauge / 100.
			* broke);
		sim.feed_overdrive(kBreakGauge / 100. * broke);
		room.sweeping = kBreakRubble;
	}
	if (const int share = fight.take_stoke(); share > 0) {
		sim.stoke_flow(sim.config().flow_ignite * share / 100.);
		sim.feed_overdrive(share / 100.);
	}
	// A row a frame, and one that has to wait for the piece waits.
	if (room.sweeping > 0) {
		if (sim.board().garbage_rows() == 0) {
			room.sweeping = 0;
		} else if (sim.sweep_rubble()) {
			--room.sweeping;
			emit({{"t", "swept"}, {"rows", 1}});
		}
	}
	if (const int rows = fight.take_rows(); rows > 0) {
		const int before = sim.pending_garbage();
		sim.receive_attack(rows);
		emit({{"t", "incoming"},
			{"rows", sim.pending_garbage() - before}});
		if (sim.pending_garbage() - before < rows) {
			tell_card("cold_shoulder");
		}
	}
	if (const int share = fight.take_drain(); share > 0) {
		sim.drain_flow(share / 100.);
		sim.douse_overdrive(share / 100.);
	}

	const int walls = room.rules.sealed;
	const int want = walls | edge_mask(walls, fight.seals_left(),
		fight.seals_right());
	int sealed = room.sealed;
	if (want == walls) {
		sealed = walls;
	} else if (room.sealed == walls) {
		// A wall never comes down on a piece standing under it: it waits,
		// still wanted, until the column is clear.
		bool clear = true;
		if (sim.entry()) {
			for (const Offset cell : cells_of(sim.piece())) {
				clear = clear && (want >> cell.x & 1) == 0;
			}
		}
		if (clear) {
			sealed = want;
		}
	}
	const bool cold = room.rules.cold_iron
		|| fight.imposing(Intent::Chill);
	if (sealed != room.sealed || cold != room.cold) {
		room.sealed = sealed;
		room.cold = cold;
		sim.impose_gimmick(sealed, cold);
	}
	const int gravity = fight.imposing(Intent::Heavy)
		|| room.door.rule == Rule::Heavy ? weighed(room.rules.fall_delay)
		: room.rules.fall_delay;
	if (gravity != room.gravity) {
		room.gravity = gravity;
		sim.impose_gravity(gravity);
	}
}

void Game::duel_frame () {
	Room& room = *room_;
	gui::VersusMatch& match = *room.versus;
	const int before = room.session->sim().pending_garbage();
	const bool live = match.step(*room.session);
	const int landed = room.session->sim().pending_garbage() - before;
	if (landed > 0) {
		emit({{"t", "incoming"}, {"rows", landed}});
	}
	if (live) {
		return;
	}
	if (!match.round_draw) {
		emit({{"t", "round"}, {"won", match.round_player_won}});
	}
	room.linger = match.phase == gui::VersusMatch::Phase::MatchOver
		? kMatchLinger : kRoundLinger;
}

bool Game::vault () const {
	return room_ && room_->door.kind == RoomKind::Vault;
}

int Game::layers () const {
	return vault() && room_->encounter ? room_->encounter->layers() : 0;
}

int Game::purse () const {
	if (!room_ || !room_->session || room_->mode != "road" || room_->dare) {
		return 0;
	}
	const Room& room = *room_;
	const Sim& sim = room.session->sim();
	int earned = temper::embers_of(sim.lines_cleared(), sim.attack_sent());
	int spare = room.encounter ? room.encounter->embers() : 0;
	if (vault()) {
		// Paid for the layers and not for the lines, and twice where the
		// last one would have held an oil nobody has room for.
		earned = room.trove * (layers() < 1 ? 0
			: layers() == kVaultLayers && room.oil.empty() ? 2 : 1);
		spare = 0;
	}
	// Every share of it at once, so that it is rounded once.
	long long whole = earned + earned * room.bonus / 100 + spare;
	whole *= 100 + room.heat;
	const bool quick = room.encounter && !(room.over && !room.won)
		&& sim.frame() * 2 <= room.encounter->terms().timer;
	// What the door pays is added up: a bomb in the dark is three times a
	// plain room, and not four.
	whole *= 100 + (room.door.rule == Rule::None ? 0
			: room.door.rule == Rule::Dark ? 100 : 25)
		+ (room.door.kind == RoomKind::Rush ? 50
			: room.door.kind == RoomKind::Bomb && quick ? 100 : 0);
	return static_cast<int>(whole / 10000);
}

// --- Settling up. ----------------------------------------------------------

void Game::record_round (int won) {
	const auto game = room_->session->finish();
	if (!game) {
		return;     // Too short to mean anything.
	}
	profile::GameRecord record;
	record.played = game->meta.played;
	record.gametype = game->meta.gametype;
	const replay::Summary sum = game->summary();
	record.seconds = sum.seconds;
	record.pieces = sum.placements;
	record.lines = sum.lines;
	record.score = sum.score;
	record.attack = sum.attack;
	record.downstack = game->meta.downstack;
	record.pps = sum.pps;
	record.apm = sum.apm;
	record.vs = sum.vs;
	record.finesse = sum.judged > 0 ? sum.rate * 100. : 100.;
	const rating::Estimate estimate
		= rating::estimate(sum.apm, sum.pps, sum.vs);
	if (estimate.rank[0] != '\0') {
		record.tr = estimate.tr;
	}
	record.won = won;
	for (const auto& group : munch::crunch(*game).groups) {
		for (const auto& stat : group.stats) {
			record.stats[stat.id] = stat.value;
		}
	}
	profile::append(profile::path(root_), record);
	dirty_ = true;
}

void Game::finish (bool won) {
	Room& room = *room_;
	room.over = true;
	room.won = won;
	room.paused = false;
	pilot_.reset();
	emit({{"t", "end"}, {"won", won}});
	const gui::Session& played = *room.session;
	const Sim& sim = played.sim();
	const double seconds = sim.frame() * 0.02;
	const int attack = sim.final_attack();
	json result;
	result["stage"] = vault() ? "vault"
		: room.stage >= 0 ? stage_at(room.stage).id : "";
	result["mode"] = room.mode;
	result["won"] = won;
	result["stars"] = 0;
	result["starMarks"] = {false, false, false};
	result["seconds"] = seconds;
	result["lines"] = sim.final_lines();
	result["pieces"] = played.pieces();
	result["score"] = sim.final_score();
	result["attack"] = attack;
	result["damage"] = room.encounter ? room.encounter->damage() : 0;
	result["bestHit"] = room.encounter ? room.encounter->best_hit() : 0;
	result["breaks"] = room.encounter ? room.encounter->breaks() : 0;
	result["maxCombo"] = std::max(0, played.best_combo());
	result["pps"] = seconds > 0. ? played.pieces() / seconds : 0.;
	result["apm"] = seconds > 0. ? attack * 60. / seconds : 0.;
	result["finesse"] = played.judged() > 0
		? 100. * (played.judged() - played.faults()) / played.judged()
		: 100.;
	result["slag"] = 0;
	result["embers"] = 0;
	result["blaze"] = nullptr;
	result["place"] = -1;
	result["runOver"] = false;
	result["runWon"] = false;
	result["verdict"] = nullptr;
	result["curse"] = "";
	result["canRetry"] = false;
	result["duel"] = nullptr;
	result["vault"] = nullptr;
	result["code"] = "";
	result["dared"] = nullptr;
	// On the road a win is the clock's; off it there is only the score.
	const bool road = room.mode == "road";
	const long long mark = road ? static_cast<long long>(sim.frame())
		: static_cast<long long>(sim.final_score());
	if (won || !road) {
		room.kit.mark = mark;
		result["code"] = write_dare(room.kit);
	}
	if (room.dare) {
		// Answered and nothing else: no history, no table, no climb.
		const long long theirs = room.dare->mark;
		const double unit = road ? 0.02 : 1.;
		result["dared"] = {{"by", road ? "time" : "score"},
			{"mine", mark * unit}, {"theirs", theirs * unit},
			{"beat", road ? won && mark < theirs : mark > theirs}};
		result["canRetry"] = true;
		result_ = std::move(result);
		return;
	}
	const bool drawn = room.versus && room.versus->round_draw;
	record_round(drawn || vault() ? -1
		: room.mode == "road" || room.versus ? (won ? 1 : 0) : -1);
	if (room.mode == "road") {
		settle_road(result);
	} else {
		settle_quick(result);
	}
	result_ = std::move(result);
}

namespace {

json verdict_json (const std::optional<campaign::Verdict>& verdict) {
	if (!verdict) {
		return nullptr;
	}
	return {{"grade", verdict->grade}, {"score", verdict->score},
		{"rows", verdict->rows}, {"deaths", verdict->deaths},
		{"seconds", verdict->seconds}};
}

} // namespace

bool Game::spend_life () {
	campaign::Run& run = campaign_.run;
	if (run.difficulty == campaign::kMild) {
		return false;
	}
	if (run.lives > 0) {
		--run.lives;
		return false;
	}
	return true;
}

void Game::settle_road (json& result) {
	const Room& room = *room_;
	const bool open = vault();
	const campaign::Stage& stage = stage_at(open ? 0 : room.stage);
	const Sim& sim = room.session->sim();
	const double seconds = sim.frame() * 0.02;
	const bool won = room.won;
	const int broken = layers();
	if (open) {
		result["vault"] = {{"layers", broken},
			{"oil", broken == kVaultLayers ? room.oil : ""}};
	}
	// The marks one by one, because the screen lights them one by one.
	std::array<bool, 3> marks{won && !open, false, false};
	if (open) {
		// Nothing was beaten.
	} else if (won && room.goal == "fight") {
		marks[1] = room.par > 0 && seconds <= room.par;
		marks[2] = room.encounter->smashed() == 0;
	} else if (won && room.goal == "survive") {
		marks[1] = sim.lines_cleared() >= stage.quota;
		marks[2] = sim.lines_cleared() >= stage.quota * 2;
	} else if (won) {
		marks[1] = stage.par_seconds > 0 && seconds <= stage.par_seconds;
		marks[2] = sim.config().fuse ? room.session->forced() == 0
			: stage.par_seconds > 0 && seconds <= stage.par_seconds * 0.75;
	}
	const int stars = static_cast<int>(
		std::count(marks.begin(), marks.end(), true));
	result["stars"] = stars;
	result["starMarks"] = marks;

	campaign::Run& run = campaign_.run;
	const bool on_map = run.active && room.node >= 0;
	if (!on_map) {
		return;     // A rehearsal pays nothing and costs nothing.
	}
	const int slag_before = campaign_.slag;
	const auto held = campaign_.stars.find(stage.id);
	const bool first_clear = held == campaign_.stars.end()
		|| held->second == 0;
	const int banked = purse();
	if (!open) {
		// A loss is paid out of the embers, and those have the blaze in
		// them.
		campaign_.slag += campaign::slag_award(stage, first_clear, won,
			stars, banked) * campaign::slag_percent(run.difficulty) / 100
			* (100 + (won ? room.heat : 0)) / 100;
		result["blaze"] = move_blaze(won, stars);
	} else if (broken == kVaultLayers && !room.oil.empty()) {
		run.oils.push_back(room.oil);
	}
	if (stars > 0) {
		int& best = campaign_.stars[stage.id];
		best = std::max(best, stars);
	}
	// Battle seconds, never wall clock: reading the map is not spending
	// the run.
	run.seconds += static_cast<int>(sim.frame() / 50);
	bool over = false;
	if (won) {
		run.embers += banked;
		result["embers"] = banked;
		run.path.push_back(room.node);
		run.depth += 1;
		if (run.endless) {
			// Written with every node, so nothing later can lose it.
			campaign_.endless_best = std::max(campaign_.endless_best,
				campaign::endless_rows(run));
		}
		if (run.depth < rows_) {
			owe(open ? (broken >= 2 ? 1 : 0)
				: room.door.kind == RoomKind::Elite ? 2
				: campaign::spoils_due(run) ? 1 : 0);
		} else if (run.endless) {
			// The ring is climbed, not the run. The next one stands up on
			// the spot, and every second ring takes something back.
			run.ring += 1;
			run.depth = 0;
			run.path.clear();
			const int want = temper::curses_by(run.ring);
			for (int at = 0; at < want; ++at) {
				const std::string curse = temper::curse_at(run.seed, at);
				if (!curse.empty() && !holds(run.tempers, curse)) {
					run.tempers.push_back(curse);
					curse_ = curse;
				}
			}
			stand_map();
			owe(1);     // A gatekeeper always pays.
		} else {
			end_run(true);
			over = true;
			result["runWon"] = true;
		}
	} else {
		++run.deaths;
		if (spend_life()) {
			end_run(false);
			over = true;
		} else {
			result["canRetry"] = true;
		}
	}
	save_campaign();
	result["runOver"] = over;
	result["curse"] = curse_;
	result["slag"] = campaign_.slag - slag_before;
	result["verdict"] = verdict_json(verdict_);
}

void Game::settle_quick (json& result) {
	const Room& room = *room_;
	const Sim& sim = room.session->sim();
	if (room.versus) {
		const gui::VersusMatch& match = *room.versus;
		const bool sweep = room.won && match.bot_wins == 0;
		const std::array<bool, 3> marks{room.won, sweep,
			sweep && room.ignited};
		const int stars = static_cast<int>(
			std::count(marks.begin(), marks.end(), true));
		result["stars"] = stars;
		result["starMarks"] = marks;
		result["duel"] = {{"won", match.player_wins},
			{"lost", match.bot_wins}};
		if (stars > 0) {
			int& best = career_.stars[
				bot::ranks()[static_cast<size_t>(match.rank_index)].name];
			if (stars > best) {
				best = stars;
				save_career();
			}
		}
	}
	if (room.mode == "daily") {
		career_.daily_score = std::max<long long>(career_.daily_score,
			sim.final_score());
		save_career();
	}
	result["canRetry"] = room.mode != "daily";
	hiscore::Entry probe;
	probe.score = static_cast<std::uint64_t>(
		std::max<long long>(0, sim.final_score()));
	probe.lines = static_cast<std::uint32_t>(
		std::max(0, sim.final_lines()));
	probe.timer = static_cast<std::uint32_t>(std::max(0L, sim.timer_ms()));
	const int at = hiscore::place_fuse(
		hiscore::load_fuse(hiscore::folder(root_)),
		quick_mode(room.mode)->table, probe);
	result["place"] = probe.score > 0 && at < hiscore::kPerTable ? at : -1;
}

bool Game::surrender () {
	if (vault()) {
		// There is no losing one, so there is no walking out on a loss
		// either: it ends here, with whatever has come off it.
		finish(true);
		return true;
	}
	campaign::Run& run = campaign_.run;
	run.deaths += 1;
	run.seconds += static_cast<int>(room_->session->sim().frame() / 50);
	if (!spend_life()) {
		// Counted like any other loss, by the blaze as by the grade: a door
		// walked out of is not a way to ask for an easier one unseen.
		move_blaze(false, 0);
		save_campaign();
		return false;
	}
	// Told as the loss it is, with the climb's grade on it, rather than
	// dropping the player on an empty map to work out what happened. The
	// settlement would charge all of this a second time, so it is undone
	// first and the ordinary path pays it.
	run.deaths -= 1;
	run.seconds -= static_cast<int>(room_->session->sim().frame() / 50);
	finish(false);
	return true;
}

std::string Game::retry () {
	if (!room_) {
		return "not_now";
	}
	if (room_->dare) {
		return answer(*room_->dare);
	}
	const std::string mode = room_->mode;
	if (room_->over ? !result_["canRetry"].get<bool>() : mode == "daily") {
		return "not_now";
	}
	if (mode != "road") {
		start_quick(mode, quick_rank_, quick_first_to_, std::nullopt);
		return {};
	}
	// A loss has already been paid for at the settlement; a fight still
	// running has not, and a free restart would make the lives mean
	// nothing.
	if (!room_->over && surrender()) {
		return {};
	}
	const Door door = room_->door;
	const int node = room_->node;
	start_door(door, node, road_fire(), campaign_.run.tempers,
		draw_of(node), weapon());
	return {};
}

std::string Game::leave_room () {
	if (!room_) {
		return "not_now";
	}
	if (!room_->over && room_->mode == "road" && !room_->dare
		&& campaign_.run.active
		&& surrender()) {
		return {};
	}
	room_.reset();
	result_ = nullptr;
	pilot_.reset();
	if (!draft_ && owed().left > 0) {
		deal();
	}
	return {};
}

// --- The state, written out. -----------------------------------------------

json Game::run_state () const {
	const campaign::Run& run = campaign_.run;
	if (!run.active) {
		return nullptr;
	}
	json nodes = json::array();
	for (size_t at = 0; at < map_.size(); ++at) {
		const Door& node = map_[at];
		const bool vault = node.kind == RoomKind::Vault;
		const int index = static_cast<int>(at);
		nodes.push_back({{"at", index}, {"depth", node.depth},
			{"lane", node.lane}, {"kind", kind_id(node.kind)},
			{"stage", vault ? "vault"
				: node.stage >= 0 ? stage_at(node.stage).id : ""},
			{"goal", vault ? "fight"
				: node.stage >= 0 ? goal_of(stage_at(node.stage)) : ""},
			{"rule", rule_id(node.rule)},
			{"next", node.next}, {"pickable", pickable(index)},
			{"done", std::find(run.path.begin(), run.path.end(), index)
				!= run.path.end()}});
	}
	return {{"chapter", run.chapter}, {"difficulty", run.difficulty},
		{"endless", run.endless}, {"ring", run.ring}, {"depth", run.depth},
		{"lives", run.lives}, {"embers", run.embers},
		{"deaths", run.deaths}, {"seconds", run.seconds},
		{"tempers", run.tempers}, {"weapon", weapon_id(weapon())},
		{"oils", run.oils},
		{"oilCosts", {{"hot", price(temper::kHotOilCost)},
			{"frost", price(temper::kFrostOilCost)}}},
		{"map", nodes},
		{"owed", !draft_ && owed().left > 0},
		// The endless climb pays nothing over for its rings, so it is
		// always told as being where it started.
		{"blaze", blaze().now}, {"blazeStart", run.endless ? blaze().now
			: blaze_start(run.difficulty)},
		{"rows", rows_}, {"place", place()}};
}

json Game::draft_state () const {
	if (!draft_) {
		return nullptr;
	}
	const int embers = campaign_.run.embers;
	const int reroll = price(temper::kRerollCost);
	const int extra = price(temper::kExtraPickCost);
	return {{"offers", draft_->offers}, {"rerollCost", reroll},
		{"extraCost", extra},
		{"canReroll", draft_->taken == 0 && embers >= reroll},
		{"canExtra", !draft_->extra
			&& spare_card(draft_->offers, draft_->picks)
			&& embers >= extra},
		{"extra", draft_->extra}, {"picks", draft_->picks},
		{"skipPays", draft_->taken > 0 ? 0 : price(temper::kSkipSolace)},
		{"embers", embers}};
}

json Game::visit_state () const {
	if (!visit_) {
		return nullptr;
	}
	const campaign::Run& run = campaign_.run;
	if (visit_->event >= 0) {
		return {{"kind", "event"}, {"id", event_id(visit_->event)},
			{"canAccept", !visit_->done
				&& (visit_->event != 1 || run.embers >= 10)},
			{"done", visit_->done}, {"gained", visit_->gained}};
	}
	json copyable = json::array();
	json meltable = json::array();
	std::vector<std::string> seen;
	for (const std::string& id : run.tempers) {
		if (holds(seen, id)) {
			continue;
		}
		seen.push_back(id);
		const temper::Temper* card = temper::find(id);
		if (card == nullptr) {
			continue;   // From a newer build. It can be held, not worked.
		}
		meltable.push_back(id);
		if (card->family != temper::Family::Chaos
			&& count_of(run.tempers, id) < card->stacks) {
			copyable.push_back(id);
		}
	}
	const int life = price(temper::kLifeCost);
	return {{"kind", "forge"}, {"canDraw", !visit_->drawn},
		{"copyCost", price(temper::kDuplicateCost)},
		{"meltCost", price(temper::kRemoveCost)},
		{"curseCost", price(temper::kCurseCost)}, {"lifeCost", life},
		{"canLife", run.difficulty != campaign::kMild && !visit_->life
			&& run.lives < 9 && run.embers >= life},
		{"hotCost", price(temper::kHotOilCost)},
		{"frostCost", price(temper::kFrostOilCost)},
		{"copyable", copyable}, {"meltable", meltable}};
}

json Game::room_state () const {
	if (!room_) {
		return nullptr;
	}
	const Room& room = *room_;
	json foes = room.foes;
	if (room.versus) {
		foes.push_back({{"key", "duel"}, {"maxHp", 0}, {"phases", 1},
			{"turns", json::array()}, {"traits", json::array()},
			{"rank", room.versus->rank_index}});
	}
	const int role = room.stage >= 0 ? stage_at(room.stage).role
		: campaign::kRoom;
	return {{"stage", vault() ? "vault"
			: room.stage >= 0 ? stage_at(room.stage).id : ""},
		{"kind", kind_id(room.door.kind)},
		{"queue", room.queue}, {"rule", rule_id(room.door.rule)},
		{"place", room.place},
		{"mode", room.mode}, {"goal", room.goal},
		{"role", role == campaign::kBoss ? "boss"
			: role == campaign::kMiniboss ? "miniboss" : "room"},
		{"foes", foes}, {"par", room.par}, {"tool", room.tool},
		{"tempers", room.tempers}, {"hints", room.hints},
		{"blaze", room.blaze}, {"weapon", weapon_id(room.kit.weapon)},
		{"dare", room.dare.has_value()},
		{"kit", room.versus ? json(nullptr) : kit_json(room.kit)}};
}

json Game::dare_state () const {
	if (!dare_) {
		return nullptr;
	}
	const Dare& dare = *dare_;
	return {{"mode", dare.mode},
		{"stage", dare.road() ? stage_at(dare.stage).id : ""},
		{"kind", kind_id(dare.kind)}, {"rule", rule_id(dare.rule)},
		{"goal", dare_goal(dare)}, {"blaze", dare.road() ? dare.blaze : -1},
		{"place", dare_place(dare)}, {"weapon", weapon_id(dare.weapon)},
		{"tempers", dare.tempers}, {"tool", dare.tool},
		{"by", dare.road() ? "time" : "score"},
		{"mark", dare.mark * (dare.road() ? 0.02 : 1.)}};
}

json Game::records () const {
	json tables = json::object();
	const hiscore::FuseTables kept_scores
		= hiscore::load_fuse(hiscore::folder(root_));
	for (const QuickMode& mode : kQuick) {
		// The daily's scores went into the endless table with everyone
		// else's, and nothing in the file tells them apart again.
		if (std::string(mode.id) == "daily") {
			continue;
		}
		json rows = json::array();
		const auto& table = kept_scores[static_cast<size_t>(
			hiscore::fuse_table_for(mode.table))];
		for (const hiscore::Entry& entry : table) {
			if (entry.score == 0) {
				continue;   // Pajitnov, keeping the seat warm.
			}
			rows.push_back({{"name", hiscore::shown_name(entry)},
				{"score", entry.score}, {"lines", entry.lines},
				{"centis", entry.timer}});
		}
		tables[mode.id] = rows;
	}
	const std::vector<profile::GameRecord> games
		= profile::load(profile::path(root_));
	double seconds = 0.;
	long long pieces = 0;
	long long lines = 0;
	long long attack = 0;
	double pps = 0.;
	double apm = 0.;
	double tr = 0.;
	long long score = 0;
	for (const profile::GameRecord& game : games) {
		seconds += game.seconds;
		pieces += game.pieces;
		lines += game.lines;
		attack += game.attack;
		pps = std::max(pps, game.pps);
		apm = std::max(apm, game.apm);
		tr = std::max(tr, game.tr);
		score = std::max(score, game.score);
	}
	json recent = json::array();
	for (size_t back = 0; back < games.size() && back < 20; ++back) {
		const profile::GameRecord& game = games[games.size() - 1 - back];
		// In the screen's own ids where there is one. The daily is logged
		// as the endless game it is.
		std::string mode = game.gametype == "campaign" ? "road"
			: game.gametype;
		for (const QuickMode& known : kQuick) {
			if (mode == known.table) {
				mode = known.id;
				break;
			}
		}
		recent.push_back({{"played", game.played}, {"mode", mode},
			{"seconds", game.seconds}, {"score", game.score},
			{"pps", game.pps}, {"apm", game.apm}, {"won", game.won}});
	}
	return {{"tables", tables},
		{"totals", {{"games", games.size()}, {"seconds", seconds},
			{"pieces", pieces}, {"lines", lines}, {"attack", attack}}},
		{"bests", {{"pps", pps}, {"apm", apm}, {"score", score},
			{"tr", tr}}},
		{"recent", recent}};
}

json Game::state () {
	json out;
	out["phase"] = !room_ ? "idle" : room_->over ? "result" : "room";
	out["dirty"] = std::exchange(dirty_, false);
	// Quick Play teaches the keys and not the road: whoever has only been
	// there still starts at the first room.
	out["firstRun"] = !starred() && !campaign_.run.active;
	out["slag"] = campaign_.slag;
	out["stars"] = json::object();
	for (const auto& [id, stars] : campaign_.stars) {
		out["stars"][id] = stars;
	}
	out["chapters"] = json::array();
	for (int c = 0; c < static_cast<int>(campaign::chapters().size()); ++c) {
		const campaign::Chapter& chapter
			= campaign::chapters()[static_cast<size_t>(c)];
		int stars = 0;
		for (int at = 0; at < chapter.stages; ++at) {
			const auto held = campaign_.stars.find(
				stage_at(campaign::chapter_base(c) + at).id);
			stars += held != campaign_.stars.end() ? held->second : 0;
		}
		out["chapters"].push_back({{"id", chapter.id},
			{"open", campaign::chapter_open(campaign_, c)},
			{"stars", stars}, {"starsMax", chapter.stages * 3}});
	}
	out["endless"] = {{"open", campaign::endless_open(campaign_)},
		{"best", campaign_.endless_best}};
	out["anvil"] = json::array();
	for (const campaign::Upgrade& sold : campaign::anvil()) {
		const auto held = campaign_.forge.find(sold.id);
		const int level = held != campaign_.forge.end() ? held->second : 0;
		out["anvil"].push_back({{"id", sold.id}, {"level", level},
			{"levels", sold.levels},
			{"cost", level >= sold.levels ? 0
				: campaign::upgrade_cost(sold, level + 1)},
			{"tool", campaign::is_tool(sold.id)}});
	}
	out["tool"] = campaign::carried_tool(campaign_);
	out["weapon"] = weapon_id(arm());
	out["dare"] = dare_state();
	out["run"] = run_state();
	out["draft"] = draft_state();
	out["visit"] = visit_state();
	out["room"] = room_state();
	out["result"] = result_;
	const bool done = career_.daily_date == today();
	out["daily"] = {{"done", done},
		{"score", done ? std::max<long long>(0, career_.daily_score) : 0},
		{"streak", streak()}};
	out["ladder"] = json::object();
	for (const auto& [rank, stars] : career_.stars) {
		out["ladder"][rank] = stars;
	}
	out["records"] = want_records_ ? records() : json(nullptr);
	return out;
}

// --- The frame. ------------------------------------------------------------

const std::int32_t* Game::frame () {
	std::fill(view_.begin(), view_.end(), 0);
	// Walked in the order frame_fields() lists them, which is what keeps
	// this from being a table of offsets: `put` checks the name and the
	// length as it goes.
	size_t field = 0;
	size_t at = 0;
	const auto put = [&] (const char* name,
			std::initializer_list<long long> values) {
		const Field& next = frame_fields()[field++];
		if (std::string(next.name) != name) {
			std::abort();
		}
		size_t slot = at;
		for (const long long value : values) {
			view_[slot++] = static_cast<std::int32_t>(std::clamp<long long>(
				value, -0x7fffffffLL, 0x7fffffffLL));
		}
		at += static_cast<size_t>(next.len);
	};
	// A field too long to write out by hand: its slots, to be filled.
	const auto span = [&] (const char* name) {
		std::int32_t* slots = view_.data() + at;
		put(name, {});
		return slots;
	};
	const Room* room = room_ ? &*room_ : nullptr;
	const Sim* sim = room ? &room->session->sim() : nullptr;
	const Encounter* fight = encounter();
	const gui::VersusMatch* match = room && room->versus
		? &*room->versus : nullptr;
	const SimConfig rules = sim ? sim->config() : SimConfig{};
	const bool entry = sim && sim->entry();

	put("frame", {sim ? sim->frame() : 0});
	put("phase", {!room ? 0 : room->over ? (room->won ? 3 : 4)
		: room->countdown > 0 ? 1 : 2});
	put("countdown", {room ? room->countdown : 0});
	put("paused", {room && room->paused});
	put("form", {entry ? sim->piece().form : -1});
	put("pieceState", {entry ? sim->piece().state : 0});
	std::int32_t* piece = span("pieceCells");
	std::int32_t* ghost = span("ghostCells");
	if (entry) {
		const Cells here = cells_of(sim->piece());
		const Cells there = cells_of(sim->board().dropped(sim->piece()));
		for (size_t i = 0; i < here.size(); ++i) {
			piece[i * 2] = here[i].x;
			piece[i * 2 + 1] = here[i].y;
			ghost[i * 2] = there[i].x;
			ghost[i * 2 + 1] = there[i].y;
		}
	}
	put("pieceId", {room ? room->piece : 0});
	put("soft", {sim && sim->soft()});
	put("hold", {sim ? sim->stored() : -1});
	put("holdLocked", {sim && sim->hold_locked()});
	std::int32_t* next = span("next");
	for (int i = 0; i < kPreviews; ++i) {
		next[i] = sim && i < static_cast<int>(sim->queue().size())
			? sim->queue()[static_cast<size_t>(i)] : -1;
	}
	put("lines", {sim ? sim->lines_cleared() : 0});
	put("score", {sim ? sim->score() & 0x7fffffffLL : 0});
	put("pieces", {sim ? static_cast<long long>(sim->locked().size()) : 0});
	put("combo", {sim ? std::max(0, sim->combo() - 1) : 0});
	put("b2b", {sim ? std::max(0, sim->b2b() - 1) : 0});
	put("surge", {sim ? sim->surge_charge() : 0});
	put("pending", {sim ? sim->pending_garbage() : 0});
	put("flow", {sim ? std::lround(sim->flow() * 1000.
		/ std::max(1., rules.flow_ignite)) : 0});
	put("overdrive", {sim ? sim->overdrive_left() : 0});
	put("overdriveTotal", {std::lround(rules.overdrive_secs * 50.)});
	const bool lit = sim && rules.fuse && sim->piece_elapsed()
		&& sim->fuse_total() > 0.;
	put("fuse", {lit ? std::lround(1000. * std::clamp(
		1. - *sim->piece_elapsed() / sim->fuse_total(), 0., 1.)) : -1});
	put("clock", {!sim ? 0 : rules.survive_ms > 0
		? std::max(0L, rules.survive_ms - sim->frame() * 20)
		: sim->timer_ms()});
	long long now = 0;
	long long total = 0;
	if (fight) {
		for (const Encounter::Foe& foe : fight->foes()) {
			total += foe.max_hp;
			now += foe.max_hp - foe.hp;
		}
	} else if (room && room->goal == "dig") {
		total = rules.cheese_total;
		now = std::max(0, rules.cheese_total - sim->cheese_left()
			- sim->board().garbage_rows());
	} else if (room && room->goal == "survive") {
		total = rules.survive_ms / 1000;
		now = std::min<long long>(total, sim->frame() / 50);
	} else if (match) {
		total = match->first_to;
		now = match->player_wins;
	}
	put("goalNow", {now});
	put("goalTotal", {total});
	put("sealed", {room ? room->sealed : 0});
	put("coldIron", {room && rules.cold_iron});
	put("dim", {(room && room->dim)
		|| (fight && fight->imposing(Intent::Dark))});
	put("fog", {(room && room->fog)
		|| (fight && fight->imposing(Intent::Fog))});
	const Rule rule = room ? room->door.rule : Rule::None;
	put("holdBarred", {rule == Rule::NoHold
		|| (fight && fight->imposing(Intent::Bar))});
	put("heavy", {rule == Rule::Heavy
		|| (fight && fight->imposing(Intent::Heavy))});
	put("tool", {!room || room->tool.empty() ? 0
		: room->tool_spent ? 2 : 1});
	put("stack", {sim ? stack_of(sim->board()) : 0});
	put("embers", {purse()});
	put("timer", {fight ? fight->timer() : -1});
	put("timerTotal", {fight ? fight->timer_total() : 0});
	put("wave", {fight ? fight->wave() : 0});
	put("device", {fight ? fight->device() : -1});
	put("target", {fight ? fight->target() : 0});
	const auto paint = [] (std::int32_t* cells, const Sim* from) {
		if (from == nullptr) {
			std::fill(cells, cells + kCells, -1);
			return;
		}
		const Board bare = unsealed(from->board());
		for (int y = 0; y < kHeight; ++y) {
			for (int x = 0; x < kWidth; ++x) {
				cells[y * kWidth + x] = cell_of(bare, x, y);
			}
		}
	};
	paint(span("board"), sim);

	const size_t foes = fight ? fight->foes().size() : match ? 1 : 0;
	put("foeCount", {static_cast<long long>(foes)});
	const auto each = [&] (const char* name, int none, auto read) {
		std::int32_t* slots = span(name);
		for (size_t i = 0; i < static_cast<size_t>(kFoes); ++i) {
			slots[i] = fight && i < foes
				? static_cast<std::int32_t>(read(fight->foes()[i], i))
				: none;
		}
	};
	using Foe = Encounter::Foe;
	each("foeHp", 0, [] (const Foe& foe, size_t) { return foe.hp; });
	each("foeMaxHp", 0, [] (const Foe& foe, size_t) { return foe.max_hp; });
	each("foePhase", 0, [] (const Foe& foe, size_t) { return foe.phase; });
	each("foeIntent", -1, [fight] (const Foe&, size_t i) {
		return fight->intent(i);
	});
	each("foePower", 0, [] (const Foe& foe, size_t) {
		return foe.down ? 0 : foe.act.power;
	});
	each("foeLeft", 0, [fight] (const Foe&, size_t i) {
		return fight->left(i);
	});
	each("foeSpan", 0, [fight] (const Foe&, size_t i) {
		return fight->span(i);
	});
	each("foeBreak", -1, [fight] (const Foe&, size_t i) {
		return fight->gauge(i);
	});
	each("foeStun", 0, [] (const Foe& foe, size_t) { return foe.stun; });
	each("foeGuard", 0, [] (const Foe& foe, size_t) { return foe.guard; });
	each("foeDown", 0, [] (const Foe& foe, size_t) {
		return foe.down ? 1 : 0;
	});
	each("foeBurn", 0, [] (const Foe& foe, size_t) { return foe.burn; });
	each("foeCrack", 0, [] (const Foe& foe, size_t) { return foe.crack; });
	each("foeCrackAt", kCracks, [fight] (const Foe&, size_t) {
		return fight->crack_at();
	});
	each("foeCounter", 0, [] (const Foe& foe, size_t) {
		return foe.counter;
	});
	each("foeRage", 0, [] (const Foe& foe, size_t) { return foe.rage; });
	const Sim* other = match && match->armed() ? &match->lead().sim.sim()
		: nullptr;
	paint(span("duelBoard"), other);
	put("duelWins", {match ? match->player_wins : 0,
		match ? match->bot_wins : 0});
	put("duelTo", {match ? match->first_to : 0});
	put("duelPending", {other ? other->pending_garbage() : 0});
	return view_.data();
}

} // namespace bridge
} // namespace forcetris

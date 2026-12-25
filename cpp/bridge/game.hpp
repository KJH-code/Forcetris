// The whole game behind one door: commands in, state out, a frame to read
// sixty times a second and a list of what just happened.
//
// The contract is web/src/core/types.ts and this side answers to it. Rules
// are the ones gui/main.cpp grew - what a death costs, what a forge
// charges, which hand a climb deals - moved here without a window attached.
// What is new is the fight: a road room that used to be a line quota or a
// bot's board is an Encounter now, and only Quick Play's duel still puts a
// second well on the table.
//
// Nothing here is ever a sentence. Ids and numbers go out; the words live
// in web/src/i18n.
#pragma once

#include <cstdint>
#include <ctime>
#include <functional>
#include <memory>
#include <optional>
#include <random>
#include <string>
#include <vector>

#include "nlohmann/json.hpp"

#include "../gui/session.hpp"
#include "../gui/versus.hpp"
#include "dare.hpp"
#include "encounter.hpp"
#include "road.hpp"
#include "forcetris/bot.hpp"
#include "forcetris/campaign.hpp"
#include "forcetris/career.hpp"

namespace forcetris {
namespace bridge {

struct Handling {
	int das = 167;
	int arr = 33;
	int dcd = 17;
	int sdf = 6;
	int are = 0;
};

// One field of the frame view: where it sits in the array and how long.
struct Field {
	const char* name;
	int len;
};
const std::vector<Field>& frame_fields ();

class Game {
public:
	// Reads the saves under `root`. Seed zero rolls one.
	Game (const std::string& root, unsigned seed);

	// One command, as JSON text, and the whole state back.
	std::string call (const std::string& text);
	void key (int key, bool down);
	// The other direction was let go and this one is still under a finger.
	void carry (int key);
	// Up to `frames` twenty-millisecond frames; how many really ran.
	// So many milliseconds, or to the end of the frame when that is sooner:
	// what happened in one can be asked for before the next. Returns how many
	// ran, 0 when there is nothing to run.
	int run (int ms);
	// To the end of so many frames. Returns how many ran.
	int tick (int frames);
	const std::int32_t* frame ();
	const std::string& layout () const { return layout_; }
	std::string events ();

	// The day the daily runs under. Swapped out by the tests, which cannot
	// wait until tomorrow.
	std::function<std::time_t()> clock = [] { return std::time(nullptr); };

	// A road room with no road around it: the balance tool's way in. A
	// blaze under zero is where that fire starts. A vault has no stage, and
	// is asked for with -1.
	void rehearse (int stage, int difficulty,
		const std::vector<std::string>& tempers, unsigned seed,
		int blaze = -1, RoomKind kind = RoomKind::Battle,
		Rule rule = Rule::None, Weapon weapon = Weapon::Hammer);

	const campaign::State& saved () const { return campaign_; }
	const std::vector<Door>& map () const { return map_; }
	const Encounter* encounter () const;
	const gui::Session* session () const;

private:
	using json = nlohmann::json;

	// The hand on the table.
	struct Draft {
		std::vector<std::string> offers;
		unsigned seed = 0;
		int heat = 0;
		unsigned salt = 0;
		bool lead = false;      // The climb's first: one card must bite.
		bool extra = false;     // The second pick was bought...
		int picks = 1;          // ...and this is what is left to take.
		int taken = 0;
	};
	// What the save says is still to come out of a hand: how many cards,
	// how many it has already given, and what was paid to have it so.
	struct Owed {
		int left = 0;
		int taken = 0;
		unsigned salt = 0;
		bool extra = false;
	};
	// A stop on the map, while it is open.
	struct Visit {
		int node = 0;
		int event = -1;         // Which event, -1 for a forge.
		bool drawn = false;
		bool life = false;
		bool done = false;
		std::string gained;
	};
	// The fire a road room is played at: the run's, or the rehearsal's.
	struct Fire {
		int difficulty = campaign::kMild;
		bool endless = false;
		int ring = 0;
		int blaze = 0;
	};
	// The fire that follows the player up a climb. Written down with the
	// climb it belongs to.
	struct Blaze {
		int now = 0;
		int node = -1;          // The door last lost at...
		int losses = 0;         // ...and how many times running.
	};
	struct Room {
		std::string mode;       // 'road' or a quick mode's name.
		std::string goal;
		Door door;              // As it stood on the map.
		Dare kit;               // All of it, and what a link would say.
		std::optional<Dare> dare;       // Whose mark it is played against.
		int stage = -1;
		int node = -1;
		int place = 0;
		int gametype = 0;
		int par = 0;
		bool hints = false;
		bool dim = false;
		bool fog = false;
		SimConfig rules;
		std::optional<gui::Session> session;
		std::optional<Encounter> encounter;
		std::optional<gui::VersusMatch> versus;
		json foes = json::array();      // The company it opened with...
		json queue = json::array();     // ...and who comes after.
		std::vector<std::string> tempers;
		std::string tool;
		bool tool_spent = false;
		int bonus = 0;          // Ember Sense, in percent.
		int blaze = -1;
		int heat = 0;           // What the blaze adds to the pay, percent.
		int trove = 0;          // Embers in one layer of a vault...
		std::string oil;        // ...and what the last one has in it.
		int peak = 0;           // The tallest the well has stood.
		int countdown = 0;
		int part = 0;           // Milliseconds into the frame.
		int linger = 0;         // Frames left of a duel's verdict.
		bool paused = false;
		bool over = false;
		bool won = false;
		bool ignited = false;   // Overdrive lit at some point of a duel.
		// What the stage has put on the sim, so it only reaches in on a
		// change.
		int sealed = 0;
		int sweeping = 0;       // Rubble rows a break still has to take.
		bool cold = false;
		int gravity = 0;
		// The watchers behind the events.
		size_t locks = 0;
		int dug = 0;
		int piece = 0;
		bool burning = false;
		// The hands a curse has been at.
		bool crossed = false;
		bool ratchet = false;
		bool sticky = false;
		int turns = 0;
		int holds = 0;
	};
	// The board as it stood before a step, for reading what the step did.
	struct Before {
		Board board;
		int pending = 0;
		int garbage = 0;
		int stack = 0;
		double flow = 0.;
		size_t locks = 0;
		long arrivals = 0;
		int cheese_left = 0;
		int cheese_risen = 0;
	};

	// --- Commands. ----------------------------------------------------
	// Empty for done, an error code for refused.
	std::string obey (const json& command);
	std::string first_run ();
	std::string new_run (int chapter, int difficulty, bool endless,
		Weapon weapon);
	std::string enter_node (int node);
	std::string draft_command (const std::string& name, const json& command);
	std::string forge_command (const std::string& name, const json& command);
	std::string event_accept ();
	std::string use_tool ();
	std::string retry ();
	std::string leave_room ();
	std::string anvil_buy (const std::string& id);
	std::string tool_equip (const std::string& id);
	std::string quick (const std::string& mode, int rank, int first_to);
	std::string name_score (const std::string& name);
	std::string dare (const std::string& code);
	// Into its room, from the first frame, as often as it is asked for.
	std::string answer (const Dare& dare);
	// The same out of a battle log, for whoever is looking into one.
	std::string rebuild (const json& kit);
	std::string autopilot (int rank);
	void wipe ();

	// --- The run. -----------------------------------------------------
	void load ();
	void stand_map ();
	// Nobody has beaten a boss yet: the road is the gentler one.
	bool unbeaten () const;
	int place () const;
	// The run as the six-row road's arithmetic would have it.
	campaign::Run scaled () const;
	void begin_run (int chapter, int difficulty, bool endless,
		unsigned seed, Weapon weapon);
	void end_run (bool won);
	bool pickable (int node) const;
	bool starred () const;
	bool green () const;
	void owe (int left, int taken = 0, unsigned salt = 0, bool extra = false);
	Owed owed () const;
	Blaze blaze () const;
	void bank (const Blaze& blaze);
	Fire road_fire () const;
	Weapon weapon () const;     // This climb's...
	Weapon arm () const;        // ...and the last one anybody set out with.
	// Settles what a room does to the blaze: a win or a loss, `stars` for
	// the rooms with nobody in them.
	json move_blaze (bool won, int stars);
	void deal (unsigned salt = 0);
	void close_draft ();
	bool spend_life ();
	// A fight walked out of: it costs what losing it would have. True when
	// the climb ended with it.
	bool surrender ();
	int price (int base) const;
	std::string today () const;
	int streak () const;

	// --- The room. ----------------------------------------------------
	void start_door (const Door& door, int node, const Fire& fire,
		const std::vector<std::string>& worn, unsigned draw,
		Weapon weapon);
	// The room itself, out of nothing but the kit and where it stands. A
	// kit that is a challenge has its seeds already.
	void open_room (Dare kit, const Door& door, int node, const Fire& fire,
		bool dared);
	// The same company behind the same door, however often it is tried.
	unsigned draw_of (int node) const;
	void start_quick (const std::string& mode, int rank, int first_to,
		std::optional<unsigned> seed);
	void deal_round ();
	SimConfig base_rules () const;
	void grip (SimConfig& rules) const;
	void seat_pilot ();
	void step_room ();
	Before look ();
	void type (Key key, bool down, bool carried);
	void read_step (const Before& before);
	void fight_frame ();
	void duel_frame ();
	void tell (const Happening& what);
	// A card whose work is the sim's, seen doing it.
	void tell_card (const char* card);
	void tell_curse (const char* card);
	void finish (bool won);
	void settle_road (json& result);
	void settle_quick (json& result);
	void record_round (int won);
	int purse () const;
	bool vault () const;
	int layers () const;        // Broken off a vault so far.
	void emit (json event);

	// --- The state, written out. --------------------------------------
	json state ();
	json run_state () const;
	json draft_state () const;
	json visit_state () const;
	json room_state () const;
	json dare_state () const;
	json records () const;

	void save_campaign ();
	void save_career ();

	std::string root_;
	std::mt19937 seeds_;
	std::string layout_;
	std::vector<std::int32_t> view_;

	campaign::State campaign_;
	career::State career_;
	std::vector<Door> map_;
	int rows_ = campaign::kMapDepth;
	Handling handling_;
	bool dirty_ = false;
	std::optional<Draft> draft_;
	std::optional<Visit> visit_;
	std::optional<Room> room_;
	std::optional<Dare> dare_;  // On the table.
	Fire fire_;
	json result_;               // Null outside the result.
	bool named_ = false;        // The result's score already has a name.
	bool want_records_ = false;
	std::optional<campaign::Verdict> verdict_;
	std::string curse_;
	int quick_rank_ = 0;
	int quick_first_to_ = 1;

	int pilot_rank_ = -1;
	std::optional<bot::Driver> pilot_;
	std::vector<json> events_;
};

} // namespace bridge
} // namespace forcetris

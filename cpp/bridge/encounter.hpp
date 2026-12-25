// The fight: one to three foes with hit points, taking turns at the player.
//
// The board is somewhere else. This side is told what a clear was worth
// (strike) and that a frame went by (tick), and answers with what it wants
// done to the board - rows, a drained gauge, one thing held over the well.
// It never sees a Sim, a window or a line of JSON, so every number in the
// fight can be graded by hand.
//
// All time is in frames, fifty a second. The seed only moves how long a foe
// catches its breath and which wall it seals; the same seed against the
// same blows is the same fight.
#pragma once

#include <random>
#include <string>
#include <vector>

namespace forcetris {
namespace bridge {

// In the order web/src/core/types.ts lists them: the frame view hands the
// screen an index into that list.
enum class Intent : int {
	Strike, Barrage, Seal, Dark, Fog, Heavy, Chill, Steal, Bar, Guard, Mend,
	Smash, Counter, Rage,
};
constexpr int kIntents = 14;
const char* intent_id (Intent intent);
// A thing done TO the board for a while, as against a blow that lands and
// is over. One at a time in the whole room, or a fat kit is unreadable.
bool holds_the_board (Intent intent);

// One turn of a foe's round, as the table writes it at forged heat.
struct Act {
	Intent intent = Intent::Strike;
	int rest = 0;       // Frames of breath before the wind-up shows.
	int windup = 0;     // Frames of warning.
	// Rows for strike and smash, single rows for barrage, walls for seal
	// (1 or 2), percent of the gauge for steal, damage for guard, hit
	// points for mend. Zero for the rest.
	int power = 0;
	int hold = 0;       // Frames an imposition, a stance or a rage stays.
	int breaks = 0;     // Damage that breaks the wind-up; 0 for never.
};

struct FoeSpec {
	std::string key;    // The stage id: names and art hang off it.
	int hp = 100;
	std::vector<std::vector<Act>> phases;
	// Quads and spins land double on it, singles and doubles half.
	bool proud = false;
};

// What the fire and the ring make of the table.
struct Dials {
	double hp = 1.;
	double windup = 1.;
	double power = 1.;
};
Dials dials_for (int difficulty, bool endless, int ring);

// The build, as a fight reads it: how many of each card is held.
struct Cards {
	int first_blood = 0;
	int executioner = 0;
	int riposte = 0;
	int breaker = 0;
	int long_stun = 0;
	int overkill = 0;
	int spark_rain = 0;
	int heat_drain = 0;
	int last_stand = 0;
	int four_hammer = 0;
	int hobnails = 0;
	int frostbrand = 0;
	int coolant = 0;
	int every_twist = 0;
};
Cards cards_of (const std::vector<std::string>& tempers);

// One resolved clear.
struct Blow {
	int lines = 0;
	int attack = 0;
	int dug = 0;            // Rubble rows that went with it.
	int combo = 0;          // Links past the first, as the HUD counts.
	bool spin = false;
	int cancelled = 0;      // Incoming rows its attack ate.
	int stack = 0;          // How tall the well stood when it was struck.
	double overdrive = 1.;  // The multiplier burning, one outside it.
};

constexpr int kStunFrames = 250;
constexpr int kLongStunFrames = 100;
constexpr int kOverkillCap = 10;
constexpr int kCracks = 5;
constexpr int kBurnCap = 20;

struct Happening {
	enum class Kind {
		Damage, Windup, Act, Broken, Phase, Down, Effect,
		Proc,           // A card did something: `card`, `what`, `amount`.
		Shatter,        // The cracks went off, for `amount`.
		Countered,      // A stance threw `amount` rows back.
	};
	enum class From { Clear, Riposte, Opening, Burn, Shatter, Card };
	enum class What { Damage, Burn, Crack, Rows, Gauge, Rule };
	Kind kind = Kind::Damage;
	int foe = 0;
	Intent intent = Intent::Strike;
	int amount = 0;         // Damage dealt, or what was left over a Down.
	int power = 0;
	int frames = 0;
	int guarded = 0;
	int hp = 0;
	int phase = 0;
	bool weak = false;
	bool on = false;
	From from = From::Clear;
	const char* card = "";  // Proc only.
	What what = What::Rule;
};

class Encounter {
public:
	Encounter (std::vector<FoeSpec> specs, const Dials& dials,
		const Cards& cards, unsigned seed);

	void strike (const Blow& blow);
	void tick ();

	struct Foe {
		FoeSpec spec;
		int hp = 0;
		int max_hp = 0;
		int phase = 0;
		int next = 0;           // Which act of the phase comes up.
		Act act;                // The one on its way, dials applied.
		int rest = 0;
		int left = 0;           // Wind-up still to run, once it shows.
		bool winding = false;
		double gauge = 0.;      // Damage banked against act.breaks.
		int stun = 0;
		int guard = 0;
		int burn = 0;           // Stacks, one damage tick a second.
		int crack = 0;          // Shatters at crack_at().
		int counter = 0;        // Frames of the stance left.
		int rage = 0;           // Frames of rage left.
		bool down = false;
	};
	const std::vector<Foe>& foes () const { return foes_; }
	// Frames until the next blow lands: breath, stagger and wind-up.
	int left (size_t foe) const;
	// The break gauge in permille, -1 when there is nothing to break.
	int gauge (size_t foe) const;

	// How many cracks set one off.
	int crack_at () const { return kCracks; }

	int target () const { return target_; }
	bool aim (int foe);
	bool cleared () const;

	// What is held over the board right now, if anything.
	bool imposing () const { return hold_left_ > 0; }
	bool imposing (Intent intent) const {
		return hold_left_ > 0 && hold_ == intent;
	}
	int hold_left () const { return hold_left_; }
	// Which walls a live seal takes.
	bool seals_left () const {
		return imposing(Intent::Seal) && (walls_ & 1) != 0;
	}
	bool seals_right () const {
		return imposing(Intent::Seal) && (walls_ & 2) != 0;
	}

	// What the room asks of the board since the last look, drained by it.
	int take_rows ();
	int take_drain ();      // Percent of the gauge.
	int take_shed ();       // Rows Heat Drain burns off the queue.
	std::vector<Happening> take_happenings ();

	// The room's tally.
	int damage () const { return damage_; }
	int best_hit () const { return best_hit_; }
	int breaks () const { return breaks_; }
	int embers () const;    // What Overkill paid.

private:
	void hit (size_t at, double amount, Happening::From from);
	void fell (size_t at, int over);
	void line_up (Foe& foe);
	void land (size_t at);
	void lift ();
	bool board_taken () const;

	std::vector<Foe> foes_;
	Dials dials_;
	Cards cards_;
	std::mt19937 rng_;
	int target_ = 0;
	bool opened_ = false;       // Hobnails have landed.
	bool drawn_ = false;        // First Blood has been spent.
	int volley_ = 0;            // Barrage rows still in the air...
	int volley_wait_ = 0;       // ...and the frames to the next one.
	Intent hold_ = Intent::Seal;
	int hold_left_ = 0;
	int hold_foe_ = -1;
	int walls_ = 0;
	size_t first_ = 0;          // Whose turn it is to go first.
	int rows_ = 0;
	int drain_ = 0;
	int shed_ = 0;
	int heat_ = 0;              // Damage banked towards the next shed row.
	int spare_ = 0;             // Damage past the kill, for Overkill.
	int damage_ = 0;
	int best_hit_ = 0;
	int breaks_ = 0;
	std::vector<Happening> happenings_;
};

// The foe table (foes.cpp): who stands in a stage's room, and how long the
// second star gives you. Empty for a room that is dug or outlasted.
struct Room {
	std::vector<FoeSpec> foes;
	int par = 0;
};
const Room& room_of (const std::string& stage);

} // namespace bridge
} // namespace forcetris

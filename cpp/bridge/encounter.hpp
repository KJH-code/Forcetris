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

// What kind of door it was, in the order the page's NodeKind lists them.
enum class RoomKind : int {
	Battle, Boss, Forge, Event, Miniboss, Elite, Rush, Bomb, Vault,
};
constexpr int kRoomKinds = 9;
const char* kind_id (RoomKind kind);

// What the room does to the whole fight. RENEWAL.md 2.14 has the numbers;
// the ones that are about damage are played here, and the ones that are
// about the board - the hold, the light, the weight, the gauge - by whoever
// holds the board.
enum class Rule : int {
	None, Spin, Quad, Combo, Tide, Glass, Brittle, Bellows, NoHold, Dark,
	Heavy,
};
constexpr int kRules = 11;
const char* rule_id (Rule rule);    // "" for none.

// What the climb is fought with. RENEWAL.md 2.16 has the numbers. None is a
// room with nobody in it to hit.
enum class Weapon : int { None, Hammer, Awl, Chain, Torch };
constexpr int kWeapons = 5;
const char* weapon_id (Weapon weapon);  // "" for none.
Weapon weapon_of (const std::string& id);   // None for one nobody knows.

constexpr int kDeviceFrames = 1250; // Between two strikes of the place.
constexpr int kNextFrames = 45;     // Between one of a rush and the next.
constexpr int kVaultFrames = 1500;

// The room a fight is in, as against who is in it.
struct Terms {
	RoomKind kind = RoomKind::Battle;
	Rule rule = Rule::None;
	int place = 0;      // 1..3: whose device goes off. 0 for none.
	int timer = 0;      // Frames on a bomb or a vault; 0 for neither.
	int boom = 0;       // Rows a bomb is worth.
	Weapon weapon = Weapon::None;
};

// One turn of a foe's round, as the table writes it at forged heat.
struct Act {
	Intent intent = Intent::Strike;
	int rest = 0;       // Frames of breath before the wind-up shows.
	int windup = 0;     // Frames of warning.
	// Rows for strike and smash, single rows for barrage, walls for seal
	// (1 or 2), percent of the gauge for steal, damage for guard, hit
	// points for mend. Zero for the rest, the stance and the rage among
	// them: those are all in how long they hold.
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
	bool crowned = false;   // An elite: written out in its numbers already.
	// The share of its life left as each round after the first begins. Empty
	// for rounds that are all as long as each other.
	std::vector<double> turns = {};

	// It has phases and nothing to do in any of them: a vault.
	bool harmless () const {
		for (const std::vector<Act>& round : phases) {
			if (!round.empty()) {
				return false;
			}
		}
		return true;
	}
	double turn (size_t round) const {
		return !turns.empty() ? turns[round]
			: 1. - (round + 1.) / static_cast<double>(phases.size());
	}
};

// What the blaze makes of the table. One number runs all of it: how hard
// the next room is, whoever is asking.
struct Dials {
	double hp = 1.;         // A room's foes...
	double boss_hp = 1.;    // ...and whoever has more than one phase.
	double tempo = 1.;      // Divides every rest and every wind-up.
	double power = 1.;
	double boss_power = 1.; // Gentler: a watch is long, so it is worn down.
	double breaks = 1.;     // On the damage that breaks a smash.

	double hp_of (const FoeSpec& foe) const {
		// A vault has layers, and is no longer a fight for it.
		return foe.phases.size() > 1 && !foe.harmless() ? boss_hp : hp;
	}
	double power_of (const FoeSpec& foe) const {
		return foe.phases.size() > 1 ? boss_power : power;
	}
};
constexpr int kBlazeTop = 12;   // The road's hottest; the climb goes past.
Dials dials_for (int blaze);
// Where a fire at the door lights the blaze.
int blaze_start (int difficulty);
// The endless climb's, which nothing the player does will move.
int blaze_of_ring (int ring, int depth);
// What a win took out of the player, in rows: the tallest the well stood,
// and four more for every par's worth of time. Little enough of it is room
// to spare; less again is a foe beaten hollow, and less than that is one
// that never got to play.
constexpr double kPaceRows = 4.;
constexpr double kSafeStrain = 12.;
constexpr double kEasyStrain = 9.;
constexpr double kIdleStrain = 6.;
// How far one room moves it. `tries` counts the losses in a row at this
// same door, this one included.
int blaze_after_fight (int blaze, bool won, double seconds, int par,
	int peak, int tries);
int blaze_after_watch (int blaze, bool won, int stars, int tries);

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
	int plonking = 0;
	int plain_edge = 0;
	int opener = 0;
	int hair_trigger = 0;
	int downstacker = 0;
	int white_heat = 0;
	int stride_span = 0;
	int open_flare = 0;
	int hard_quench = 0;
	int thick_wick = 0;
	int slow_burn = 0;
	int heavy_hand = 0;
	int loaded_dice = 0;
	int striding = 0;
	int deep_bank = 0;
	int dig_toll = 0;
};
Cards cards_of (const std::vector<std::string>& tempers);
// The build less the cards this side plays out itself: what a fight hands
// the sim. A room with no foe in it hands over the whole of it.
std::vector<std::string> board_cards (
	const std::vector<std::string>& tempers);

// One resolved clear.
struct Blow {
	int lines = 0;
	int attack = 0;
	int dug = 0;            // Rubble rows that went with it.
	int combo = 0;          // Links past the first, as the HUD counts.
	int b2b = 0;            // Quads and spins in a row, past the first.
	bool spin = false;
	int cancelled = 0;      // Incoming rows its attack ate.
	int stack = 0;          // How tall the well stood when it was struck.
	double overdrive = 1.;  // The multiplier burning, one outside it.
};

// The four weapons, all on a clear's own damage and nothing else's.
constexpr double kHammerGauge = 0.5;    // On top of what the breaker adds.
constexpr double kAwlSpin = 1.6;
constexpr double kAwlDull = 0.85;
constexpr int kChainLink = 12;
constexpr int kChainLinks = 10;         // The most it is paid for.
constexpr double kChainSlack = 0.8;
constexpr double kTorchHeat = 0.7;
constexpr int kTorchBurn = 1;           // Stacks a line.

constexpr int kStunFrames = 250;
constexpr int kLongStunFrames = 100;
constexpr int kStaggerFrames = 100;     // A boss between two tempers.
// What a smash costs when it lands and pays when it breaks, in percent of
// the Overdrive gauge.
constexpr int kSmashDrain = 50;
constexpr int kBreakGauge = 25;
// And the rows of rubble it takes out from under the stack.
constexpr int kBreakRubble = 4;
// A stance throws a row back for every so much swung at it.
constexpr int kCounterDamage = 60;
constexpr int kCounterRows = 4;
constexpr int kOverkillCap = 10;
constexpr int kCracks = 5;
constexpr int kBrittleCracks = 3;   // Under that rule...
constexpr int kBrittleStart = 2;    // ...and how many a foe walks in with.
constexpr int kBurnCap = 20;
constexpr int kBurnBeat = 50;       // Frames between two burn ticks.
constexpr int kBurnBite = 2;        // Damage a stack, a tick.
constexpr int kShatterBase = 80;
constexpr int kShatterBurn = 5;     // And this much more a burn stack.
constexpr int kFreezeFrames = 50;   // Frostbrand, a copy.
constexpr int kOpenerFrames = 1000;
constexpr int kFlareFrames = 500;
constexpr int kTideFrames = 400;    // Between two rows of the tide.
constexpr int kTideDug = 30;        // Damage a rubble row is worth in it.
constexpr int kBombLeast = 750;     // No bomb counts again from less.
// What the place does when it goes off: cracks, burn, percent of the gauge.
constexpr int kLightningCracks = 1;
constexpr int kCrucibleBurn = 3;
constexpr int kHeartStoke = 10;

struct Happening {
	enum class Kind {
		Damage, Windup, Act, Broken, Phase, Down, Effect,
		Proc,           // A card did something: `card`, `what`, `amount`.
		Shatter,        // The cracks went off, for `amount`.
		Countered,      // A stance threw `amount` rows back.
		Next,           // The rush's `amount`th steps into `foe`'s place.
		Boom,           // The bomb went off, for `amount` rows.
		Device,         // The place struck `foe`.
	};
	// Carry: what was left over from the one before, in a rush.
	enum class From { Clear, Riposte, Opening, Burn, Shatter, Card, Carry };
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
		const Cards& cards, unsigned seed, const Terms& terms = {},
		std::vector<FoeSpec> queue = {});

	void strike (const Blow& blow);
	// Rows that came up through the floor: Hard Quench answers them.
	void scorch (int rows);
	// Overdrive has just lit: The Deep Bank goes off.
	void ignite ();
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
		// Reeling between two phases. Not the stun: nothing hits harder
		// for it, and the two run down side by side.
		int stagger = 0;
		int gait = 0;           // Fifths of a step owed, under a rage.
		int guard = 0;
		int burn = 0;           // Stacks, one damage tick a second.
		int crack = 0;          // Shatters at crack_at().
		int beat = 0;           // Frames to the next burn tick...
		int beats = 0;          // ...and how many since it caught.
		int frozen = 0;         // Frames its clock stands still.
		int counter = 0;        // Frames of the stance left.
		int rage = 0;           // Frames of rage left.
		bool down = false;
	};
	const std::vector<Foe>& foes () const { return foes_; }
	// Frames until the next blow lands: breath, stagger, stance and
	// wind-up, at the pace a rage will run them.
	int left (size_t foe) const;
	// Frames the whole wind-up takes at that pace.
	int span (size_t foe) const;
	// The break gauge in permille, -1 when there is nothing to break.
	int gauge (size_t foe) const;
	// What it is about to do, as an index into Intent: -1 for one that is
	// down, and for one that never does anything.
	int intent (size_t foe) const;

	// How many cracks set one off.
	int crack_at () const {
		const int off = cards_.hair_trigger > 1 ? 2 : cards_.hair_trigger;
		return terms_.rule != Rule::Brittle ? kCracks - off
			: off > 0 ? kBrittleCracks - 1 : kBrittleCracks;
	}

	// The room's own clock: a bomb's, or how long a vault stays. -1 without.
	int timer () const { return terms_.timer > 0 ? timer_ : -1; }
	int timer_total () const { return terms_.timer > 0 ? timer_full_ : 0; }
	// How many of a rush have stepped in after the first.
	int wave () const { return wave_; }
	// Frames until the place does its thing, -1 where it never will.
	int device () const { return terms_.place > 0 ? device_ : -1; }
	// A vault that has stood its time: nobody won, and nobody lost.
	bool spent () const { return spent_; }
	// How many layers of a vault are off, 0..3. Nought for anything else.
	int layers () const;
	const Terms& terms () const { return terms_; }
	const std::vector<FoeSpec>& queue () const { return queue_; }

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
	// Breaks since the last look. Each empties the queue and feeds the
	// gauge.
	int take_breaks ();
	int take_toll ();       // Rows The Toll takes off it.
	int take_stoke ();      // Percent the place puts into the gauge.
	std::vector<Happening> take_happenings ();

	// The room's tally.
	int damage () const { return damage_; }
	int best_hit () const { return best_hit_; }
	int breaks () const { return breaks_; }
	// The blows that can be broken and were not.
	int smashed () const { return smashed_; }
	int embers () const;    // What Overkill paid.

private:
	Foe stand (FoeSpec spec);
	void stud (size_t at);
	// Nobody is standing, and somebody is still to come.
	bool coming () const;
	void step_in ();
	void go_off ();
	void run_down ();
	double ruled (const Blow& blow) const;
	double wielded (const Blow& blow) const;
	int sent (int rows) const;
	// `pierce`: no shield so much as slows it.
	void hit (size_t at, double amount, Happening::From from,
		bool pierce = false);
	void fell (size_t at, int over);
	void proc (const char* card, size_t at, Happening::What what,
		int amount);
	void brand (size_t at, const Blow& blow, int times);
	void sear (size_t at, int stacks, const char* card);
	void crack (size_t at, int cracks);
	void shatter (size_t at);
	void smoulder ();
	void ring (size_t at);
	void line_up (Foe& foe);
	void land (size_t at);
	void advance (size_t at);
	void lift ();
	bool board_taken () const;

	std::vector<Foe> foes_;
	Dials dials_;
	Cards cards_;
	Terms terms_;
	std::vector<FoeSpec> queue_;
	int timer_ = 0;
	int timer_full_ = 0;
	int wave_ = 0;
	int next_ = 0;              // Frames until the next of a rush...
	int carry_ = 0;             // ...and the damage waiting for it.
	int device_ = kDeviceFrames;
	bool spent_ = false;
	int stoke_ = 0;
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
	int broke_ = 0;
	int toll_ = 0;
	int clock_ = 0;             // Frames fought.
	int clears_ = 0;            // For the cards that count them.
	int heat_ = 0;              // Damage banked towards the next shed row.
	int spare_ = 0;             // Damage past the kill, for Overkill.
	int damage_ = 0;
	int best_hit_ = 0;
	int breaks_ = 0;
	int smashed_ = 0;
	std::vector<Happening> happenings_;
};

// The foe table (foes.cpp): who stands in a stage's room, and how long the
// second star gives you. Empty for a room that is dug or outlasted.
struct Room {
	std::vector<FoeSpec> foes;
	int par = 0;
};
const Room& room_of (const std::string& stage);

// Who stands behind a door on the road, of whatever kind: the stage's own
// foes with a crown on, five weak ones from its chapter, a vault. `par` is
// the table's, before the blaze stretches it.
struct Cast {
	std::vector<FoeSpec> foes;
	std::vector<FoeSpec> queue;
	int par = 0;
};
// Whether a rule says something these foes do not already do or ask for.
bool news_to (const std::vector<FoeSpec>& foes, Rule rule);
// A rush is dealt round its rule: nobody in it makes nothing of it.
Cast cast_for (RoomKind kind, const std::string& stage, int chapter,
	unsigned seed, Rule rule = Rule::None);

} // namespace bridge
} // namespace forcetris

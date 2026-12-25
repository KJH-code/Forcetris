// The game loop: gravity, auto-shift, hold, the forced drop timer, locking and
// line clears, stepped one frame at a time.
//
// A port of Core.run and the methods under it, for the game's free mode with
// naive clearing - which is the trainer's default and the mode the eventual
// C++ game will run. It is graded against the Python engine by tools/
// dump_trace.py: the same scripted inputs are fed to both, and every frame the
// piece stands somewhere different is compared.
//
// Faithfulness beats taste everywhere the two disagree. The 30-frame lock
// grace that does not reset on movement, the DAS counter that keeps charging
// through a line clear, the +1 on the shift counter, the half-to-even rounding
// Python applies to the handling numbers - all ported as they are, because the
// point is that a replay or a trace means the same thing on both engines.
#pragma once

#include <algorithm>
#include <array>
#include <deque>
#include <optional>
#include <string>
#include <vector>

#include "forcetris/board.hpp"
#include "forcetris/kicks.hpp"

namespace forcetris {

// The quickest a rise_period may ever get: two seconds. Under that the rows
// come faster than anyone digs, and the ending is the clock's, not theirs.
constexpr int kRiseFloor = 100;
// And a cheese_period with some haste in it: no hands dig three rows a second.
constexpr int kCheeseFloor = 16;

struct SimConfig {
	// TETR.IO handling, in the units the settings menu shows.
	int das_ms = 140;
	int arr_ms = 40;
	int dcd_ms = 0;
	int sdf = 6;
	int are_ms = 0;
	// An ARR that rounds to no frames at all leaves the shift counter at
	// zero, and the Python game reads that zero at every lock as a charge to
	// be paid again. On, a charge that is full stays full, the way every
	// other ARR already has it. Off is the graded behaviour.
	bool keep_charge = false;
	// The graded game has no piece for a frame after every lock, and a turn
	// or a step pressed in it is gone. On, turns, steps and holds pressed with
	// no piece in play wait for the next one, a drop only if it is right there;
	// and with no ARE the next one is there on the frame the last one locked.
	// Off is the graded behaviour.
	bool keep_keys = false;
	// The graded game hears a key when its next frame comes round, and moves a
	// held direction by whole frames. On, a key is heard between two frames,
	// the moment it is there (touch), and what is held down goes by the
	// millisecond (glide): the hands have a clock of their own, and pressing
	// something never pushes the room's. Whoever turns it on has to call
	// glide. A piece can also be held for another of its own shape, which is a
	// fresh one from the top. Only with keep_keys, and no clear delay. Off is
	// the graded behaviour.
	bool live_keys = false;
	// How many times a piece at rest gets its whole grace back for being moved
	// or turned; one that falls lower than it has been starts counting anew.
	// The graded game gives none.
	int lock_resets = 0;
	// Seconds a piece may stay in play. 0 turns the timer off.
	double forced_delay = 1.0;
	bool kicks = true;
	// 0 off, 1 count, 2 retry - only retry changes what the pieces do.
	int finesse_rule = 1;
	// Free mode's gravity: frames between one row and the next. Timed and
	// arcade bring their own pace and ignore this.
	int fall_delay = 30;
	// Which rotations count as spins - spins::Rule, defaulting as the game does.
	// Scoring only: no placement moves differently for it.
	int spin_rule = 2;
	// The clear style: 0 naive, 1 sticky cascade, 2 linked cascade. Naive is
	// the guideline's and the trainer's default; the cascade styles let what
	// was left hanging fall, one row per frame, and clear again.
	int cleartype = 0;
	// Whether a clear animates (seven frames a row, the reference timing the
	// traces grade) or resolves on the lock frame like TETR.IO's zero clear
	// delay. This side's own knob, like the cheese ones: the default stays
	// the graded behaviour, and no trace ever sets it.
	bool clear_delay = true;
	// The mode: 0 free, 1 timed, 2 arcade, 3 cheese race, 4 cheese survival,
	// 5 versus - two sims exchanging attack, the GUI ferrying it between
	// them. Versus is this side's own, like the cheese modes.
	// Timed runs its clock down and ends the game at zero; arcade ramps
	// gravity with the level and pushes garbage rows up from the floor. The
	// cheese modes are this side's own (the Python game has no counterpart):
	// the race deals a quota of holey garbage to dig through as fast as
	// possible and ends won when the last of it is gone; survival pushes a
	// row up on a fixed clock until the stack wins.
	int gametype = 0;
	// Timed mode's clock, in milliseconds. The game's own five minutes by
	// default; a trace shortens it to something a trace can outlive.
	int timer_ms = 5 * 60 * 1000;
	// Lines already on the counter when the game starts: zero in play, set by
	// a trace that needs arcade's high levels within a trace's reach.
	int start_lines = 0;
	// A finish line, in cleared lines: the game is won when the counter
	// reaches it. Zero for the modes that simply go until they are lost.
	// Tempering's run is twelve heats of ten lines and ends when they are
	// forged; nothing else sets this.
	int line_quota = 0;
	// A finish line in points instead: a stage won by score, where spins,
	// quads and back-to-backs are the fast way through rather than a
	// flourish. Zero off; this side's own, no trace sets it.
	long long score_quota = 0;
	// A finish line on the clock: survive this many milliseconds and the
	// stage is won - the rising floor is the enemy and outlasting it is
	// the job. Zero off; this side's own, no trace sets it.
	int survive_ms = 0;
	// The cheese race's quota of garbage rows, and survival's frames between
	// one row rising and the next.
	int cheese_total = 18;
	int cheese_period = 250;
	// The share of that wait each row leaves the next one, down to
	// kCheeseFloor. At one the floor keeps the same time for ever, and
	// whoever can hold it for a minute can hold it for a day.
	double cheese_haste = 1.;
	// How the cheese is cut: holes per row, and the percent chance a new row
	// re-rolls its holes instead of copying the row below's. Full messiness
	// is classic cheese; zero is a clean well. The knobs live here so the
	// dealer and the sim agree on them, but the dealing itself stays outside
	// the sim: for the cheese modes each dealt value is a hole *mask*, bit x
	// emptying column x, built by the session from these settings.
	int cheese_holes = 1;
	int cheese_messiness = 100;
	// Arcade's rising floor. The graded game holds it back until level 64,
	// 640 lines in, which nobody new will ever see; these bring it forward.
	// This side's own, like the cheese knobs: no trace sets any of them, and
	// at the defaults the floor is the graded one frame for frame.
	int rise_from = 64;     // The level the floor starts rising at.
	int rise_first = 0;     // Frames before the first row; 0 the old wait.
	// Frames between rows at that level, and what every level after shaves
	// off, never past kRiseFloor. A period of 0 keeps the tier table.
	int rise_period = 0;
	int rise_step = 0;
	// The V2.1 stage gimmicks, this side's own like the cheese knobs: no
	// trace ever sets either, and at their defaults the sim is the graded
	// engine unchanged.
	// Sealed Columns: bit x walls column x off for the whole game - the
	// forge narrows. Pieces cannot enter a sealed column, the spin rules
	// read it as wall, and a row completes without it.
	int sealed = 0;
	// Cold Iron: a completed row does not clear - it freezes solid where it
	// stands, and the first clearing pass of a later lock shatters it, with
	// the line credit paid then. Every clear takes one extra beat.
	bool cold_iron = false;
	// The card effects, this side's own like the gimmicks above: no trace
	// sets any of them, and at the defaults nothing changes.
	// A heavy hand: outgoing attack scaled after Overdrive's boost.
	double attack_scale = 1.0;
	// Loaded dice: every Nth attacking clear lands double. Deterministic -
	// the sim rolls no dice of its own - and zero is off.
	int crit_every = 0;
	// The cold shoulder: incoming attack is scaled before it queues. A
	// smaller queue also cancels less of what you send, so the card
	// defends twice. One at the default, and a landed blow never weighs
	// nothing - the scaling has a floor of one row.
	double garbage_scale = 1.0;
	// The floor sweep: every Nth clear made with rubble still on the board
	// takes the bottom garbage row with it. Deterministic like the dice,
	// and zero is off. Only clears that had rubble to sweep count, so the
	// card face is literally what happens.
	int sweep_every = 0;
	// The free hand: the hold box never locks. It cannot stall the fuse -
	// a swap keeps the piece's elapsed clock either way - so what it buys
	// is planning room, not time.
	bool free_hold = false;
	// The turning rack: every clear stirs the hold, swapping the held
	// piece with the queue's front. Chaos, priced as a rule card.
	bool hold_churn = false;
	// The crooked judge: the corner rule is thrown out and a lock is a full
	// spin whenever the piece cannot move - any piece, the O included, and
	// whether or not it was ever turned. An honest T-spin with room to
	// slide stops counting, which is the price.
	bool wild_spins = false;
	// Ring walls: the well's two edges open onto each other. A sideways
	// move that only the wall refused lands the piece against the far wall
	// instead - so a held direction crosses and keeps going.
	bool wrap_walls = false;

	// The fuse ruleset - the variant's own core, this side only. With `fuse`
	// false the sim is the graded engine unchanged, and no trace ever sets
	// it. Every piece burns a fuse and is slammed down when it runs out;
	// clears bank refuel for the pieces to come, quick locks charge the Flow
	// gauge, and a full gauge ignites Overdrive - the fuse frozen, score and
	// attack multiplied. Every number is a field so a balance pass changes
	// defaults, never test pins.
	bool fuse = false;
	// The reward half of that ruleset, on its own switch: the Flow gauge
	// charges and Overdrive ignites with no fuse anywhere. The fuse is the
	// punishment (a piece slammed down when its clock runs out); Flow is
	// the reward, and a game can want one without the other - every room
	// off the Forge Road does. What still needs a clock stays behind
	// `fuse`: the Flash bonus, the burn loss, heat pressure.
	bool flow_rail = false;
	// The wick, set for someone who has not played this before.
	//
	// Three seconds at level zero, shrinking a sixth of a second every ten
	// lines to a floor of eight tenths, is a schedule for a player who
	// already places a piece without thinking about it. Anyone else meets
	// the slam before they have learned what the board wants, and a room
	// that ends because the clock ran out teaches nothing except that
	// there was a clock. A run's own difficulty (the fire at the door) and
	// each burn room's fuse_scale still tighten it from here - the base is
	// the gentlest the game ever is, and it should be gentle.
	double fuse_base = 5.0;       // Seconds a piece burns at level zero.
	double fuse_min = 1.2;        // The schedule never shrinks below this.
	double fuse_decay = 0.10;     // Seconds shaved off per level.
	double fuse_bank_cap = 6.0;   // The refuel reservoir's ceiling.
	double fuse_draw_cap = 1.0;   // Most a spawn may draw from the bank.
	double fuse_refuel_line = 0.4;   // Seconds banked per cleared line...
	double fuse_refuel_attack = 0.5; // ...and per point of attack it sent.
	double flash_frac = 0.30;     // The Flash window, as a share of the fuse...
	double flash_floor = 0.25;    // ...but never thinner than this.
	// Flow charges on quality, not haste: cleared lines and the attack they
	// carried - spins, quads, back-to-backs, combos and perfect clears all
	// speak through the attack number - with only the small Flash bonus
	// left for pure speed. Retired: flow_lock_gain once paid for unspent
	// fuse alone, which made raw pace the whole game; it stays a field for
	// compatibility, dead at zero.
	double flow_gain_line = 2.;   // Flow per cleared line.
	double flow_gain_attack = 4.; // Flow per point of (unboosted) attack.
	double flow_lock_gain = 0.;   // Retired; kept so old tunings still parse.
	double flow_flash_gain = 4.;  // Flow for a lock inside the Flash window.
	double flow_burn_loss = 18.;  // Flow lost when the fuse forces the drop.
	double overdrive_secs = 8.;   // How long Overdrive freezes the fuse.
	double overdrive_mult = 1.5;  // Score and attack multiplier inside it.
	// The gauge level Overdrive fires at. The gauge still caps at 100 and
	// still empties when Overdrive guts out, so a lower bar buys an
	// earlier light, never a permanent one.
	double flow_ignite = 100.;
	// Heat pressure: while the OTHER board's Overdrive burns, this board
	// pays for it - the wick burns this much faster where there is one,
	// and the gauge fills this much slower everywhere. Igniting is an
	// attack, not a private buff, and it stayed one when the duels put
	// their clocks away.
	double fuse_pressure = 1.45;

	// --- The four playstyles. ------------------------------------------
	//
	// Every card until now made a blow bigger no matter how it was struck,
	// so every build wanted the same thing and a run was a pile rather
	// than a plan. These four pay for a WAY of playing, and every one of
	// them is a trade: what the style is worth goes up, and what it is not
	// goes down. Taking two that disagree is allowed and is meant to be a
	// worse hand than committing to one.
	//
	// All nine are inert as they stand - the adds at zero, the prices at
	// one - so nothing that does not draft them ever notices.
	int plonk_dig = 0;        // Attack per rubble row this clear ate...
	double plonk_clean = 1.;  // ...and what a clear over bare floor keeps.
	int stride_chain = 0;     // Attack per back-to-back past the first...
	double stride_cold = 1.;  // ...and what the blow that breaks it keeps.
	int opener_rows = 0;      // Attack while the opening is still open...
	int opener_ms = 0;        // ...how long that is, in milliseconds...
	double opener_late = 1.;  // ...and what every blow after it keeps.
	int plain_rows = 0;       // Attack on a clear with no spin and no quad...
	double plain_heavy = 1.;  // ...and what the quads and spins keep.
	// --- The gauge's supply. -------------------------------------------
	// Extra faucets nobody else opens, a bigger tank, a tank that does not
	// drain, and a fire that can be topped up while it burns. Every one is
	// inert at its default, and no trace sets any of them.
	double flow_gain_dig = 0.;     // Flow per garbage row dug out.
	double flow_gain_taken = 0.;   // Flow per row of garbage that lands.
	double flow_cap = 100.;        // The gauge's ceiling.
	double flow_keep = 0.;         // Share kept when Overdrive guts out.
	double overdrive_refill = 0.;  // Seconds a clear adds to a live burn.
	// The clean flash: with no clock to be fast against, the bonus goes to
	// the placement that wasted the fewest presses. Zero is off; N pays a
	// lock made within N-1 presses of the finesse ideal.
	int flash_finesse = 0;
	// Flow spilled when garbage rises on this board - the flood's own
	// price, and the one a duel can charge without a clock.
	double flow_flood_loss = 0.;
};

enum class Key : int { Left, Right, Soft, Hard, Hold, Ccw, Cw, Flip };

struct Event {
	Key key;
	bool down = true;
	// A direction that was down all along, taking over from the other one as
	// that is let go: it charges anew, but it is not a press, so it moves
	// nothing by itself and finesse does not count it.
	bool carried = false;
};

// One piece locking, which is the unit a trace is compared in. The score half
// is settled a few frames after the geometry half: the chain counters are only
// final once the line clearer has finished, so until `scored` goes up the
// fields after it still hold their defaults.
struct Locked {
	long frame = 0;
	int form = 0;
	int state = 0;
	int x = 0;
	int y = 0;
	int lines = 0;
	bool forced = false;
	// The two flags the spin verdict read, as they stood at the lock. Written
	// down so a trace can grade the flag bookkeeping at every lock rather than
	// only where a spin happened to land.
	bool rotated = false;
	bool twist = false;
	// The presses finesse counted on the piece, against the fewest that could
	// have made the placement. `best` is -1 when the placement is not judgeable.
	int inputs = 0;
	int best = -1;
	// What the recorder writes down about the journey: the presses by name,
	// where the piece stood after each of them, whether it came out of the
	// hold box, what the box held, and the previews the player could see.
	std::vector<std::string> presses;
	std::vector<std::array<int, 3>> trail;   // state, x, y after each press.
	bool held = false;
	int stored = -1;
	std::array<int, 3> queue3{-1, -1, -1};
	// Filled when the clear resolves.
	bool scored = false;
	int spin = 0;        // attack::SpinKind: 0 none, 1 mini, 2 full.
	int b2b = 0;         // The counters as eval_clear_score left them.
	int combo = 0;
	bool perfect = false;
	int attack = 0;
	// The game score once this placement had settled. 64-bit because Python's
	// is unbounded: a marathon past two billion points must diverge nowhere.
	long long score = 0;
	int downstack = 0;   // Garbage rows dug out so far, this clear included.
	// The final chain link of the clear - what announce_clear names. Equal to
	// `lines` under naive clearing; a cascade's total spreads over its links.
	int last_link = 0;
};

// Python's round(): half rounds to the even neighbour, which is not what
// std::round does, and the handling maths goes through it.
int py_round (double value);

class Sim {
public:
	// `pieces` is the queue in the order the bag would have dealt it. The sim
	// never generates pieces itself, so the trace controls the game completely.
	Sim (const SimConfig& config, std::vector<int> pieces);

	// Start from a board other than an empty one. Only sensible before the
	// first step, which is when a seeded trace or a practice setup wants it.
	// The sealed mask is the config's, not the seed's: a preset board built
	// by from_rows knows nothing about the stage's walls.
	void seed (const Board& board) {
		board_ = board;
		board_.set_sealed(config_.sealed);
	}

	// The fuse, Flow and clearing rules replaced mid-run, which is what a
	// Tempering draft does to a game already in progress. Only those fields
	// are taken: handling, the gametype and the mode dials are deliberately
	// left alone, because a draft must never change how the pad feels or
	// which game is being played - and the handling frame counts are derived
	// once in the constructor, so re-deriving them here would be the bug.
	void retune (const SimConfig& rules);

	// Append to the piece queue. The game proper feeds its bag through this as
	// the queue runs down; a trace deals everything up front instead.
	void feed (int form) { queue_.push_back(form); }

	// Where arcade's next garbage rows leave their hole. The sim never rolls
	// its own dice, for pieces or for holes: the game feeds its RNG through
	// here, a trace feeds the recorded sequence.
	void feed_garbage (int hole) { holes_.push_back(hole); }

	// One frame, with at most one input event - the timing the Python engine
	// polls at, and the shape every graded trace feeds. Returns false once
	// the game has been lost.
	bool step (const std::optional<Event>& event);

	// One frame that applies a whole burst of events in order, each move
	// committed before the next event reads the piece - so a run of presses
	// lands the frame it arrived instead of queueing one per frame. With one
	// event or none this is exactly the step above.
	bool step (const std::vector<Event>& events);

	// Only with live_keys. One key between two frames, and everything that
	// follows from it at once: the lock, what clears, the next piece coming
	// in. No clock moves. Returns false once the game has been lost.
	bool touch (const Event& event);
	// And the time in between: a held direction and a held soft drop go on by
	// so many milliseconds. Nothing ever locks in it.
	void glide (int ms);

	long frame () const { return frame_; }
	bool entry () const { return entry_; }
	// Goes up with every piece that comes into play, off the queue or out of
	// the hold, so that two of one shape can be told apart.
	long arrivals () const { return arrivals_; }
	bool soft () const { return soft_; }
	// Lost to a piece with no room to come in, in the frame of a lock that was
	// itself good and is already paid for. Only with keep_keys.
	bool shut_out () const { return shut_out_; }
	bool clearing () const { return clearing_; }
	// Whether the hold box has already been used for this piece - the
	// screen dims the box when it has. Read-only; nothing else sees it.
	// A free hand never locks, so the box never dims: the accessor tells
	// the truth and the screen needs to know nothing about the card.
	bool hold_locked () const { return hold_lock_ && !config_.free_hold; }
	const SimConfig& config () const { return config_; }
	const Piece& piece () const { return piece_; }
	const Board& board () const { return board_; }
	const std::vector<Locked>& locked () const { return locked_; }
	long loss_frame () const { return loss_frame_; }
	int stored () const { return stored_; }
	const std::deque<int>& queue () const { return queue_; }
	// The floor kick allowance as it stands, for a planner that must model
	// rotations exactly as the sim will perform them.
	bool floor_kick () const { return floor_kick_; }

	// The chain counters and totals, as the analysis screen reads them. The
	// counters show one behind their HUD figures: the HUD prints b2b - 1.
	int b2b () const { return b2b_; }
	int combo () const { return combo_; }
	int attack_sent () const { return attack_sent_; }
	int lines_cleared () const { return lines_cleared_; }
	long long score () const { return score_; }
	int downstack () const { return downstack_; }
	int level () const { return level_; }
	// The race's undealt quota; the rows still standing are on the board.
	int cheese_left () const { return cheese_left_; }
	// Rows survival has sent up so far.
	int cheese_risen () const { return cheese_risen_; }
	bool won () const { return won_; }

	// Versus: attack arriving from the other board queues here and rises as
	// garbage on the next lock that clears nothing, eight rows at a time.
	// Scaled by the cold shoulder on the way in, if the build carries one.
	void receive_attack (int rows);
	// Attack going the other way, after cancellation ate what it ate. The
	// ferry drains this every frame.
	int take_outgoing () {
		const int out = outgoing_;
		outgoing_ = 0;
		return out;
	}
	int pending_garbage () const { return pending_garbage_; }
	// The surge charge: a back-to-back chain four deep starts banking a row
	// per link, and the clear that breaks the chain fires the bank at once.
	int surge_charge () const { return surge_charge_; }
	// The counters as they stood at the loss, which is what the loss screens
	// read: a timed game can die with a clear still resolving, and Python's
	// eval_loss takes its high score entry and replay before that clear
	// resolves. Fall back to the live figures while the game is still on.
	long long final_score () const { return lost_ ? final_score_ : score_; }
	int final_lines () const { return lost_ ? final_lines_ : lines_cleared_; }
	int final_attack () const { return lost_ ? final_attack_ : attack_sent_; }
	int final_downstack () const {
		return lost_ ? final_downstack_ : downstack_;
	}
	// Timed mode's remaining milliseconds; the elapsed count elsewhere.
	long timer_ms () const { return timer_ms_; }
	// How many holes the queue still holds, so the game knows when to roll.
	size_t garbage_queued () const { return holes_.size(); }
	// The dealt-but-unrisen hole masks, in the order they will rise. The
	// sim never chose them - the Session's dice did - so this is how a
	// test grades the dealer without owning its randomness.
	const std::deque<int>& garbage_holes () const { return holes_; }

	// The sound cues the last step fired, in the order Core would have fired
	// them, by the names the files in sound/ carry.
	const std::vector<std::string>& cues () const { return cues_; }

	// Seconds the piece in play has been in play, for the forced drop meter.
	// Empty between pieces or when the game is over.
	std::optional<double> piece_elapsed () const { return piece_elapsed_; }

	// The fuse ruleset's live state, for the HUD: the active piece's whole
	// fuse (what is left is that minus piece_elapsed), the refuel bank, the
	// Flow gauge (0 to 100), and whether Overdrive is burning.
	double fuse_total () const { return fuse_total_; }
	double fuse_bank () const { return fuse_bank_; }
	double flow () const { return flow_; }
	bool overdrive () const { return overdrive_frames_ > 0; }
	// Frames of Overdrive left, 0 outside it. Read-only, and read only by
	// the screen: the flames outside the well bank down as it runs out.
	long overdrive_left () const { return overdrive_frames_; }
	// The other board's Overdrive bearing down on this one: the versus
	// wiring flips it each frame, and the fuse burns faster while it is up.
	void set_pressure (bool on);
	bool pressured () const { return pressured_; }

	// A boss skill reaching in: the stage gimmicks imposed and lifted
	// mid-game. Sealed columns and cold iron are config the sim reads
	// live, so flipping them here takes effect on the next collision test
	// and the next clearing pass. GUI-side only - nothing graded calls
	// this - and the caller owns the safety of the moment (a column is
	// never sealed under a piece that stands in it).
	// Gravity imposed from outside, the way the gimmicks are: a boss skill
	// leaning on the well. Frames per row; anything under one is ignored.
	// GUI-only, like impose_gimmick - the graded engine never calls it.
	void impose_gravity (int frames);
	// The hand, changed with a piece still in the air: a player who opens
	// the settings mid-game is trying a feel on, and has to feel it. Only
	// the five handling fields are read, so nothing a card or a room wrote
	// into the rules is touched. GUI-only, like impose_gravity.
	void impose_handling (const SimConfig& rules);
	// The gauge, taken. A share of what is banked, drained on the spot -
	// what a heat wave does now that there is no clock to lean on.
	void drain_flow (double share);
	// --- The player's own three levers. -------------------------------
	//
	// A tool bought at the Anvil, spent once in a room. All three are
	// GUI-only in the same way impose_gravity and drain_flow are: nothing
	// graded calls them, so equivalence and trace never see them, and a
	// game that never buys one is bit-for-bit the game it was.
	//
	// The gauge, fed rather than taken - the other half of drain_flow.
	// Ignition is left to the ordinary path, so a stoke that falls short
	// of the bar lights nothing and the player has spent a tool on a
	// half-full fire, which is a decision they made.
	void stoke_flow (double gain);
	// Rows struck off the queue before they ever rise. Returns how many
	// were actually shed, because a tool that reports nothing cannot tell
	// the screen whether it did anything.
	int shed_garbage (int rows);
	// The floor sheared off: the bottom rows of your own well, gone, with
	// the stack settling onto the floor. Returns the rows taken.
	int shear_floor (int rows);
	// The bottom row of rubble burned out from under the stack, for a foe
	// that has been broken. False when there is none, or when the stack
	// cannot settle yet: mid-clear, or onto the piece in play.
	bool sweep_rubble ();
	// The fire itself, fed or eaten, where the gauge has nothing to say:
	// it is thrown away when Overdrive ends. A share of a whole burn in,
	// never past a full one; a share of what is left out, never the end.
	void feed_overdrive (double share);
	void douse_overdrive (double share);

	void impose_gimmick (int sealed, bool cold_iron) {
		config_.sealed = sealed;
		config_.cold_iron = cold_iron;
		board_.set_sealed(sealed);
	}

private:
	void eval_input (const std::optional<Event>& event);
	void eval_shift ();
	void commit_move ();
	bool step_frame (const Event* events, size_t count);
	void gravity ();
	bool hard_drop (bool forced);
	void lock (bool forced, int posdif);
	bool eval_finesse (bool forced);
	bool drop_reachable () const;
	void set_shape (int form);
	void next_shape ();
	bool hold_shape ();
	void spin_key (int turns, const char* pressed);
	void apply_handling ();
	void cut_das ();
	bool waits (const Event& event) const;
	void step_aside (Key key);
	void slide ();
	void sink ();
	void linger ();
	void type_out (bool fresh);
	void enter_next ();
	bool crossed () const;
	void close_books ();
	void eval_block ();
	void clearing_step ();
	void resolve_score ();
	void note_input (const char* name);
	void settle_move ();
	void ramp_arcade ();
	void eval_cheese ();
	void apply_pending_garbage ();
	void eval_timer ();
	int fuse_level () const;
	void fuse_prime ();
	void fuse_lock (bool forced);
	void fuse_charge (double gain);
	// Is the Flow gauge live? Either ruleset raises it - the fuse brings
	// the rail with it, and the rail can stand without the fuse.
	bool charging () const { return config_.fuse || config_.flow_rail; }
	void cue (std::string name) { cues_.push_back(std::move(name)); }

	SimConfig config_;
	// The handling, in frames.
	int shift_delay_ = 0;
	int shift_fdelay_ = 0;
	int dcd_frames_ = 0;
	int soft_delay_ = 1;
	bool soft_instant_ = false;
	int entry_delay_ = 0;

	Board board_;
	std::deque<int> queue_;
	Piece piece_{};
	int cand_x_ = kSpawnX;      // newshape's x: where the frame's presses want the piece.
	int stored_ = -1;           // The held piece, or -1 for none.
	bool hold_lock_ = false;
	bool floor_kick_ = true;

	bool entry_ = false;
	int entry_frame_ = 0;
	bool clearing_ = false;
	int sprite_frames_ = 0;     // Frames the clear animation has left.
	// The line clearer, unrolled from its generator: which half of the loop
	// the next resume lands in, the lowest row the current pass cleared, and
	// the rows each chain link took - line_list, lifecycle and all.
	int clear_phase_ = 0;       // 0 the row scan, 1 the settle loop.
	int clear_base_ = 0;
	std::vector<int> line_list_;

	// The fuse ruleset's state, all dead weight while config_.fuse is off.
	double fuse_total_ = 0.;    // The active piece's whole fuse, seconds.
	double fuse_bank_ = 0.;     // Refuel banked for the pieces to come.
	double flow_ = 0.;          // The gauge, 0 to 100.
	long overdrive_frames_ = 0; // Frames of Overdrive left, 0 outside it.
	// Rubble rows this one lock dug out. downstack_ is the run's total and
	// cannot answer "did THIS clear eat rubble", which is the whole
	// question the plonk asks.
	int lock_dug_ = 0;
	bool fuse_warned_ = false;  // The warning cue fired for this piece.
	bool pressured_ = false;    // The other board's Overdrive is burning.

	int shift_dir_ = 0;         // -1 left, 1 right, 0 none.
	int shift_frame_ = 0;
	bool das_charged_ = false;
	// The hands' own clock, in milliseconds. Only with live_keys.
	int shift_ms_ = 0;          // To the held direction's next cell.
	int soft_ms_ = 0;           // To the soft drop's next row.
	int since_drop_ = 1000;     // Since a piece was last put down.
	int lock_used_ = 0;         // Times this piece's grace was given back...
	int lowest_ = 0;            // ...since it first stood this low.
	long arrivals_ = 0;
	bool shut_out_ = false;
	std::deque<Event> early_;   // Pressed with no piece to press it on.
	bool soft_ = false;
	int grav_frame_ = 0;
	int inputs_ = 0;            // Presses finesse counts on the piece in play.

	// The spin bookkeeping, tracked as Core tracks it: `rotated_last_` is true
	// while the last thing done to the piece was a rotation, `twist_flag_` while
	// the last rotation only fitted after a kick, and `tspin_flag_` from a spin
	// verdict at lock until the next spawn - the line clearer reads it frames
	// after the piece is gone.
	bool rotated_last_ = false;
	bool twist_flag_ = false;
	bool tspin_flag_ = false;
	int b2b_ = 0;
	int combo_ = 0;
	int attack_sent_ = 0;
	int lines_cleared_ = 0;
	int downstack_ = 0;

	// The mode's moving parts: gravity that arcade ramps, the level driving
	// it, the countdown to the next garbage row, the hole feed, and the clock
	// that timed mode runs down and the others run up.
	int fall_delay_ = 30;
	int level_ = 1;
	int line_frame_ = 300;
	std::deque<int> holes_;
	long timer_ms_ = 0;

	// The score, in the game's own arithmetic: a point or so per drop plus the
	// clear formula, with the combo multiplier trailing the counter by one
	// clear the way current_combo does. 64-bit: Python's integer is unbounded
	// and a long game must not wrap where the reference keeps counting.
	long long score_ = 0;
	// The loss snapshot the final_* accessors serve.
	long long final_score_ = 0;
	int final_lines_ = 0;
	int final_attack_ = 0;
	int final_downstack_ = 0;
	double current_combo_ = 1.0;
	bool hard_flag_ = false;
	int soft_pos_ = 21;          // Where the current soft drop was marked from.

	// The journey the recorder writes down, reset with the piece.
	std::vector<std::string> input_log_;
	std::vector<std::optional<std::array<int, 3>>> trail_;
	bool from_hold_ = false;
	// The finesse judgement of the placement being locked, stashed by
	// eval_finesse for the Locked entry the way last_judged/last_best are.
	std::optional<int> last_best_;
	bool last_judged_ = false;

	std::vector<std::string> cues_;
	bool gameover_cued_ = false;
	// The cheese modes' bookkeeping: the race's undealt rows, survival's
	// countdown to the next rise, and the finished-rather-than-lost state.
	int cheese_left_ = 0;
	int cheese_frame_ = 0;
	int cheese_risen_ = 0;
	double cheese_wait_ = 0.;
	bool won_ = false;
	// Versus bookkeeping: what has been sent at us and not yet risen, what
	// we have sent past cancellation, and the banked surge.
	int pending_garbage_ = 0;
	int outgoing_ = 0;
	int surge_charge_ = 0;
	// Loaded dice: attacking clears since the last doubled one.
	int crit_count_ = 0;
	// The floor sweep: clears made over rubble since the last sweep.
	int sweep_count_ = 0;

	// The forced drop clock, in the same arithmetic Python runs.
	double now_ = 0.;
	bool have_prev_ = false;
	double prev_ = 0.;
	std::optional<double> piece_elapsed_;

	long frame_ = 0;
	bool lost_ = false;
	long loss_frame_ = -1;
	std::vector<Locked> locked_;
};

} // namespace forcetris

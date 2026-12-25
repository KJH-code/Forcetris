// One game being played: the graded sim, a bag to feed it, and the running
// totals the stat panels read.
//
// The sim is the same code the trace harness grades against the Python
// engine, driven here by real keys instead of a script. Everything the GUI
// shows is derived from what the sim reports; nothing about the game is
// decided in this layer.
#pragma once

#include <deque>
#include <optional>
#include <random>
#include <string>
#include <vector>

#include "forcetris/replay.hpp"
#include "forcetris/sim.hpp"

namespace forcetris {
namespace gui {

// What the last resolved placement earned, for the banner over the board.
struct Banner {
	std::string text;
	long frame = -1;        // The sim frame it went up on.
};

// --- The chaos cards that curse the hands. --------------------------------
// Two of the Forge's chaos cards do not change a single rule of the game:
// they change what the player's own keys mean on the way in. That belongs
// here rather than in the sim - the graded engine must go on receiving
// honest keys, and a replay of a cursed run then re-enacts the piece's real
// journey - but it is still arithmetic, so it lives in a pair of pure
// functions the input tests can grade.

// Crossed Wires: left and right trade places, and so do the two rotations.
// The same function serves the press and the release, so a held key can
// never come back as a different one and stick.
Key crossed (Key key);

// The Loose Ratchet: every third turn goes one further. `turns` is the
// run's own counter, bumped here; true means the caller should send one
// extra tap of the same rotation before the real one.
bool overshoots (int& turns, Key key);

// Sticky Tongs: every fourth hold press sticks in the tongs and never
// reaches the board. `holds` is the run's own counter, bumped here; true
// means the caller should swallow the press. Only the press is ever
// swallowed - hold is edge-triggered in the sim, so a release with no
// press behind it does nothing, while a swallowed release would leave the
// screen and the sim disagreeing about a key that is still down.
bool sticks (int& holds, Key key);

class Session {
public:
	// `meta` is what the recorder writes down about the game being started:
	// the settings it is actually played under.
	Session (const SimConfig& config, unsigned seed, const replay::Meta& meta);

	// A key changing state, queued for the sim. Everything queued lands on
	// the very next frame, in order - a burst of presses is not spread out,
	// because a spread reads as input lag to the hand that made it.
	void key (Key key, bool down, bool carried = false);

	// One 20ms frame. Returns false once the game is over.
	bool step ();

	// Only under live_keys: a key heard now and not on the next frame, and
	// the milliseconds in which what is held down goes on.
	void touch (Key key, bool down, bool carried = false);
	void glide (int ms) { sim_.glide(ms); }

	// The sound cues fired since the last drain, in firing order.
	std::vector<std::string> take_cues ();

	// A temper the run just drafted: retunes the sim from the next piece on,
	// and writes the pick into the recording so the file says what the run
	// was actually played under.
	void draft (const SimConfig& rules, const std::string& id);

	// The finished recording, or nothing for a game too short to keep -
	// unless `keep_short` waives the gate, for a side embedded in another
	// file rather than saved as one.
	std::optional<replay::Replay> finish (bool keep_short = false);

	const Sim& sim () const { return sim_; }
	// The versus wiring flips per-frame state (heat pressure) on the sim.
	Sim& sim_mutable () { return sim_; }
	bool over () const { return over_; }

	// Versus: the wire in and out of this side's sim.
	void receive_attack (int rows) { sim_.receive_attack(rows); }
	int take_outgoing () { return sim_.take_outgoing(); }

	// The totals, kept per lock rather than recounted per frame.
	double seconds () const { return sim_.frame() * 0.02; }
	int pieces () const { return static_cast<int>(sim_.locked().size()); }
	int presses () const { return presses_; }
	int spins () const { return spins_; }
	int perfects () const { return perfects_; }
	int forced () const { return forced_; }
	int faults () const { return faults_; }
	int judged () const { return judged_; }
	int wasted () const { return wasted_; }
	int best_b2b () const { return best_b2b_; }
	int best_combo () const { return best_combo_; }

	const Banner& banner () const { return banner_; }

private:
	void refill ();
	void absorb ();

	Sim sim_;
	std::mt19937 rng_;
	std::deque<Event> pending_;
	bool over_ = false;
	std::vector<std::string> cue_box_;
	replay::Recorder recorder_;

	// The last cheese mask dealt, for the messiness roll to copy or avoid.
	int last_mask_ = 0;
	// How much of sim.locked() the totals have absorbed.
	size_t counted_ = 0;
	size_t scored_ = 0;
	int presses_ = 0;
	int spins_ = 0;
	int perfects_ = 0;
	int forced_ = 0;
	int faults_ = 0;
	int judged_ = 0;
	int wasted_ = 0;
	int best_b2b_ = 0;
	int best_combo_ = 0;
	Banner banner_;
};

} // namespace gui
} // namespace forcetris

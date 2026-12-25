// A challenge: one room and everything in it, small enough for a link.
//
// Whatever could make the same keys come out differently is in here - the
// seeds, the build, the metal bought between climbs - and whatever only
// moves what a room pays is not. Game builds its road rooms out of one of
// these whether or not anybody is being dared, so a thing left out of it is
// a thing no room can have.
//
// The code is written by strangers. read_dare takes nothing on trust: a
// value no room of ours could have had sinks the whole of it.
#pragma once

#include <optional>
#include <string>
#include <vector>

#include "encounter.hpp"

namespace forcetris {
namespace bridge {

// Goes up with any change to what a room does that dare_stamp cannot see.
constexpr int kDareVersion = 1;
constexpr size_t kDareLongest = 300;
// More than any build there is: every card as often as it may be held.
constexpr int kDareCards = 127;

struct Dare {
	std::string mode = "road";  // Or a quick mode that keeps a score.
	// The rest of the room, off the road all at their defaults.
	int stage = -1;             // Into campaign::stages().
	RoomKind kind = RoomKind::Battle;
	Rule rule = Rule::None;
	bool endless = false;
	int ring = 0;               // Of the endless climb.
	int blaze = 0;
	bool staged = false;        // The very first room, as it is laid out.
	unsigned pieces = 0;        // The bags and the garbage's holes...
	unsigned foes = 0;          // ...the foes' breath and their walls...
	unsigned draw = 0;          // ...and who is in a rush.
	Weapon weapon = Weapon::None;
	std::vector<std::string> tempers;
	std::string tool;
	int wick = 0;               // The anvil's metal, by level.
	int bank = 0;
	int bellows = 0;
	bool hot = false;
	bool frost = false;
	int place = 0;              // Of a vault, which has no stage to say.
	long long mark = 0;         // Frames on the road, points off it.

	bool road () const { return mode == "road"; }
	bool operator== (const Dare&) const = default;
};

// The chapter whose walls the room has, 1..3; 0 off the road.
int dare_place (const Dare& dare);
// What the room asks, in the page's own word.
const char* dare_goal (const Dare& dare);

// Whether there could have been such a room, and such a mark in it.
bool dare_stands (const Dare& dare);

// Whether a room opens out of it at all. More do than could be a challenge:
// a battle log is kept of vaults, and of rings no link goes to.
bool dare_builds (const Dare& dare);

// '' for one that does not stand, or will not fit in a link.
std::string write_dare (const Dare& dare);

enum class Reading { Good, Bad, Old };
Reading read_dare (const std::string& code, Dare& out);

// The tables a code counts into and the numbers it was played under, as one
// number. Any of them changed is an older version's code.
unsigned dare_stamp ();
// The check at the end of a code, over everything before it.
unsigned dare_check (const std::string& body);

} // namespace bridge
} // namespace forcetris

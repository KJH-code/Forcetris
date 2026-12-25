// The road the page climbs: ten rows with a watch half way up, and what
// kind of door stands on every one of them.
//
// campaign::build_map is six rows and frozen - the older GUI climbs it, and
// so does every save from before this file. This one is the page's alone,
// and is a pure function in the same way: a chapter, a seed, and whether
// anybody has ever got to the top. RENEWAL.md 2.12 has the table.
#pragma once

#include <vector>

#include "encounter.hpp"
#include "forcetris/campaign.hpp"

namespace forcetris {
namespace bridge {

constexpr int kRoadRows = 10;
constexpr int kWatchRow = 4;    // The minibosses, and no way round them.
constexpr int kRestRow = 5;     // Nobody to fight behind any of these.

struct Door {
	int depth = 0;
	int lane = 0;
	RoomKind kind = RoomKind::Battle;
	int stage = -1;             // Into campaign::stages(); -1 for a stop.
	Rule rule = Rule::None;
	std::vector<int> next;      // Doors in the row above.
};

// What a road room asks now that rooms have foes in them.
const char* goal_of (const campaign::Stage& stage);
// Whether one foe stands there to be crowned, or handed a bomb.
bool lone_fight (const campaign::Stage& stage);
// Whether a rule would be news in that room: not something the room does
// already, nor something whoever is in it is about to do.
bool rule_fits (Rule rule, RoomKind kind, const campaign::Stage& stage);

// `first` is a climb by somebody who has never beaten a boss: nothing with
// a rule or a crown on it below the first watch.
std::vector<Door> build_road (int chapter, unsigned seed, bool first);
// A ring of the endless climb: campaign's own map, with some of its fights
// turned into the newer rooms.
std::vector<Door> build_ring (int ring, unsigned seed);
// An older map as it always was.
std::vector<Door> doors_of (const std::vector<campaign::MapNode>& map);

} // namespace bridge
} // namespace forcetris

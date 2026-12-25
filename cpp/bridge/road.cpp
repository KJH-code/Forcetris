#include "road.hpp"

#include <algorithm>
#include <array>
#include <functional>
#include <string>

namespace forcetris {
namespace bridge {

namespace {

// The generator forgemap.cpp keeps to itself, here for the same reason: a
// save holds the seed and nothing else, so the sequence has to be ours.
struct Roll {
	unsigned state;
	Roll (unsigned seed, int stream)
		: state((seed ^ 0x51ed270bu) + 0x85ebca6bu
			* static_cast<unsigned>(stream + 1)) {
		if (state == 0) {
			state = 0x2545f491u;
		}
	}
	unsigned next () {
		state ^= state << 13;
		state ^= state >> 17;
		state ^= state << 5;
		return state;
	}
	int below (int count) {
		return static_cast<int>(next() % static_cast<unsigned>(count));
	}
	bool chance (int percent) { return below(100) < percent; }
	template <typename T>
	T take (std::vector<T>& from) {
		const auto at = from.begin() + below(static_cast<int>(from.size()));
		const T out = *at;
		from.erase(at);
		return out;
	}
};

using Doors = std::vector<Door>;

// How much of the road has a rule on it, in percent of the rooms that may.
constexpr int kLowRules = 45;
constexpr int kHighRules = 60;
// How often a half is given two specials rather than one. The pairs are the
// ones that seldom fit, so this is more than it comes to.
constexpr int kPairs = 70;
// Nothing takes anything like this many goes.
constexpr int kPlacings = 4000;

const campaign::Stage& stage_at (int index) {
	return campaign::stages()[static_cast<size_t>(index)];
}

bool special (RoomKind kind) {
	return kind == RoomKind::Rush || kind == RoomKind::Bomb
		|| kind == RoomKind::Vault;
}

// Whether somebody could climb from the bottom to the top through nothing
// but the doors `open` lets by.
bool climbs (const Doors& doors, const std::function<bool(int)>& open) {
	std::vector<bool> stood(doors.size(), false);
	const int top = doors.back().depth;
	for (size_t at = 0; at < doors.size(); ++at) {
		stood[at] = stood[at] || doors[at].depth == 0;
		if (!stood[at] || !open(static_cast<int>(at))) {
			continue;
		}
		if (doors[at].depth == top) {
			return true;
		}
		for (const int to : doors[at].next) {
			stood[static_cast<size_t>(to)] = true;
		}
	}
	return false;
}

// One way up goes round every one of the newer rooms.
bool plain_way (const Doors& doors) {
	return climbs(doors, [&doors] (int at) {
		const RoomKind kind = doors[static_cast<size_t>(at)].kind;
		return !special(kind) && kind != RoomKind::Elite;
	});
}

// And one takes a special room in every row that has one.
bool special_way (const Doors& doors) {
	std::array<bool, kRoadRows> has{};
	for (const Door& door : doors) {
		has[static_cast<size_t>(door.depth)]
			= has[static_cast<size_t>(door.depth)] || special(door.kind);
	}
	return climbs(doors, [&] (int at) {
		const Door& door = doors[static_cast<size_t>(at)];
		return special(door.kind) || !has[static_cast<size_t>(door.depth)];
	});
}

// Rows joined by proportional intervals, the way build_map joins them: they
// tile, so nothing is cut off, and they never cross.
void join (Doors& doors, const std::vector<int>& widths, Roll& roll) {
	int base = 0;
	for (size_t row = 0; row + 1 < widths.size(); ++row) {
		const int a = widths[row];
		const int b = widths[row + 1];
		for (int i = 0; i < a; ++i) {
			Door& door = doors[static_cast<size_t>(base + i)];
			for (int j = i * b / a; j <= ((i + 1) * b - 1) / a; ++j) {
				door.next.push_back(base + a + j);
			}
		}
		if (a == b && a > 1) {
			const int i = roll.below(a - 1);
			doors[static_cast<size_t>(base + i)].next.push_back(
				base + a + i + 1);
		}
		base += a;
	}
}

// Seats `kinds` among the fights of rows `from` to `to`: no two crowns in a
// row and no two specials, and a plain fight left beside either.
bool seat (Doors& doors, int from, int to,
		const std::vector<RoomKind>& kinds, Roll& roll) {
	std::vector<int> spare;
	for (size_t at = 0; at < doors.size(); ++at) {
		if (doors[at].depth >= from && doors[at].depth <= to
			&& doors[at].kind == RoomKind::Battle) {
			spare.push_back(static_cast<int>(at));
		}
	}
	for (const RoomKind kind : kinds) {
		if (spare.empty()) {
			return false;
		}
		doors[static_cast<size_t>(roll.take(spare))].kind = kind;
	}
	for (int row = from; row <= to; ++row) {
		int crowns = 0;
		int specials = 0;
		int fights = 0;
		for (const Door& door : doors) {
			if (door.depth == row) {
				crowns += door.kind == RoomKind::Elite ? 1 : 0;
				specials += special(door.kind) ? 1 : 0;
				fights += door.kind == RoomKind::Battle ? 1 : 0;
			}
		}
		if (crowns > 1 || specials > 1
			|| (crowns + specials > 0 && fights < 1)) {
			return false;
		}
	}
	return true;
}

// Who is behind a row's fights. The window slides up the chapter's table
// as campaign's does, and nobody stands in two rows running: a row that
// would be left with one face looks a little further up for another.
void people (Doors& doors, int row, const std::vector<int>& rooms,
		std::vector<int>& below, Roll& roll) {
	const int count = static_cast<int>(rooms.size());
	const int centre = row * (count - 1) / (kRoadRows - 2);
	std::vector<int> here;
	const auto choose = [&] (bool lone) {
		std::vector<int> found;
		const auto look = [&] (int lo, int hi, bool twice) {
			found.clear();
			for (int at = std::max(0, lo); at <= std::min(count - 1, hi);
					++at) {
				const int stage = rooms[static_cast<size_t>(at)];
				const auto among = [stage] (const std::vector<int>& list) {
					return std::find(list.begin(), list.end(), stage)
						!= list.end();
				};
				if (!among(below) && (twice || !among(here))
					&& (!lone || lone_fight(stage_at(stage)))) {
					found.push_back(stage);
				}
			}
			return static_cast<int>(found.size());
		};
		if (row == 0) {
			// The front doors stay the easy ones, met twice if need be.
			if (look(0, centre + 1, false) == 0) {
				look(0, centre + 1, true);
			}
			return roll.take(found);
		}
		for (int more = 1; more <= 3; ++more) {
			if (look(centre - 1, centre + more, false) >= 2) {
				return roll.take(found);
			}
		}
		// At the top there is nowhere further up to look, and most of what
		// there was may have been in the last row. The same face at two
		// doors comes before one from far down the table.
		for (int reach = 1; reach <= count
				&& look(centre - reach, centre + 3, reach > 3) == 0;
				++reach) {}
		return roll.take(found);
	};
	// The pickier rooms first, while there is somebody left to pick.
	for (const bool lone : {true, false}) {
		for (Door& door : doors) {
			if (door.depth != row || door.kind == RoomKind::Forge
				|| door.kind == RoomKind::Event
				|| door.kind == RoomKind::Vault
				|| (door.kind != RoomKind::Battle) != lone) {
				continue;
			}
			door.stage = choose(lone);
			here.push_back(door.stage);
		}
	}
	below = here;
}

// Rules, on whatever may carry one: always under a crown, and as often as
// asked anywhere else. Two doors side by side try not to say the same.
void lay_rules (Doors& doors, int from, int to, int percent, Roll& roll) {
	for (int row = from; row <= to; ++row) {
		std::vector<Rule> said;
		for (Door& door : doors) {
			const bool fight = door.kind == RoomKind::Battle
				|| door.kind == RoomKind::Elite
				|| door.kind == RoomKind::Rush
				|| door.kind == RoomKind::Bomb;
			if (door.depth != row || !fight
				|| (door.kind != RoomKind::Elite && !roll.chance(percent))) {
				continue;
			}
			std::vector<Rule> fits;
			std::vector<Rule> fresh;
			for (int id = 1; id < kRules; ++id) {
				const Rule rule = static_cast<Rule>(id);
				if (rule_fits(rule, door.kind, stage_at(door.stage))) {
					fits.push_back(rule);
					if (std::find(said.begin(), said.end(), rule)
						== said.end()) {
						fresh.push_back(rule);
					}
				}
			}
			std::vector<Rule>& from_these = fresh.empty() ? fits : fresh;
			if (!from_these.empty()) {
				door.rule = roll.take(from_these);
				said.push_back(door.rule);
			}
		}
	}
}

// The road with nobody on it yet: how wide, what is joined to what, and
// which kind of door goes where. Empty when it came out without both ways
// up it, which is most of the time.
Doors lay_out (int chapter, bool first, Roll& roll) {
	std::vector<int> pairs = campaign::chapter_pairs(chapter);
	// Who keeps the top, and which one or two of their seconds the middle.
	std::vector<int> bosses;
	std::vector<int> minis;
	const int want = std::min(static_cast<int>(pairs.size()),
		2 + roll.below(2));
	const int halfway = 1 + roll.below(2);
	for (int at = 0; at < want; ++at) {
		const int pair = roll.take(pairs);
		bosses.push_back(campaign::pair_boss(chapter, pair));
		if (at < halfway) {
			minis.push_back(campaign::pair_miniboss(chapter, pair));
		}
	}

	std::vector<int> widths(kRoadRows);
	for (int row = 0; row < kRoadRows; ++row) {
		widths[static_cast<size_t>(row)] = row == 0 ? 2 + roll.below(2)
			: row == kWatchRow ? static_cast<int>(minis.size())
			: row == kRestRow ? 3
			: row == kRoadRows - 1 ? static_cast<int>(bosses.size())
			: 3 + roll.below(2);
	}
	Doors doors;
	for (int row = 0; row < kRoadRows; ++row) {
		for (int lane = 0; lane < widths[static_cast<size_t>(row)];
				++lane) {
			Door door;
			door.depth = row;
			door.lane = lane;
			if (row == kWatchRow) {
				door.kind = RoomKind::Miniboss;
				door.stage = minis[static_cast<size_t>(lane)];
			} else if (row == kRoadRows - 1) {
				door.kind = RoomKind::Boss;
				door.stage = bosses[static_cast<size_t>(lane)];
			} else if (row == kRestRow) {
				// The smith in the middle, where either watch leads to it.
				door.kind = lane == 1 ? RoomKind::Forge : RoomKind::Event;
			}
			doors.push_back(door);
		}
	}
	join(doors, widths, roll);
	const int vault = roll.below(2) * 2;
	for (Door& door : doors) {
		if (door.depth == kRestRow && door.lane == vault) {
			door.kind = RoomKind::Vault;
		}
	}

	// What each half has in it, and then where.
	std::vector<RoomKind> low;
	if (!first) {
		low.push_back(RoomKind::Elite);
	}
	std::vector<RoomKind> odd{RoomKind::Rush, RoomKind::Vault};
	if (!first) {
		odd.push_back(RoomKind::Bomb);
	}
	for (int left = roll.chance(kPairs) ? 2 : 1; left > 0; --left) {
		low.push_back(roll.take(odd));
	}
	if (roll.chance(50)) {
		low.push_back(RoomKind::Event);
	}
	std::vector<RoomKind> high(static_cast<size_t>(1 + roll.below(2)),
		RoomKind::Elite);
	// The rest between the halves has a vault already, so one more is plenty.
	odd = {RoomKind::Rush, RoomKind::Bomb};
	if (std::find(low.begin(), low.end(), RoomKind::Vault) == low.end()) {
		odd.push_back(RoomKind::Vault);
	}
	for (int left = roll.chance(kPairs) ? 2 : 1; left > 0; --left) {
		high.push_back(roll.take(odd));
	}
	high.push_back(RoomKind::Forge);
	const bool sound = seat(doors, 1, kWatchRow - 1, low, roll)
		&& seat(doors, kRestRow + 1, kRoadRows - 2, high, roll)
		&& plain_way(doors) && special_way(doors);
	return sound ? doors : Doors{};
}

} // namespace

const char* goal_of (const campaign::Stage& stage) {
	if (stage.mode == 3) {
		return "dig";
	}
	if (stage.mode == 4 && stage.survive_seconds > 0) {
		return "survive";
	}
	return "fight";
}

bool lone_fight (const campaign::Stage& stage) {
	return std::string(goal_of(stage)) == "fight" && stage.raid == nullptr;
}

bool rule_fits (Rule rule, RoomKind kind, const campaign::Stage& stage) {
	if (std::string(goal_of(stage)) != "fight") {
		return rule == Rule::None;
	}
	const std::string id = stage.id;
	const Room& room = room_of(id);
	const auto does = [&room] (Intent intent) {
		for (const FoeSpec& foe : room.foes) {
			for (const std::vector<Act>& phase : foe.phases) {
				for (const Act& act : phase) {
					if (act.intent == intent) {
						return true;
					}
				}
			}
		}
		return false;
	};
	const bool proud = std::any_of(room.foes.begin(), room.foes.end(),
		[] (const FoeSpec& foe) { return foe.proud; });
	switch (rule) {
		case Rule::Spin:
			return !proud;      // It asks for the good ones already.
		case Rule::Quad:
			// Frozen rows break one at a time, and a single is worth
			// nothing under this.
			return !proud && !stage.cold_iron;
		case Rule::Tide:
			// A floor that climbs has nowhere to go in a room that is
			// narrow or frozen or climbing, or where a bomb is about to
			// send ten rows of its own.
			return stage.mode != 4 && !stage.cold_iron && stage.sealed == 0
				&& kind != RoomKind::Bomb;
		case Rule::NoHold:
			return !does(Intent::Bar);
		case Rule::Dark:
			return !stage.dim && !stage.fog && !does(Intent::Dark)
				&& !does(Intent::Fog);
		case Rule::Heavy:
			return stage.fall_delay < 0 && !stage.fuse
				&& !does(Intent::Heavy);
		default:
			return true;
	}
}

std::vector<Door> build_road (int chapter, unsigned seed, bool first) {
	const std::vector<int> rooms = campaign::chapter_rooms(chapter);
	if (rooms.empty()) {
		return {};
	}
	Roll roll(seed, chapter);
	Doors doors;
	int tries = 0;
	do {
		doors = lay_out(chapter, first, roll);
	} while (doors.empty() && ++tries < kPlacings);

	std::vector<int> below;
	for (int row = 0; row < kRoadRows - 1; ++row) {
		if (row == kWatchRow || row == kRestRow) {
			below.clear();
			continue;
		}
		people(doors, row, rooms, below, roll);
	}
	if (!first) {
		lay_rules(doors, 1, kWatchRow - 1, kLowRules, roll);
	}
	lay_rules(doors, kRestRow + 1, kRoadRows - 2, kHighRules, roll);
	return doors;
}

std::vector<Door> doors_of (const std::vector<campaign::MapNode>& map) {
	Doors doors;
	for (const campaign::MapNode& node : map) {
		// The five kinds a map had are the first five a road has.
		doors.push_back({node.depth, node.lane,
			static_cast<RoomKind>(node.kind), node.stage, Rule::None,
			node.next});
	}
	return doors;
}

std::vector<Door> build_ring (int ring, unsigned seed) {
	const Doors bare = doors_of(campaign::build_endless_map(ring, seed));
	if (bare.empty()) {
		return bare;
	}
	Roll roll(seed ^ (0x9e3779b9u * static_cast<unsigned>(ring + 1)), 67);
	std::vector<RoomKind> kinds{RoomKind::Elite};
	std::vector<RoomKind> odd{RoomKind::Rush, RoomKind::Bomb,
		RoomKind::Vault};
	for (int left = 1 + roll.below(2); left > 0; --left) {
		kinds.push_back(roll.take(odd));
	}
	const int last = campaign::kMapDepth - 2;
	// The faces are the ring's already, so a crown has to land on somebody
	// who can wear one. A ring too narrow for all of it gets less of it.
	Doors doors = bare;
	for (int tries = 0; !kinds.empty(); ++tries) {
		if (tries == kPlacings) {
			kinds.pop_back();
			tries = 0;
			doors = bare;
			continue;
		}
		doors = bare;
		const bool seated = seat(doors, 1, last, kinds, roll);
		const bool worn = std::all_of(doors.begin(), doors.end(),
			[] (const Door& door) {
				const bool picky = door.kind == RoomKind::Elite
					|| door.kind == RoomKind::Rush
					|| door.kind == RoomKind::Bomb;
				return !picky || lone_fight(stage_at(door.stage));
			});
		if (seated && worn && plain_way(doors)) {
			break;
		}
	}
	for (Door& door : doors) {
		door.stage = door.kind == RoomKind::Vault ? -1 : door.stage;
	}
	lay_rules(doors, 1, last, (kLowRules + kHighRules) / 2, roll);
	return doors;
}

} // namespace bridge
} // namespace forcetris

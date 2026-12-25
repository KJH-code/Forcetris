// The road's generator, held to RENEWAL.md 2.12: every promise the table
// makes, over every chapter, for a first climb and a later one, across
// enough seeds that a promise kept by luck is not kept.
#include <algorithm>
#include <cstdio>
#include <functional>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "../bridge/road.hpp"
#include "forcetris/campaign.hpp"

using namespace forcetris;
using namespace forcetris::bridge;

namespace {

int failures = 0;

// The first map that broke each promise, which is all anybody needs.
std::map<std::string, std::string> broken;
std::vector<std::string> asked;

void hold (const std::string& what, bool ok, const std::string& where) {
	if (std::find(asked.begin(), asked.end(), what) == asked.end()) {
		asked.push_back(what);
	}
	if (!ok) {
		broken.emplace(what, where);
	}
}

void check (const std::string& name, bool ok,
		const std::string& detail = "") {
	std::printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name.c_str(),
		!ok && !detail.empty() ? " -- " : "", !ok ? detail.c_str() : "");
	failures += ok ? 0 : 1;
}

const campaign::Stage& stage_at (int index) {
	return campaign::stages()[static_cast<size_t>(index)];
}

bool special (RoomKind kind) {
	return kind == RoomKind::Rush || kind == RoomKind::Bomb
		|| kind == RoomKind::Vault;
}
bool stop (RoomKind kind) {
	return kind == RoomKind::Forge || kind == RoomKind::Event;
}
bool faceless (RoomKind kind) {
	return stop(kind) || kind == RoomKind::Vault;
}

bool alike (const std::vector<Door>& a, const std::vector<Door>& b) {
	return std::equal(a.begin(), a.end(), b.begin(), b.end(),
		[] (const Door& x, const Door& y) {
			return x.depth == y.depth && x.lane == y.lane
				&& x.kind == y.kind && x.stage == y.stage
				&& x.rule == y.rule && x.next == y.next;
		});
}

// Every way up, walked: whether one satisfies `wanted` on every row.
bool way (const std::vector<Door>& doors, int at,
		const std::function<bool(const Door&)>& wanted) {
	const Door& door = doors[static_cast<size_t>(at)];
	if (!wanted(door)) {
		return false;
	}
	if (door.next.empty()) {
		return true;
	}
	return std::any_of(door.next.begin(), door.next.end(),
		[&] (int to) { return way(doors, to, wanted); });
}
bool any_way (const std::vector<Door>& doors,
		const std::function<bool(const Door&)>& wanted) {
	for (size_t at = 0; at < doors.size(); ++at) {
		if (doors[at].depth == 0 && way(doors, static_cast<int>(at),
				wanted)) {
			return true;
		}
	}
	return false;
}

// What is true of any map there is: rows in order, edges a row up that
// never cross, nothing cut off, and rules only where they mean something.
void sound (const std::vector<Door>& doors, int rows,
		const std::string& where) {
	std::vector<int> into(doors.size(), 0);
	bool wired = true;
	bool cross = false;
	bool ruled = true;
	for (size_t at = 0; at < doors.size(); ++at) {
		const Door& door = doors[at];
		wired = wired && (door.depth == rows - 1) == door.next.empty()
			&& std::is_sorted(door.next.begin(), door.next.end());
		for (const int to : door.next) {
			wired = wired && to > 0 && to < static_cast<int>(doors.size())
				&& doors[static_cast<size_t>(to)].depth == door.depth + 1;
			if (wired) {
				++into[static_cast<size_t>(to)];
			}
		}
		if (at + 1 < doors.size() && doors[at + 1].depth == door.depth
			&& !door.next.empty() && !doors[at + 1].next.empty()) {
			cross = cross || door.next.back() > doors[at + 1].next.front();
		}
		if (door.rule != Rule::None) {
			ruled = ruled && door.stage >= 0 && door.depth > 0
				&& door.kind != RoomKind::Boss
				&& door.kind != RoomKind::Miniboss && !faceless(door.kind)
				&& rule_fits(door.rule, door.kind, stage_at(door.stage));
		}
		hold("a crown always has a rule with it",
			door.kind != RoomKind::Elite || door.rule != Rule::None, where);
		hold("a stage where there is a fight, and none where there is not",
			(door.stage < 0) == faceless(door.kind), where);
		hold("crowns, rushes and bombs are somebody's, alone",
			(door.kind != RoomKind::Elite && door.kind != RoomKind::Rush
				&& door.kind != RoomKind::Bomb)
			|| (door.stage >= 0 && lone_fight(stage_at(door.stage))),
			where);
	}
	for (size_t at = 0; at < doors.size(); ++at) {
		wired = wired && (into[at] > 0) == (doors[at].depth > 0);
	}
	hold("every door is reached, and leads on up", wired, where);
	hold("no two ways cross", !cross, where);
	hold("rules only where they fit", ruled, where);
	hold("one way up avoids every one of the newer rooms",
		any_way(doors, [] (const Door& door) {
			return !special(door.kind) && door.kind != RoomKind::Elite;
		}), where);
}

struct Tally {
	int ruled = 0;
	int may = 0;
};

void grade (int chapter, unsigned seed, bool first, Tally& low,
		Tally& high, std::set<RoomKind>& met, std::set<Rule>& rules) {
	const std::string where = "chapter " + std::to_string(chapter + 1)
		+ " seed " + std::to_string(seed) + (first ? " first" : "");
	const std::vector<Door> doors = build_road(chapter, seed, first);
	hold("the same seed is the same road",
		alike(doors, build_road(chapter, seed, first)), where);
	sound(doors, kRoadRows, where);

	std::vector<std::map<RoomKind, int>> on(kRoadRows);
	std::vector<std::set<int>> faces(kRoadRows);
	std::vector<int> width(kRoadRows, 0);
	const std::vector<int> rooms = campaign::chapter_rooms(chapter);
	for (const Door& door : doors) {
		const size_t row = static_cast<size_t>(door.depth);
		met.insert(door.kind);
		rules.insert(door.rule);
		hold("lanes count from the left", door.lane == width[row], where);
		++width[row];
		++on[row][door.kind];
		if (door.stage >= 0) {
			faces[row].insert(door.stage);
		}
		if (door.kind == RoomKind::Boss || door.kind == RoomKind::Miniboss) {
			const int role = stage_at(door.stage).role;
			hold("the watch is this chapter's own", role
				== (door.kind == RoomKind::Boss ? campaign::kBoss
					: campaign::kMiniboss)
				&& campaign::spot_of(static_cast<size_t>(door.stage))
					.chapter == chapter, where);
		} else if (door.stage >= 0) {
			const auto found = std::find(rooms.begin(), rooms.end(),
				door.stage);
			const int at = static_cast<int>(found - rooms.begin());
			const int centre = door.depth
				* (static_cast<int>(rooms.size()) - 1) / (kRoadRows - 2);
			hold("the foes get harder up the road", found != rooms.end()
				&& at <= centre + 3 && at >= centre - 6, where);
			hold("the front doors stay the first ones", door.depth > 0
				|| at <= 1, where);
		}
		const bool may = door.kind == RoomKind::Battle
			|| door.kind == RoomKind::Rush || door.kind == RoomKind::Bomb;
		if (may && door.depth > 0 && std::string(goal_of(
				stage_at(door.stage))) == "fight") {
			Tally& into = door.depth < kWatchRow ? low : high;
			++into.may;
			into.ruled += door.rule != Rule::None ? 1 : 0;
		}
		hold("nobody's first climb meets a rule or a crown below the watch",
			!first || door.depth >= kWatchRow
				|| (door.rule == Rule::None && door.kind != RoomKind::Elite
					&& door.kind != RoomKind::Bomb), where);
	}
	const auto count = [&on] (int from, int to, auto wanted) {
		int sum = 0;
		for (int row = from; row <= to; ++row) {
			for (const auto& [kind, many] : on[static_cast<size_t>(row)]) {
				sum += wanted(kind) ? many : 0;
			}
		}
		return sum;
	};
	const auto is = [] (RoomKind wanted) {
		return [wanted] (RoomKind kind) { return kind == wanted; };
	};
	const auto within = [] (int value, int lo, int hi) {
		return value >= lo && value <= hi;
	};
	hold("row 0: two or three fights", within(width[0], 2, 3)
		&& on[0][RoomKind::Battle] == width[0], where);
	for (const int row : {1, 2, 3, 6, 7, 8}) {
		const size_t at = static_cast<size_t>(row);
		hold("three or four ways between the watches",
			within(width[at], 3, 4), where);
		hold("a plain fight on every such row",
			on[at][RoomKind::Battle] > 0, where);
	}
	hold("rows 1-3: one crown, one or two specials, an event at most",
		count(1, 3, is(RoomKind::Elite)) == (first ? 0 : 1)
			&& within(count(1, 3, special), 1, 2)
			&& count(1, 3, is(RoomKind::Event)) <= 1
			&& count(1, 3, is(RoomKind::Forge)) == 0, where);
	hold("and mostly fights", 2 * count(1, 3, is(RoomKind::Battle))
		> width[1] + width[2] + width[3], where);
	hold("row 4: one or two minibosses, and no way round",
		within(width[4], 1, 2) && on[4][RoomKind::Miniboss] == width[4]
			&& static_cast<int>(faces[4].size()) == width[4], where);
	hold("row 5: a smith, and nobody to fight", width[5] > 1
		&& on[5][RoomKind::Forge] == 1
		&& on[5][RoomKind::Forge] + on[5][RoomKind::Vault]
			+ on[5][RoomKind::Event] == width[5], where);
	hold("the smith is a step from either watch", [&doors] {
		for (const Door& door : doors) {
			if (door.depth == kWatchRow && std::none_of(door.next.begin(),
					door.next.end(), [&doors] (int to) {
						return doors[static_cast<size_t>(to)].kind
							== RoomKind::Forge;
					})) {
				return false;
			}
		}
		return true;
	}(), where);
	hold("rows 6-8: one or two crowns, one or two specials, a smith",
		within(count(6, 8, is(RoomKind::Elite)), 1, 2)
			&& within(count(6, 8, special), 1, 2)
			&& count(6, 8, is(RoomKind::Forge)) == 1
			&& count(6, 8, is(RoomKind::Event)) == 0, where);
	hold("row 9: two or three bosses", within(width[9], 2, 3)
		&& on[9][RoomKind::Boss] == width[9]
		&& static_cast<int>(faces[9].size()) == width[9], where);
	bool repeats = false;
	for (size_t row = 1; row < faces.size(); ++row) {
		for (const int face : faces[row]) {
			repeats = repeats || faces[row - 1].count(face) > 0;
		}
	}
	hold("nobody stands in two rows running", !repeats, where);
	hold("another way up takes every special there is",
		any_way(doors, [&] (const Door& door) {
			return special(door.kind)
				|| count(door.depth, door.depth, special) == 0;
		}), where);
}

} // namespace

int main () {
	std::set<RoomKind> met;
	std::set<Rule> rules;
	for (int chapter = 0; chapter < 3; ++chapter) {
		for (const bool first : {false, true}) {
			Tally low;
			Tally high;
			for (unsigned seed = 0; seed < 600; ++seed) {
				// Small ones, and ones from all over.
				grade(chapter, seed < 300 ? seed : seed * 0x9e3779b1u,
					first, low, high, met, rules);
			}
			const double under = 100. * low.ruled / low.may;
			const double over = 100. * high.ruled / high.may;
			const std::string told = std::to_string(under) + " "
				+ std::to_string(over);
			check("chapter " + std::to_string(chapter + 1)
				+ (first ? ", first climb" : "")
				+ ": about half the fights have a rule, more of them late",
				(first ? low.ruled == 0 : under > 35. && under < over)
					&& over > 50. && over < 70., told);
		}
	}
	check("every kind of room turns up", met.size() == kRoomKinds);
	check("and every rule", rules.size() == kRules);

	int turned = 0;
	int bare = 0;
	constexpr int kRings = 40;
	constexpr int kSeeds = 50;
	std::set<RoomKind> ring_met;
	for (int ring = 0; ring < kRings; ++ring) {
		for (unsigned seed = 1; seed <= kSeeds; ++seed) {
			const std::string where = "ring " + std::to_string(ring)
				+ " seed " + std::to_string(seed);
			const auto old = campaign::build_endless_map(ring, seed);
			const std::vector<Door> doors = build_ring(ring, seed);
			hold("the same ring is the same ring",
				alike(doors, build_ring(ring, seed)), where);
			sound(doors, campaign::kMapDepth, where);
			bool kept = doors.size() == old.size();
			int newer = 0;
			for (size_t at = 0; kept && at < doors.size(); ++at) {
				const Door& door = doors[at];
				const campaign::MapNode& node = old[at];
				ring_met.insert(door.kind);
				const bool turn = door.kind == RoomKind::Elite
					|| special(door.kind);
				newer += turn ? 1 : 0;
				kept = door.next == node.next && door.depth == node.depth
					&& door.lane == node.lane
					&& (turn ? node.kind == 0 && node.depth > 0
						: static_cast<int>(door.kind) == node.kind)
					&& (door.stage == node.stage
						|| door.kind == RoomKind::Vault);
			}
			hold("a ring is the old one with some of its fights turned",
				kept, where);
			hold("three of them at most", newer <= 3, where);
			turned += newer;
			bare += newer == 0 ? 1 : 0;
		}
	}
	check("most rings have something new in them",
		turned > kRings * kSeeds && bare * 10 < kRings * kSeeds,
		std::to_string(turned) + " in " + std::to_string(kRings * kSeeds)
			+ ", " + std::to_string(bare) + " with nothing");
	check("of every kind", ring_met.size() == kRoomKinds);
	check("no chapter, no road", build_road(-1, 1, false).empty()
		&& build_road(3, 1, false).empty() && build_ring(-1, 1).empty());

	for (const std::string& what : asked) {
		const auto found = broken.find(what);
		check(what, found == broken.end(),
			found == broken.end() ? "" : found->second);
	}
	std::printf("%s\n", failures == 0 ? "all road checks passed"
		: "FAILURES");
	return failures == 0 ? 0 : 1;
}

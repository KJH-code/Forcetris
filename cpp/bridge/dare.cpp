#include "dare.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iterator>
#include <random>

#include "forcetris/campaign.hpp"
#include "forcetris/temper.hpp"
#include "road.hpp"

namespace forcetris {
namespace bridge {

namespace {

constexpr char kLetters[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	"abcdefghijklmnopqrstuvwxyz0123456789-_";
constexpr size_t kCheckLetters = 6;
constexpr int kStampBits = 18;
constexpr int kCardBits = 7;
constexpr int kMarkBits = 48;       // Well inside what the page can count to.

// In the order a code counts them.
constexpr const char* kModes[] = {
	"road", "sprint", "endless", "rising", "dig", "bunker",
};

int letter_at (char letter) {
	if (letter >= 'A' && letter <= 'Z') { return letter - 'A'; }
	if (letter >= 'a' && letter <= 'z') { return letter - 'a' + 26; }
	if (letter >= '0' && letter <= '9') { return letter - '0' + 52; }
	return letter == '-' ? 62 : letter == '_' ? 63 : -1;
}

// Six bits a letter, the first bit the highest.
struct Writer {
	std::vector<int> letters;
	int spare = 0;

	void put (std::uint64_t value, int bits) {
		for (int at = bits - 1; at >= 0; --at) {
			if (spare == 0) {
				letters.push_back(0);
				spare = 6;
			}
			--spare;
			letters.back() |= static_cast<int>(value >> at & 1) << spare;
		}
	}
	std::string text () const {
		std::string out;
		for (const int letter : letters) {
			out += kLetters[letter];
		}
		return out;
	}
};

struct Reader {
	const std::string& text;
	size_t bit = 0;
	bool ran_out = false;

	std::uint64_t take (int bits) {
		std::uint64_t out = 0;
		for (int at = 0; at < bits; ++at, ++bit) {
			if (bit / 6 >= text.size()) {
				ran_out = true;
				return 0;
			}
			out = out << 1 | static_cast<unsigned>(
				letter_at(text[bit / 6]) >> (5 - bit % 6) & 1);
		}
		return out;
	}
	int number (int bits) { return static_cast<int>(take(bits)); }
	// Nothing left over but the last letter's own padding, all nought: one
	// room has one code.
	bool done () {
		return !ran_out && text.size() * 6 - bit < 6
			&& take(static_cast<int>(text.size() * 6 - bit)) == 0;
	}
};

const std::vector<std::string>& cards () {
	static const std::vector<std::string> ids = [] {
		std::vector<std::string> all;
		for (const auto* table : {&temper::pool(), &temper::hunt(),
				&temper::curses()}) {
			for (const temper::Temper& card : *table) {
				all.push_back(card.id);
			}
		}
		return all;
	}();
	return ids;
}

template <typename List>
int index_in (const List& list, const std::string& id) {
	const auto at = std::find(std::begin(list), std::end(list), id);
	return at == std::end(list) ? -1
		: static_cast<int>(at - std::begin(list));
}

const campaign::Stage& stage_at (int index) {
	return campaign::stages()[static_cast<size_t>(index)];
}

bool fights (const Dare& dare) {
	return dare.road()
		&& std::string(goal_of(stage_at(dare.stage))) == "fight";
}

bool level_fits (const char* id, int level) {
	return level >= 0 && level <= campaign::upgrade(id)->levels;
}

// Whoever keeps the top of a ring is not always a chapter's boss, but the
// kind of door is always the kind of recipe.
bool kind_fits (const Dare& dare) {
	const campaign::Stage& stage = stage_at(dare.stage);
	switch (dare.kind) {
		case RoomKind::Battle:
			return stage.role == campaign::kRoom;
		case RoomKind::Miniboss:
			return stage.role == campaign::kMiniboss;
		case RoomKind::Boss:
			return stage.role == campaign::kBoss;
		case RoomKind::Elite:
		case RoomKind::Rush:
		case RoomKind::Bomb:
			return stage.role == campaign::kRoom && lone_fight(stage);
		default:
			return false;
	}
}

bool rule_stands (const Dare& dare) {
	if (dare.rule == Rule::None) {
		return dare.kind != RoomKind::Elite;    // Never without one.
	}
	return dare.kind != RoomKind::Boss && dare.kind != RoomKind::Miniboss
		&& rule_fits(dare.rule, dare.kind, stage_at(dare.stage));
}

bool build_stands (const Dare& dare) {
	if (dare.tempers.size() > static_cast<size_t>(kDareCards)) {
		return false;
	}
	int cursed = 0;
	for (const std::string& id : dare.tempers) {
		const temper::Temper* card = temper::find(id);
		if (card == nullptr || std::count(dare.tempers.begin(),
				dare.tempers.end(), id) > card->stacks) {
			return false;
		}
		cursed += card->family == temper::Family::Chaos ? 1 : 0;
	}
	// Only the rings lay them, and only so many by then.
	return cursed <= (dare.endless ? temper::curses_by(dare.ring) : 0);
}

struct Stamp {
	unsigned hash = 2166136261u;

	void number (long long value) {
		for (int at = 0; at < 8; ++at) {
			hash = (hash ^ static_cast<unsigned>(value >> at * 8 & 255))
				* 16777619u;
		}
	}
	void part (double value) { number(std::llround(value * 10000.)); }
	void word (const char* text) {
		for (; text != nullptr && *text != '\0'; ++text) {
			number(static_cast<unsigned char>(*text));
		}
		number(-1);
	}
};

unsigned stamped () {
	Stamp out;
	for (const std::string& id : cards()) {
		out.word(id.c_str());
		out.number(temper::find(id)->stacks);
	}
	for (const std::string& id : campaign::tools()) {
		out.word(id.c_str());
	}
	for (int at = 0; at < kWeapons; ++at) {
		out.word(weapon_id(static_cast<Weapon>(at)));
	}
	for (const double number : {kHammerGauge, kAwlSpin, kAwlDull,
			1. * kChainLink, 1. * kChainLinks, kChainSlack, kTorchHeat,
			1. * kTorchBurn}) {
		out.part(number);
	}
	for (int at = 0; at < kRoomKinds; ++at) {
		out.word(kind_id(static_cast<RoomKind>(at)));
	}
	for (int at = 0; at < kRules; ++at) {
		out.word(rule_id(static_cast<Rule>(at)));
	}
	for (int blaze = 0; blaze <= kBlazeTop; ++blaze) {
		const Dials dials = dials_for(blaze);
		for (const double dial : {dials.hp, dials.boss_hp, dials.tempo,
				dials.power, dials.boss_power, dials.breaks}) {
			out.part(dial);
		}
	}
	for (const campaign::Stage& stage : campaign::stages()) {
		out.word(stage.id);
		for (const long long number : {1LL * stage.mode, 1LL * stage.quota,
				stage.score_quota, 1LL * stage.survive_seconds,
				1LL * stage.par_seconds, 1LL * stage.fuse,
				1LL * stage.fall_delay, 1LL * stage.cheese_holes,
				1LL * stage.cheese_messiness, 1LL * stage.cheese_period,
				1LL * stage.no_kicks, 1LL * stage.cleartype,
				1LL * stage.spin_rule, 1LL * stage.sealed,
				1LL * stage.cold_iron, 1LL * stage.pressure,
				1LL * stage.role}) {
			out.number(number);
		}
		out.part(stage.fuse_scale);
		out.word(stage.raid);
		out.word(stage.board);
		out.word(stage.tempers);
		const std::string id = stage.id;
		const Room& room = room_of(id);
		out.number(room.par);
		for (const FoeSpec& foe : room.foes) {
			out.number(foe.hp);
			out.number(foe.proud);
			for (const std::vector<Act>& round : foe.phases) {
				out.number(-2);
				for (const Act& act : round) {
					for (const int number : {static_cast<int>(act.intent),
							act.rest, act.windup, act.power, act.hold,
							act.breaks}) {
						out.number(number);
					}
				}
			}
		}
	}
	// A bag is dealt by the library's own shuffle, and another library's
	// is another game.
	int bag[7] = {0, 1, 2, 3, 4, 5, 6};
	std::mt19937 rng(1);
	for (int deal = 0; deal < 3; ++deal) {
		std::shuffle(bag, bag + 7, rng);
		for (const int form : bag) {
			out.number(form);
		}
	}
	return (out.hash ^ out.hash >> kStampBits) & ((1u << kStampBits) - 1);
}

} // namespace

unsigned dare_stamp () {
	static const unsigned stamp = stamped();
	return stamp;
}

// CRC-32, by hand and a bit at a time: any one letter changed, and any run
// of five, is always caught.
unsigned dare_check (const std::string& body) {
	std::uint32_t crc = 0xffffffffu;
	for (const char letter : body) {
		crc ^= static_cast<unsigned char>(letter);
		for (int bit = 0; bit < 8; ++bit) {
			crc = crc >> 1 ^ (0xedb88320u & (0u - (crc & 1u)));
		}
	}
	return crc ^ 0xffffffffu;
}

int dare_place (const Dare& dare) {
	return !dare.road() ? 0 : dare.endless ? 1 + dare.ring % 3
		: 1 + campaign::spot_of(static_cast<size_t>(dare.stage)).chapter;
}

const char* dare_goal (const Dare& dare) {
	return dare.road() ? goal_of(stage_at(dare.stage))
		: dare.mode == "dig" ? "dig" : dare.mode == "sprint" ? "score"
		: "endless";
}

bool dare_stands (const Dare& dare) {
	if (dare.mark <= 0 || dare.mark >> kMarkBits != 0) {
		return false;
	}
	if (!dare.road()) {
		// Nothing but the pieces and the score.
		Dare plain;
		plain.mode = dare.mode;
		plain.pieces = dare.pieces;
		plain.mark = dare.mark;
		return index_in(kModes, dare.mode) > 0 && dare == plain;
	}
	if (dare.stage < 0
		|| dare.stage >= static_cast<int>(campaign::stages().size())
		|| !kind_fits(dare)
		|| std::string(dare_goal(dare)) == "survive"
		|| !rule_stands(dare) || !build_stands(dare)) {
		return false;
	}
	if (dare.blaze < 0 || dare.blaze > kBlazeTop || dare.ring < 0
		|| (!dare.endless && dare.ring != 0)
		|| (dare.endless && dare.blaze != blaze_of_ring(dare.ring, 0)
			&& dare.blaze != blaze_of_ring(dare.ring,
				campaign::kMapDepth - 1))) {
		return false;
	}
	if (dare.staged && (dare.stage != 0 || dare.endless)) {
		return false;
	}
	if (fights(dare) ? dare.weapon == Weapon::None
		: dare.weapon != Weapon::None || dare.foes != 0) {
		return false;
	}
	return (dare.kind == RoomKind::Rush || dare.draw == 0)
		&& (dare.tool.empty() || campaign::is_tool(dare.tool))
		&& level_fits("wick", dare.wick) && level_fits("bank", dare.bank)
		&& level_fits("bellows", dare.bellows);
}

bool dare_builds (const Dare& dare) {
	if (!dare.road()) {
		return true;
	}
	const bool vault = dare.kind == RoomKind::Vault;
	if (vault ? dare.stage != -1 || dare.place < 1 || dare.place > 3
			: dare.place != 0 || dare.stage < 0 || dare.stage
				>= static_cast<int>(campaign::stages().size())
				|| !kind_fits(dare)) {
		return false;
	}
	return dare.blaze >= 0 && dare.blaze <= 1000 && dare.ring >= 0
		&& dare.ring <= 1000 && (dare.endless || dare.ring == 0)
		&& (vault || fights(dare)) == (dare.weapon != Weapon::None)
		&& dare.tempers.size() <= 1000
		&& (dare.tool.empty() || campaign::is_tool(dare.tool))
		&& level_fits("wick", dare.wick) && level_fits("bank", dare.bank)
		&& level_fits("bellows", dare.bellows);
}

std::string write_dare (const Dare& dare) {
	if (!dare_stands(dare)) {
		return {};
	}
	Writer out;
	out.put(kDareVersion, 6);
	out.put(dare_stamp(), kStampBits);
	out.put(static_cast<unsigned>(index_in(kModes, dare.mode)), 3);
	out.put(dare.pieces, 32);
	if (dare.road()) {
		out.put(static_cast<unsigned>(dare.stage), 8);
		out.put(static_cast<unsigned>(dare.kind), 4);
		out.put(static_cast<unsigned>(dare.rule), 4);
		out.put(dare.endless, 1);
		if (dare.endless) {
			out.put(static_cast<unsigned>(dare.ring), 5);
		}
		out.put(static_cast<unsigned>(dare.blaze), 4);
		out.put(dare.staged, 1);
		if (fights(dare)) {
			out.put(dare.foes, 32);
			out.put(static_cast<unsigned>(dare.weapon), 3);
		}
		if (dare.kind == RoomKind::Rush) {
			out.put(dare.draw, 32);
		}
		out.put(static_cast<unsigned>(
			index_in(campaign::tools(), dare.tool) + 1), 3);
		out.put(static_cast<unsigned>(dare.wick), 3);
		out.put(static_cast<unsigned>(dare.bank), 3);
		out.put(static_cast<unsigned>(dare.bellows), 3);
		out.put(dare.hot, 1);
		out.put(dare.frost, 1);
		out.put(dare.tempers.size(), kCardBits);
		for (const std::string& id : dare.tempers) {
			out.put(static_cast<unsigned>(index_in(cards(), id)), kCardBits);
		}
	}
	// How long it is and then the rest of it: the bit at the top is known.
	int bits = 1;
	while (dare.mark >> bits != 0) {
		++bits;
	}
	out.put(static_cast<unsigned>(bits), 6);
	out.put(static_cast<std::uint64_t>(dare.mark), bits - 1);
	std::string code = out.text();
	Writer check;
	check.put(dare_check(code), static_cast<int>(kCheckLetters) * 6);
	code += check.text();
	return code.size() <= kDareLongest ? code : std::string();
}

Reading read_dare (const std::string& code, Dare& out) {
	if (code.size() <= kCheckLetters || code.size() > kDareLongest
		|| !std::all_of(code.begin(), code.end(),
			[] (char letter) { return letter_at(letter) >= 0; })) {
		return Reading::Bad;
	}
	const std::string body = code.substr(0, code.size() - kCheckLetters);
	const std::string tail = code.substr(body.size());
	if (Reader{tail}.take(static_cast<int>(kCheckLetters) * 6)
			!= dare_check(body)) {
		return Reading::Bad;
	}
	// Whole, whoever wrote it. The version comes first and the check last
	// in every version there will be.
	Reader in{body};
	if (in.number(6) != kDareVersion
		|| in.take(kStampBits) != dare_stamp()) {
		return Reading::Old;
	}
	Dare dare;
	const int mode = in.number(3);
	if (mode >= static_cast<int>(std::size(kModes))) {
		return Reading::Bad;
	}
	dare.mode = kModes[mode];
	dare.pieces = static_cast<unsigned>(in.take(32));
	if (dare.road()) {
		dare.stage = in.number(8);
		const int kind = in.number(4);
		const int rule = in.number(4);
		if (dare.stage >= static_cast<int>(campaign::stages().size())
			|| kind >= kRoomKinds || rule >= kRules) {
			return Reading::Bad;
		}
		dare.kind = static_cast<RoomKind>(kind);
		dare.rule = static_cast<Rule>(rule);
		dare.endless = in.number(1) != 0;
		dare.ring = dare.endless ? in.number(5) : 0;
		dare.blaze = in.number(4);
		dare.staged = in.number(1) != 0;
		if (fights(dare)) {
			dare.foes = static_cast<unsigned>(in.take(32));
			const int weapon = in.number(3);
			if (weapon >= kWeapons) {
				return Reading::Bad;
			}
			dare.weapon = static_cast<Weapon>(weapon);
		}
		if (dare.kind == RoomKind::Rush) {
			dare.draw = static_cast<unsigned>(in.take(32));
		}
		const int tool = in.number(3);
		if (tool > static_cast<int>(campaign::tools().size())) {
			return Reading::Bad;
		}
		if (tool > 0) {
			dare.tool = campaign::tools()[static_cast<size_t>(tool - 1)];
		}
		dare.wick = in.number(3);
		dare.bank = in.number(3);
		dare.bellows = in.number(3);
		dare.hot = in.number(1) != 0;
		dare.frost = in.number(1) != 0;
		for (int left = in.number(kCardBits); left > 0; --left) {
			const size_t card = static_cast<size_t>(in.number(kCardBits));
			if (in.ran_out || card >= cards().size()) {
				return Reading::Bad;
			}
			dare.tempers.push_back(cards()[card]);
		}
	}
	const int bits = in.number(6);
	if (bits < 1 || bits > kMarkBits) {
		return Reading::Bad;
	}
	dare.mark = static_cast<long long>(1ULL << (bits - 1)
		| in.take(bits - 1));
	if (!in.done() || !dare_stands(dare)) {
		return Reading::Bad;
	}
	out = std::move(dare);
	return Reading::Good;
}

} // namespace bridge
} // namespace forcetris

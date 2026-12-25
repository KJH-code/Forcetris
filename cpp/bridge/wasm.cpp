// The eight C functions the page calls, and nothing else.
//
// Built into a module by Emscripten and into bridgecheck by anyone, so the
// door the browser comes through is the door the tests come through. Every
// string handed out lives in a static buffer until the next call of the
// same function.
#include "wasm.hpp"

#include <memory>
#include <string>

#include "game.hpp"

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define FC_API EMSCRIPTEN_KEEPALIVE
#else
#define FC_API
#endif

namespace {

std::unique_ptr<forcetris::bridge::Game> game;

} // namespace

extern "C" {

FC_API int fc_boot (const char* root, unsigned seed) {
	game = std::make_unique<forcetris::bridge::Game>(
		root != nullptr ? root : "", seed);
	return 1;
}

FC_API const char* fc_call (const char* json) {
	static std::string reply;
	if (!game) {
		return "{\"ok\":false,\"error\":\"not_now\",\"state\":null}";
	}
	reply = game->call(json != nullptr ? json : "");
	return reply.c_str();
}

FC_API void fc_key (int key, int down) {
	if (game) {
		game->key(key, down != 0);
	}
}

FC_API void fc_carry (int key) {
	if (game) {
		game->carry(key);
	}
}

FC_API int fc_run (int ms) {
	return game ? game->run(ms) : 0;
}

FC_API int fc_tick (int frames) {
	return game ? game->tick(frames) : 0;
}

FC_API const int* fc_frame (void) {
	return game ? game->frame() : nullptr;
}

FC_API const char* fc_layout (void) {
	return game ? game->layout().c_str() : "{}";
}

FC_API const char* fc_events (void) {
	static std::string told;
	told = game ? game->events() : "[]";
	return told.c_str();
}

}

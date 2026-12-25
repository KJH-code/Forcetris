# The C++ core, and the GUI that plays it.
#
# The core is an incremental port graded against the Python game, which
# remains the reference. The GUI (built when SDL2 is available) runs the
# graded sim with Dear ImGui screens on top; nothing about the game itself
# is decided outside the core.
cmake_minimum_required(VERSION 3.16)
project(forcetris_core CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if (NOT CMAKE_BUILD_TYPE)
	set(CMAKE_BUILD_TYPE Release)
endif()

# Warnings, in each compiler's own spelling: MSVC does not speak -W flags and
# answers them with a warning of its own, which is noise on a Windows build.
if (MSVC)
	set(FORCETRIS_WARNINGS /W3)
else()
	set(FORCETRIS_WARNINGS -Wall -Wextra -Wpedantic)
endif()

set(FORCETRIS_CORE_SOURCES
	src/piece.cpp
	src/board.cpp
	src/kicks.cpp
	src/finesse.cpp
	src/attack.cpp
	src/spins.cpp
	src/sim.cpp
	src/replay.cpp
	src/hiscore.cpp
	src/rating.cpp
	src/bot.cpp
	src/profile.cpp
	src/career.cpp
	src/munch.cpp
	src/temper.cpp
	src/campaign.cpp
	src/stages.cpp
	src/forgemap.cpp
)
add_library(forcetris_core ${FORCETRIS_CORE_SOURCES})
target_include_directories(forcetris_core PUBLIC include)
# nlohmann/json.hpp, vendored, for the replay files.
target_include_directories(forcetris_core SYSTEM PRIVATE third_party)
target_compile_options(forcetris_core PRIVATE ${FORCETRIS_WARNINGS})

# The Android build: the same game sources built as the shared library
# SDLActivity loads. Everything desktop - the tests, the window binary -
# is skipped; the phone gets the game and nothing else.
if (ANDROID)
	find_package(SDL2 REQUIRED)
	add_library(imgui STATIC
		third_party/imgui/imgui.cpp
		third_party/imgui/imgui_draw.cpp
		third_party/imgui/imgui_tables.cpp
		third_party/imgui/imgui_widgets.cpp
		third_party/imgui/backends/imgui_impl_sdl2.cpp
		third_party/imgui/backends/imgui_impl_sdlrenderer2.cpp
	)
	target_include_directories(imgui PUBLIC
		third_party/imgui third_party/imgui/backends)
	target_link_libraries(imgui PUBLIC SDL2::SDL2)
	add_library(main SHARED
		gui/main.cpp
		gui/session.cpp
		gui/stats.cpp
		gui/config.cpp
		gui/audio.cpp
		gui/versus.cpp
		gui/gfx.cpp
	)
	target_link_libraries(main PRIVATE forcetris_core imgui SDL2::SDL2)
	target_include_directories(main SYSTEM PRIVATE third_party/stb)
	target_compile_options(main PRIVATE ${FORCETRIS_WARNINGS})
	return()
endif()

# The bridge: the run, the fights and the C door the web page comes in by.
# No SDL anywhere in it, so it builds wherever the core does.
set(FORCETRIS_BRIDGE_SOURCES
	bridge/dare.cpp
	bridge/encounter.cpp
	bridge/foes.cpp
	bridge/game.cpp
	bridge/road.cpp
	bridge/wasm.cpp
	gui/session.cpp
	gui/versus.cpp
)
if (EMSCRIPTEN)
	# The page's module. The core is compiled again rather than linked: the
	# older web build above all this hands SDL2 to every target declared
	# after it, and this one must carry neither SDL nor the older build's
	# habit of dying on a throw - a save file with one bad number in it
	# would take the whole game down on every visit.
	add_executable(forcetris_web
		${FORCETRIS_CORE_SOURCES} ${FORCETRIS_BRIDGE_SOURCES})
	target_include_directories(forcetris_web PRIVATE include)
	target_include_directories(forcetris_web SYSTEM PRIVATE third_party)
	target_compile_options(forcetris_web PRIVATE
		${FORCETRIS_WARNINGS} -O2 -fwasm-exceptions)
	target_link_options(forcetris_web PRIVATE
		-O2 -fwasm-exceptions
		-sMODULARIZE=1
		-sEXPORT_ES6=1
		-sENVIRONMENT=web,node
		-sALLOW_MEMORY_GROWTH=1
		-sSTACK_SIZE=1MB
		-sEXPORTED_RUNTIME_METHODS=cwrap,UTF8ToString,HEAP32,FS
		--no-entry
	)
	set_target_properties(forcetris_web PROPERTIES SUFFIX ".mjs")
else()
	add_library(forcetris_bridge STATIC ${FORCETRIS_BRIDGE_SOURCES})
	target_link_libraries(forcetris_bridge PUBLIC forcetris_core)
	target_include_directories(forcetris_bridge SYSTEM PUBLIC third_party)
	target_compile_options(forcetris_bridge PRIVATE ${FORCETRIS_WARNINGS})

	add_executable(encountercheck tests/encountercheck.cpp)
	target_link_libraries(encountercheck PRIVATE forcetris_bridge)
	target_compile_options(encountercheck PRIVATE ${FORCETRIS_WARNINGS})

	add_executable(roadcheck tests/roadcheck.cpp)
	target_link_libraries(roadcheck PRIVATE forcetris_bridge)
	target_compile_options(roadcheck PRIVATE ${FORCETRIS_WARNINGS})

	add_executable(bridgecheck tests/bridgecheck.cpp)
	target_link_libraries(bridgecheck PRIVATE forcetris_bridge)
	target_compile_options(bridgecheck PRIVATE ${FORCETRIS_WARNINGS})

	add_executable(darecheck tests/darecheck.cpp)
	target_link_libraries(darecheck PRIVATE forcetris_bridge)
	target_compile_options(darecheck PRIVATE ${FORCETRIS_WARNINGS})

	add_executable(foe_balance tests/foe_balance.cpp)
	target_link_libraries(foe_balance PRIVATE forcetris_bridge)
	target_compile_options(foe_balance PRIVATE ${FORCETRIS_WARNINGS})
endif()

add_executable(equivalence tests/equivalence.cpp)
target_link_libraries(equivalence PRIVATE forcetris_core)
target_compile_options(equivalence PRIVATE ${FORCETRIS_WARNINGS})

add_executable(trace tests/trace.cpp)
target_link_libraries(trace PRIVATE forcetris_core)
target_compile_options(trace PRIVATE ${FORCETRIS_WARNINGS})

add_executable(replaycheck tests/replaycheck.cpp)
target_link_libraries(replaycheck PRIVATE forcetris_core)
target_compile_options(replaycheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(hiscorecheck tests/hiscorecheck.cpp)
target_link_libraries(hiscorecheck PRIVATE forcetris_core)
target_compile_options(hiscorecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(cascadecheck tests/cascadecheck.cpp)
target_link_libraries(cascadecheck PRIVATE forcetris_core)
target_compile_options(cascadecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(ratingcheck tests/ratingcheck.cpp)
target_link_libraries(ratingcheck PRIVATE forcetris_core)
target_compile_options(ratingcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(cheesecheck tests/cheesecheck.cpp)
target_link_libraries(cheesecheck PRIVATE forcetris_core)
target_compile_options(cheesecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(risecheck tests/risecheck.cpp)
target_link_libraries(risecheck PRIVATE forcetris_core)
target_compile_options(risecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(versuscheck tests/versuscheck.cpp)
target_link_libraries(versuscheck PRIVATE forcetris_core)
target_compile_options(versuscheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(botcheck tests/botcheck.cpp)
target_link_libraries(botcheck PRIVATE forcetris_core)
target_compile_options(botcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(opponentcheck tests/opponentcheck.cpp)
target_link_libraries(opponentcheck PRIVATE forcetris_core)
target_compile_options(opponentcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(clearcheck tests/clearcheck.cpp)
target_link_libraries(clearcheck PRIVATE forcetris_core)
target_compile_options(clearcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(sealedcheck tests/sealedcheck.cpp)
target_link_libraries(sealedcheck PRIVATE forcetris_core)
target_compile_options(sealedcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(coldcheck tests/coldcheck.cpp)
target_link_libraries(coldcheck PRIVATE forcetris_core)
target_compile_options(coldcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(chaoscheck tests/chaoscheck.cpp)
target_link_libraries(chaoscheck PRIVATE forcetris_core)
target_compile_options(chaoscheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(careercheck tests/careercheck.cpp)
target_link_libraries(careercheck PRIVATE forcetris_core)
target_compile_options(careercheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(fusecheck tests/fusecheck.cpp)
target_link_libraries(fusecheck PRIVATE forcetris_core)
target_compile_options(fusecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(inputcheck tests/inputcheck.cpp gui/session.cpp)
target_link_libraries(inputcheck PRIVATE forcetris_core)
target_compile_options(inputcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(skillcheck tests/skillcheck.cpp gui/versus.cpp gui/session.cpp)
target_link_libraries(skillcheck PRIVATE forcetris_core)
target_compile_options(skillcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(wardcheck tests/wardcheck.cpp gui/session.cpp)
target_link_libraries(wardcheck PRIVATE forcetris_core)
target_compile_options(wardcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(munchcheck tests/munchcheck.cpp)
target_link_libraries(munchcheck PRIVATE forcetris_core)
target_compile_options(munchcheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(profilecheck tests/profilecheck.cpp)
target_link_libraries(profilecheck PRIVATE forcetris_core)
target_compile_options(profilecheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(tempercheck tests/tempercheck.cpp)
target_link_libraries(tempercheck PRIVATE forcetris_core)
target_compile_options(tempercheck PRIVATE ${FORCETRIS_WARNINGS})

add_executable(campaigncheck tests/campaigncheck.cpp)
target_link_libraries(campaigncheck PRIVATE forcetris_core)
target_compile_options(campaigncheck PRIVATE ${FORCETRIS_WARNINGS})

# The game window needs SDL2; everything else builds without it, so a machine
# that only wants the graded core (or has no SDL2 yet) still gets the tests.
#
# Emscripten ships its own SDL2, as a port rather than a package: there is
# nothing on disk for find_package to find, and the headers and the library
# both arrive from -sUSE_SDL=2 at compile and link time. So the web build
# declares SDL2 found and hands the flag to everything that would have
# linked the real one.
if (EMSCRIPTEN)
	set(SDL2_FOUND TRUE)
	add_compile_options(-sUSE_SDL=2)
	add_link_options(-sUSE_SDL=2)
else()
	find_package(SDL2 QUIET)
endif()
if (SDL2_FOUND)
	add_library(imgui STATIC
		third_party/imgui/imgui.cpp
		third_party/imgui/imgui_draw.cpp
		third_party/imgui/imgui_tables.cpp
		third_party/imgui/imgui_widgets.cpp
		third_party/imgui/backends/imgui_impl_sdl2.cpp
		third_party/imgui/backends/imgui_impl_sdlrenderer2.cpp
	)
	target_include_directories(imgui PUBLIC
		third_party/imgui third_party/imgui/backends)
	if (TARGET SDL2::SDL2)
		target_link_libraries(imgui PUBLIC SDL2::SDL2)
	else()
		target_include_directories(imgui PUBLIC ${SDL2_INCLUDE_DIRS})
		target_link_libraries(imgui PUBLIC ${SDL2_LIBRARIES})
	endif()

	add_executable(forcetris
		gui/main.cpp
		gui/session.cpp
		gui/stats.cpp
		gui/config.cpp
		gui/audio.cpp
		gui/versus.cpp
		gui/gfx.cpp
	)
	target_link_libraries(forcetris PRIVATE forcetris_core imgui)
	# stb_vorbis, vendored, for the music.
	target_include_directories(forcetris SYSTEM PRIVATE third_party/stb)
	target_compile_options(forcetris PRIVATE ${FORCETRIS_WARNINGS})
	if (TARGET SDL2::SDL2main)
		target_link_libraries(forcetris PRIVATE SDL2::SDL2main)
	endif()

	# The web build. Everything the desktop game gets from the machine it
	# runs on has to be handed to it by the page instead: the assets, which
	# are packed into the download and laid out at /game; a writable folder
	# that outlives the tab, which is an IndexedDB database mounted at
	# /game/data; and a heap it is allowed to grow into, because the fonts,
	# the sounds and the decoded music are all read after the start.
	#
	# The stack is raised because ImGui builds a frame on it and main holds
	# the whole game's state as locals - the browser's 64KB default is a
	# desktop thread's worth short of that.
	if (EMSCRIPTEN)
		get_filename_component(FORCETRIS_WEB_ASSETS
			${CMAKE_CURRENT_SOURCE_DIR}/.. REALPATH)
		# index.html, not forcetris.html: a page served at the root of a
		# site is what a link to the game should be, and a folder served
		# off a laptop opens the same way.
		set_target_properties(forcetris PROPERTIES
			OUTPUT_NAME "index" SUFFIX ".html")
		# SHELL: keeps each flag with the value it belongs to. Without it
		# CMake sees three --preload-file options, decides the repeats are
		# duplicates, and drops all but the first - leaving the link
		# looking for a file called "sound@/game/sound".
		target_link_options(forcetris PRIVATE
			"SHELL:--preload-file ${FORCETRIS_WEB_ASSETS}/gfx@/game/gfx"
			"SHELL:--preload-file ${FORCETRIS_WEB_ASSETS}/sound@/game/sound"
			"SHELL:--preload-file ${FORCETRIS_WEB_ASSETS}/music@/game/music"
			"SHELL:--shell-file ${CMAKE_CURRENT_SOURCE_DIR}/web/shell.html"
			"SHELL:--pre-js ${CMAKE_CURRENT_SOURCE_DIR}/web/persist.js"
			-lidbfs.js
			-sALLOW_MEMORY_GROWTH=1
			-sINITIAL_MEMORY=64MB
			-sSTACK_SIZE=4MB
			# FS, so a save that goes wrong can be looked at from the
			# browser's own console rather than guessed at.
			-sEXPORTED_RUNTIME_METHODS=FS
		)
		set_property(TARGET forcetris APPEND PROPERTY LINK_DEPENDS
			${CMAKE_CURRENT_SOURCE_DIR}/web/shell.html
			${CMAKE_CURRENT_SOURCE_DIR}/web/persist.js)
	endif()

	# The mixer on its own, so the generated room and score can be rendered
	# and measured without a window. Links the same audio.cpp the game does.
	add_executable(audiocheck tests/audiocheck.cpp gui/audio.cpp)
	if (TARGET SDL2::SDL2)
		target_link_libraries(audiocheck PRIVATE SDL2::SDL2)
	else()
		target_include_directories(audiocheck SYSTEM PRIVATE ${SDL2_INCLUDE_DIRS})
		target_link_libraries(audiocheck PRIVATE ${SDL2_LIBRARIES})
	endif()
	target_include_directories(audiocheck SYSTEM PRIVATE third_party/stb)
	target_compile_options(audiocheck PRIVATE ${FORCETRIS_WARNINGS})

	# The waiting, counted: the handling the game actually ships with, driven
	# through the sim and measured in frames. Links gui/config.cpp so the pin
	# is on the shipped defaults rather than on numbers typed out twice.
	add_executable(feelcheck tests/feelcheck.cpp gui/config.cpp gui/stats.cpp)
	target_link_libraries(feelcheck PRIVATE forcetris_core)
	if (TARGET SDL2::SDL2)
		target_link_libraries(feelcheck PRIVATE SDL2::SDL2)
	else()
		target_include_directories(feelcheck SYSTEM PRIVATE ${SDL2_INCLUDE_DIRS})
		target_link_libraries(feelcheck PRIVATE ${SDL2_LIBRARIES})
	endif()
	target_compile_options(feelcheck PRIVATE ${FORCETRIS_WARNINGS})
else()
	message(STATUS "SDL2 not found - building the core and tests only")
endif()

enable_testing()
# The reference is generated rather than committed, so the check is always
# against the Python engine as it stands rather than as it once was.
add_test(NAME equivalence
	COMMAND ${CMAKE_COMMAND}
		-DPYTHON=python3
		-DROOT=${CMAKE_CURRENT_SOURCE_DIR}/..
		-DBINARY=$<TARGET_FILE:equivalence>
		-P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/run_equivalence.cmake)
add_test(NAME trace
	COMMAND ${CMAKE_COMMAND}
		-DPYTHON=python3
		-DROOT=${CMAKE_CURRENT_SOURCE_DIR}/..
		-DBINARY=$<TARGET_FILE:trace>
		-DDUMPER=dump_trace.py
		-P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/run_equivalence.cmake)
# A replay file written by either engine has to mean the same thing to the
# other; the two dump the same file field by field and must agree.
add_test(NAME replay_cross
	COMMAND python3 ${CMAKE_CURRENT_SOURCE_DIR}/../tools/replay_cross.py
		$<TARGET_FILE:replaycheck>)
# The same submissions through both engines' codecs must produce the same
# hiscore.dat, byte for byte, and announce the same places.
add_test(NAME hiscore_cross
	COMMAND python3 ${CMAKE_CURRENT_SOURCE_DIR}/../tools/hiscore_cross.py
		$<TARGET_FILE:hiscorecheck>)
# The cascade movement loop's collision verdicts, on the synthetic boards
# tools/test_cascade.py pins the Python engine with - the one corner no
# natural game, and so no trace, can reach.
add_test(NAME cascade_check COMMAND cascadecheck)
# The rating estimate's arithmetic: the official TR conversion's fixed
# points, monotonicity, and the rank ladder's order.
add_test(NAME rating_check COMMAND ratingcheck)
# The cheese modes, which are this side's own: the race's priming, cap,
# quota and win, and survival's rising floor, spelled out against the sim.
add_test(NAME cheese_check COMMAND cheesecheck)
# Arcade's rising floor: the graded clock at the defaults, and the earlier,
# quickening one the quick mode asks for.
add_test(NAME rise_check COMMAND risecheck)
# The versus wire: queued attack rising on quiet locks, cancellation, the
# eight-row lift, and the surge bank - this side's own rules, spelled out.
add_test(NAME versus_check COMMAND versuscheck)
# The opponent: the planner reaches tucks and spins, plays what it plans,
# survives, digs, and repeats itself under a seed.
add_test(NAME bot_check COMMAND botcheck)
# The embedded opponent in a versus replay: round trip, absence, and the
# tolerant reading of files that only half-have one.
add_test(NAME opponent_check COMMAND opponentcheck)
# The clear delay knob: the reference timing with it on, lock-frame
# resolution with it off, and an outcome identical either way.
add_test(NAME clear_check COMMAND clearcheck)
add_test(NAME sealed_check COMMAND sealedcheck)
add_test(NAME cold_check COMMAND coldcheck)
# The chaos cards' simmed halves: the crooked judge and the ring walls,
# each graded for its gift, its price, and its silence when off.
add_test(NAME chaos_check COMMAND chaoscheck)
add_test(NAME input_check COMMAND inputcheck)
add_test(NAME ward_check COMMAND wardcheck)
add_test(NAME skill_check COMMAND skillcheck)
add_test(NAME fuse_check COMMAND fusecheck)
add_test(NAME career_check COMMAND careercheck)
# The munch: minomuncher's statistics re-derived over our own records,
# pinned on hand-built games.
add_test(NAME munch_check COMMAND munchcheck)
# The profile history: append, load, order, and the tolerance that lets
# newer builds add keys.
add_test(NAME profile_check COMMAND profilecheck)
# The draft: every temper moves the numbers it claims and no others, the
# roll repeats under a seed and respects the caps, a retune lands on the
# next piece without touching the handling, and a run stops on its quota.
add_test(NAME temper_check COMMAND tempercheck)
# The Forge Road: the stage table's integrity, every override landing in
# the built rules, the boss sides kept honest, the unlock chain, the
# star/slag/Anvil arithmetic, and the save file's round trip.
add_test(NAME campaign_check COMMAND campaigncheck)
if (NOT EMSCRIPTEN)
	# The fight, by hand: every term of the damage, the break gauge at its
	# edge, one imposition at a time, each hunt card, and the foe table's
	# own rules.
	add_test(NAME encounter_check COMMAND encountercheck)
	# The ten-row road and the rings, over hundreds of seeds: what stands on
	# every row, that both ways up are there, and that no rule says what its
	# room says already.
	add_test(NAME road_check COMMAND roadcheck)
	# The whole game through the C door: every command, the refusals, a
	# save carried over a reboot, the frame's layout held against the
	# TypeScript that reads it, and a chapter climbed by a bot.
	add_test(NAME bridge_check COMMAND bridgecheck
		${CMAKE_CURRENT_BINARY_DIR}/bridgecheck-saves
		${CMAKE_CURRENT_SOURCE_DIR}/../web/src/core/types.ts)
	# A won room in a link: the same keys in it come out the same to the
	# frame, nothing of the save moves, and no made-up code opens a room.
	add_test(NAME dare_check COMMAND darecheck
		${CMAKE_CURRENT_BINARY_DIR}/darecheck-saves)
	# The short version of the balance table: enough games to catch a row
	# that broke, not enough to tune one by. Run foe_balance bare for that.
	add_test(NAME foe_balance_check COMMAND foe_balance --check)
endif()
if (SDL2_FOUND)
	# The generated half of the audio, rendered and graded: silence on
	# request, a room that tracks the board, no clipping, a cue pool that
	# steals rather than drops, and byte-identical runs from a fixed start.
	add_test(NAME audio_check COMMAND audiocheck ${CMAKE_CURRENT_SOURCE_DIR}/..)
	set_tests_properties(audio_check PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy")
	# The dead time the shipped handling leaves the player sitting through,
	# in frames: no clear freeze, an instant soft drop, the wall inside a
	# third of a second - and the trainer's numbers still there for anyone
	# who wants them back.
	add_test(NAME feel_check COMMAND feelcheck)
	# The whole window run headlessly under scripted-random input: proves the
	# loop, the drawing and the shutdown hold together with no display.
	add_test(NAME gui_smoke COMMAND forcetris)
	set_tests_properties(gui_smoke PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy;FORCETRIS_SMOKE=2200;FORCETRIS_GUI_CONFIG=${CMAKE_CURRENT_BINARY_DIR}/smoke-gui.cfg;FORCETRIS_REPLAYS=${CMAKE_CURRENT_BINARY_DIR}/smoke-replays;FORCETRIS_HISCORE=${CMAKE_CURRENT_BINARY_DIR};FORCETRIS_PROFILE=${CMAKE_CURRENT_BINARY_DIR}/smoke-profile.dat;FORCETRIS_CAREER=${CMAKE_CURRENT_BINARY_DIR}/smoke-career.dat;FORCETRIS_CAMPAIGN=${CMAKE_CURRENT_BINARY_DIR}/smoke-campaign.dat")
	# The same run in versus mode, ending in the viewer: proves the round is
	# recorded with the bot's side embedded and the two-board viewer draws.
	add_test(NAME gui_smoke_versus COMMAND forcetris)
	set_tests_properties(gui_smoke_versus PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy;FORCETRIS_SMOKE=2200;FORCETRIS_SMOKE_MODE=5;FORCETRIS_SMOKE_VIEW=1;FORCETRIS_GUI_CONFIG=${CMAKE_CURRENT_BINARY_DIR}/smoke-versus-gui.cfg;FORCETRIS_REPLAYS=${CMAKE_CURRENT_BINARY_DIR}/smoke-versus-replays;FORCETRIS_HISCORE=${CMAKE_CURRENT_BINARY_DIR};FORCETRIS_PROFILE=${CMAKE_CURRENT_BINARY_DIR}/smoke-profile.dat;FORCETRIS_CAREER=${CMAKE_CURRENT_BINARY_DIR}/smoke-career.dat;FORCETRIS_CAMPAIGN=${CMAKE_CURRENT_BINARY_DIR}/smoke-campaign.dat")
	# The map run under the masher: set out on chapter one, auto-pick nodes
	# and spoils, fight battles, settle - the whole roguelite loop headless.
	add_test(NAME gui_smoke_run COMMAND forcetris)
	set_tests_properties(gui_smoke_run PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy;FORCETRIS_SMOKE=2200;FORCETRIS_SMOKE_RUN=1;FORCETRIS_GUI_CONFIG=${CMAKE_CURRENT_BINARY_DIR}/smoke-run-gui.cfg;FORCETRIS_REPLAYS=${CMAKE_CURRENT_BINARY_DIR}/smoke-run-replays;FORCETRIS_HISCORE=${CMAKE_CURRENT_BINARY_DIR};FORCETRIS_PROFILE=${CMAKE_CURRENT_BINARY_DIR}/smoke-profile.dat;FORCETRIS_CAREER=${CMAKE_CURRENT_BINARY_DIR}/smoke-career.dat;FORCETRIS_CAMPAIGN=${CMAKE_CURRENT_BINARY_DIR}/smoke-run-campaign.dat")
	# The same loop up the Endless Climb: set out at white heat, ride the
	# ring's map, and prove at least one battle settles - the climb's whole
	# machinery (pool, gatekeeper, scaling, ring advance) turning headless.
	add_test(NAME gui_smoke_endless COMMAND forcetris)
	set_tests_properties(gui_smoke_endless PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy;FORCETRIS_SMOKE=2200;FORCETRIS_SMOKE_ENDLESS=1;FORCETRIS_GUI_CONFIG=${CMAKE_CURRENT_BINARY_DIR}/smoke-endless-gui.cfg;FORCETRIS_REPLAYS=${CMAKE_CURRENT_BINARY_DIR}/smoke-endless-replays;FORCETRIS_HISCORE=${CMAKE_CURRENT_BINARY_DIR};FORCETRIS_PROFILE=${CMAKE_CURRENT_BINARY_DIR}/smoke-profile.dat;FORCETRIS_CAREER=${CMAKE_CURRENT_BINARY_DIR}/smoke-career.dat;FORCETRIS_CAMPAIGN=${CMAKE_CURRENT_BINARY_DIR}/smoke-endless-campaign.dat")

	# The map's two rooms that never fight. The run smoke's player never
	# presses a key, so it loses every battle, so it never leaves the
	# entrance row - which left the forge and the event rooms with no
	# coverage at all. FORCETRIS_SMOKE_STOPS walks a run onto one with a
	# real build and every curse in its hands, and presses what the room
	# offers: the free hand, a melt, a duplicate.
	add_test(NAME gui_smoke_stops COMMAND forcetris)
	set_tests_properties(gui_smoke_stops PROPERTIES ENVIRONMENT
		"SDL_VIDEODRIVER=dummy;SDL_AUDIODRIVER=dummy;FORCETRIS_SMOKE=900;FORCETRIS_SMOKE_RUN=1;FORCETRIS_SMOKE_STOPS=1;FORCETRIS_GUI_CONFIG=${CMAKE_CURRENT_BINARY_DIR}/smoke-stops-gui.cfg;FORCETRIS_REPLAYS=${CMAKE_CURRENT_BINARY_DIR}/smoke-stops-replays;FORCETRIS_HISCORE=${CMAKE_CURRENT_BINARY_DIR};FORCETRIS_PROFILE=${CMAKE_CURRENT_BINARY_DIR}/smoke-profile.dat;FORCETRIS_CAREER=${CMAKE_CURRENT_BINARY_DIR}/smoke-career.dat;FORCETRIS_CAMPAIGN=${CMAKE_CURRENT_BINARY_DIR}/smoke-stops-campaign.dat")
endif()

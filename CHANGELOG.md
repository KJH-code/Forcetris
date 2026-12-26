## pyTetris

#### PyGame implementation of a Tetris clone.

#### Original Version Features:
- Working keyboard-operated menus.
- Basic grid implemented that uses invisible block padding to emulate wall collision, and a simply (although buggy) line clear system in either naive or sticky methods.
- Collision detection between blocks in the grid, and the blocks in the active tetrimino.
- Rotation and tetrimino generation work according to the SRS guideline.
- The active tetrimino can be held and swapped.
- The active tetrimino has a ghost to aid player move prediction.
- Both soft drop and hard drop can be used to make the active tetrimino fall faster.
- The game can be paused (though not during line clearing).
- The game data can be reset and replayed.

#### Repository updates start here:

InDev 0.2.3: 
- Implemented rudimentary scoring system. 
- Fixed bug in cascade clearing where some block domains did not fall when they should.
- Fixed bug in line clearing that caused block domains to fall "through" each other when they should not.

InDev 0.2.4: 
- Fixed bug where rotating a piece allowed players to suspend it indefinitely.
- Fixed bug where I piece still caused crashes when wall-kicked from the right side due to block iteration order by padding the right side by one more.
- Made game speed consistent per frame, and reduced the number of unnecessary calls made.
- Fixed scoring system bugs.

InDev 0.2.5:
- The player can now lose properly when the block stack fills up all the way.
- Rebalanced the score values to more closely resemble Tetris standards.
- Implemented Delayed Auto-Shifting.
- Streamlined the running code, making it more readable and efficient.

InDev 0.2.6:
- Implemented tetrimino spawn delay.
- Allowed DAS to charge during spawn delay.
- Fixed bug that caused ghost to lag behind the active tetrimino by one frame.

InDev 0.2.7:
- Allowed swapping held piece during spawn delay.
- Fixed bug where the tetrimino did not evaluate properly after spawn delay.
- Soft locking time increased to normal locking time.
- Rebalanced tetrises to be more point-worthy and chains less point-worthy.

InDev 0.2.8:
- Fixed bug where pressing hard dropping during spawn delay caused a premature loss.
- Fixed bug where soft drop lock delay did not work as intended.
- Implemented rudimentary Timed mode.
- Fixed a bug where DAS would not charge if the key was held before the old piece was dropped.

InDev 0.2.9:
- Fixed display error during line clear due to outdated code.
- Optimized code for readability (again), especially with regards to score tracking.
- Timed mode is now faster than Free mode in pacing.
- Added up key as quick clockwise rotate shortcut.

# pyTetris Alpha

Alpha 1.0.0:
- Implemented Arcade mode. Levels and rising difficulty rely on the number of lines cleared by the player.
- Implemented Timed mode. Fixed a bug where DAS would cause a piece to be suspended while in contact with another block in this mode.
- The older mode has been renamed Free mode and can be played for casual Tetris.
- Removed redundant display code at shapes.py and replaced it with an optimized display function.
- Updated grid texture.
- Fixed bug where pausing would cause a falling block to not lock.
- Fixed bug where garbage lines would be subject to cascading gravity.

Alpha 1.1.0:
- Rebalanced score values and score calculation to avoid line clear score errors.
- Allowed no-kick T-spins to be rewarded with a bonus score multiplier.
- Rescaled levels in arcade mode to reduce the overall number of lines required to get to maximum level.
- Garbage lines now spawn periodically at level 128, and will spawn faster at level 256. (Previously, they only spawned at level 256)
- Wall kick and Arcade difficulty tables have been reworked for readability.
- Arcade difficulty now scales linearly with level up to its maximum.
- Enabled Left Control to rotate counter-clockwise.
- Optimized PositionedSurface and Grid code, laying groundwork for performance improvements.
- Game now automatically pauses when the window loses focus.
- Added a Tetris theme remix to be played in-game.
- Added a placeholder playing field texture to complement the rudimentary HUD design.

Alpha 1.1.2:
- Moved to python 3.x syntax.
- Optimized base class code, creating FreeSprite from PositionedSurface (inheriting from pygame.sprite.Sprite but with the same functionality), making it easier to add new features and implement animation via the AnimatedSprite class.
- Improved line-clear performance and made Grid class code more readable.
- Fixed a bug where the textures would mess up during line clearing.
- Fixed arcade mode level bugs.

Alpha 1.1.4:
- Fixed a bug where the line clearing would cause an infinite loop on sticky but not cascade clearing.
- Enabled pausing during line clear, turning Grid.clear_lines() into a generator, and optimizing its code in relation to the User object.
- Replaced obsolete syntax.
- Updated menu logic.

Alpha 1.1.5:
- Moved main program function into main game object in an attempt to implement the game in an object-oriented manner.
- Updated the menu-switch system such that it now uses eval() to simplify the running loop code tremendously.
- Fixed menu methods and attribute names for both efficiency and logical sense.
- Made render_text its own function, and changed all color references into hexstrings.
- Fixed ghost textures for increased visibility.

Alpha 1.1.6:
- Improved handling of scorefile reading/writing, fixed all (explored) bugs that caused crashes as a result of reading missing and invalid score files. This makes use of a context manager object.
- Fully updated syntax to Python 3.x as of the fixed file byte handling.
- Allowed numbers to be entered into score names.

Alpha 1.1.7:
- More OOP-style refactoring.
- Added a ClearSprite that performs the line clearing animation.
- Fixed the gravity timers being longer by one extra frame.
- Allowed freeshape to update after gravity ticks, fixing the longstanding DAS-related "sticky" bug.

Alpha 1.1.8:
- Increased score payout for twists and combos, and fixed an error in the math for Timed Mode's score multiplier.
- Fixed an error resulting from defining a rich comparison but no hash for Shape objects.
- Updated context managers to work more generally, and started on user-defined game settings/configuration.
- Updated repository layout to be easier to navigate.
- Added a -d option so that debug mode can be manually activated.

Alpha 1.1.9:
- Partially mplemented a logging feature.
- Made optimizations to some slow and difficult to read parts in the file handling code.

Alpha 1.2.0: (to be worked on)
- Add new textures for score, main, and game menus
- Add help menu and settings menu

V2 (renewal):
- The game in the browser is a new app: React over the same C++ core, built to WebAssembly.
- Fights are staged in 3D, or flat in 2D: pick one in the settings. Devices that cannot keep up with 3D get 2D by themselves.
- Every fight room holds a foe. Clearing lines strikes it, it shows its next move and how long until it comes, and a heavy blow can be broken while it is winding up.
- Foes react to what happens on the board, and their iron comes apart as they are hurt.
- Ten new Hunt cards. "Every twist" now adds damage to spins.
- Korean and English, following the device. The whole climb plays on a keyboard or by touch.
- The first room teaches the keys by being played. No tutorial page.
- Rising rooms start to rise after fifteen seconds instead of after 640 lines, and oils can be bought from the map.
- Holding one direction while tapping the other goes on in the held direction, without a stray step.
- Saves from the older browser build carry on. Handling settings start afresh.

V2, the fights:
- The road has a blaze: a room won easily makes the next one harder and pay more, a room lost makes it milder.
- Bosses last, and change shape and habits as each shell comes off. A heavy blow broken brings the foe to its knees for double damage.
- Cards show what they do: burns and cracks stay on the foe, and a plate says which card just worked and by how much.

V2, the long chapter:
- A chapter is ten rows, with a watch half way that nobody gets round and a rest behind it. Climbs begun on six rows end on six rows.
- Four new kinds of room: elites, who pay two cards; rushes of five; time bombs; and vaults, which cannot be lost.
- Ten rules a room can have, from "spins only" to one lantern in the dark.
- The three chapters look and sound different: a yard in the rain, a forge at work and the inside of the heart, each with something that strikes the foe every twenty-five seconds.
- Each chapter has its own arrangement of the old tune, and its bosses another layer on top. `web/scripts/build-music.py` plays them.

V2, the weapons:
- A climb is set out on with one of four weapons, each with its own way of being good: the hammer breaks big blows, the awl loves spins and goes through shields, the chain grows with the combo, the torch sets fire. Each strikes in its own way, in 3D and in 2D, and sounds like it.
- A room won can be sent to a friend as a link: the same room, the same pieces, the same cards, and your record to beat. There is no server, and nothing of the friend's own climb is touched.
- Keys pressed right behind a drop are no longer lost, nothing that explodes stops the piece in your hands, and the three handling presets are quicker.
- The third star of a fight is for never being hit by a smash. Breaking it does that, and so does killing the foe first.
- Vaults have three layers, each thicker than the last, and take real work to empty.
- A battle log can be switched on in the settings: a whole climb, key by key, as a file to hand over with a complaint. It is offered where the climb ends and sent nowhere, and `web/scripts/replay.mjs` plays it over again.

V2, the hands:
- A key works in the very millisecond it is pressed in instead of at the next of fifty frames a second, and a held one moves on a clock of milliseconds as well.
- A piece on the floor gets its time back for every move and turn, twenty times over. Holding swaps a piece for one of the same shape, too.
- The deep stage notices a graphics card that has fallen behind, and draws fewer pixels before the hands feel it.
- The curses that turn or jam the hold box sit on it and flare up when they strike.
- Holding out in Quick Play ends: every row that comes up brings the next one a little sooner.
- Large sums on the anvil stay on one line.

V2, the band:
- New music, industrial and metal: anvils, two guitars and a drum kit. The menus and the first chapter still have the folk tune in them, with a chorus of our own on top; the second and third chapters have songs that are new altogether.
- Every song has another layer that comes in for a boss, and grows with every shell that breaks. Quick games are played with all of it.

V2, the menus:
- Beside the 3D stage the menus are 3D as well. The name over the front door is cast iron hung before the metal, plates and buttons are as thick as they look and go down when pressed, and the foes on the map and after a fight are the ones from the hall: alive, and looking at whoever points at them.
- In a fight the plates have an edge and catch the light too, and the bars are round.
- An event is no longer a picture on a wall. The cart, the box, the spark and the trough stand in the hall.
- Beside the 2D stage everything is as flat as it was.

V2, tablets:
- The keys can be bound on a tablet as well, and on a phone from the first key that is pressed. They used to be shown only beside a mouse.
- A keyboard that does not say which key was pressed is understood all the same, with a Korean layout on too.

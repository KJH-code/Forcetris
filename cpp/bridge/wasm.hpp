// The C door into the game; see docs/RENEWAL.md section 4.
#pragma once

extern "C" {

int fc_boot (const char* root, unsigned seed);
const char* fc_call (const char* json);
void fc_key (int key, int down);
void fc_carry (int key);
int fc_run (int ms);
int fc_tick (int frames);
const int* fc_frame (void);
const char* fc_layout (void);
const char* fc_events (void);

}

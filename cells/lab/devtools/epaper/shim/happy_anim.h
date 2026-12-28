/* In place of the SDK's avatar/happy_anim.h: its Jollybot character is not under the SDK's Apache License,
 * so the lab draws a stand-in of its own, the same size (devtools/epaper-core.mjs makes it). */
#pragma once
#include <stdint.h>
#define HAPPY_ANIM_WIDTH 56
#define HAPPY_ANIM_HEIGHT 59
#define HAPPY_ANIM_FRAMES 1
extern const uint16_t happy_anim_palette[];
extern const uint8_t happy_anim_frames[HAPPY_ANIM_FRAMES][HAPPY_ANIM_HEIGHT * HAPPY_ANIM_WIDTH];

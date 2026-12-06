/* The simulator's view of the reader: flat buffers JavaScript can read.
 *
 * Readings arrive in the BMI270's own sensor frame, as the device and its
 * captures have them. The firmware's board mapping (board.h) turns them into
 * the screen frame before the reader sees them, exactly as main.c does, with
 * a mount that can be set like USB `reader mount`. */
#include "afterword.h"
#include "board.h"

static float accel_in[3], gyro_in[3], state_out[10];
static aw_frame_t frame_out;
static int mount = TACTILE_IMU_QUARTER_TURNS;

float *sim_accel(void) { return accel_in; }
float *sim_gyro(void) { return gyro_in; }
aw_frame_t *sim_frame(void) { return &frame_out; }
float *sim_state(void) { return state_out; }
int sim_frame_field(void) { return (int)sizeof(frame_out.word); }
int sim_board_mount(void) { return TACTILE_IMU_QUARTER_TURNS; }
void sim_set_mount(int quarter_turns) { mount = quarter_turns & 3; aw_recentre(); }
int sim_mount(void) { return mount; }

static void publish(void) {
    aw_state_t s;
    aw_frame(&frame_out);
    aw_state(&s);
    state_out[0] = s.roll_radians;
    state_out[1] = s.pitch_radians;
    state_out[2] = s.rate_multiplier;
    state_out[3] = s.orientation_ready;
    state_out[4] = s.dial_active;
    state_out[5] = s.text_rotation_radians;
    state_out[6] = frame_out.text_rotation_degrees;
    state_out[7] = (float)s.word_index;
    state_out[8] = (float)aw_fixation_index(frame_out.word);
    state_out[9] = (float)mount;
}

void sim_init(int pace_ms, int invert_roll, int quarter_turns, uint32_t now) {
    mount = quarter_turns & 3;
    aw_init(pace_ms, invert_roll, now);
    publish();
}

void sim_tick(uint32_t now, int live) {
    float a[3], g[3];
    tactile_imu_to_screen(accel_in, a, mount);
    tactile_imu_to_screen(gyro_in, g, mount);
    aw_tick(now, a, g, live);
    publish();
}

void sim_recentre(void) { aw_recentre(); publish(); }
void sim_print_unused(void) {}

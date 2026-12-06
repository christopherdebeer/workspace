/* Native driver for the parity check: one "now ax ay az wx wy wz" (sensor
 * frame) per line in, one "word|status|hint|rate|rotation|ready" per line out. */
#include "afterword.h"
#include <stdio.h>

float *sim_accel(void);
float *sim_gyro(void);
float *sim_state(void);
aw_frame_t *sim_frame(void);
int sim_board_mount(void);
void sim_init(int, int, int, uint32_t);
void sim_tick(uint32_t, int);

int main(void) {
    sim_init(440, 0, sim_board_mount(), 0);
    unsigned now;
    float *a = sim_accel(), *w = sim_gyro();
    while (scanf("%u %f %f %f %f %f %f", &now, &a[0], &a[1], &a[2], &w[0], &w[1], &w[2]) == 7) {
        sim_tick(now, 1);
        aw_frame_t *f = sim_frame();
        float *s = sim_state();
        printf("%s|%s|%s|%.4f|%.2f|%d\n", f->word, f->status, f->hint, s[2], s[6], (int)s[3]);
    }
    return 0;
}

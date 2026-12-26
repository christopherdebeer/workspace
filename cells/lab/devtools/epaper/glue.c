/* The board around the port's screen code: an ESP32's clock, task and pins, the AXP2101 that powers the
 * panel, and the panel itself, modelled where the driver touches it, at the wires.
 *
 * epaper_status.c (Meta's status screen) and epd_169er2.c (the port's driver) are compiled unchanged. The
 * driver bit-bangs each command into the two controllers below, which only show what they were properly sent:
 * powered, switched on, and with a whole frame each. So a wrong split, order or chip select shows up here as it
 * would on the glass. What the panel answers (temperature, OTP bytes, how long it is busy) is made up, or taken
 * from Waveshare's figures; it is the driver's behaviour that is real, not the panel's.
 *
 * Time is virtual: delays and busy waits advance a clock and return at once. The page plays the events back. */
#include <stdbool.h>
#include <stdint.h>
#include <string.h>
#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "esp_heap_caps.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "led_status.h"
#include "stack_monitor.h"
#include "link_pairing.h"

enum { W = 400, H = 400, HALF = W / 4 * H };
enum { BUSY = 6, RST, DC, CS0, CS1, SCLK, MOSI, MS };          /* GPIO 6…13, as the board is wired */
enum { REFRESH_MS = 18000 };                                    /* the panel datasheet, 25 °C; full refresh only */

/* ---- what happened, for the page ---- */
enum { EV_REFRESH = 1, EV_PROMPT_ON, EV_PROMPT_OFF, EV_FAULT };
enum { F_NO_POWER = 1, F_NOT_ON, F_SHORT_FRAME, F_BAD_OTP, F_OVERRUN };
static int events[128][3], event_count;
static int64_t now_us;
static void event(int kind, int arg) {
    if (event_count < 128) { events[event_count][0] = kind; events[event_count][1] = (int)(now_us / 1000); events[event_count++][2] = arg; }
}
int *sim_events(void) { return &events[0][0]; }
int sim_event_count(void) { return event_count; }
void sim_clear_events(void) { event_count = 0; }
int sim_now(void) { return (int)(now_us / 1000); }

/* ---- the panel: two controllers on shared wires ---- */
static const uint8_t OTP_PWR[5] = {0x1D, 0x3F, 0x2A, 0x2A, 0x31};
enum { OTP_VCOM = 0x1C, TEMPERATURE = 24 };
static struct controller {
    uint8_t cmd, shift, out, ram[HALF], pwr[6];
    int bits, args, reads, filled, vcom;
    bool on;
} chip[2];
static uint8_t level[64], visible[W * H], axp[256];
static bool mosi_in, unplugged;
static int64_t busy_until;
static int refreshes, wire_bytes;
uint8_t *sim_visible(void) { return visible; }
int sim_refreshes(void) { return refreshes; }
int sim_wire_bytes(void) { return wire_bytes; }
void sim_unplug(int yes) { unplugged = yes; }
static bool powered(void) { return axp[0x90] & 2; }              /* ALDO2 */
static void busy(int ms) { int64_t t = now_us + ms * 1000LL; if (t > busy_until) busy_until = t; }

static uint8_t answer(struct controller *c) {
    int n = c->reads++;
    if (c->cmd == 0x40) return n == 0 ? TEMPERATURE : 0;
    if (c->cmd == 0xF0) return n == 208 ? OTP_VCOM : 0;         /* a dummy read, then the table */
    if (c->cmd == 0x94) return n >= 1 && n <= 5 ? OTP_PWR[n - 1] : 0;
    return 0;
}

static bool same(const uint8_t *a, const uint8_t *b, int n) { while (n--) if (*a++ != *b++) return false; return true; }
static void refresh(void) {
    int fault = !powered() ? F_NO_POWER : !chip[0].on || !chip[1].on ? F_NOT_ON
              : chip[0].filled != HALF || chip[1].filled != HALF ? F_SHORT_FRAME
              : chip[0].vcom != OTP_VCOM || chip[0].pwr[0] != 0x0F || !same(chip[0].pwr + 1, OTP_PWR, 5) ? F_BAD_OTP : 0;
    event(EV_REFRESH, 0);
    busy(REFRESH_MS);
    if (fault) { event(EV_FAULT, fault); return; }
    /* The first chip drives the odd columns, the second the even: Waveshare's split, put back together. */
    for (int y = 0; y < H; y++) for (int i = 0; i < W / 4; i++) {
        uint8_t odd = chip[0].ram[y * W / 4 + i], even = chip[1].ram[y * W / 4 + i], *p = visible + y * W + i * 4;
        p[0] = even >> 4; p[1] = odd >> 4; p[2] = even & 15; p[3] = odd & 15;
    }
    refreshes++;
}

static void command(int k, uint8_t b) {
    struct controller *c = &chip[k];
    c->cmd = b; c->args = c->reads = 0;
    if (b == 0x04) { c->on = powered(); busy(60); }
    else if (b == 0x10) c->filled = 0;
    else if (b == 0x40) busy(20);
}
static void data(int k, uint8_t b) {
    struct controller *c = &chip[k];
    int n = c->args++;
    if (c->cmd == 0x10) { if (c->filled < HALF) c->ram[c->filled++] = b; else event(EV_FAULT, F_OVERRUN); }
    else if (c->cmd == 0x01 && n < 6) c->pwr[n] = b;
    else if (c->cmd == 0x82) c->vcom = b;
    else if (c->cmd == 0x02) { c->on = false; busy(60); }
    else if (c->cmd == 0x12 && k == 1) refresh();               /* broadcast: the second chip hears it last */
}

static void edge(int k) {
    struct controller *c = &chip[k];
    if (mosi_in) { c->bits = (c->bits + 1) & 7; return; }
    c->shift = (uint8_t)(c->shift << 1 | level[MOSI]);
    if (++c->bits < 8) return;
    c->bits = 0; wire_bytes++;
    if (level[DC]) data(k, c->shift); else command(k, c->shift);
}

esp_err_t gpio_config(const gpio_config_t *c) { (void)c; return ESP_OK; }
esp_err_t gpio_set_direction(int pin, gpio_mode_t mode) { if (pin == MOSI) mosi_in = mode == GPIO_MODE_INPUT; return ESP_OK; }
esp_err_t gpio_set_level(int pin, uint32_t v) {
    bool rise = v && !level[pin], fall = !v && level[pin];
    level[pin] = v != 0;
    if (unplugged) return ESP_OK;
    if (pin == SCLK && rise) { for (int k = 0; k < 2; k++) if (!level[CS0 + k]) edge(k); }
    else if ((pin == CS0 || pin == CS1) && fall) chip[pin - CS0].bits = 0;
    else if (pin == RST && fall) { for (int k = 0; k < 2; k++) { chip[k].on = false; chip[k].bits = 0; } busy(20); }
    return ESP_OK;
}
int gpio_get_level(int pin) {
    if (pin == BUSY) return unplugged || now_us >= busy_until;  /* low while busy; pulled up with no panel */
    if (pin == MOSI && mosi_in && !unplugged) for (int k = 0; k < 2; k++) if (!level[CS0 + k]) {
        if (chip[k].bits == 0) chip[k].out = answer(&chip[k]);
        return chip[k].out >> (7 - chip[k].bits) & 1;
    }
    return level[pin];
}

/* ---- the AXP2101, on I2C ---- */
struct sim_i2c { int unused; };
static struct sim_i2c bus;
static bool bus_up;
esp_err_t i2c_master_get_bus_handle(int port, i2c_master_bus_handle_t *out) { (void)port; if (!bus_up) return ESP_ERR_INVALID_STATE; *out = &bus; return ESP_OK; }
esp_err_t i2c_new_master_bus(const i2c_master_bus_config_t *c, i2c_master_bus_handle_t *out) { (void)c; bus_up = true; *out = &bus; return ESP_OK; }
esp_err_t i2c_master_bus_add_device(i2c_master_bus_handle_t b, const i2c_device_config_t *c, i2c_master_dev_handle_t *out) { if (c->device_address != 0x34) return ESP_ERR_NOT_FOUND; *out = b; return ESP_OK; }
esp_err_t i2c_master_transmit(i2c_master_dev_handle_t d, const uint8_t *b, size_t n, int ms) { (void)d; (void)ms; if (n == 2) axp[b[0]] = b[1]; return ESP_OK; }
esp_err_t i2c_master_transmit_receive(i2c_master_dev_handle_t d, const uint8_t *w, size_t nw, uint8_t *r, size_t nr, int ms) { (void)d; (void)nw; (void)ms; for (size_t i = 0; i < nr; i++) r[i] = axp[(uint8_t)(w[0] + i)]; return ESP_OK; }

/* ---- ESP-IDF and FreeRTOS, for one task ---- */
int64_t esp_timer_get_time(void) { return now_us; }
void esp_rom_delay_us(uint32_t us) { now_us += us; }
void vTaskDelay(TickType_t t) { now_us += (int64_t)t * 1000; }
const char *esp_err_to_name(esp_err_t e) { return e == ESP_OK ? "ESP_OK" : e == ESP_ERR_TIMEOUT ? "ESP_ERR_TIMEOUT" : e == ESP_ERR_NO_MEM ? "ESP_ERR_NO_MEM" : e == ESP_ERR_INVALID_STATE ? "ESP_ERR_INVALID_STATE" : "ESP_FAIL"; }
static uint8_t heap[600 * 1024] __attribute__((aligned(16)));
static size_t heap_used;
void *heap_caps_malloc(size_t n, unsigned caps) { (void)caps; n = (n + 15) & ~(size_t)15; if (heap_used + n > sizeof(heap)) return NULL; void *p = heap + heap_used; heap_used += n; return p; }
void *heap_caps_calloc(size_t n, size_t s, unsigned caps) { void *p = heap_caps_malloc(n * s, caps); if (p) memset(p, 0, n * s); return p; }
SemaphoreHandle_t xSemaphoreCreateMutex(void) { static int one; return &one; }
void stack_monitor_poll(stack_monitor_t *s) { (void)s; }

static TaskFunction_t task;
static int notes;
extern _Noreturn void sim_idle(int ms);                         /* the host throws: the task is asleep */
BaseType_t xTaskCreate(TaskFunction_t f, const char *n, uint32_t st, void *a, int p, TaskHandle_t *out) { (void)n; (void)st; (void)a; (void)p; task = f; *out = &task; return pdPASS; }
void xTaskNotifyGive(TaskHandle_t t) { (void)t; notes++; }
uint32_t ulTaskNotifyTake(BaseType_t clear, TickType_t ticks) {
    (void)clear;
    if (notes) { uint32_t n = (uint32_t)notes; notes = 0; return n; }
    if (ticks == 1500) { now_us += 1500000; return 0; }         /* STATUS_SETTLE_MS, with nothing more to come */
    sim_idle(ticks == portMAX_DELAY ? -1 : (int)ticks);
}
int sim_pending(void) { return notes; }
void sim_wake(void) { notes++; }
void sim_task(void) { task(NULL); }

/* ---- pairing: only what the screen tells it ---- */
static bool armed;
static uint32_t epoch;
void link_pairing_set_late_prompt(void) {}
bool link_pairing_confirmation_armed(void) { return armed; }
uint32_t link_pairing_prompt_epoch(void) { return epoch; }
void link_pairing_prompt_presented_at(uint32_t e) { if (e == epoch) event(EV_PROMPT_ON, 0); }
void link_pairing_prompt_hidden(void) { epoch++; event(EV_PROMPT_OFF, 0); }

/* ---- the page's way in ---- */
static uint16_t rows[W * 20];
static char text[64];
uint16_t *sim_rows(void) { return rows; }
char *sim_text(void) { return text; }
int sim_boot(void) { memset(level, 1, sizeof(level)); memset(visible, 1, sizeof(visible)); return led_status_init(); }
void sim_state(int s) { armed = s == LED_STATE_PAIRING_CONFIRM_REQUIRED; led_status_set_state((led_state_t)s); }
void sim_title(void) { led_status_set_title(text); }
int sim_draw_rows(int y, int n) { return led_status_draw_rect(0, y, W, n, rows); }
int sim_draw_done(void) { return led_status_draw_done(); }
void sim_show_status(void) { led_status_show_animation(); }
int sim_says_round(void) { return led_status_display_round(); }

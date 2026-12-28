#pragma once
#include <stdio.h>
#include "esp_err.h"
#define ESP_LOGI(tag, f, ...) ((void)(tag), printf("I " f, ##__VA_ARGS__))
#define ESP_LOGW(tag, f, ...) ((void)(tag), printf("W " f, ##__VA_ARGS__))
#define ESP_LOGE(tag, f, ...) ((void)(tag), printf("E " f, ##__VA_ARGS__))

#pragma once
#if __has_include("local_config.h")
#include "local_config.h"
#endif
#ifndef WIFI_SSID
#define WIFI_SSID "Wokwi-GUEST"
#endif
#ifndef WIFI_PASSWORD
#define WIFI_PASSWORD ""
#endif
#ifndef MQTT_HOST
#define MQTT_HOST "host.wokwi.internal"
#endif
#ifndef MQTT_PORT
#define MQTT_PORT 1883
#endif
#define MQTT_PREFIX "parking/17"
#ifndef HEARTBEAT_MS
#define HEARTBEAT_MS 1000
#endif
constexpr unsigned long PLACE_TIMEOUT_MS = 7000;

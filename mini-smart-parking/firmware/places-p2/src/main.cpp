#include <Arduino.h>
#include "credentials.h"
#include <WiFi.h>
#include "../../common/config.h"

// Une carte par place, avec son propre client MQTT.
const char* PLACE = "P2";
const char* CLIENT_ID = "places-17-P2";
const char* TOPIC = MQTT_PREFIX "/places/P2/state";
const int TRIG = 19;
const int ECHO = 23;
const int LED_G = 32;
const int LED_R = 33;

// Lecture du capteur, commande des LED et publication MQTT.
#include "../../common/place.h"

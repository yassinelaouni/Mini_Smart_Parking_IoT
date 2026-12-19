#include <Arduino.h>
#include "credentials.h"
#include <WiFi.h>
#include "../../common/config.h"

// Une carte par place, avec son propre client MQTT.
const char* PLACE = "P1";
const char* CLIENT_ID = "places-17-P1";
const char* TOPIC = MQTT_PREFIX "/places/P1/state";
const int TRIG = 5;
const int ECHO = 18;
const int LED_G = 26;
const int LED_R = 27;

// Lecture du capteur, commande des LED et publication MQTT.
#include "../../common/place.h"

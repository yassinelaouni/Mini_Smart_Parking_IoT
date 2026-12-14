#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "../../common/config.h"  // Wi-Fi et adresse du broker du PC Fog

// Indice 0 = P1, indice 1 = P2 (voir diagram.json).
const int TRIG[2]  = {5, 19};
const int ECHO[2]  = {18, 23};
const int LED_R[2] = {27, 33};
const int LED_G[2] = {26, 32};
const int THRESHOLD_CM = 50;
const char* TOPIC[2] = {
  MQTT_PREFIX "/places/P1/state",
  MQTT_PREFIX "/places/P2/state"
};

WiFiClient wifi;
PubSubClient mqtt(wifi);

enum Etat { HORS_LIGNE, LIBRE, OCCUPEE };
const char* ETAT_TEXT[] = {"HORS_LIGNE", "LIBRE", "OCCUPEE"};
Etat placeState[2] = {HORS_LIGNE, HORS_LIGNE};
Etat pending[2] = {HORS_LIGNE, HORS_LIGNE};
int pendingCount[2] = {0, 0};
float distanceCm[2] = {0, 0};

float readCm(int i) {
  digitalWrite(TRIG[i], LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG[i], HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG[i], LOW);
  unsigned long duration = pulseIn(ECHO[i], HIGH, 30000);
  return duration / 58.0f;  // 0 si aucun echo
}

void setLeds(int i) {
  digitalWrite(LED_G[i], placeState[i] == LIBRE);
  if (placeState[i] == HORS_LIGNE)
    digitalWrite(LED_R[i], (millis() / 400) % 2);  // rouge clignotant
  else
    digitalWrite(LED_R[i], placeState[i] == OCCUPEE);
}

void publishState(int i) {
  StaticJsonDocument<128> doc;
  doc["etat"] = ETAT_TEXT[placeState[i]];
  if (placeState[i] == HORS_LIGNE) {
    doc["distance"] = nullptr;
  } else {
    doc["distance"] = roundf(distanceCm[i] * 10) / 10;
  }

  char payload[128];
  serializeJson(doc, payload);
  mqtt.publish(TOPIC[i], payload, false);
}

// Une mesure hors plage indique un capteur indisponible.
Etat classifyDistance(float cm) {
  if (cm < 2 || cm > 400) return HORS_LIGNE;
  if (cm < THRESHOLD_CM) return OCCUPEE;
  return LIBRE;
}

// Confirmer un changement après trois lectures consécutives.
bool updatePlace(int i) {
  float cm = readCm(i);
  Etat measured = classifyDistance(cm);
  if (measured == placeState[i]) {
    distanceCm[i] = cm;
    pendingCount[i] = 0;
    return false;
  }

  if (measured != pending[i]) {
    pending[i] = measured;
    pendingCount[i] = 0;
  }
  pendingCount[i]++;
  if (pendingCount[i] < 3) return false;

  placeState[i] = measured;
  distanceCm[i] = cm;
  pendingCount[i] = 0;
  Serial.printf("P%d -> %s\n", i + 1, ETAT_TEXT[measured]);
  return true;
}

void connectMqtt() {
  static unsigned long lastAttempt = 0;
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - lastAttempt < 2000) return;

  lastAttempt = millis();
  if (mqtt.connect("places-17")) Serial.println("MQTT connecte");
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 2; i++) {
    pinMode(TRIG[i], OUTPUT);
    pinMode(ECHO[i], INPUT);
    pinMode(LED_R[i], OUTPUT);
    pinMode(LED_G[i], OUTPUT);
  }
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setSocketTimeout(1);
}

void loop() {
  connectMqtt();
  mqtt.loop();

  // Le Fog attend un message regulier, meme si aucune voiture ne bouge.
  static unsigned long lastPublish = 0;
  bool heartbeat = mqtt.connected() && millis() - lastPublish >= HEARTBEAT_MS;
  if (heartbeat) lastPublish = millis();

  for (int i = 0; i < 2; i++) {
    bool changed = updatePlace(i);
    setLeds(i);
    if (mqtt.connected() && (changed || heartbeat)) publishState(i);
    delay(100);  // alterner les capteurs pour eviter les echos croises
  }
}

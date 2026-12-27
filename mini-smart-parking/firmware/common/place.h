#pragma once
#include "config.h"
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

const int THRESHOLD_CM = 50;

WiFiClient wifi;
PubSubClient mqtt(wifi);

enum Etat { HORS_LIGNE, LIBRE, OCCUPEE };
const char* ETAT_TEXT[] = {"HORS_LIGNE", "LIBRE", "OCCUPEE"};
Etat placeState = HORS_LIGNE;
Etat pending = HORS_LIGNE;
int pendingCount = 0;
float distanceCm = 0;

float readCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long duration = pulseIn(ECHO, HIGH, 30000);
  return duration / 58.0f;  // 0 si aucun echo
}

void setLeds() {
  digitalWrite(LED_G, placeState == LIBRE);
  if (placeState == HORS_LIGNE)
    digitalWrite(LED_R, (millis() / 400) % 2);  // rouge clignotant
  else
    digitalWrite(LED_R, placeState == OCCUPEE);
}

void publishState() {
  StaticJsonDocument<128> doc;
  doc["etat"] = ETAT_TEXT[placeState];
  if (placeState == HORS_LIGNE) {
    doc["distance"] = nullptr;
  } else {
    doc["distance"] = roundf(distanceCm * 10) / 10;
  }

  char payload[128];
  serializeJson(doc, payload);
  mqtt.publish(TOPIC, payload, true);
}

// Une mesure hors plage indique un capteur indisponible.
Etat classifyDistance(float cm) {
  if (cm < 2 || cm > 400) return HORS_LIGNE; //Validation W anti rebond
  if (cm < THRESHOLD_CM) return OCCUPEE;
  return LIBRE;
}

// Confirmer un changement aprÃ¨s trois lectures consÃ©cutives.
bool updatePlace() {
  float cm = readCm();
  Etat measured = classifyDistance(cm);
  if (measured == placeState) {
    distanceCm = cm;
    pendingCount = 0;
    return false;
  }

  if (measured != pending) {
    pending = measured; // W anti rebond 
    pendingCount = 0;
  }
  pendingCount++;
  if (pendingCount < 3) return false;

  placeState = measured;
  distanceCm = cm;
  pendingCount = 0;
  Serial.printf("%s -> %s\n", PLACE, ETAT_TEXT[measured]);
  return true;
}

void connectMqtt() {
  static unsigned long lastAttempt = 0;
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - lastAttempt < 2000) return;

  lastAttempt = millis();
  const char* offline = R"({"etat":"HORS_LIGNE","distance":null})";
  if (mqtt.connect(CLIENT_ID, PLACE, MQTT_SECRET, TOPIC, 1, true, offline)) {
    Serial.println("MQTT connecte");
    publishState();
  } else Serial.printf("Erreur MQTT %d\n", mqtt.state());
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(LED_R, OUTPUT);
  pinMode(LED_G, OUTPUT);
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

  bool changed = updatePlace();
  setLeds();
  if (mqtt.connected() && (changed || heartbeat)) publishState();
  delay(200);
}

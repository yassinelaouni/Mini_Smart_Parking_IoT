#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "../../common/config.h"

struct Spot { const char* id; int trig; int echo; int green; int red; bool occupied; bool valid; float cm; };
Spot spots[] = {{"P17-1", 5, 18, 26, 27, false, false, 0}, {"P17-2", 19, 23, 32, 33, false, false, 0}};
WiFiClient network;
PubSubClient mqtt(network);
unsigned long lastAttempt = 0, lastMeasure = 0, lastPublish = 0;
String clientId;

void measure(Spot& spot) {
  digitalWrite(spot.trig, LOW); delayMicroseconds(2);
  digitalWrite(spot.trig, HIGH); delayMicroseconds(10); digitalWrite(spot.trig, LOW);
  unsigned long duration = pulseIn(spot.echo, HIGH, 30000);
  spot.cm = duration / 58.0f;
  spot.valid = duration != 0 && spot.cm >= 2 && spot.cm <= 400;
  if (spot.valid) {
    if (spot.cm < 45) spot.occupied = true;
    else if (spot.cm > 55) spot.occupied = false; // hysteresis avoids LED chatter
  }
}
void publishSpots() {
  for (const auto& spot : spots) {
    StaticJsonDocument<192> doc;
    doc["etat"] = !spot.valid ? "HORS_LIGNE" : spot.occupied ? "OCCUPEE" : "LIBRE";
    if (spot.valid) doc["distance"] = roundf(spot.cm * 10) / 10; else doc["distance"] = nullptr;
    char payload[192]; serializeJson(doc, payload);
    String topic = String(MQTT_PREFIX) + "/places/" + spot.id + "/state";
    mqtt.publish(topic.c_str(), payload, false);
    Serial.printf("%s %s\n", spot.id, payload);
  }
}
void setup() {
  Serial.begin(115200);
  clientId = "places-17-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  for (auto& spot : spots) { pinMode(spot.trig, OUTPUT); pinMode(spot.echo, INPUT); pinMode(spot.green, OUTPUT); pinMode(spot.red, OUTPUT); }
  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT); mqtt.setSocketTimeout(1); mqtt.setKeepAlive(5);
}
void loop() {
  const unsigned long now = millis();
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected() && now - lastAttempt > 2000) {
    lastAttempt = now; if (mqtt.connect(clientId.c_str())) publishSpots();
  }
  mqtt.loop();
  if (now - lastMeasure >= 500) {
    lastMeasure = now;
    for (auto& spot : spots) { measure(spot); delay(40); } // separate ultrasonic pings
  }
  for (const auto& spot : spots) {
    digitalWrite(spot.green, spot.valid && !spot.occupied ? HIGH : LOW);
    digitalWrite(spot.red, spot.valid ? (spot.occupied ? HIGH : LOW) : ((now / 400) % 2 ? HIGH : LOW));
  }
  if (mqtt.connected() && now - lastPublish >= HEARTBEAT_MS) { lastPublish = now; publishSpots(); }
  delay(2);
}

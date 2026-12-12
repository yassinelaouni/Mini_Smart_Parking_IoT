#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <SPI.h>
#include <MFRC522.h>
#include "../../common/config.h"

constexpr int SERVO_PIN = 13, GREEN_PIN = 26, RED_PIN = 27;
WiFiClient network;
PubSubClient mqtt(network);
LiquidCrystal_I2C lcd(0x27, 16, 2);
MFRC522 reader(5, 4);
String bootId;
String freeIds;
String seen[8]; bool seenResult[8] = {}; int seenIndex = 0;
bool opened = false, available = false, full = false;
int freeSpots = 0;
unsigned long summaryAt = 0, openedAt = 0, lastAttempt = 0, lastHeartbeat = 0, lastDisplay = 0;
int64_t serverTime = 0;

void publish(const char* suffix, const JsonDocument& doc) {
  char payload[512]; serializeJson(doc, payload);
  String topic = String(MQTT_PREFIX) + "/" + suffix;
  mqtt.publish(topic.c_str(), payload, false);
}
void state() {
  StaticJsonDocument<192> doc;
  doc["online"] = true; doc["barrier"] = opened ? "OPEN" : "CLOSED"; doc["bootId"] = bootId;
  publish("access/state", doc);
}
void setBarrier(bool open) {
  opened = open;
  // Arduino-ESP32 2.x LEDC: 50 Hz, 16 bits; 500 us = 0°, 1500 us = 90°.
  ledcWrite(0, (open ? 1500UL : 500UL) * 65535UL / 20000UL);
  openedAt = millis();
  state(); // Reports applied servo setpoint; no separate position sensor in the specification.
}
void ack(const String& id, bool ok) {
  StaticJsonDocument<256> doc; doc["id"] = id; doc["ok"] = ok;
  if (!ok) doc["reason"] = "Parking indisponible, session ou delai invalide";
  publish("access/ack", doc);
}
void onMessage(char* topic, byte* payload, unsigned int length) {
  StaticJsonDocument<768> doc;
  if (deserializeJson(doc, payload, length)) return;
  if (String(topic) == String(MQTT_PREFIX) + "/summary") {
    available = doc["available"] | false; full = doc["full"] | false; freeSpots = doc["libres"] | 0;
    serverTime = doc["serverTime"].as<int64_t>(); summaryAt = millis();
    freeIds = "";
    for (JsonVariant id : doc["freeIds"].as<JsonArray>()) { if (freeIds.length()) freeIds += " "; freeIds += id.as<String>(); }
  } else if (String(topic) == String(MQTT_PREFIX) + "/access/command") {
    String id = doc["id"] | ""; String action = doc["action"] | "";
    if (id.length() != 36 || String(doc["bootId"] | "") != bootId) return;
    for (int i = 0; i < 8; i++) if (seen[i] == id) { ack(id, seenResult[i]); return; }
    bool fresh = serverTime > 0 && millis() - summaryAt < SUMMARY_TIMEOUT_MS;
    int64_t age = serverTime + (millis() - summaryAt) - doc["issuedAt"].as<int64_t>();
    int ttl = doc["ttlMs"] | 0;
    bool allowed = action == "CLOSE" || (action == "OPEN" && fresh && (!OPTIONAL_GUARDS || available) && age >= -2000 && age <= ttl && ttl > 0 && ttl <= 10000);
    seen[seenIndex] = id; seenResult[seenIndex] = allowed; seenIndex = (seenIndex + 1) % 8;
    if (allowed) setBarrier(action == "OPEN");
    ack(id, allowed);
  }
}
void display() {
  bool valid = mqtt.connected() && serverTime > 0 && millis() - summaryAt < SUMMARY_TIMEOUT_MS;
  digitalWrite(GREEN_PIN, valid && available ? HIGH : LOW);
  digitalWrite(RED_PIN, !valid ? ((millis() / 400) % 2 ? HIGH : LOW) : full || !available ? HIGH : LOW);
  lcd.setCursor(0, 0);
  if (!valid) lcd.print("FOG HORS LIGNE  ");
  else if (full) lcd.print("PARKING COMPLET ");
  else if (!available) lcd.print("CAPTEUR EN PANNE");
  else { char line[17]; snprintf(line, sizeof(line), "Libres : %d / 2  ", freeSpots); lcd.print(line); }
  String line = opened ? "Barriere ouverte" : valid && available ? freeIds : "Badge SVP";
  while (line.length() < 16) line += ' ';
  lcd.setCursor(0, 1); lcd.print(line.substring(0, 16));
}
void setup() {
  Serial.begin(115200);
  bootId = String(esp_random(), HEX) + String(esp_random(), HEX);
  pinMode(GREEN_PIN, OUTPUT); pinMode(RED_PIN, OUTPUT);
  ledcSetup(0, 50, 16); ledcAttachPin(SERVO_PIN, 0); ledcWrite(0, 500UL * 65535UL / 20000UL);
  Wire.begin(21, 22); lcd.init(); lcd.backlight();
  SPI.begin(18, 19, 23, 5); reader.PCD_Init();
  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT); mqtt.setCallback(onMessage); mqtt.setBufferSize(1024); mqtt.setSocketTimeout(1); mqtt.setKeepAlive(5);
}
void loop() {
  unsigned long now = millis();
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected() && now - lastAttempt > 2000) {
    lastAttempt = now;
    String id = "access-17-" + bootId;
    String topic = String(MQTT_PREFIX) + "/access/state";
    String will = "{\"online\":false,\"barrier\":\"INCONNUE\",\"bootId\":\"" + bootId + "\"}";
    if (mqtt.connect(id.c_str(), topic.c_str(), 1, false, will.c_str())) {
      mqtt.subscribe((String(MQTT_PREFIX) + "/summary").c_str(), 1);
      mqtt.subscribe((String(MQTT_PREFIX) + "/access/command").c_str(), 1); state();
    }
  }
  mqtt.loop();
  now = millis(); // Callbacks can update openedAt / summaryAt during mqtt.loop().
  if (OPTIONAL_GUARDS && opened && (!mqtt.connected() || now - summaryAt > SUMMARY_TIMEOUT_MS)) setBarrier(false);
  if (mqtt.connected() && reader.PICC_IsNewCardPresent() && reader.PICC_ReadCardSerial()) {
    String uid;
    for (byte i = 0; i < reader.uid.size; i++) { if (reader.uid.uidByte[i] < 16) uid += '0'; uid += String(reader.uid.uidByte[i], HEX); }
    uid.toUpperCase();
    StaticJsonDocument<256> doc; doc["uid"] = uid; doc["eventId"] = bootId + "-" + String(millis());
    publish("access/badge", doc); Serial.println("Badge : " + uid);
    reader.PICC_HaltA(); reader.PCD_StopCrypto1();
  }
  if (mqtt.connected() && now - lastHeartbeat >= HEARTBEAT_MS) { lastHeartbeat = now; state(); }
  if (now - lastDisplay >= 250) { lastDisplay = now; display(); }
  delay(2);
}

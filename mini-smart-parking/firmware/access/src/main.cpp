#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "../../common/config.h"  // Wi-Fi et adresse du PC Fog

// ---------- Cablage et topics MQTT ----------
const int SERVO_PIN = 13;
const int LED_G = 26;
const int LED_R = 27;
const char* SUMMARY = MQTT_PREFIX "/summary";
const char* COMMAND = MQTT_PREFIX "/access/command";
const char* STATE   = MQTT_PREFIX "/access/state";
const char* ACK     = MQTT_PREFIX "/access/ack";

WiFiClient wifi;
PubSubClient mqtt(wifi);
LiquidCrystal_I2C lcd(0x27, 16, 2);

bool opened = false;
bool available = false;
bool full = false;
int freeSpots = 0;
String freeIds;
String bootId;
unsigned long summaryAt = 0;
int64_t serverTime = 0;

// ---------- Barriere, LED et ecran ----------
void setBarrier(bool open) {
  // PWM 50 Hz sur 16 bits : 0,5 ms = 0 degre, 1,5 ms = 90 degres.
  const int CLOSED_PWM = 1638;
  const int OPEN_PWM = 4915;
  ledcWrite(0, open ? OPEN_PWM : CLOSED_PWM);
  opened = open;
}

bool fogOnline() {
  return mqtt.connected() && serverTime > 0 && millis() - summaryAt < SUMMARY_TIMEOUT_MS;
}

void setLeds(bool online) {
  digitalWrite(LED_G, online && available);
  if (online) digitalWrite(LED_R, !available);
  else digitalWrite(LED_R, (millis() / 400) % 2);  // rouge clignotant
}

void printLine(int row, String text) {
  while (text.length() < 16) text += ' ';  // effacer le texte precedent
  static String previous[2];
  text = text.substring(0, 16);
  if (previous[row] == text) return;
  previous[row] = text;
  lcd.setCursor(0, row);
  lcd.print(text);
}

void updateLcd(bool online) {
  if (!online) printLine(0, "FOG HORS LIGNE");
  else if (full) printLine(0, "PARKING COMPLET");
  else if (!available) printLine(0, "CAPTEUR EN PANNE");
  else printLine(0, "Libres : " + String(freeSpots) + " / 2");

  if (opened) printLine(1, "Barriere ouverte");
  else if (online && available) printLine(1, freeIds);
  else printLine(1, "Places indispon.");
}

// ---------- Messages envoyes au Fog ----------
void publishState() {
  StaticJsonDocument<192> doc;
  doc["online"] = true;
  doc["barrier"] = opened ? "OPEN" : "CLOSED";
  doc["bootId"] = bootId;

  char payload[192];
  serializeJson(doc, payload);
  mqtt.publish(STATE, payload);
}

void sendAck(String id, bool ok) {
  StaticJsonDocument<256> doc;
  doc["id"] = id;
  doc["ok"] = ok;
  if (!ok) doc["reason"] = "Parking indisponible ou commande invalide";

  char payload[256];
  serializeJson(doc, payload);
  mqtt.publish(ACK, payload);
}

// ---------- Messages recus du Fog ----------
void readSummary(JsonDocument& doc) {
  available = doc["available"] | false;
  full = doc["full"] | false;
  freeSpots = doc["libres"] | 0;
  serverTime = doc["serverTime"].as<int64_t>();
  summaryAt = millis();

  freeIds = "";
  for (const char* id : doc["freeIds"].as<JsonArray>()) {
    if (freeIds.length() > 0) freeIds += " ";
    freeIds += id;
  }
}

bool canOpen(JsonDocument& doc) {
  if (!fogOnline()) return false;
  if (OPTIONAL_GUARDS && !available) return false;

  // Utiliser l'heure du Fog pour ignorer les anciennes commandes.
  int ttl = doc["ttlMs"] | 0;
  if (ttl <= 0 || ttl > 10000) return false;
  int64_t now = serverTime + (millis() - summaryAt);
  int64_t age = now - doc["issuedAt"].as<int64_t>();
  return age >= -2000 && age <= ttl;
}

void readCommand(JsonDocument& doc) {
  String id = doc["id"] | "";
  String action = doc["action"] | "";
  if (id.length() != 36 || bootId != (doc["bootId"] | "")) return;

  // MQTT peut livrer deux fois la meme commande. Renvoyer la reponse.
  static String ids[8];
  static bool results[8];
  static int next = 0;
  for (int i = 0; i < 8; i++) {
    if (ids[i] == id) {
      sendAck(id, results[i]);
      return;
    }
  }

  bool ok = action == "CLOSE" || (action == "OPEN" && canOpen(doc));
  if (ok) {
    setBarrier(action == "OPEN");
    publishState();
  }
  ids[next] = id;
  results[next] = ok;
  next = (next + 1) % 8;
  sendAck(id, ok);
}

void onMessage(char* topic, byte* payload, unsigned int length) {
  StaticJsonDocument<768> doc;
  if (deserializeJson(doc, payload, length)) return;

  if (String(topic) == SUMMARY) readSummary(doc);
  else if (String(topic) == COMMAND) readCommand(doc);
}

void connectMqtt() {
  static unsigned long lastAttempt = 0;
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - lastAttempt < 2000) return;
  lastAttempt = millis();
  Serial.printf("MQTT connexion vers %s:%d...\n", MQTT_HOST, MQTT_PORT);

  // Le broker signale au Fog une perte de connexion de l'ESP32.
  String id = "access-17-" + bootId;
  String offline = "{\"online\":false,\"barrier\":\"INCONNUE\",\"bootId\":\"" + bootId + "\"}";
  if (mqtt.connect(id.c_str(), STATE, 1, false, offline.c_str())) {
    Serial.println("MQTT connecte");
    mqtt.subscribe(SUMMARY, 1);
    mqtt.subscribe(COMMAND, 1);
    publishState();
  } else {
    Serial.printf("MQTT echec, code = %d\n", mqtt.state());
  }
}

void setup() {
  Serial.begin(115200);
  Serial.println("Demarrage du noeud Acces - groupe 17");
  pinMode(LED_G, OUTPUT);
  pinMode(LED_R, OUTPUT);
  ledcSetup(0, 50, 16);
  ledcAttachPin(SERVO_PIN, 0);
  setBarrier(false);

  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();

  bootId = String(esp_random(), HEX) + String(esp_random(), HEX);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(1024);
  mqtt.setSocketTimeout(1);
  mqtt.setKeepAlive(30);
}

void loop() {
  static int lastWifiStatus = -1;
  int wifiStatus = WiFi.status();
  if (wifiStatus != lastWifiStatus) {
    lastWifiStatus = wifiStatus;
    Serial.printf("Wi-Fi statut = %d (3 = connecte)\n", wifiStatus);
    if (wifiStatus == WL_CONNECTED)
      Serial.println("IP ESP32 : " + WiFi.localIP().toString());
  }
  connectMqtt();
  mqtt.loop();

  bool online = fogOnline();
  if (OPTIONAL_GUARDS && opened && !online) {
    setBarrier(false);
    if (mqtt.connected()) publishState();
  }

  setLeds(online);
  updateLcd(online);

  // Confirmer chaque seconde que le noeud est en ligne.
  static unsigned long lastPublish = 0;
  if (mqtt.connected() && millis() - lastPublish >= HEARTBEAT_MS) {
    lastPublish = millis();
    publishState();
  }
  delay(5);
}

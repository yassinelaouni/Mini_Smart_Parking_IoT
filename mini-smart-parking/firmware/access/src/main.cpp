#include <Arduino.h>
#include "credentials.h"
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
const char* P1 = MQTT_PREFIX "/places/P1/state";
const char* P2 = MQTT_PREFIX "/places/P2/state";
const char* COMMAND = MQTT_PREFIX "/access/command";
const char* STATE = MQTT_PREFIX "/access/state";

WiFiClient wifi;
PubSubClient mqtt(wifi);
LiquidCrystal_I2C lcd(0x27, 16, 2);

bool opened = false;
String places[2] = {"HORS_LIGNE", "HORS_LIGNE"};
unsigned long lastSeen[2] = {0, 0};

// Chaque place doit avoir envoyé une mesure récente.
int countFree() {
  int count = 0;
  for (int i = 0; i < 2; i++) {
    if (!mqtt.connected() || millis() - lastSeen[i] >= PLACE_TIMEOUT_MS)
      places[i] = "HORS_LIGNE";
    if (places[i] == "HORS_LIGNE") return -1;
    if (places[i] == "LIBRE") count++;
  }
  return count;
}

void setBarrier(bool open) {
  // PWM 50 Hz sur 16 bits : 0,5 ms = 0 degre, 1,5 ms = 90 degres.
  const int CLOSED_PWM = 1638;
  const int OPEN_PWM = 4915;
  ledcWrite(0, open ? OPEN_PWM : CLOSED_PWM);
  opened = open;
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

void updateDisplay() {
  int libres = countFree();
  digitalWrite(LED_G, libres > 0);
  digitalWrite(LED_R, libres == 0 || (libres < 0 && (millis() / 400) % 2));
  if (libres < 0) printLine(0, "Indisponible");
  else if (libres == 0) printLine(0, "Complet : 0 / 2");
  else printLine(0, "Libres : " + String(libres) + " / 2");
  printLine(1, opened ? "Barriere ouverte" : "Barriere fermee");
}

// Publier la position commandée après chaque action et chaque seconde.
void publishState() {
  StaticJsonDocument<128> doc;
  doc["online"] = true;
  doc["barrier"] = opened ? "OPEN" : "CLOSED";
  char message[128];
  serializeJson(doc, message);
  mqtt.publish(STATE, message, true);
}

void onMessage(char* topic, byte* payload, unsigned int length) {
  StaticJsonDocument<192> doc;
  if (deserializeJson(doc, payload, length)) return;
  String sujet = topic;
  if (sujet == COMMAND) {
    String action = doc["action"] | "";
    if (action == "CLOSE") setBarrier(false);
    if (action == "OPEN") {
      String reason = doc["reason"] | "";
      if (countFree() > 0 || reason == "SORTIE" || reason == "URGENCE")
        setBarrier(true);
      else {
        Serial.println("Ouverture refusee");
        mqtt.publish(MQTT_PREFIX "/access/rejection", "DENIED", false);
      }
    }
    Serial.println(opened ? "Barriere ouverte" : "Barriere fermee");
    publishState();
    return;
  }

  // Les deux mesures arrivent directement du nœud Places.
  if (sujet != P1 && sujet != P2) return;
  int i = sujet == P1 ? 0 : 1;
  String etat = doc["etat"] | "";
  if (etat != "LIBRE" && etat != "OCCUPEE") etat = "HORS_LIGNE";
  float cm = doc["distance"].as<float>();
  if (!doc["distance"].is<float>() || cm < 2 || cm > 400 ||
      (etat == "LIBRE") != (cm >= 50)) etat = "HORS_LIGNE";
  places[i] = etat;
  lastSeen[i] = millis();
}

void connectMqtt() {
  static unsigned long lastAttempt = 0;
  if (mqtt.connected()) return;
  places[0] = places[1] = "HORS_LIGNE";
  if (WiFi.status() != WL_CONNECTED || millis() - lastAttempt < 2000) return;
  lastAttempt = millis();
  // Le broker publie ce message si la connexion est perdue.
  const char* offline = R"({"online":false,"barrier":"INCONNUE"})";
  if (mqtt.connect("access-17", "access", MQTT_SECRET, STATE, 1, true, offline)) {
    Serial.println("MQTT connecte");
    mqtt.subscribe(P1, 1);
    mqtt.subscribe(P2, 1);
    mqtt.subscribe(COMMAND, 1);
    publishState();
  } else {
    Serial.printf("Erreur MQTT %d\n", mqtt.state());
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

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
}

void loop() {
  connectMqtt();
  mqtt.loop();
  updateDisplay();

  static unsigned long lastPublish = 0;
  if (mqtt.connected() && millis() - lastPublish >= HEARTBEAT_MS) {
    lastPublish = millis();
    publishState();
  }
  delay(5);
}

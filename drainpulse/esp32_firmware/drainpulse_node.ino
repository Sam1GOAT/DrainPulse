/*
 * DrainPulse ESP32 Telemetry Node (C++ / Arduino)
 * Reads upstream/downstream ultrasonic water-level sensors and inflow/outflow
 * flow meters, then POSTs JSON telemetry to the DrainPulse Flask backend.
 */

#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL    = "http://192.168.1.100:5050/api/ingest";

// Sensor pins (example HC-SR04 + Hall-effect flow sensors)
const int TRIG_UP = 5,  ECHO_UP = 18;
const int TRIG_DN = 19, ECHO_DN = 21;
const int FLOW_IN_PIN = 34;
const int FLOW_OUT_PIN = 35;

volatile uint32_t pulseInCount = 0;
volatile uint32_t pulseOutCount = 0;

void IRAM_ATTR isrFlowIn()  { pulseInCount++; }
void IRAM_ATTR isrFlowOut() { pulseOutCount++; }

float readWaterLevelCm(int trigPin, int echoPin, float channelHeightCm = 100.0) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  long duration = pulseIn(echoPin, HIGH, 25000);
  float distanceCm = (duration * 0.0343f) / 2.0f;
  float level = channelHeightCm - distanceCm;
  return constrain(level, 0.0f, channelHeightCm);
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_UP, OUTPUT); pinMode(ECHO_UP, INPUT);
  pinMode(TRIG_DN, OUTPUT); pinMode(ECHO_DN, INPUT);
  attachInterrupt(digitalPinToInterrupt(FLOW_IN_PIN), isrFlowIn, RISING);
  attachInterrupt(digitalPinToInterrupt(FLOW_OUT_PIN), isrFlowOut, RISING);

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nDrainPulse ESP32 Node Connected.");
}

void loop() {
  delay(1000);
  noInterrupts();
  uint32_t inPulses = pulseInCount;   pulseInCount = 0;
  uint32_t outPulses = pulseOutCount; pulseOutCount = 0;
  interrupts();

  float upstreamCm   = readWaterLevelCm(TRIG_UP, ECHO_UP);
  float downstreamCm = readWaterLevelCm(TRIG_DN, ECHO_DN);
  float inflowLs     = inPulses / 7.5f;   // Calibration factor -> L/s
  float outflowLs    = outPulses / 7.5f;

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(SERVER_URL);
    http.addHeader("Content-Type", "application/json");
    String json = "{\"upstream_level\":" + String(upstreamCm, 2) +
                  ",\"downstream_level\":" + String(downstreamCm, 2) +
                  ",\"inflow\":" + String(inflowLs, 2) +
                  ",\"outflow\":" + String(outflowLs, 2) +
                  ",\"rssi\":" + String(WiFi.RSSI()) + "}";
    http.POST(json);
    http.end();
  }
}

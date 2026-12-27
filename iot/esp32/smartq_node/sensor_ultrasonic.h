#ifndef SMARTQ_SENSOR_ULTRASONIC_H
#define SMARTQ_SENSOR_ULTRASONIC_H

#include <Arduino.h>

class UltrasonicQueueMonitor {
public:
  UltrasonicQueueMonitor(uint8_t trigPin, uint8_t echoPin, float laneThresholdCm, float maxDepthCm)
      : _trigPin(trigPin),
        _echoPin(echoPin),
        _laneThresholdCm(laneThresholdCm),
        _maxDepthCm(maxDepthCm) {}

  void begin() {
    pinMode(_trigPin, OUTPUT);
    pinMode(_echoPin, INPUT);
  }

  float readFilteredDistanceCm() {
    float samples[5];
    for (int i = 0; i < 5; i++) {
      samples[i] = readSinglePulseCm();
      delay(12);
    }
    // Insertion sort for median noise rejection
    for (int i = 1; i < 5; i++) {
      float key = samples[i];
      int j = i - 1;
      while (j >= 0 && samples[j] > key) {
        samples[j + 1] = samples[j];
        j--;
      }
      samples[j + 1] = key;
    }
    return samples[2];
  }

  bool isLaneOccupied(float distanceCm) const {
    return distanceCm > 2.0 && distanceCm < _laneThresholdCm;
  }

  int computeQueueDensityPct(float distanceCm) const {
    if (distanceCm <= 10.0) return 98;
    if (distanceCm >= _maxDepthCm) return 10;
    float ratio = (_maxDepthCm - distanceCm) / (_maxDepthCm - 10.0);
    int pct = (int)(ratio * 90.0f) + 8;
    return constrain(pct, 8, 98);
  }

private:
  float readSinglePulseCm() {
    digitalWrite(_trigPin, LOW);
    delayMicroseconds(2);
    digitalWrite(_trigPin, HIGH);
    delayMicroseconds(10);
    digitalWrite(_trigPin, LOW);
    long durationUs = pulseIn(_echoPin, HIGH, 25000);
    if (durationUs <= 0) return _maxDepthCm;
    return (durationUs * 0.0343f) / 2.0f;
  }

  uint8_t _trigPin;
  uint8_t _echoPin;
  float _laneThresholdCm;
  float _maxDepthCm;
};

#endif

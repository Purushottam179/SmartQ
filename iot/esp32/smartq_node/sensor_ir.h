#ifndef SMARTQ_SENSOR_IR_H
#define SMARTQ_SENSOR_IR_H

#include <Arduino.h>

struct IRChannel {
  uint8_t pin;
  bool activeState;
  bool debouncedActive;
  bool lastRawActive;
  bool armedForNextCount;
  unsigned long lastRawChangeMs;
  unsigned long activeSinceMs;
  unsigned long chatterWindowStartMs;
  uint8_t chatterEdges;
  bool healthy;
  const char* errorReason;
};

class DualIRPeopleCounter {
public:
  DualIRPeopleCounter(
      uint8_t entryPin,
      uint8_t exitPin,
      bool activeState,
      unsigned long debounceMs,
      unsigned long stuckFaultMs,
      unsigned long chatterWindowMs,
      uint8_t chatterMaxEdges)
      : _debounceMs(debounceMs),
        _stuckFaultMs(stuckFaultMs),
        _chatterWindowMs(chatterWindowMs),
        _chatterMaxEdges(chatterMaxEdges) {
    _entry = {entryPin, activeState, false, false, true, 0, 0, 0, 0, true, ""};
    _exit = {exitPin, activeState, false, false, true, 0, 0, 0, 0, true, ""};
  }

  void begin() {
    pinMode(_entry.pin, INPUT_PULLUP);
    pinMode(_exit.pin, INPUT_PULLUP);
    unsigned long now = millis();
    _entry.chatterWindowStartMs = now;
    _exit.chatterWindowStartMs = now;
  }

  // Non-blocking poll called on every loop() iteration
  void update() {
    unsigned long now = millis();
    if (pollChannel(_entry, now, "Sensor 1 (Entry IR)")) {
      _pendingInDelta++;
      _totalIn++;
      _netOccupancy++;
      _eventPending = true;
    }
    if (pollChannel(_exit, now, "Sensor 2 (Exit IR)")) {
      _pendingOutDelta++;
      _totalOut++;
      if (_netOccupancy > 0) {
        _netOccupancy--;
      }
      _eventPending = true;
    }
  }

  bool hasPendingEvent() const { return _eventPending; }

  void consumePendingDeltas(int& outInDelta, int& outOutDelta) {
    outInDelta = _pendingInDelta;
    outOutDelta = _pendingOutDelta;
    _pendingInDelta = 0;
    _pendingOutDelta = 0;
    _eventPending = false;
  }

  int totalIn() const { return _totalIn; }
  int totalOut() const { return _totalOut; }
  int netOccupancy() const { return _netOccupancy; }

  bool isHealthy() const { return _entry.healthy && _exit.healthy; }
  bool isEntrySensorHealthy() const { return _entry.healthy; }
  bool isExitSensorHealthy() const { return _exit.healthy; }

  String buildErrorSummary() const {
    if (_entry.healthy && _exit.healthy) return "";
    String msg = "";
    if (!_entry.healthy) msg += _entry.errorReason;
    if (!_exit.healthy) {
      if (msg.length() > 0) msg += "; ";
      msg += _exit.errorReason;
    }
    return msg;
  }

private:
  bool pollChannel(IRChannel& ch, unsigned long now, const char* label) {
    bool rawActive = (digitalRead(ch.pin) == ch.activeState);
    bool counted = false;

    // Reset electrical chatter window periodically
    if (now - ch.chatterWindowStartMs >= _chatterWindowMs) {
      if (ch.chatterEdges <= _chatterMaxEdges && !ch.debouncedActive) {
        ch.healthy = true;
        ch.errorReason = "";
      }
      ch.chatterWindowStartMs = now;
      ch.chatterEdges = 0;
    }

    if (rawActive != ch.lastRawActive) {
      ch.lastRawActive = rawActive;
      ch.lastRawChangeMs = now;
      ch.chatterEdges++;
      if (ch.chatterEdges > _chatterMaxEdges) {
        ch.healthy = false;
        ch.errorReason = (strcmp(label, "Sensor 1 (Entry IR)") == 0)
                             ? "Sensor 1 (Entry IR) rapid noise/chatter fault"
                             : "Sensor 2 (Exit IR) rapid noise/chatter fault";
      }
    }

    // Apply debounce stability filter
    if ((now - ch.lastRawChangeMs) >= _debounceMs && rawActive != ch.debouncedActive) {
      ch.debouncedActive = rawActive;
      if (ch.debouncedActive) {
        ch.activeSinceMs = now;
        if (ch.armedForNextCount) {
          counted = true;
          ch.armedForNextCount = false;  // Require obstacle to clear before counting next person
        }
      } else {
        ch.activeSinceMs = 0;
        ch.armedForNextCount = true;
        if (ch.chatterEdges <= _chatterMaxEdges) {
          ch.healthy = true;
          ch.errorReason = "";
        }
      }
    }

    // Stuck/continuous obstruction health diagnostic
    if (ch.debouncedActive && ch.activeSinceMs > 0 && (now - ch.activeSinceMs) >= _stuckFaultMs) {
      ch.healthy = false;
      ch.errorReason = (strcmp(label, "Sensor 1 (Entry IR)") == 0)
                           ? "Sensor 1 (Entry IR) continuous obstruction >8s"
                           : "Sensor 2 (Exit IR) continuous obstruction >8s";
    }

    return counted;
  }

  IRChannel _entry;
  IRChannel _exit;
  unsigned long _debounceMs;
  unsigned long _stuckFaultMs;
  unsigned long _chatterWindowMs;
  uint8_t _chatterMaxEdges;
  int _pendingInDelta = 0;
  int _pendingOutDelta = 0;
  int _totalIn = 0;
  int _totalOut = 0;
  int _netOccupancy = 0;
  bool _eventPending = false;
};

#endif

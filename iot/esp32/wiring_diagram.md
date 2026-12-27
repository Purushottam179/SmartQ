# ESP32 Wiring Diagram & Pinout Guide

This guide covers connecting an **ESP32 DevKit V1** development board to **two IR obstacle sensors** (FC-51 / LM393 style).

---

## Pin Connections

| Component | Module Pin | ESP32 GPIO | Purpose |
| :--- | :--- | :--- | :--- |
| **IR Obstacle Sensor 1 (Entry)** | `VCC` | `3V3` (or `5V` / `VIN`) | Sensor power (`3.3V` recommended so `OUT` stays 3.3V safe) |
| **IR Obstacle Sensor 1 (Entry)** | `GND` | `GND` | Common ground |
| **IR Obstacle Sensor 1 (Entry)** | `OUT` | `GPIO 32` | Detects people **entering** (`LOW` when obstacle present) |
| **IR Obstacle Sensor 2 (Exit)** | `VCC` | `3V3` (or `5V` / `VIN`) | Sensor power |
| **IR Obstacle Sensor 2 (Exit)** | `GND` | `GND` | Common ground |
| **IR Obstacle Sensor 2 (Exit)** | `OUT` | `GPIO 33` | Detects people **leaving** (`LOW` when obstacle present) |
| **Onboard Status LED** | Built-in | `GPIO 2` | Solid = Healthy/Connected, Slow Blink = Reconnecting, Fast Blink = Sensor Error |

---

## ASCII Wiring Schematic

```text
          +----------------------------+
          |      ESP32 DevKit V1       |
          |                            |
   +------| 3V3               GPIO 32  |<------ [OUT]  IR Sensor 1 (ENTRY)
   |      |                            |           |--- [VCC] -> 3V3
   | +----| GND               GPIO 33  |<--+       +--- [GND] -> GND
   | |    |                            |   |
   | |    |                    GPIO 2  |---+--- (Built-in Status LED)
   | |    +----------------------------+   |
   | |                                     |
   | +-------------------------------------+--- [GND]  IR Sensor 2 (EXIT)
   +------------------------------------------- [VCC]  IR Sensor 2 (EXIT)
                                           +--- [OUT]  IR Sensor 2 (EXIT)
```

---

## Physical Placement Tips

1. **Power at 3.3V first:** Most FC-51 IR obstacle modules operate cleanly from `3.3V`, protecting ESP32 `GPIO 32` and `GPIO 33` (which are **not 5V tolerant**). If your specific module requires 5V on `VCC`, add a `1kΩ / 2kΩ` voltage divider on `OUT` before connecting to ESP32 GPIOs.
2. **Adjust Potentiometer Range:** Turn the blue trimmer potentiometer on each IR module so the sensor triggers at `15–40 cm` across the entry/exit doorway without false-triggering off the opposite wall.
3. **Separate Entry & Exit Gates:** Position **Sensor 1** at the entrance side and **Sensor 2** at the exit side (or spaced along a turnstile/corridor) so entering visitors trigger `GPIO 32` and exiting visitors trigger `GPIO 33`.

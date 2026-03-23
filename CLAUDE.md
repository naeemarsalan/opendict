# PLAUD BLE Protocol Research

## Project
Reverse-engineering the PLAUD BLE communication protocol from the official Android APK for EU interoperability/local-storage research.

## Structure
- `PLAUD_release.apk` — Original APK
- `decompiled/` — jadx decompilation output
- `PLAUD_BLE_Protocol_Specification.md` — Protocol specification document

## Key Source Locations (in decompiled/)
- `sources/wi/q4.java` — BLE UUID definitions
- `sources/wi/r4.java` — BLE GATT operations (connect, write, notify)
- `sources/wi/l3.java` — BLE agent (handshake state machine, file sync)
- `sources/wi/n4.java` — Callback interface
- `sources/si/*.java` — Command packet builders (each class = one command)
- `sources/si/d.java` — Base command class (packet header format)
- `sources/ti/d0.java` — HandShakeRsp parser
- `sources/ti/x.java` — GetSsnRsp parser
- `sources/oi/h.java` — Audio constants (channel count, packet sizes)
- `sources/com/tinnotech/penblesdk/` — SDK entities (BleDevice, BleFile, Constants)
- `sources/yi/m.java` — ChaCha20-Poly1305 encryption utils

## Tools
- jadx (installed at /tmp/jadx/bin/jadx) for decompilation

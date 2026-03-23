# PLAUD BLE Protocol Specification
## Reverse-Engineered Technical Reference for Interoperability Research

**Version:** 1.0
**Date:** 2026-03-23
**Source:** Decompiled from `PLAUD_release.apk` (TinnoTech PenBLE SDK)
**Purpose:** EU interoperability research — local-storage privacy alternative

---

## Table of Contents

1. [Overview](#1-overview)
2. [BLE GATT Service & Characteristic UUIDs](#2-ble-gatt-service--characteristic-uuids)
3. [Packet Structure](#3-packet-structure)
4. [Command ID Registry](#4-command-id-registry)
5. [Device Onboarding & QR Code Pairing](#5-device-onboarding--qr-code-pairing)
6. [Handshake & Authentication Sequence](#6-handshake--authentication-sequence)
7. [File Transfer Protocol](#7-file-transfer-protocol)
8. [Encryption Layer (v20+ Devices)](#8-encryption-layer-v20-devices)
9. [State Machine Pseudocode](#9-state-machine-pseudocode)
10. [Appendix: Device Identification](#10-appendix-device-identification)

---

## 1. Overview

The PLAUD device communicates over Bluetooth Low Energy (BLE) using a custom GATT-based protocol built on the **TinnoTech PenBLE SDK** (`com.tinnotech.penblesdk`). The architecture consists of:

- A **single custom GATT service** (`0x1910`) with two characteristics: one for **commands** (write) and one for **notifications** (notify/read).
- A **standard Battery Service** (`0x180F`) for battery level.
- A **command-response model**: the client writes serialized command packets to the Write characteristic, and receives responses/data via notifications on the Notify characteristic.
- **Two protocol generations**: devices with `portVersion < 20` use plaintext commands; devices with `portVersion >= 20` add ChaCha20-Poly1305 encryption with RSA key exchange.
- **Little-endian** byte order throughout.

---

## 2. BLE GATT Service & Characteristic UUIDs

All UUIDs are defined in the obfuscated class `wi.q4`:

| Name | UUID | Role |
|------|------|------|
| **PLAUD Service** | `00001910-0000-1000-8000-00805f9b34fb` | Primary custom service |
| **Command/Notify Characteristic** | `00002BB0-0000-1000-8000-00805f9b34fb` | Notifications FROM device (subscribe here) |
| **Write Characteristic** | `00002BB1-0000-1000-8000-00805f9b34fb` | Commands TO device (write here) |
| **Battery Service** | `0000180F-0000-1000-8000-00805f9b34fb` | Standard BLE battery service |
| **Battery Level Char** | `00002A19-0000-1000-8000-00805f9b34fb` | Battery level (0–100) |
| **CCCD** | `00002902-0000-1000-8000-00805f9b34fb` | Client Characteristic Config Descriptor (enable notifications) |

**Connection flow:** All commands are written to `0x2BB1`. All responses arrive as notifications on `0x2BB0`. The service UUID `0x1910` contains both characteristics.

---

## 3. Packet Structure

### 3.1 Command Packet (Client → Device)

All commands inherit from the base class `si.d`. The packet is built by the `e()` (header) and `b()` (full packet) methods.

#### Standard Command (type = 1):

```
Byte 0:      Packet Type       (uint8)  — always 0x01 for commands
Bytes 1–2:   Command ID        (uint16, little-endian)
Bytes 3–N:   Payload           (variable, command-specific)
```

**Total header size: 3 bytes**, followed by command-specific payload.

#### File Sync Command (type = 2/3/5):

```
Byte 0:      Packet Type       (uint8)  — 0x02, 0x03, or 0x05
Bytes 1–4:   Reserved          (uint32, little-endian) — set to 0xFFFFFFFF (-1)
Bytes 5–N:   Payload           (variable)
```

**Total header size: 5 bytes.**

### 3.2 Response Packet (Device → Client)

Responses arrive on the Notify characteristic (`0x2BB0`). The first byte determines the response type:

#### Type 0x01 — Command Response:

```
Byte 0:      Response Type     (uint8)  — 0x01
Bytes 1–2:   Command ID        (uint16, LE) — echoes the command this responds to
Bytes 3–N:   Response Payload  (variable, command-specific)
```

#### Type 0x02 — File Data Packet:

For `portVersion >= 7`:
```
Byte 0:      Response Type     (uint8)  — 0x02
Bytes 1–4:   Session ID        (uint32, LE) — matches the requested session
Bytes 5–8:   File Offset       (uint32, LE) — byte offset in file
Byte 9:      Chunk Length       (uint8)
Bytes 10–N:  Data Payload       (variable, up to Chunk Length bytes)
```

For `portVersion < 7`:
```
Byte 0:      Response Type     (uint8)  — 0x02
Bytes 1–4:   File Offset       (uint32, LE)
Byte 5:      Chunk Length       (uint8)
Bytes 6–N:   Data Payload       (variable)
```

**Special sentinel:** If File Offset = `0x0000FFFF` (65535 / KeyboardMap.kValueMask), this is an **EMPTY_PACKAGE** signal indicating end-of-data or error. Byte at offset+5 contains a status code (1 = normal end).

#### Type 0x04 — BLE Rate Test Response
#### Type 0x05 — Log Package Response

### 3.3 Encrypted Packet Wrapper (portVersion >= 20)

When encryption is active, the payload is wrapped:

```
Bytes 0–3:   Sequence Counter  (uint32, LE) — monotonically increasing
Bytes 4–N:   Encrypted Payload  (ChaCha20-Poly1305 ciphertext)
```

The recipient decrypts bytes 4–N, then processes the inner packet as a standard command/response.

---

## 4. Command ID Registry

Command IDs are the `d()` return values from the `si.*` command builder classes. Each maps to a specific device operation:

### Core Protocol Commands

| ID (dec) | ID (hex) | Class | Description |
|----------|----------|-------|-------------|
| 1 | 0x01 | `si.a0` | **HandshakeReq** — First handshake (authentication) |
| 2 | 0x02 | (response only) | **GetSsnRsp** — SSN response (within handshake) |
| 3 | 0x03 | `si.v` | **GetDeviceStatus** — Query device status |
| 4 | 0x04 | `si.x0` | **SyncTime** — Synchronize clock (sends Unix timestamp + timezone) |
| 5 | 0x05 | `si.k` | **SetRecordSwitch** — Start/stop recording (1=start, 0=stop) |
| 9 | 0x09 | `si.e` | **GetDeviceInfo** |
| 10 | 0x0A | `si.b0` | **GetFileList** — Request file listing (param: file type) |
| 13 | 0x0D | `si.g` | **GetStorageInfo** |

### File Transfer Commands

| ID (dec) | ID (hex) | Class | Description |
|----------|----------|-------|-------------|
| 20 | 0x14 | `si.h0` | **FileSyncPrepare** — Prepare file download (params: type, index) |
| 21 | 0x15 | `si.f0` | **FileSyncStart** — Start file transfer (params: sessionId, offset) |
| 22 | 0x16 | `si.g0` | **FileSyncStop** — Stop file transfer (params: sessionId, reason) |
| 23 | 0x17 | `si.i0` | **FileSyncConfig** — Configure sync parameters |
| 24 | 0x18 | `si.s` | **DeleteFile** |
| 28 | 0x1C | `si.s0` | **SyncFileHead** — Request file header (params: sessionId, startPos, fileSize) |
| 29 | 0x1D | (response only) | **SyncFileTail** — File transfer complete signal |

### Device Settings Commands

| ID (dec) | ID (hex) | Class | Description |
|----------|----------|-------|-------------|
| 103 | 0x67 | `si.e0` | **EnableDownload** (param: bool) |
| 104 | 0x68 | `si.f` | **GetDeviceConfig** |
| 108 | 0x6C | `si.p` | **GetWifiStatus** |
| 109 | 0x6D | `si.a` | **SetWifiMode** (param: bool) |
| 112 | 0x70 | `si.o` | **OTA Command** (params: type, address) |
| 114 | 0x72 | `si.n` | **OTA Data Push** (params: type, address, CRC, data) |
| 116 | 0x74 | `si.m` | **OTA Verify** (params: type, CRC) |
| 120 | 0x78 | `si.x` | **MotorControl** |
| 122 | 0x7A | `si.y` | **GetAngles** (accelerometer data) |
| 124 | 0x7C | `si.w0` | **SetSession** |
| 131 | 0x83 | `si.k0` | **GetStorageDetail** |
| 138 | 0x8A | `si.l` | **GetDeviceStatusDetailed** |
| 141 | 0x8D | `si.r` | **GetCommonSettings** |
| 142 | 0x8E | `si.q` | **SetCommonSettings** |
| 143 | 0x8F | (stream) | **LogSync** — Streaming log data |

### Encryption/Pre-Handshake Commands (portVersion >= 20)

| ID (dec) | ID (hex) | Class | Description |
|----------|----------|-------|-------------|
| 65040 | 0xFE10 | `si.c0` (variant) | **PreHandshakeReq** — Send SN signature chunks |
| 65041 | 0xFE11 | (response) | **PreHandshakeCnf** — Device confirms pre-handshake |
| 65042 | 0xFE12 | `si.d0` | **SendRSAPublicKey** — Send RSA public key chunks |
| 65056 | 0xFE20 | `si.c0` (variant) | **PreHandshakeReq** (alternate, `isNew=true`) |

### Multi-Response Commands

Commands 8, 11, 19, 20, 26, 28, 35, 50, 52, 61, and 143 are **streaming commands** — the request bean is NOT removed from the tracking queue after the first response, allowing multiple response packets per command.

---

## 5. Device Onboarding & QR Code Pairing

After a factory reset, the PLAUD Note displays a QR code on its screen. This QR code is the entry point for the entire onboarding flow — without it, pairing cannot proceed.

### 5.1 QR Code Contents

The QR code encodes (at minimum) two values consumed by the Flutter app via the `mobile_scanner` plugin (Google ML Kit):

| Field | Description |
|-------|-------------|
| **`sn`** | Device serial number — used to match the device during BLE scan |
| **`token`** | Bind token — the shared secret that authenticates the BLE handshake |

The bind token is the critical pairing credential. It is passed directly into the HandshakeReq command (Section 6) as the authentication field. If the token is empty or missing, the handshake fails immediately with `UUID_IS_EMPTY`.

### 5.2 Onboarding Sequence

```
User scans QR code on device screen
        │
        ▼
App extracts {sn, token} from QR payload
        │
        ▼
App initiates BLE scan for nearby PLAUD devices
  (filters by manufacturer data / project codes)
        │
        ▼
App matches discovered BleDevice by serial number
  (device advertises as "PLAUD" + last 4 chars of SN)
        │
        ▼
App calls connectDevice(sn, token, isForceClear)
        │
        ▼
BLE Agent connects GATT → discovers services → enables notifications
        │
        ▼
Handshake begins (see Section 6)
  - bind token from QR is sent in HandshakeReq
  - device validates token and responds
        │
        ▼
On success: time sync → device is CONNECTED
```

### 5.3 Key Implementation Details

**Flutter → Native bridge:** The Flutter layer calls `action/connectDevice` via a MethodChannel, passing `{sn: String, token: String, isForceClear: Boolean}`. The native `FlutterDeviceManager.connectBle()` method (`FlutterDeviceManager.java:4222`) looks up the `BleDevice` by serial number from the scan results, then calls `BleAgent.O()` to initiate the connection with a 30-second connection timeout and 60-second handshake timeout.

**Device matching:** The app maintains a `bleDeviceList` populated during BLE scanning. It iterates this list matching `bleDevice.i()` (serial number) against the QR-provided `sn`. If no match is found, the connection fails with error `-2` ("can not find this sn").

**Token size:** The bind token is zero-padded or truncated to exactly **16 bytes** (firmware portVersion < 9) or **32 bytes** (portVersion >= 9) before being placed in the HandshakeReq packet.

**No cloud registration at pair time:** The initial BLE pairing is entirely local — no HTTP API calls are made during the GATT handshake. Cloud sync (account binding, firmware updates, transcription) happens after the device reaches CONNECTED state.

### 5.4 De-pairing / Factory Reset

The app can de-pair via `action/depairDevice`, which calls `BleAgent.Y()` with an optional `clearStorage` flag. This sends a depair command over BLE, after which the device resets its binding state and returns to the unpaired state (displaying the QR code again).

### 5.5 Implications for Local-Only Operation

To pair with a PLAUD Note without the official app:

1. **Scan the QR code** — extract `sn` and `token` (format TBD; likely a URL or JSON payload).
2. **BLE scan** — filter for PLAUD manufacturer data, match by serial number.
3. **GATT connect** — standard BLE connection to service `0x1910`.
4. **Send HandshakeReq** — command ID 1 with the QR-provided token as the bind secret.
5. **For firmware >= 20** — the RSA pre-handshake (Section 8) adds a significant complication: the `snSignature` must be obtained from PLAUD's cloud API (`POST /device/sn-sign`) — it cannot be generated locally. The `userRSAPublicKey`/`userRSAPrivateKey` are generated locally, but the SN signature is the server-signed trust anchor. See Section 8.2 for bypass options.

The bind token acts as a pre-shared key baked into the device at manufacture. It does not appear to rotate or expire — the same QR code works after repeated resets.

---

## 6. Handshake & Authentication Sequence

The handshake is a multi-phase process. The exact flow depends on `portVersion`.

### 6.1 Legacy Handshake (portVersion < 20)

#### Phase 1: GATT Connect + Service Discovery

1. Client scans for BLE devices with manufacturer data matching PLAUD project codes (712, 880, 881, 882, 888).
2. Client connects to the device's GATT server.
3. Client discovers services and finds service `0x1910`.

#### Phase 2: Enable Notifications

1. Client writes `0x0100` to CCCD (`0x2902`) on the Notify characteristic (`0x2BB0`) to enable notifications.
2. Client sets notification on Battery characteristic (`0x2A19`) via CCCD.
3. Client enables data notification via `s0()` method on the command characteristic.

#### Phase 3: First Handshake

The client sends **Command ID 1** (HandshakeReq) with this payload structure:

```
Bytes 0–2:   Header            [0x01, CMD_ID_LO=0x01, CMD_ID_HI=0x00]
Byte 3:      MTU indicator     (uint8) — 0x02 (constant), padded to byte
Byte 4:      MTU value         (uint8) — 0x00
Byte 5:      Port version      (uint8) — 0x00 (for portVersion < 3, omitted)
Bytes 6–21:  Bind Token        (16 bytes, ASCII, zero-padded right)
             OR
Bytes 6–37:  Bind Token        (32 bytes for portVersion >= 9)
```

The **Bind Token** is a UUID string (hex characters) identifying the paired user session. If empty, handshake fails with `UUID_IS_EMPTY`.

**Device Response (HandShakeRsp):**

```
Byte 0:      Response Type     0x01
Bytes 1–2:   Command ID        0x01, 0x00
Byte 3:      Status            (uint8) — 0x00 = success
Bytes 4–5:   Port Version      (uint16, LE) — device firmware version
Byte 6:      Timezone           (uint8)
Byte 7:      Timezone Minutes   (uint8)
Byte 8:      Audio Channel      (uint8) — 1=mono, 2=stereo
Byte 9:      Support WiFi       (uint8) — 0/1
Byte 10:     No NS/AGC          (uint8) — 0/1
Byte 11:     Is OGG Audio       (uint8) — 0/1
Byte N-3:    Version Type       (char) — e.g., 'V'
Bytes N-2..N: Version Number   (uint24, LE)
```

**Status codes (non-zero = failure):**

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | TOKEN_NOT_MATCH |
| 2 | RECORDING_NOW — device is currently recording, cannot pair |
| 3 | USER_REFUSE — user manually rejected on device |
| 4 | SSN_FAILED — serial number validation failed |
| 255 | MODE_NOT_MATCH — device not in connection mode |

#### Phase 4: Sync Time

After successful handshake, client sends **Command ID 4** (SyncTime):

```
Bytes 0–2:   Header            [0x01, 0x04, 0x00]
Bytes 3–6:   Unix Timestamp    (uint32, LE) — seconds since epoch
Byte 7:      Timezone Hours     (int8) — signed offset
Byte 8:      Timezone Minutes   (int8)
```

This is retried up to 3 times on failure. If it fails, the connection is dropped with `SYNC_TIME_FAIL`.

#### Phase 5: Connected

After time sync, the device is fully connected. The client proceeds to query battery, file lists, etc.

### 6.2 Encrypted Handshake (portVersion >= 20)

Devices with `portVersion >= 20` add an RSA + ChaCha20-Poly1305 key exchange before the legacy handshake.

#### Phase 2.5: Pre-Handshake (after notifications enabled)

**Step A — Send SN Signature:**

The client sends the device's serial number signature (Base64-decoded) in 100-byte chunks using **Command ID 65040** (`0xFE10`):

```
Bytes 0–2:   Header            [0x01, 0x10, 0xFE]
Bytes 3–4:   Command sub-ID    (uint16, LE) = 65040
Byte 5:      Total Chunks      (uint8)
Byte 6:      Chunk Index        (uint8)
Bytes 7–N:   Signature Chunk    (up to 100 bytes)
```

**Step B — Send RSA Public Key:**

After all signature chunks are acknowledged, the client sends its RSA public key in 100-byte chunks using **Command ID 65042** (`0xFE12`):

```
Bytes 0–2:   Header            [0x01, 0x12, 0xFE]
Bytes 3–4:   Command sub-ID    (uint16, LE) = 65042
Byte 5:      Total Chunks      (uint8)
Byte 6:      Chunk Index        (uint8)
Bytes 7–N:   Public Key Chunk   (up to 100 bytes)
```

**Step C — Receive Encrypted Session Keys:**

The device responds with its own RSA-encrypted payload on the Notify characteristic. These arrive as multiple packets with header `0xFE12`. The client:

1. Collects all packets (tracking total count from `value[2]` and sequence from `value[3]`).
2. Sorts by sequence number.
3. Concatenates payloads (stripping 4-byte headers).
4. Decrypts with the user's RSA private key.
5. Extracts session keys from decrypted blob:
   - **Bytes 0–31:** ChaCha20 Key (32 bytes)
   - **Bytes 32–43:** ChaCha20 Nonce (12 bytes)
   - **Bytes 44–55:** ChaCha20 Associated Data (12 bytes)
   - **Bytes 56–N:** Encrypted verification payload

6. Decrypts the verification payload with ChaCha20-Poly1305 using the extracted key/nonce/AD.
7. Verifies the plaintext equals the ASCII string **`"PLAUD.AI"`**.

If verification succeeds, the session keys (E, F, G in the code) are stored and ALL subsequent commands are encrypted.

#### Phase 3 (encrypted): First Handshake + Two-Handshake

After key exchange, the same HandshakeReq (ID 1) is sent, but now encrypted. If the response contains **Command ID 2** (GetSsnRsp), the client extracts the device SSN (serial number) from:

```
Bytes 3–58:  SSN string         (null-terminated ASCII, up to 56 bytes)
Bytes 59:    Version Type        (char)
Bytes 60–62: Version Number      (uint24, LE)
```

Then proceeds to **Two-Handshake** (Command ID 1 again, via `si.z`), which adds:

```
...base handshake fields...
Bytes N–N+7:  SSN               (8 bytes, from device)
Byte N+8:     Hash Length        (uint8) — or 0x00 if no hash
Bytes N+9–M:  Hash Data          (variable)
```

---

## 7. File Transfer Protocol

### 7.1 Listing Files

**Command ID 10** (`GetFileList`), payload:

```
Bytes 0–2:   Header            [0x01, 0x0A, 0x00]
Byte 3:      File Type          (uint8) — recording type filter
```

The response contains file metadata (session IDs, sizes).

### 7.2 Preparing a File Download

**Command ID 20** (`FileSyncPrepare`), payload:

```
Bytes 0–2:   Header            [0x01, 0x14, 0x00]
Byte 3:      File Type          (uint8)
Byte 4:      File Index          (uint8)
```

Response provides the `sessionId` and `fileSize` for the requested file.

### 7.3 Starting File Transfer

**Command ID 28** (`SyncFileHead`), payload:

```
Bytes 0–2:   Header            [0x01, 0x1C, 0x00]
Bytes 3–6:   Session ID        (uint32, LE) — from FileSyncPrepare response
Bytes 7–10:  Start Position    (uint32, LE) — byte offset to resume from (0 for new)
Bytes 11–14: File Size          (uint32, LE) — expected total size
```

Response header (Command ID 28):
```
Byte 3:      Status             (uint8) — 0 = OK, >0 = error
```

If status is 0, the device begins streaming file data as **Type 0x02 packets** on the Notify characteristic.

### 7.4 Receiving File Data

Data arrives as a stream of Type 0x02 notification packets. The client must:

1. **Track position:** Compare the received `fileOffset` against expected position.
2. **Extract payload:** Skip header bytes, read `chunkLength` bytes of audio data.
3. **Detect completion:** Command ID 29 (`SyncFileTail`) response signals end-of-file.
4. **Handle packet loss:** If `fileOffset` doesn't match expected position:
   - Set "resend" flag.
   - Send a new `SyncFileHead` (ID 28) with the last known good position.
   - Device resumes from that offset.
5. **Handle EMPTY_PACKAGE:** Offset = `0x0000FFFF` signals error or end. Status code byte indicates reason.

### 7.5 Stopping File Transfer

**Command ID 22** (`FileSyncStop`), payload:

```
Bytes 0–2:   Header            [0x01, 0x16, 0x00]
Bytes 3–6:   Session ID        (uint32, LE)
Byte 7:      Reason             (uint8) — stop reason code
```

### 7.6 Audio Data Format

- **Raw audio packet size:** `audioChannel * 80` bytes (default: 80 bytes for mono)
- **Frame ratio:** Every 20 bytes of compressed data corresponds to 80 bytes of audio frames
- **Codec:** Opus (via `OpusUtils` native library)
- **Container:** May be OGG (`isOggAudio` flag from handshake)
- **Channels:** 1 (mono) or 2 (stereo), as reported in handshake response

The `BleFile` class provides conversion functions:
- `d(fileSize)` → `(fileSize / 20) * 80` — compressed to PCM byte count
- `c(pcmSize, channels)` → `(pcmSize / (channels * 80)) * 20` — PCM to compressed
- `a(...)` and `b(...)` — calculate positions with protocol overhead factored in (51-byte overhead per transfer block)

---

## 8. Encryption Layer (v20+ Devices)

### Algorithm

**ChaCha20-Poly1305** (AEAD cipher)

### Key Material

| Component | Size | Source |
|-----------|------|--------|
| Key | 32 bytes | From RSA-decrypted device response, bytes 0–31 |
| Nonce | 12 bytes | From RSA-decrypted device response, bytes 32–43 |
| Associated Data (AD) | 12 bytes | From RSA-decrypted device response, bytes 44–55 |

### Encrypted Command Wrapping

When sending (client → device):
1. Increment sequence counter (uint32).
2. Prepend 4-byte LE sequence counter to plaintext command.
3. Encrypt with ChaCha20-Poly1305 using stored key/nonce/AD.
4. Write ciphertext to `0x2BB1`.

When receiving (device → client):
1. Decrypt payload with ChaCha20-Poly1305.
2. Read sequence counter from bytes 0–3.
3. Verify counter > last received counter (replay protection).
4. Process inner bytes 4–N as standard response packet.

### Key Exchange (RSA)

- Client generates a per-user RSA key pair (`userRSAPublicKey`, `userRSAPrivateKey`) locally using PointyCastle's `RSAKeyGenerator` with `FortunaRandom` CSPRNG. These are stored as `user_key` (with `new_user_key`/`old_user_key` for rotation).
- The **SN signature** (`snSignature`) is obtained from PLAUD's cloud API at `POST https://api.plaud.ai/device/sn-sign` — see Section 8.2.
- The APK bundles an `app_private.pem` / `app_public.pem` key pair (in `packages/plaud_flutter_common/assets/audio/`). These are **not** the per-user keys — they are a shared app-level key pair, likely used for E2EE cloud encryption (not for the BLE pre-handshake).

### 8.2 SN Signature Provisioning (Cloud API — the Blocker)

The SN signature is the **critical server-side artifact** required for portVersion >= 20 devices. The device firmware trusts signatures produced by PLAUD's server-side private key — a key that is NOT included in the APK.

#### Flow

```
1. User creates account / logs in
   POST /auth/authorize → access_token

2. App scans QR code → extracts {sn, token}

3. App binds device to account
   POST /device/bind  (with sn, token, auth header)
   → RspDeviceBindDataEntity

4. App requests SN signature from server        ← THE BLOCKER
   POST /device/sn-sign  (with device_sn, public_key_base64)
   → E2eeSignEntity { data: E2eeSignData { signature: "base64..." } }

5. App generates per-user RSA key pair locally
   RSAKeyGenerator + FortunaRandom → {userRSAPublicKey, userRSAPrivateKey}

6. App pushes keys to BLE agent via Flutter MethodChannel:
   action/sendGlobalData {key: "snSignature", value: <from step 4>}
   action/sendGlobalData {key: "userRSAPublicKey", value: <PEM string>}
   action/sendGlobalData {key: "userRSAPrivateKey", value: <PEM string>}

7. BLE pre-handshake proceeds (Section 6.2, Phase 2.5)
```

#### API Details

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `/auth/authorize` | POST | None | Login, returns access_token |
| `/device/bind` | POST | Bearer token | Bind device SN to account |
| `/device/bind-token` | POST | Bearer token | Get/validate bind token |
| `/device/sn-sign` | POST | Bearer token | **Sign device SN** — returns signature |
| `/device/apply-token` | POST | Bearer token | Apply device token |
| `/device/unbind` | POST | Bearer token | Unbind device |

**Base URL:** `https://api.plaud.ai` (production)
**Dev/staging endpoints also exist:** `api-dev.plaud.ai`, `api-staging-apne1.plaud.ai`, `api-test.plaud.ai`

#### What the Device Verifies

The device firmware contains a **server-side RSA public key** (baked into firmware, NOT the `app_public.pem` from the APK). During pre-handshake:

1. Client sends the SN signature (from `/device/sn-sign`) in 100-byte chunks
2. Device verifies the signature against its built-in public key
3. Only if valid → device accepts the RSA public key exchange and proceeds

**This is the fundamental trust anchor:** PLAUD's server signs the SN with a private key only they hold, and the device firmware verifies with the matching public key.

#### Bundled Keys (NOT for BLE handshake)

The APK bundles these RSA keys as Flutter assets (hidden in plain sight under `assets/audio/`):

```
packages/plaud_flutter_common/assets/audio/app_private.pem  (1703 bytes, PKCS8)
packages/plaud_flutter_common/assets/audio/app_public.pem   (450 bytes)
```

These are loaded via `getRSAPrivateKeyFromAssets` / `getRSAPublicKeyFromAssets` and appear to be used for **E2EE cloud encryption** (end-to-end encrypted file storage), not for BLE device authentication. The E2EE system has its own API endpoints (`/auth/...`) and PIN-based key management.

### 8.3 Bypass Options for Local-Only Operation

#### Option A: Intercept the SN Signature (Most Practical)

1. Install PLAUD app on a phone with mitmproxy/Frida SSL pinning bypass
2. Create a PLAUD account and pair the device normally
3. Capture the `POST /device/sn-sign` response — extract the `signature` field
4. The signature is tied to the device SN, not the user account — it should be reusable

#### Option B: Downgrade portVersion (Untested)

The handshake path branches at `l3.java:1956`:
```java
if (this.f36731t.f() >= 20) {  // portVersion from advertisement
    z5();   // RSA pre-handshake path
} else {
    j3();   // Legacy path — no SN signature needed
}
```

The `portVersion` comes from the BLE advertisement data (byte 18 for project codes 888/881). If the device could be tricked into advertising a lower portVersion, or if the client simply ignores the advertised version and sends a legacy HandshakeReq directly, it *might* fall through to the legacy path. However, the device firmware likely enforces this server-side too — sending a legacy handshake to a v20+ device will probably be rejected.

#### Option C: Extract Signature from Paired Phone

If the device was previously paired with the official app, the `snSignature` may be cached in the app's local storage (SharedPreferences, Hive box, or SQLite). On a rooted Android device:
```
/data/data/ai.plaud.android.plaud/shared_prefs/
/data/data/ai.plaud.android.plaud/app_flutter/
```

#### Option D: Firmware Analysis

Extract the server's RSA public key from the device firmware to understand the signature scheme. If it's a standard RSA-SHA256 signature over the SN string, and the server's public key is known, the verification can be studied — though forging a valid signature without the server's private key remains infeasible.

---

## 9. State Machine Pseudocode

```
=== PLAUD BLE Client State Machine ===

STATE: QR_SCAN
    qr_data = scan_qr_code(device_screen)
    sn = qr_data.sn                    // device serial number
    bind_token = qr_data.token         // pairing secret
    → STATE: IDLE

STATE: IDLE
    scan_for_devices(manufacturer_code in [712, 880, 881, 882, 888])
    on device_found WHERE device.serial_number == sn:
        → STATE: CONNECTING

STATE: CONNECTING
    gatt = connect_gatt(device.mac_address)
    start_timeout(CONNECTION_TIMEOUT = 30 seconds)
    on gatt_connected:
        discover_services()
    on services_discovered:
        service = find_service(UUID: 0x1910)
        char_notify = find_characteristic(UUID: 0x2BB0)
        char_write  = find_characteristic(UUID: 0x2BB1)
        char_battery = find_characteristic(UUID: 0x2A19, service: 0x180F)
        → STATE: ENABLING_NOTIFICATIONS

STATE: ENABLING_NOTIFICATIONS
    enable_notification(char_notify)
    write_descriptor(CCCD on char_notify, value: 0x0100)
    enable_notification(char_battery)
    write_descriptor(CCCD on char_battery, value: 0x0100)
    on all_notifications_enabled:
        IF device.portVersion >= 20:
            → STATE: PRE_HANDSHAKE
        ELSE:
            → STATE: HANDSHAKE

STATE: PRE_HANDSHAKE  [portVersion >= 20 only]
    // Step A: Send SN Signature
    signature = base64_decode(stored_sn_signature)
    chunks = split(signature, chunk_size=100)
    FOR i, chunk IN enumerate(chunks):
        send_command(
            cmd_id = 0xFE10,
            payload = [uint16(0xFE10), uint8(len(chunks)), uint8(i)] + chunk
        )
        wait_for_write_confirmation()

    // Step B: Send RSA Public Key
    pubkey_bytes = stored_rsa_public_key.encode()
    chunks = split(pubkey_bytes, chunk_size=100)
    FOR i, chunk IN enumerate(chunks):
        send_command(
            cmd_id = 0xFE12,
            payload = [uint16(0xFE12), uint8(len(chunks)), uint8(i)] + chunk
        )
        wait_for_write_confirmation()

    // Step C: Receive + Decrypt Session Keys
    collected_packets = []
    on notification(data) WHERE uint16(data[0:2]) == 0xFE12:
        total_packets = data[2]
        seq = data[3]
        collected_packets.append( (seq, data[4:]) )
        IF len(collected_packets) == total_packets:
            sort_by_sequence(collected_packets)
            concatenated = concat([p.payload for p in collected_packets])
            decrypted = rsa_decrypt(stored_private_key, concatenated)
            chacha_key   = decrypted[0:32]
            chacha_nonce = decrypted[32:44]
            chacha_ad    = decrypted[44:56]
            verification = chacha20_poly1305_decrypt(
                decrypted[56:], chacha_key, chacha_nonce, chacha_ad
            )
            ASSERT verification.decode('utf-8') == "PLAUD.AI"
            store_session_keys(chacha_key, chacha_nonce, chacha_ad)
            encryption_enabled = TRUE
            → STATE: HANDSHAKE

STATE: HANDSHAKE
    bind_token = get_bind_token()         // from QR code, 16 or 32 hex chars
    IF bind_token is empty:
        → FAIL(UUID_IS_EMPTY)

    send_command(
        cmd_id = 0x01,
        payload = [uint8(0x02), uint8(0x00)]        // MTU fields
                + [uint8(0x00)]                       // portVersion (if >= 3)
                + zero_pad(bind_token, 16 or 32)      // 16 for v<9, 32 for v>=9
    )
    start_timeout(HANDSHAKE_TIMEOUT)

    on response(cmd_id=1, sub_type=1):  // HandShakeRsp
        rsp = parse_handshake_response(data)
        IF rsp.status != 0:
            → FAIL(rsp.status)
        store_device_capabilities(rsp)
        → STATE: SYNC_TIME

    on response(cmd_id=1, sub_type=2):  // GetSsnRsp [portVersion >= 20]
        ssn = parse_ssn(data)
        store_ssn(ssn)
        → STATE: TWO_HANDSHAKE

STATE: TWO_HANDSHAKE  [portVersion >= 20 only]
    send_command(
        cmd_id = 0x01,
        payload = handshake_payload
                + ssn[0:8]                // 8-byte SSN
                + hash_data               // optional hash
    )
    on response(cmd_id=1, sub_type=1):
        rsp = parse_handshake_response(data)
        IF rsp.status != 0:
            → FAIL(rsp.status)
        store_device_capabilities(rsp)
        → STATE: SYNC_TIME

STATE: SYNC_TIME
    attempts = 0
    WHILE attempts < 3:
        send_command(
            cmd_id = 0x04,
            payload = [uint32_le(unix_timestamp)]
                    + [int8(tz_hours)]
                    + [int8(tz_minutes)]
        )
        on response(cmd_id=4):
            IF success:
                cancel_timeout()
                → STATE: CONNECTED
        attempts += 1
    → FAIL(SYNC_TIME_FAIL)

STATE: CONNECTED
    // Device is ready. Client can now:
    //   - Read battery: already streaming via notifications
    //   - List files: send cmd 10 (GetFileList)
    //   - Download file: see FILE_DOWNLOAD sub-machine
    //   - Control recording: send cmd 5
    //   - Query device info: send cmd 3, 9, 131, 138

    === FILE_DOWNLOAD SUB-MACHINE ===

    // Step 1: Prepare
    send_command(cmd_id=20, payload=[uint8(file_type), uint8(file_index)])
    on response(cmd_id=20):
        session_id = parse_session_id(data)
        file_size = parse_file_size(data)

    // Step 2: Request file stream
    position = 0
    output_buffer = []
    send_command(
        cmd_id=28,
        payload = [uint32_le(session_id)]
                + [uint32_le(position)]
                + [uint32_le(file_size)]
    )
    on response(cmd_id=28):
        IF status != 0: → FAIL

    // Step 3: Receive data stream
    LOOP on notification(type=0x02):
        offset = parse_offset(data)
        IF offset == 0x0000FFFF:    // EMPTY_PACKAGE
            status_code = parse_status(data)
            IF status_code == 1:
                → download complete
            ELSE:
                → handle error / request resend
        IF offset != position:       // Packet loss
            // Request resend from last good position
            send_command(cmd_id=22)   // Stop current
            send_command(cmd_id=28,   // Restart from position
                payload=[session_id, position, file_size])
            CONTINUE
        chunk = parse_chunk(data)
        output_buffer.append(chunk)
        position += len(chunk)

    on response(cmd_id=29):          // SyncFileTail
        → download complete, save output_buffer

    // Step 4: Decode audio
    decoded_pcm = opus_decode(output_buffer)
    save_wav(decoded_pcm, channels=audioChannel, sample_rate=16000)
```

---

## 10. Appendix: Device Identification

### Project Codes (from Manufacturer Data)

| Code | Device | BLE Name Prefix |
|------|--------|-----------------|
| 712 | iZYREC | `iZYREC` / `IzyRec` (version-dependent) |
| 880 | PLAUD NotePin | `PLAUD` |
| 881 | Plaud Note Pro | `PLAUD` (portVersion < 20) / `Plaud` (portVersion >= 20) |
| 882 | Plaud NotePin S | `Plaud` |
| 888 | Plaud Note | `PLAUD` |

### Model-Specific Protocol Differences

In this APK version, **all PLAUD models (880/881/882/888) share the same GATT service (`0x1910`) and the same handshake/file-transfer protocol.** No alternate service UUIDs (e.g., `0x02FD`) or alternate characteristics were found. The differences between models are minor:

| Aspect | Note (888) | Note Pro (881) | NotePin (880) / NotePin S (882) |
|--------|-----------|----------------|--------------------------------|
| Advertisement portVersion offset | byte 18 | byte 18 | byte 15 |
| OTA buffer size | 80 bytes | 160 bytes | 80 bytes |
| GATT Service UUID | `0x1910` | `0x1910` | `0x1910` |
| Handshake protocol | Same | Same | Same |

**Source references:**
- Advertisement parsing: `yi/l.java:347` — project codes 888 and 881 read portVersion from `bArr[18]`, others from `bArr[15]`
- OTA buffer: `yi/i.java:252,696` — flag `f37883x` is `false` for 881, selecting 160-byte buffers
- Device naming: `yi/l.java:159–167` and `BleDevice.java:158–178`

### BLE Device Advertisement Fields

From `BleDevice.toString()`:
```
BleDevice{
    name='%s',           // Display name
    macAddress='%s',     // BLE MAC
    rssi=%d,             // Signal strength
    manufacturerCode=%d, // Manufacturer ID (from ScanRecord.getManufacturerSpecificData keyAt(0))
    projectCode=%d,      // 712/880/881/882/888 (from first 3 chars of serial or manufacturer data)
    versionName='%s',    // Firmware version string (e.g., "V0022")
    serialNumber='%s',   // Full serial number
    bindInfo=%d,         // Pairing state (-1 = unknown, read from last adv byte if present)
    portVersion=%d       // Protocol version (critical for handshake path)
}
```

### Manufacturer Data Layout

The `manufacturerSpecificData` byte array from the BLE advertisement is parsed as:

```
Byte 0:         Length prefix (N)
Bytes 1–N:      Project code (uint16 LE if N=2, read as readInt(N*8,...))
Byte N+1:       Version type length
Byte N+2:       Version type char (e.g., 'V')
Bytes N+3...:   Version number (uint, variable width)
                Serial number length + serial number bytes
                portVersion (at offset 18 for codes 888/881, offset 15 for others)
Last 2 bytes:   [flag=0x01][bindInfo] (if present)
```

### BLE Scan Settings

- Scan mode: `SCAN_MODE_LOW_LATENCY` (mode 1)
- Filter: manufacturer-specific data matching known project codes

---

## Key Observations for Interoperability

1. **Bind Token comes from the QR code.** After a factory reset, the device displays a QR code containing the serial number and bind token. This token is the sole authentication secret for the BLE handshake — no cloud API call is needed at pair time. The token appears to be baked into the device at manufacture and does not rotate across resets.

2. **Onboarding is fully local.** The initial BLE pairing (QR scan → GATT connect → handshake) involves no HTTP calls. Cloud services (account sync, transcription, firmware updates) are only contacted after the device reaches CONNECTED state.

3. **portVersion branching is everywhere.** The protocol has significant differences between firmware versions. A compatible client must detect `portVersion` from the advertisement data and follow the correct code path.

4. **The native library `libtnt_ble_utils.so`** handles CRC calculation (`tntGetCrc`, `tntGetFileCrc`) and integer packing. These are straightforward little-endian operations that can be reimplemented.

5. **Audio is Opus-encoded.** Files downloaded from the device are Opus audio frames (80 bytes per frame per channel, 20 bytes compressed). Standard Opus decoders can process this.

6. **Encryption keys are per-session, but the SN signature requires PLAUD's cloud.** Session keys (ChaCha20) are negotiated fresh each connection. The per-user RSA key pair is generated locally. However, the **SN signature** — required for portVersion >= 20 pre-handshake — must be obtained from `POST https://api.plaud.ai/device/sn-sign`, which signs the device serial number with a server-side private key that the device firmware trusts. This is the primary blocker for fully offline operation.

7. **No proprietary transport framing.** The protocol sits directly on standard BLE GATT. Any BLE stack (BlueZ, CoreBluetooth, Web Bluetooth) can implement this.

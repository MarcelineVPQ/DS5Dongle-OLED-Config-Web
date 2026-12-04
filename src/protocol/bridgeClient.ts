// High-level client for the dongle's configurator protocol (firmware src/cmd.cpp),
// over any Ds5Transport. Report payloads here never include the report-id byte.
import { CONFIG_BODY_SIZE, CONFIG_BODY_SIZE_V25, type ConfigBody, decodeConfigBody, encodeConfigBody } from "./config";
import { CALIB_BODY_SIZE, CALIB_PROTO_VER, decodeCalibration, encodeCalibration, type Calibration } from "./calibration";
import { CURVE_PROTO_VER, CURVE_REPORT_BYTES, type CurvesReport, decodeCurvesReport, encodeCurve, isValidCurve, type StickCurve } from "./stickCurve";
import { REMAP_EXTRA_COUNT, type RemapState, decodeRemapFromConfigReport, encodeRemapSet, isValidExtra } from "./remap";
import { DeviceGoneError, MAX_REPORT_PAYLOAD, type Ds5Transport, OLED_MIRROR_BYTES } from "./transport";
import { decodeInputReport, type InputReport } from "../oled/inputReport";
import { KeyedError } from "../errorText";
import {
  crc32,
  crcBytes,
  decodeSetBody,
  decodeSetWire,
  decodeTensionChunk,
  decodeTensionList,
  decodeTensionStatus,
  encodeSetBody,
  encodeSetWire,
  SET_BODY_BYTES,
  SET_WIRE_BYTES,
  TENSION_BACK_TO_SAVED,
  TENSION_CHUNK_AT,
  TENSION_CHUNK_REPLY_BYTES,
  TENSION_LIST_BYTES,
  TENSION_NONE,
  TENSION_SEL,
  TENSION_STAGE_CHUNK,
  TENSION_STATUS_BYTES,
  TENSION_STAGE_CHUNK_V2,
  TENSION_WIRE_VER,
  TENSION_WIRE_VER_BUTTONS,
  tensionChunkSel,
  tensionReport,
  type TensionList,
  type TensionSet,
  type TensionStatus,
} from "./tension";
import {
  BUTTON_PART_BYTES,
  BUTTONS_CHUNK_AT,
  BUTTONS_CHUNKS,
  buttonsChunkReplyBytes,
  buttonsChunkSel,
  decodeButtonsChunk,
  decodeLiveTruth,
  LIVE_TRUTH_BYTES,
  LIVE_TRUTH_REPORT,
  type LiveTruth,
} from "./buttons";
import {
  CTRL_FIRMWARE_BYTES,
  CTRL_HEADER_BYTES,
  CTRL_MAX_PAGES,
  CTRL_PAGE_BYTES,
  CTRL_PAGE_REPLY_BYTES,
  CTRL_SEL,
  type ControllerFirmware,
  type CtrlHeader,
  ctrlInfoReport,
  decodeControllerFirmware,
  decodeCtrlHeader,
} from "./controllerInfo";

export const REPORT = {
  liveInput: 0xf0, // protocol 1.2+, feature bit FEATURE.liveInput
  identity: 0xf1,
  audioCounters: 0xf5,
  bridgeDiag: 0xfd, // the loss counters at [50..61]: firmware 0.9.5-dev.21 (protocol 1.22) on
  remapExtra: 0xed, // protocol 1.9, vendor interface only
  stickCurves: 0xec, // protocol 1.10, vendor interface only
  command: 0xf6,
  config: 0xf7,
  version: 0xf8,
  rssi: 0xf9,
  slots: 0xfa,
  diag: 0xfb,
  cpu: 0xfc,
  oledMirror: 0xef, // protocol 1.4+, feature bit FEATURES2.oledMirror
  calibration: 0xee, // protocol 1.5+, feature bit FEATURES2.calibration
  controllerInfo: 0xeb, // protocol 1.12+, feature bit FEATURES3.controllerInfo; selector in wValue's high byte
  firmwareIdentity: 0xea, // protocol 1.21+, feature bit FEATURES4.firmwareIdentity
  tension: 0xe9, // protocol 1.23+, feature bit FEATURES4.tension; selector in wValue's high byte (tension.ts)
} as const;

// 0xF9's "no reading" byte (firmware src/rssi_poll.h kRssiNoReading).
export const RSSI_NO_READING = -128;

export const FUNC = {
  applyConfig: 0x01,
  save: 0x02,
  reconnectUsb: 0x03,
  switchSlot: 0x04,
  forgetSlot: 0x05,
  wipeSlots: 0x06,
  reboot: 0x07,
  bootsel: 0x08,
  factoryReset: 0x09,
  triggerPreview: 0x0a,
  narrator: 0x0b,
  narratorSay: 0x0c,
  calibration: 0x0d,
  gripTest: 0x0e,
  remap: 0x10,
  remapTemporary: 0x11, // protocol 1.8: a table in RAM only (a game's layout)
  remapRevert: 0x12, // protocol 1.8: back to the saved table
  remapExtra: 0x13, // protocol 1.9: the Edge's extra-button entries
  stickCurves: 0x14, // protocol 1.10: stick response curves (saved or temporary)
  resetTimings: 0x15, // protocol 1.11: start the 0xFC timing counters over (answered at once)
  controllerTest: 0x16, // protocol 1.12: run a read-only controller test command (answer in 0xEB)
  pcSleep: 0x17, // protocol 1.14: [POWER_FLAGS bits], saved on its own (like the narrator)
  oledKey: 0x18, // protocol 1.18: [key 0 KEY0 / 1 KEY1, 0 short / 1 long], pressed like the board's own keys
  oledPad: 0x19, // protocol 1.19: [button, hold ms lo, hi], a controller button for the OLED screens only (games never see it)
  identify: 0x1a, // protocol 1.20: [tenths] the "THIS ONE" screen + LED blink (0 stops; answered at once)
  tensionStage: 0x1c, // protocol 1.23: [ver, offset, data ≤ 60] into the board's staged set (answered at once)
  tensionSave: 0x1d, // protocol 1.23: [ver, slot, crc32 LE] saves the staged set (deferred: flash)
  tensionFeel: 0x1e, // protocol 1.23: [ver, 1, crc32 LE] Feel it with the staged set; [ver, 0] stops it
  tensionDelete: 0x1f, // protocol 1.23: [ver, slot] (deferred: flash)
  tensionChoose: 0x20, // protocol 1.23: [ver, slot / 0xFF none / 0xFE back to the saved choice, temporary 0/1]
  buttonsPause: 0x21, // protocol 1.24 (FEATURES5.keysMouse): [1, seconds 0..10] pauses keys and mouse (TENSION_BUTTONS.md §5.5)
  runSetForNow: 0x22, // protocol 1.24 (FEATURES5.setForNow): [2, 1, crc32] runs the staged set for now; [2, 0] ends it (§6.2)
} as const;

// The commands that take the board off USB on purpose: losing it after one of
// these is their success. For anything else it means the outcome is unknown.
const LEAVES_THE_BUS: ReadonlySet<number> = new Set([FUNC.reconnectUsb, FUNC.reboot, FUNC.bootsel]);

// The protocol major this app speaks. A dongle reporting another major is
// refused (layouts may have changed); a newer minor only adds features.
export const SUPPORTED_PROTO_MAJOR = 1;
// The newest protocol minor this app knows (every feature gate below is at or
// under it): the firmware's PICO_PROTO_MINOR (src/cmd.h), checked against the
// firmware repo by tests/unit/protocolLockstep.test.ts. The simulated board
// (the tests' fake) speaks it unless told otherwise.
export const PROTOCOL_MINOR_KNOWN = 25;

export const IDENTITY_FEATURES = {
  remap: 0x01,
  slots: 0x02,
  rebootBootsel: 0x04,
  factoryReset: 0x08,
  triggerPreview: 0x10,
  liveInput: 0x20, // 0xF0 live input report (protocol 1.2)
  unsavedFlag: 0x40, // identity [19] bit 0 (protocol 1.2)
  narrator: 0x80, // the dongle's own narrator lines, 0x0B / 0x0C (protocol 1.3)
} as const;
// Identity [29] (protocol 1.4): more feature bits.
export const FEATURES2 = {
  oledMirror: 0x01, // 0xEF: the OLED's image as last sent to the panel
  calibration: 0x02, // 0xEE get / 0xF6 0x0D set: stick, trigger, gyro calibration
  gripTest: 0x04, // 0xF6 0x0E: buzz a grip at its haptics strength (protocol 1.6)
  boardName: 0x08, // identity [30..45]: the board's name, e.g. "Pico 2 W" (protocol 1.7)
  temporaryRemap: 0x10, // 0xF6 0x11 / 0x12 and identity [19] bit 1 (protocol 1.8)
  remapExtra: 0x20, // 0xED get / 0xF6 0x13 set: Edge Fn buttons and paddles (protocol 1.9)
  stickCurves: 0x40, // 0xEC get / 0xF6 0x14 set, identity [19] bit 2: stick response curves (protocol 1.10)
  timings: 0x80, // 0xFC [11..62] per-stage timings, 0xF6 0x15 resets them (protocol 1.11)
} as const;

// Identity [46] (protocol 1.12): a third feature byte.
export const FEATURES3 = {
  controllerInfo: 0x01, // 0xEB get / 0xF6 0x16: controller firmware, lifetime counters, battery voltage
  configTail: 0x02, // protocol 1.13: trigger reduction, speaker boost, volume lock, mic / speaker choice, status pin (config body 49 bytes)
  pcSleep: 0x04, // protocol 1.14: what the dongle does when the PC sleeps (identity [47], 0xF6 0x17)
  timedGripTest: 0x08, // protocol 1.15: 0xF6 0x0E [side, tenths] holds the grip test steadily (0 stops)
  micLevel: 0x10, // protocol 1.16: the controller's mic level (config body 50 bytes)
  echoCancel: 0x20, // protocol 1.17: the controller's mic echo cancellation (config body 51 bytes)
  oledKeys: 0x40, // protocol 1.18: 0xF6 0x18 presses KEY0 / KEY1 from the app (short or long)
  oledPad: 0x80, // protocol 1.19: 0xF6 0x19 presses controller buttons for the OLED screens
} as const;
// Identity [49] (protocol 1.20): a fourth feature byte.
export const FEATURES4 = {
  boardId: 0x01, // identity [50..57]: the board's own id (flash unique id), whatever controller is paired
  identify: 0x02, // 0xF6 0x1A [tenths]: the board shows "THIS ONE" on its OLED and blinks its LED
  firmwareIdentity: 0x04, // protocol 1.21: 0xEA, what the board and its firmware are (FirmwareIdentity)
  displayChoice: 0x08, // protocol 1.21: 0xF6 0x1B [display] saves the display the board drives from its next start
  poll1000: 0x10, // protocol 1.22: polling_rate_mode 3 = 1000 Hz (2 stays real-time)
  packetMode: 0x20, // protocol 1.22: config byte 51, the audio report choice (two frames per 0x39, or one per 0x36)
  dockDisconnect: 0x40, // protocol 1.22: config byte 52, drop the controller's link when it is docked (body 53 bytes)
  tension: 0x80, // protocol 1.23: Tension, your own adaptive trigger effects (0xF6 0x1C..0x20, GET 0xE9; docs/TENSION.md in the firmware repo)
} as const;

// Identity [58] (protocol 1.24): a fifth feature byte, one bit per piece of
// Tension buttons as it lands (the firmware's docs/TENSION_BUTTONS.md §6).
export const FEATURES5 = {
  setButtons: 0x01, // button layouts in sets: ButtonPart, 0x1C/0x1D/0x1E ver 2, GET 0xE9 sel 0x80
  pressTypes: 0x02, // Hold, Double press, With PS, Toggle, Turbo
  layers: 0x04,
  liveTruth: 0x08, // GET 0xE8
  keysMouse: 0x10, // key / mouse targets, 0xF6 0x21 (build step 6; the switch itself is announced by the 54-byte body, see supportsKeysMouse)
  gyroMouse: 0x20,
  setForNow: 0x40, // 0xF6 0x22
} as const;
// Identity [59] (protocol 1.24): keys and mouse now.
export const KEYS_MOUSE_FLAGS = {
  up: 0x01, // the keyboard + mouse interface is on the bus now
  paused: 0x02, // keys and mouse are paused (0xF6 0x21)
  saved: 0x04, // keys_mouse is saved on (so: "Reconnect to start keys and mouse")
} as const;
export const BUTTONS_MINOR = 24;

// 0xEA (protocol 1.21, firmware src/fw_identity.h): what this board and its
// firmware are, from the board itself, so an update is matched to the board
// instead of to its name. Numbers as the firmware sends them; boardIdentity.ts
// turns them into the feed's ids.
export interface FirmwareIdentity {
  boardType: number; // 1 pico2_w, 2 pico_w, 0 not in the firmware's table
  persona: number; // 0 DualSense
  personas: number; // bit n = persona n
  flashBuiltBytes: number | null; // what the image was built for
  flashMeasuredBytes: number | null; // read from the flash chip at start-up; null = unknown
  chip: number; // 0 RP2040, 1 RP2350A (QFN60), 2 RP2350B (QFN80), 0xFF unknown
  radio: boolean;
  savedStateOff: boolean; // the flash is smaller than the build: settings can't be saved
  displayRunning: boolean;
  display: number; // the display driven now: 0 none, 1 Waveshare Pico-OLED-1.3
  displays: number; // bit n = display n is in this image
  displaySaved: number; // what runs from the next start
}
export const FIRMWARE_IDENTITY_BYTES = 14;

// Size code n = 4 KiB << n (0 = unknown; above 16 GiB is no flash chip).
const flashBytes = (code: number): number | null => (code > 0 && code <= 22 ? 4096 * 2 ** code : null);

// null when it isn't a layout this app reads (too short, no magic, layout 0).
export function decodeFirmwareIdentity(bytes: Uint8Array): FirmwareIdentity | null {
  if (bytes.length < FIRMWARE_IDENTITY_BYTES || bytes[0] !== 0x46 || bytes[1] !== 0x49 || bytes[2] < 1) return null;
  return {
    boardType: bytes[3] | (bytes[4] << 8),
    persona: bytes[5],
    personas: bytes[6],
    flashBuiltBytes: flashBytes(bytes[7]),
    flashMeasuredBytes: flashBytes(bytes[8]),
    chip: bytes[9],
    radio: (bytes[10] & 0x01) !== 0,
    savedStateOff: (bytes[10] & 0x02) !== 0,
    displayRunning: (bytes[10] & 0x04) !== 0,
    display: bytes[11],
    displays: bytes[12],
    displaySaved: bytes[13],
  };
}
// How long the identify screen shows when the app asks (tenths of a second).
export const IDENTIFY_TENTHS = 30;
// Protocol 1.19: the controller buttons the OLED screens react to, by their
// wire id (firmware src/oled_vpad.h). Only the OLED sees them, never the PC.
export const OLED_PAD_BUTTONS = { up: 0, down: 1, left: 2, right: 3, triangle: 4, circle: 5, cross: 6, square: 7, r1: 8 } as const;
export type OledPadButton = keyof typeof OLED_PAD_BUTTONS;
export const OLED_PAD_MAX_HOLD_MS = 5000; // firmware kMaxHoldMs
// Identity [47] (protocol 1.14, FEATURES3.pcSleep): the PC sleep options.
export const POWER_FLAGS = {
  sleepControllerOff: 0x01, // turn the controller off once the PC has slept 3 s (default on)
  psWakesPc: 0x02, // the PS button wakes the PC (default off)
} as const;
// The longest identity this app reads; older firmware answers its own length.
export const IDENTITY_BYTES = 60;

// What the dongle's OLED shows, pixel for pixel (protocol 1.4).
// The mirror's 1024 image bytes against a 0xEF answer's (they start at [4]).
function samePixels(pixels: Uint8Array, report: Uint8Array): boolean {
  // loop: HOT-PATH-OK — N = 1024 bytes per mirror read (10/s, only while the mirror is shown); stops at the first difference
  for (let i = 0; i < pixels.length; i++) if (pixels[i] !== report[i + 4]) return false;
  return true;
}

export interface OledFrame {
  power: "on" | "dim" | "off"; // dim = the idle breathing dot
  screen: number; // the firmware's current screen, 0-based
  contrast: number; // SH1107 contrast 0..255
  seq: number; // bumps on every flush to the panel
  pixels: Uint8Array; // 128x64, row-major, 16 bytes per row, MSB = leftmost
}

// The narrator's firmware lines (protocol 1.3), in the firmware's order.
export const NARRATOR_LINES = { connected: 0, slot0: 1, batteryLow: 5 } as const;
export const NARRATOR_LANGS = ["en", "de", "fr", "es", "pt-BR", "zh-CN", "ja"] as const;
export const NARRATOR_OFF = 0xff;

export type CommandResult = "ok" | "pending" | "invalid" | "failed" | "busy";
const RESULTS: readonly CommandResult[] = ["ok", "pending", "invalid", "failed", "busy"];

// A protocol 1.x addition announced by a bit in one of identity's feature
// bytes ([29] FEATURES2, [46] FEATURES3), from protocol 1.<minMinor> on.
export function supportsFeature(identity: BridgeIdentity | null, byte: "features2" | "features3" | "features4" | "features5", minMinor: number, bit: number): boolean {
  return !!identity && (identity.protoMajor > 1 || identity.protoMinor >= minMinor) && (identity[byte] & bit) !== 0;
}
export const supportsFeature2 = (identity: BridgeIdentity | null, minMinor: number, bit: number) => supportsFeature(identity, "features2", minMinor, bit);
export const supportsFeature3 = (identity: BridgeIdentity | null, minMinor: number, bit: number) => supportsFeature(identity, "features3", minMinor, bit);
export const supportsFeature4 = (identity: BridgeIdentity | null, minMinor: number, bit: number) => supportsFeature(identity, "features4", minMinor, bit);
// Protocol 1.20: the board can show "THIS ONE" on request (0xF6 0x1A).
export const supportsIdentify = (identity: BridgeIdentity | null) => supportsFeature4(identity, 20, FEATURES4.identify);
// Protocol 1.23: Tension, the board's own adaptive trigger effects.
export const TENSION_MINOR = 23;
export const supportsTension = (identity: BridgeIdentity | null) => supportsFeature4(identity, TENSION_MINOR, FEATURES4.tension);
// Protocol 1.24: the pieces of Tension buttons, each by its identity [58] bit.
export const supportsFeature5 = (identity: BridgeIdentity | null, bit: number) => supportsFeature(identity, "features5", BUTTONS_MINOR, bit);
export const supportsSetButtons = (identity: BridgeIdentity | null) => supportsTension(identity) && supportsFeature5(identity, FEATURES5.setButtons);
// The Keys and mouse switch (build step 1) is the config body's byte 53: the
// firmware announces it by its 54-byte body (identity [6]) from 1.24, before
// [58] bit 4 (which the key targets bring; firmware c7a9688 sends [58] = 0).
export const KEYS_MOUSE_BODY = 54;
export const supportsKeysMouse = (identity: BridgeIdentity | null) => !!identity && (identity.protoMajor > 1 || identity.protoMinor >= BUTTONS_MINOR) && identity.configBodyLength >= KEYS_MOUSE_BODY;
// Protocol 1.25 (issue #28): the OLED's 180° turn, the body's byte 54,
// announced by the minor and the 55-byte body (identity [6]); no feature bit.
export const OLED_ROTATE_MINOR = 25;
export const OLED_ROTATE_BODY = 55;
export const supportsOledRotate = (identity: BridgeIdentity | null) =>
  !!identity && (identity.protoMajor > 1 || identity.protoMinor >= OLED_ROTATE_MINOR) && identity.configBodyLength >= OLED_ROTATE_BODY;

export interface BridgeIdentity {
  protoMajor: number;
  protoMinor: number;
  configBodyLength: number;
  features: number;
  sequence: number;
  lastFunction: number;
  lastResult: CommandResult;
  hostConfigGeneration: number;
  slotCount: number;
  currentSlot: number;
  controllerConnected: boolean;
  // Protocol 1.2+ (feature unsavedFlag): the settings in the dongle's RAM
  // differ from flash. null on firmware that doesn't report it.
  unsaved: boolean | null;
  // Protocol 1.1+; null/false on older firmware.
  charging: boolean;
  batteryFull: boolean;
  lightbar: [number, number, number] | null;
  battery: number | null; // percent, in 10% steps
  // Protocol 1.2+: the player indicator LEDs the PC set (bits 0..4, left to right); 0 on older firmware.
  playerLeds: number;
  // Protocol 1.2+: which controller is connected, and its colorway code from
  // the factory serial ("02" = Cosmic Red; null while unknown or unsupported).
  model: "dualsense" | "edge" | null;
  colorwayCode: string | null;
  // Protocol 1.4+: identity [29], more feature bits (FEATURES2); 0 on older firmware.
  features2: number;
  // Protocol 1.7+: the board the firmware is built for ("Pico 2 W"); null on older firmware.
  boardName: string | null;
  // Protocol 1.8+: a temporary remap (a game's layout) is active; null on older firmware.
  remapTemporary: boolean | null;
  // Protocol 1.10+: a game's stick curves (RAM only) are on; null on older firmware.
  curvesTemporary: boolean | null;
  // Protocol 1.12+: identity [46], a third feature byte (FEATURES3); 0 on older firmware.
  features3: number;
  // Protocol 1.14+ (FEATURES3.pcSleep): identity [47], the POWER_FLAGS bits; null on older firmware.
  powerFlags: number | null;
  // Protocol 1.16+ (FEATURES3.micLevel): identity [48], the PC's mic level as
  // the controller's 0..64 (what micLevel 0 follows); null on older firmware.
  pcMicLevel: number | null;
  // Protocol 1.20+: identity [49], a fourth feature byte (FEATURES4); 0 on older firmware.
  features4: number;
  // Protocol 1.20+ (FEATURES4.boardId): identity [50..57], the board's own id
  // as 16 hex digits (its flash unique id). The same whatever controller is
  // paired, unlike the USB serial (the controller's MAC); null on older firmware.
  boardId: string | null;
  // Protocol 1.24+: identity [58], a fifth feature byte (FEATURES5); 0 on older firmware.
  features5: number;
  // Protocol 1.24+: identity [59], the KEYS_MOUSE_FLAGS bits; null on older firmware.
  keysMouseFlags: number | null;
}

// The DualSense's player patterns (as Linux and games set them) -> player number.
const PLAYER_PATTERNS: Record<number, number> = { 0x04: 1, 0x0a: 2, 0x15: 3, 0x1b: 4, 0x1f: 5 };
export function playerNumber(leds: number): number | null {
  return PLAYER_PATTERNS[leds & 0x1f] ?? null;
}

// ASCII, NUL-padded; printable characters only, anything else means no name.
function boardNameFrom(raw: Uint8Array): string | null {
  const end = raw.indexOf(0);
  const chars = [...raw.subarray(0, end < 0 ? raw.length : end)];
  // loop: HOT-PATH-OK — N ≤ 16 name bytes per identity decode
  if (!chars.length || chars.some((c) => c < 0x20 || c > 0x7e)) return null;
  return String.fromCharCode(...chars).trim() || null;
}

// The board id as the bootloader's USB serial spells it: upper-case hex, in byte order.
// loop: HOT-PATH-OK — N = 8 id bytes per identity decode
const hexId = (raw: Uint8Array): string =>
  Array.from(raw, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();

export function decodeIdentity(bytes: Uint8Array): BridgeIdentity {
  if (bytes.length < 20 || bytes[0] !== 0x44 || bytes[1] !== 0x53 || bytes[2] !== 0x35 || bytes[3] !== 0x4f) {
    throw new KeyedError("desktop.errors.board.notOurs");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    protoMajor: bytes[4],
    protoMinor: bytes[5],
    configBodyLength: bytes[6],
    features: bytes[7],
    sequence: view.getUint16(8, true),
    lastFunction: bytes[10],
    lastResult: RESULTS[bytes[11]] ?? "failed",
    hostConfigGeneration: view.getUint32(12, true),
    slotCount: bytes[16],
    currentSlot: bytes[17],
    controllerConnected: bytes[18] === 1,
    unsaved: (bytes[7] & IDENTITY_FEATURES.unsavedFlag) !== 0 ? (bytes[19] & 0x01) !== 0 : null,
    charging: bytes.length >= 25 && (bytes[20] & 0x01) !== 0,
    batteryFull: bytes.length >= 25 && (bytes[20] & 0x02) !== 0,
    lightbar: bytes.length >= 25 && bytes[18] === 1 ? [bytes[21], bytes[22], bytes[23]] : null,
    battery: bytes.length >= 25 && bytes[24] <= 10 ? bytes[24] * 10 : null,
    playerLeds: bytes.length >= 26 ? bytes[25] & 0x1f : 0,
    model: bytes.length >= 29 && bytes[18] === 1 && bytes[26] !== 0xff ? (bytes[26] === 1 ? "edge" : "dualsense") : null,
    colorwayCode: bytes.length >= 29 && bytes[27] && bytes[28] ? String.fromCharCode(bytes[27], bytes[28]) : null,
    features2: bytes.length >= 30 ? bytes[29] : 0,
    boardName: bytes.length >= 46 && (bytes[29] & FEATURES2.boardName) !== 0 ? boardNameFrom(bytes.subarray(30, 46)) : null,
    remapTemporary: bytes.length >= 30 && (bytes[29] & FEATURES2.temporaryRemap) !== 0 ? (bytes[19] & 0x02) !== 0 : null,
    curvesTemporary: bytes.length >= 30 && (bytes[29] & FEATURES2.stickCurves) !== 0 ? (bytes[19] & 0x04) !== 0 : null,
    features3: bytes.length >= 47 ? bytes[46] : 0,
    powerFlags: bytes.length >= 48 && (bytes[4] > 1 || bytes[5] >= 14) && (bytes[46] & FEATURES3.pcSleep) !== 0 ? bytes[47] : null,
    pcMicLevel: bytes.length >= 49 && (bytes[4] > 1 || bytes[5] >= 16) && (bytes[46] & FEATURES3.micLevel) !== 0 ? bytes[48] : null,
    features4: bytes.length >= 50 && (bytes[4] > 1 || bytes[5] >= 20) ? bytes[49] : 0,
    boardId: bytes.length >= 58 && (bytes[4] > 1 || bytes[5] >= 20) && (bytes[49] & FEATURES4.boardId) !== 0 ? hexId(bytes.subarray(50, 58)) : null,
    features5: bytes.length >= 59 && (bytes[4] > 1 || bytes[5] >= BUTTONS_MINOR) ? bytes[58] : 0,
    keysMouseFlags: bytes.length >= 60 && (bytes[4] > 1 || bytes[5] >= BUTTONS_MINOR) ? bytes[59] & 0x07 : null,
  };
}

// Whether two identity reads say the same thing (field by field), so a poll
// that brings nothing new doesn't re-render the app.
export function sameIdentity(a: BridgeIdentity | null, b: BridgeIdentity | null): boolean {
  if (!a || !b) return a === b;
  // loop: HOT-PATH-OK — N ≈ 30 identity fields compared so a same poll skips the re-render
  return (Object.keys(a) as Array<keyof BridgeIdentity>).every((k) => {
    const x = a[k];
    const y = b[k];
    // loop: HOT-PATH-OK — N ≤ 3 per array field (lightbar RGB), skips re-render
    return Array.isArray(x) && Array.isArray(y) ? x.length === y.length && x.every((v, i) => v === y[i]) : x === y;
  });
}

export class CommandError extends Error {
  constructor(
    public readonly func: number,
    public readonly result: CommandResult,
  ) {
    super(`Command 0x${func.toString(16).padStart(2, "0")} ${result === "failed" ? "failed" : `was rejected (${result})`}`);
    this.name = "CommandError";
  }
}

export interface SlotsInfo {
  addrs: Uint8Array[];
  occupied: boolean[];
}

// Every pairing slot holds a controller (the board's real slots, never the
// Developer card's pretend controllers): the board is then not discoverable
// and won't pair a new controller until one is forgotten.
export function allSlotsTaken(slots: SlotsInfo): boolean {
  // loop: HOT-PATH-OK — N = 4 slots; per 1.5 s slot poll
  return slots.occupied.length > 0 && slots.occupied.every(Boolean);
}

export interface DiagInfo {
  uptimeSeconds: number;
  usbFrames: number;
  btPackets: number;
  peakSpeaker: number;
  peakHaptic: number;
  hciErrors: number;
}

export interface CpuInfo {
  setKhz: number;
  measuredKhz: number;
  vregCode: number;
  tempRaw: number;
  // Protocol 1.11 (FEATURES2.timings), when asked for: per-stage timings; null otherwise.
  timings: CpuTimings | null;
}

// The firmware's timed stages (perf.h), in its order: core0's main loop and
// its parts, then core1's audio frames.
export const TIMING_STAGES = ["loop", "bluetooth", "usb", "audio", "input", "oled", "speaker", "mic"] as const;
export const CPU_REPORT_BYTES = 11;
export const CPU_TIMINGS_REPORT_BYTES = 63;
export const TIMING_MAX_SATURATED = 0xffff; // µs: "this long or longer"

export interface StageTiming {
  avgNs: number; // average since the reset
  maxUs: number; // worst case since the reset (TIMING_MAX_SATURATED = at least that)
}

export interface CpuTimings {
  timerFallback: boolean; // [11] bit 7: the microsecond timer, not the cycle counter
  sinceResetSeconds: number; // saturates at 65535
  stages: StageTiming[]; // TIMING_STAGES order; as many as the dongle reports
}

// 0xFC: 11 bytes of CPU telemetry, then (protocol 1.11, 63 bytes asked) the
// timings: [11] layout version 1 (bit 7 timer fallback), [12] stage count,
// [13..14] seconds since the reset, then per stage a u32 average in ns and a
// u16 worst case in µs. Little-endian.
export function decodeCpu(bytes: Uint8Array): CpuInfo {
  const view = toView(bytes, CPU_REPORT_BYTES);
  return { setKhz: view.getUint32(0, true), measuredKhz: view.getUint32(4, true), vregCode: view.getUint8(8), tempRaw: view.getUint16(9, true), timings: decodeTimings(bytes) };
}

function decodeTimings(bytes: Uint8Array): CpuTimings | null {
  if (bytes.length < 15 || (bytes[11] & 0x7f) !== 1) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.min(bytes[12], Math.floor((bytes.length - 15) / 6));
  const stages = Array.from({ length: count }, (_, i) => ({ avgNs: view.getUint32(15 + 6 * i, true), maxUs: view.getUint16(19 + 6 * i, true) }));
  return { timerFallback: (bytes[11] & 0x80) !== 0, sinceResetSeconds: view.getUint16(13, true), stages };
}

export const AUDIO_COUNTER_NAMES = [
  "usbFrames",
  "btOut",
  "dropRaw",
  "dropEnc",
  "dropHap",
  "core1Loops",
  "core1Encoded",
  "rawPushed",
  "hapPushed",
  "micFrames",
  "micPlc",
  "flashWrites",
  "flashFailures",
  "setFeatureCount",
  "setFeatureLast",
] as const;
// Core1's health after the 15 counters (issue #15), in the 63-byte reply:
// [60] flags (bit0 started, bit1 speaker encoder failed (no memory), bit2 mic
// decoder failed, bit7 = this layout) and [61..62] u16 free heap when core1
// started, in KiB (0 = not known yet). Firmware 0.9.4 to 0.9.5-dev.5 sent them
// as two more u32s (68 bytes), past the 63-byte cap, so only the flags' low
// byte arrived, without bit7: that firmware and older read as no health fields
// (the dashboard falls back to the loop-count check alone, as before).
// Bits 3..6 of [60]: core1's start-up stage (firmware audio.cpp g_c1_stage),
// the last start-up step it reached: 0 never entered core1_entry, 1 entered,
// 2 flash lockout registered, 3 cycle counter on, 4 creating the speaker
// encoder, 5 encoder created, 6 encoder + resampler set up, 7 creating the
// mic decoder, 8 decoder created, 9 running its loop. Every firmware with
// bit7 sends it.
export const CORE1_SPEAKER_FAILED = 0x02;
export const CORE1_MIC_FAILED = 0x04;
export const CORE1_HEALTH_LAYOUT = 0x80;
export const CORE1_STAGE_SHIFT = 3;
export const CORE1_STAGE_MASK = 0x78;
export const CORE1_STAGE_RUNNING = 9;
export const AUDIO_COUNTERS_BYTES = 63;
export type AudioCounters = Record<(typeof AUDIO_COUNTER_NAMES)[number], number> & { core1Flags?: number; core1FreeHeap?: number; core1Stage?: number };

const POLL_INTERVAL_MS = 20;
const COMMAND_TIMEOUT_MS = 3000;
// A test command waits for the dongle's connect-time read (up to ~5 s after
// the controller connects), then up to 3 s for the controller's answer.
const CONTROLLER_TEST_TIMEOUT_MS = 12000;
const CONTROLLER_TEST_POLL_MS = 60;

export class Ds5BridgeClient {
  constructor(
    public readonly transport: Ds5Transport,
    // Told just before a command that takes the board off USB on purpose
    // (BOOTSEL, reboot, USB reconnect): useDs5Bridge then waits for this
    // board to come back instead of showing another one.
    private readonly opts: { onLeaveBus?: (client: Ds5BridgeClient) => void } = {},
  ) {}

  // The board's own id (protocol 1.20), as of the last identity read; null before one or on older firmware.
  get boardId(): string | null {
    return this.protocol?.boardId ?? null;
  }

  get isOpen(): boolean {
    return this.transport.isOpen;
  }

  // The firmware's protocol, as of the last identity read (decides the config layout).
  // cache: OK — key=the client (one per connected board); invalidated=every identity read (the 1 s poll), a new board makes a new client; bound=1 entry
  private protocol: { major: number; minor: number; bodyLength: number; features3: number; features4: number; features5: number; boardId: string | null } | null = null;

  async identity(): Promise<BridgeIdentity> {
    const id = decodeIdentity(await this.transport.getReport(REPORT.identity, IDENTITY_BYTES));
    this.protocol = { major: id.protoMajor, minor: id.protoMinor, bodyLength: id.configBodyLength, features3: id.features3, features4: id.features4, features5: id.features5, boardId: id.boardId };
    return id;
  }

  // Protocol 1.13+: the config body's seven 1.13 settings (49 bytes).
  get configTail(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 13) && (p.features3 & FEATURES3.configTail) !== 0;
  }

  // Protocol 1.16+: the mic level (50 bytes).
  get micLevel(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 16) && (p.features3 & FEATURES3.micLevel) !== 0;
  }

  // Protocol 1.17+: the mic echo cancellation (51 bytes).
  get echoCancel(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 17) && (p.features3 & FEATURES3.echoCancel) !== 0;
  }

  // Protocol 1.22+: the audio report choice and the dock disconnect (53 bytes).
  get configV22(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 22) && (p.features4 & (FEATURES4.packetMode | FEATURES4.dockDisconnect)) !== 0;
  }

  // Protocol 1.24+ with the 54-byte body: keys and mouse from the controller (supportsKeysMouse).
  get configV24(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= BUTTONS_MINOR) && p.bodyLength >= KEYS_MOUSE_BODY;
  }

  // Protocol 1.25+ with the 55-byte body: the OLED's 180° turn (supportsOledRotate).
  get configV25(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= OLED_ROTATE_MINOR) && p.bodyLength >= OLED_ROTATE_BODY;
  }

  // Protocol 1.18+: KEY0 / KEY1 can be pressed from the app (0xF6 0x18).
  get oledKeys(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 18) && (p.features3 & FEATURES3.oledKeys) !== 0;
  }

  // Protocol 1.19+: controller buttons for the OLED screens (0xF6 0x19).
  get oledPad(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 19) && (p.features3 & FEATURES3.oledPad) !== 0;
  }

  // Protocol 1.21+ (identity [49] bit 2): what the board and its firmware
  // are (0xEA); null on older firmware or an answer this app can't read.
  async readFirmwareIdentity(): Promise<FirmwareIdentity | null> {
    const p = this.protocol;
    if (!p || !(p.major > 1 || p.minor >= 21) || (p.features4 & FEATURES4.firmwareIdentity) === 0) return null;
    return decodeFirmwareIdentity(await this.transport.getReport(REPORT.firmwareIdentity, FIRMWARE_IDENTITY_BYTES));
  }

  // Protocol 1.20+: the identify screen (0xF6 0x1A).
  get identifies(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= 20) && (p.features4 & FEATURES4.identify) !== 0;
  }

  // Protocol 1.6+: left and right grip haptics strengths.
  get splitHaptics(): boolean {
    return !!this.protocol && (this.protocol.major > 1 || this.protocol.minor >= 6);
  }

  // Throws if the dongle speaks a protocol major this app doesn't understand.
  async checkCompatible(): Promise<BridgeIdentity> {
    const id = await this.identity();
    if (id.protoMajor !== SUPPORTED_PROTO_MAJOR) {
      throw new KeyedError("desktop.errors.board.protocol", { have: `${id.protoMajor}.${id.protoMinor}`, need: `${SUPPORTED_PROTO_MAJOR}.x` });
    }
    return id;
  }

  // Commands from this app run one at a time, in order: two overlapping ones
  // would read the same sequence number and both fail (or get BUSY).
  private commandQueue: Promise<unknown> = Promise.resolve();

  // Send an 0xF6 function and wait until the dongle reports its outcome.
  // Reboot / BOOTSEL / USB reconnect resolve "gone" once the device leaves the
  // bus; any other command that loses the board on the way throws (its outcome,
  // a save to flash among them, is unknown).
  command(func: number, args: number[] = []): Promise<"ok" | "gone"> {
    const run = this.commandQueue.then(() => this.runCommand(func, args));
    // error: NOT-WORTH — the queue's own copy; the caller gets \`run\` with the error
    this.commandQueue = run.catch(() => undefined);
    return run;
  }

  private async runCommand(func: number, args: number[]): Promise<"ok" | "gone"> {
    const before = await this.identity();
    const payload = new Uint8Array([func, ...args]);
    if (LEAVES_THE_BUS.has(func)) this.opts.onLeaveBus?.(this);
    await this.transport.setReport(REPORT.command, payload);
    const expected = (before.sequence + 1) & 0xffff;
    const deadline = Date.now() + COMMAND_TIMEOUT_MS;

    // loop: SERIAL-REQUIRED — one HID session: polls 0xF1 until the sequence settles, to a deadline
    for (;;) {
      let id: BridgeIdentity;
      try {
        id = await this.identity();
      } catch (cause) {
        if (cause instanceof DeviceGoneError) {
          if (LEAVES_THE_BUS.has(func)) return "gone";
          throw new KeyedError("desktop.errors.usb.gone", undefined, { cause });
        }
        throw cause;
      }
      if (id.sequence !== expected) throw new KeyedError("desktop.errors.board.otherProgram");
      if (id.lastResult === "ok") return "ok";
      if (id.lastResult !== "pending") throw new CommandError(func, id.lastResult);
      if (Date.now() > deadline) throw new KeyedError("desktop.errors.board.timeout");
      await sleep(POLL_INTERVAL_MS);
    }
  }

  async readConfig(): Promise<ConfigBody> {
    // The whole body: older firmware answers its own (shorter) body to this.
    return decodeConfigBody(await this.transport.getReport(REPORT.config, CONFIG_BODY_SIZE_V25));
  }

  // Applies to the dongle's RAM; takes effect immediately. saveToFlash() persists.
  async applyConfig(config: ConfigBody): Promise<void> {
    const body = encodeConfigBody(config, this.splitHaptics, this.configTail, this.micLevel, this.echoCancel, this.configV22, this.configV24, this.configV25);
    await this.command(FUNC.applyConfig, [...body]);
  }

  async saveToFlash(): Promise<void> {
    await this.command(FUNC.save);
  }

  async readRemap(): Promise<RemapState | null> {
    return decodeRemapFromConfigReport(await this.transport.getReport(REPORT.config, MAX_REPORT_PAYLOAD));
  }

  // The firmware saves a remap table to flash immediately.
  async applyRemap(table: number[]): Promise<void> {
    const report = encodeRemapSet(table);
    const [func, ...rest] = report.subarray(0, 4 + table.length);
    await this.command(func, rest);
  }

  // Protocol 1.8: a table for now only (RAM; a reboot or revertRemap() ends
  // it), so a game's layout never rewrites the dongle's flash.
  async applyRemapTemporary(table: number[]): Promise<void> {
    const report = encodeRemapSet(table, FUNC.remapTemporary);
    const [func, ...rest] = report.subarray(0, 4 + table.length);
    await this.command(func, rest);
  }

  // Protocol 1.9: the Edge's Fn buttons and paddles (REMAP_EXTRA_PARTS order).
  async readRemapExtra(): Promise<number[] | null> {
    const b = await this.transport.getReport(REPORT.remapExtra, 5 + REMAP_EXTRA_COUNT);
    if (b.length < 5 + REMAP_EXTRA_COUNT || b[0] !== 0x52 || b[1] !== 0x58) return null;
    return Array.from(b.subarray(5, 5 + REMAP_EXTRA_COUNT));
  }

  // Saved (temporary = false) or for now only (a game's layout).
  async applyRemapExtra(extra: number[], temporary: boolean): Promise<void> {
    if (!isValidExtra(extra)) throw new KeyedError("desktop.errors.badRequest"); // the app's own table (an app bug)
    await this.command(FUNC.remapExtra, [0x52, 0x58, 1, ...extra, temporary ? 1 : 0]);
  }

  // Back to the saved remap table (protocol 1.8), and from 1.10 the saved stick curves too.
  async revertRemap(): Promise<void> {
    await this.command(FUNC.remapRevert);
  }

  // Protocol 1.10: the stick response curves of the slot in use now (saved,
  // and what's active: a game's temporary curves while they're on).
  async readStickCurves(): Promise<CurvesReport | null> {
    return decodeCurvesReport(await this.transport.getReport(REPORT.stickCurves, CURVE_REPORT_BYTES));
  }

  // Saved in the dongle's flash for that slot (temporary = false; ends a
  // game's curves), or for now only (a game's profile; RAM, ended by
  // revertRemap(), a reboot or a saved set).
  async applyStickCurves(slot: number, left: StickCurve, right: StickCurve, temporary: boolean): Promise<void> {
    if (!isValidCurve(left) || !isValidCurve(right)) throw new KeyedError("desktop.errors.badRequest"); // the app's own curve (an app bug)
    await this.command(FUNC.stickCurves, [0x43, 0x56, CURVE_PROTO_VER, slot, ...encodeCurve(left), ...encodeCurve(right), temporary ? 1 : 0]);
  }

  // Re-enumerates USB; the connection drops and the app reconnects on its own.
  async reconnectUsb(): Promise<void> {
    await this.command(FUNC.reconnectUsb);
  }

  async switchSlot(slot: number): Promise<void> {
    await this.command(FUNC.switchSlot, [slot]);
  }

  async forgetSlot(slot: number): Promise<void> {
    await this.command(FUNC.forgetSlot, [slot]);
  }

  async wipeSlots(): Promise<void> {
    await this.command(FUNC.wipeSlots);
  }

  async reboot(): Promise<void> {
    await this.command(FUNC.reboot);
  }

  async enterBootsel(): Promise<void> {
    await this.command(FUNC.bootsel);
  }

  async factoryReset(): Promise<void> {
    await this.command(FUNC.factoryReset);
  }

  // 0 = off, 1-6 = the OLED Trigger Test presets.
  // Rumble on a grip at its current haptics strength (protocol 1.6): ~0.5 s,
  // or, with FEATURES3.timedGripTest (1.15), held steadily for `seconds`
  // (0.1..5; 0 stops a running test, and a new test replaces it).
  async gripTest(side: "left" | "right" | "both", seconds?: number): Promise<void> {
    const s = side === "left" ? 0 : side === "right" ? 1 : 2;
    await this.command(FUNC.gripTest, seconds === undefined ? [s] : [s, Math.max(0, Math.min(50, Math.round(seconds * 10)))]);
  }

  // Protocol 1.18 (FEATURES3.oledKeys): press KEY0 (0) or KEY1 (1) on the
  // board, short or long. The firmware plays it through the same logic as a
  // finger on the key (it wakes the screen; KEY0 = next screen, KEY1 short =
  // back, long = next brightness), OLED wired or not; resolves once the press
  // is queued (up to four wait; a fifth is "busy"). Watch it in the 0xEF mirror.
  async pressOledKey(key: 0 | 1, long: boolean): Promise<void> {
    // error: SHOWN — desktop.errors.board.noOledKeys in the error notice via useDs5Bridge.pressOledKey; the UI only offers the keys when supportsOledKeys
    if (!this.oledKeys) throw new KeyedError("desktop.errors.board.noOledKeys");
    await this.command(FUNC.oledKey, [key, long ? 1 : 0]);
  }

  // Protocol 1.19 (FEATURES3.oledPad): press a controller button for the
  // OLED screens only, held holdMs (0 = a tap, up to 5 s; Settings' Reset /
  // Wipe need triangle held 2 s). The firmware merges it with the
  // controller's own buttons for the screens and never puts it in the
  // controller's report, so games don't see it; it wakes the screen first.
  // Resolves once queued (up to four wait; a fifth is "busy").
  async pressOledPad(button: OledPadButton, holdMs = 0): Promise<void> {
    // error: SHOWN — desktop.errors.board.noOledPad in the error notice via useDs5Bridge.pressOledPad; the UI only offers the pad when supportsOledPad
    if (!this.oledPad) throw new KeyedError("desktop.errors.board.noOledPad");
    const ms = Math.max(0, Math.min(OLED_PAD_MAX_HOLD_MS, Math.round(holdMs)));
    await this.command(FUNC.oledPad, [OLED_PAD_BUTTONS[button], ms & 0xff, ms >> 8]);
  }

  // Protocol 1.20 (FEATURES4.identify): the board shows "THIS ONE" with its
  // name and slot on the OLED, flashing at full brightness, and blinks its
  // LED, for tenths x 0.1 s (0 stops); its screen and LED go back to what
  // they were afterwards. Answered at once (it never makes a command wait).
  async identify(tenths = IDENTIFY_TENTHS): Promise<void> {
    // error: SHOWN — desktop.errors.board.noIdentify via the caller (the board stack hides Identify on older firmware, so this is a bug guard)
    if (!this.identifies) throw new KeyedError("desktop.errors.board.noIdentify");
    await this.command(FUNC.identify, [Math.max(0, Math.min(100, Math.round(tenths)))]);
  }

  async previewTrigger(preset: number): Promise<void> {
    await this.command(FUNC.triggerPreview, [preset]);
  }

  // The dongle's narrator: NARRATOR_OFF, or 1 + an index into NARRATOR_LANGS.
  // It's the byte after the config body (protocol 1.3); null on older firmware.
  async readNarrator(): Promise<number | null> {
    const bytes = await this.transport.getReport(REPORT.config, CONFIG_BODY_SIZE + 1);
    return bytes.length > CONFIG_BODY_SIZE ? bytes[CONFIG_BODY_SIZE] : null;
  }

  // Saved on the dongle by itself (it never saves other unsaved edits).
  async setNarrator(value: number): Promise<void> {
    await this.command(FUNC.narrator, [value]);
  }

  // Protocol 1.14: the PC sleep options (POWER_FLAGS bits). Saved on the
  // dongle by itself, like the narrator; resolves once the dongle has.
  async setPowerFlags(bits: number): Promise<void> {
    await this.command(FUNC.pcSleep, [bits & (POWER_FLAGS.sleepControllerOff | POWER_FLAGS.psWakesPc)]);
  }

  // Plays one of her firmware lines now, whatever the setting (a preview).
  async sayNarratorLine(line: number, lang: number): Promise<void> {
    await this.command(FUNC.narratorSay, [line, lang]);
  }

  async readFirmwareVersion(): Promise<string> {
    const bytes = await this.transport.getReport(REPORT.version, MAX_REPORT_PAYLOAD);
    let end = bytes.indexOf(0);
    if (end < 0) end = bytes.length;
    return new TextDecoder("ascii").decode(bytes.subarray(0, end));
  }

  // The controller's raw input right now (before remapping): buttons, sticks,
  // triggers, touchpad, motion, battery and the active trigger effects.
  // null without a controller: the dongle then answers all zeros, which would
  // decode as D-pad up, both sticks in a corner and two fingers touching.
  async readInput(): Promise<InputReport | null> {
    const bytes = await this.transport.getReport(REPORT.liveInput, 63);
    // loop: HOT-PATH-OK — N = 63 bytes, exits at the first non-zero byte
    return bytes.some((b) => b !== 0) ? decodeInputReport(bytes) : null;
  }

  // The link's RSSI: dB from the Bluetooth receiver's ideal (golden) range,
  // not dBm (0 = ideal, negative = weaker). null = no reading: no link, none
  // yet, or the last read failed (the board answers -128, firmware 0.9.5-dev.16
  // and later), or a short reply. Older firmware sent 0 for no reading.
  async readRssi(): Promise<number | null> {
    const bytes = await this.transport.getReport(REPORT.rssi, 1);
    if (bytes.length < 1) return null;
    const value = bytes[0] >= 128 ? bytes[0] - 256 : bytes[0];
    return value === RSSI_NO_READING ? null : value;
  }

  async readSlots(): Promise<SlotsInfo> {
    const data = await this.transport.getReport(REPORT.slots, 28);
    if (data.length < 28) throw new KeyedError("desktop.errors.board.short");
    // loop: HOT-PATH-OK — N = 4 slots
    const addrs = [0, 1, 2, 3].map((i) => data.slice(i * 6, i * 6 + 6));
    // loop: HOT-PATH-OK — N = 4 slots
    const occupied = [0, 1, 2, 3].map((i) => data[24 + i] === 1);
    return { addrs, occupied };
  }

  async readDiag(): Promise<DiagInfo> {
    const view = toView(await this.transport.getReport(REPORT.diag, 18), 18);
    return {
      uptimeSeconds: view.getUint32(0, true),
      usbFrames: view.getUint32(4, true),
      btPackets: view.getUint32(8, true),
      peakSpeaker: view.getUint8(12),
      peakHaptic: view.getUint8(13),
      hciErrors: view.getUint32(14, true),
    };
  }

  // withTimings: protocol 1.11 (FEATURES2.timings) only; older firmware is asked for 11 bytes as before.
  async readCpu(withTimings = false): Promise<CpuInfo> {
    const info = decodeCpu(await this.transport.getReport(REPORT.cpu, withTimings ? CPU_TIMINGS_REPORT_BYTES : CPU_REPORT_BYTES));
    return withTimings ? info : { ...info, timings: null };
  }

  // Protocol 1.11: starts the timing counters (0xFC [11..62]) over.
  async resetTimings(): Promise<void> {
    await this.command(FUNC.resetTimings);
  }

  // The calibration of the pairing slot in use now (each slot has its own).
  async readCalibration(): Promise<{ slot: number; calibration: Calibration }> {
    const bytes = await this.transport.getReport(REPORT.calibration, 1 + CALIB_BODY_SIZE);
    return { slot: bytes[0], calibration: decodeCalibration(bytes.subarray(1)) };
  }

  // Stored in the dongle's flash at once, for that slot; applies to what games see.
  async setCalibration(slot: number, c: Calibration): Promise<void> {
    await this.command(FUNC.calibration, [0x43, 0x4c, CALIB_PROTO_VER, slot, ...encodeCalibration(c)]);
  }

  // `last`: the frame shown now. When the board's picture is the same (power,
  // screen, contrast and all 1024 image bytes; the frame counter [3] is left
  // out, since the firmware resends an unchanged frame every 20th flush), it
  // is returned as is: no new object or pixel copy, and the caller sees no change.
  async readOledFrame(last?: OledFrame | null): Promise<OledFrame | null> {
    const bytes = await this.transport.getReport(REPORT.oledMirror, OLED_MIRROR_BYTES);
    if (bytes.length < OLED_MIRROR_BYTES) return null;
    const power = bytes[0] === 2 ? "off" : bytes[0] === 1 ? "dim" : "on";
    if (last && last.power === power && last.screen === bytes[1] && last.contrast === bytes[2] && samePixels(last.pixels, bytes)) return last;
    return { power, screen: bytes[1], contrast: bytes[2], seq: bytes[3], pixels: bytes.slice(4) };
  }

  // Protocol 1.12: what the dongle knows about the controller right now.
  async readControllerHeader(): Promise<CtrlHeader | null> {
    return decodeCtrlHeader(await this.transport.getReport(ctrlInfoReport(CTRL_SEL.header), CTRL_HEADER_BYTES));
  }

  // The controller's own firmware (its cached report 0x20); null until the
  // controller has sent it.
  async readControllerFirmware(): Promise<ControllerFirmware | null> {
    return decodeControllerFirmware(await this.transport.getReport(ctrlInfoReport(CTRL_SEL.firmware), CTRL_FIRMWARE_BYTES));
  }

  // Runs a read-only controller test command (controllerInfo.ts CTRL_TEST)
  // and returns its answer, `pages` x 56 bytes, or null when the controller
  // doesn't answer it (older controller firmware). The dongle sends it over
  // Bluetooth from its main loop; this polls until it's done.
  async runControllerTest(dev: number, action: number, pages: number): Promise<Uint8Array | null> {
    const before = await this.readControllerHeader();
    if (!before) throw new KeyedError("desktop.errors.board.noControllerInfo");
    await this.command(FUNC.controllerTest, [dev, action, pages]);
    const expected = (before.request + 1) & 0xff;
    const deadline = Date.now() + CONTROLLER_TEST_TIMEOUT_MS;
    // loop: SERIAL-REQUIRED — one HID session: polls the controller header until done or deadline
    for (;;) {
      const h = await this.readControllerHeader();
      if (!h || h.request !== expected) throw new KeyedError("desktop.errors.board.otherProgram");
      if (h.state === "done") {
        const out = new Uint8Array(pages * CTRL_PAGE_BYTES);
        // loop: SERIAL-REQUIRED — one HID session: page reads must not interleave; 63-byte report cap
        for (let p = 0; p < Math.min(h.pages, pages, CTRL_MAX_PAGES); p++) {
          const r = await this.transport.getReport(ctrlInfoReport(CTRL_SEL.page0 + p), CTRL_PAGE_REPLY_BYTES);
          if (r.length < CTRL_PAGE_REPLY_BYTES || r[0] !== p || r[2] !== expected) throw new KeyedError("desktop.errors.board.short");
          out.set(r.subarray(3, CTRL_PAGE_REPLY_BYTES), p * CTRL_PAGE_BYTES);
        }
        return out;
      }
      if (h.state === "noAnswer") return null;
      if (h.state !== "running") throw new KeyedError("desktop.errors.board.controllerGone");
      if (Date.now() > deadline) throw new KeyedError("desktop.errors.board.controllerTimeout");
      await sleep(CONTROLLER_TEST_POLL_MS);
    }
  }

  async readAudioCounters(): Promise<AudioCounters> {
    return decodeAudioCounters(await this.transport.getReport(REPORT.audioCounters, AUDIO_COUNTERS_BYTES));
  }

  // ---- Tension (protocol 1.23, FEATURES4.tension; the firmware's docs/TENSION.md §7) ----

  get tension(): boolean {
    const p = this.protocol;
    return !!p && (p.major > 1 || p.minor >= TENSION_MINOR) && (p.features4 & FEATURES4.tension) !== 0;
  }

  // Protocol 1.24 (FEATURES5.setButtons): sets carry a button layout; the
  // staged buffer is 494 bytes and 0x1C / 0x1D / 0x1E speak ver 2.
  get setButtons(): boolean {
    const p = this.protocol;
    return this.tension && !!p && (p.major > 1 || p.minor >= BUTTONS_MINOR) && (p.features5 & FEATURES5.setButtons) !== 0;
  }

  // The board has one staged set: staging one and saving it (or feeling it)
  // must not interleave with another stage-and-commit.
  private tensionQueue: Promise<unknown> = Promise.resolve();
  private tensionOp<T>(op: () => Promise<T>): Promise<T> {
    // error: SHOWN — desktop.tension.errors.notOn via the caller's error line (the section offers Tension only when the board has it); a bug guard
    if (!this.tension) return Promise.reject(new KeyedError("desktop.tension.errors.notOn"));
    const run = this.tensionQueue.then(op);
    // error: NOT-WORTH — the queue's own copy; the caller gets \`run\` with the error
    this.tensionQueue = run.catch(() => undefined);
    return run;
  }

  // The whole SetBody into the board's staged buffer (three SETs: 0, 60, 120);
  // from 1.24 the 494-byte wire (nine SETs of ≤ 59 bytes, ver 2). Returns its CRC-32.
  private async stageTension(set: TensionSet): Promise<number> {
    if (this.setButtons) {
      const wire = encodeSetWire(set);
      // loop: SERIAL-REQUIRED — one HID session: nine SETs in protocol order (offsets 0, 59, …, 472)
      for (let at = 0; at < SET_WIRE_BYTES; at += TENSION_STAGE_CHUNK_V2) {
        await this.command(FUNC.tensionStage, [TENSION_WIRE_VER_BUTTONS, at & 0xff, at >> 8, ...wire.subarray(at, at + TENSION_STAGE_CHUNK_V2)]);
      }
      return crc32(wire);
    }
    const body = encodeSetBody(set);
    // loop: SERIAL-REQUIRED — one HID session: three SETs in protocol order (offsets 0, 60, 120)
    for (let at = 0; at < SET_BODY_BYTES; at += TENSION_STAGE_CHUNK) {
      await this.command(FUNC.tensionStage, [TENSION_WIRE_VER, at, ...body.subarray(at, at + TENSION_STAGE_CHUNK)]);
    }
    return crc32(body);
  }

  // 0x1D / 0x1E's framing: ver 2 with set buttons (triggers and buttons), else ver 1.
  private get wireVer(): number {
    return this.setButtons ? TENSION_WIRE_VER_BUTTONS : TENSION_WIRE_VER;
  }

  // Saved in the board's flash in that slot (0..7).
  saveTensionSet(slot: number, set: TensionSet): Promise<void> {
    return this.tensionOp(async () => {
      const crc = await this.stageTension(set);
      await this.command(FUNC.tensionSave, [this.wireVer, slot, ...crcBytes(crc)]);
    });
  }

  // Feel it: the board runs this set (unsaved) instead of its choice until
  // stopped (null) or it restarts.
  feelTension(set: TensionSet | null): Promise<void> {
    return this.tensionOp(async () => {
      if (!set) {
        await this.command(FUNC.tensionFeel, [this.wireVer, 0]);
        return;
      }
      const crc = await this.stageTension(set);
      await this.command(FUNC.tensionFeel, [this.wireVer, 1, ...crcBytes(crc)]);
    });
  }

  deleteTensionSet(slot: number): Promise<void> {
    return this.tensionOp(() => this.command(FUNC.tensionDelete, [TENSION_WIRE_VER, slot]).then(() => undefined));
  }

  // Which set runs: a slot, none, or "saved" (back to the saved choice).
  // temporary = for now only (RAM: a game's profile), else saved in flash.
  chooseTension(slot: number | "none" | "saved", temporary: boolean): Promise<void> {
    const b = slot === "none" ? TENSION_NONE : slot === "saved" ? TENSION_BACK_TO_SAVED : slot;
    return this.tensionOp(() => this.command(FUNC.tensionChoose, [TENSION_WIRE_VER, b, temporary && slot !== "saved" ? 1 : 0]).then(() => undefined));
  }

  // GET 0xE9 sel 0x00: what runs now, per trigger (the live view, ~10 Hz while shown).
  async readTensionStatus(): Promise<TensionStatus | null> {
    if (!this.tension) return null;
    return decodeTensionStatus(await this.transport.getReport(tensionReport(TENSION_SEL.status), TENSION_STATUS_BYTES));
  }

  // GET 0xE9 sel 0x01: which slots hold a set, their CRCs and the choices.
  async readTensionList(): Promise<TensionList | null> {
    if (!this.tension) return null;
    return decodeTensionList(await this.transport.getReport(tensionReport(TENSION_SEL.list), TENSION_LIST_BYTES));
  }

  // One saved set (three chunks, and from 1.24 the seven of its buttons), null for an empty slot. Checked against
  // \`crc\` (the list's): a set saved between two chunk reads reads as changed.
  async readTensionSet(slot: number, crc: number): Promise<TensionSet | null> {
    const body = new Uint8Array(SET_BODY_BYTES);
    // loop: SERIAL-REQUIRED — one HID session: chunk reads must not interleave; 63-byte report cap
    for (let chunk = 0; chunk < TENSION_CHUNK_REPLY_BYTES.length; chunk++) {
      const reply = decodeTensionChunk(await this.transport.getReport(tensionReport(tensionChunkSel(slot, chunk)), TENSION_CHUNK_REPLY_BYTES[chunk]), slot, chunk);
      if (!reply) throw new KeyedError("desktop.errors.board.short");
      if (!reply.used) return null;
      body.set(reply.bytes, TENSION_CHUNK_AT(chunk));
    }
    if (!this.setButtons) {
      // error: SHOWN — desktop.tension.errors.changed via the section's error line (Retry reads again)
      if (crc32(body) !== crc) throw new KeyedError("desktop.tension.errors.changed");
      const set = decodeSetBody(body);
      // error: SHOWN — desktop.tension.errors.unreadable via the section's error line: a set this app can't read (a newer layout)
      if (!set) throw new KeyedError("desktop.tension.errors.unreadable");
      return set;
    }
    // 1.24: the ButtonPart too (GET 0xE9 sel 0x80, seven chunks); the list's CRC covers all 494 bytes.
    const wire = new Uint8Array(SET_WIRE_BYTES);
    wire.set(body, 0);
    // loop: SERIAL-REQUIRED — one HID session: chunk reads must not interleave; 63-byte report cap
    for (let chunk = 0; chunk < BUTTONS_CHUNKS; chunk++) {
      const reply = decodeButtonsChunk(await this.transport.getReport(tensionReport(buttonsChunkSel(slot, chunk)), buttonsChunkReplyBytes(chunk)), slot, chunk);
      if (!reply) throw new KeyedError("desktop.errors.board.short");
      wire.set(reply.bytes.subarray(0, BUTTON_PART_BYTES - BUTTONS_CHUNK_AT(chunk)), SET_BODY_BYTES + BUTTONS_CHUNK_AT(chunk));
    }
    // error: SHOWN — desktop.tension.errors.changed via the section's error line (Retry reads again)
    if (crc32(wire) !== crc) throw new KeyedError("desktop.tension.errors.changed");
    const set = decodeSetWire(wire);
    // error: SHOWN — desktop.tension.errors.unreadable via the section's error line: a set this app can't read (a newer layout)
    if (!set) throw new KeyedError("desktop.tension.errors.unreadable");
    return set;
  }

  // ---- Button layouts on the board (protocol 1.24, FEATURES5; TENSION_BUTTONS.md §6) ----

  // A FEATURES5 piece this board has (the same test as supportsFeature5 on the last identity).
  has5(bit: number): boolean {
    const p = this.protocol;
    return this.setButtons && !!p && (p.features5 & bit) !== 0;
  }

  // GET 0xE8: what the board sent and the PC fetched (live truth, [58] bit 3); null without it or on a reply this app can't read.
  async readLiveTruth(): Promise<LiveTruth | null> {
    if (!this.has5(FEATURES5.liveTruth)) return null;
    return decodeLiveTruth(await this.transport.getReport(LIVE_TRUTH_REPORT, LIVE_TRUTH_BYTES));
  }

  // 0xF6 0x21: keys and mouse paused for `seconds` (0 = end now; [58] bit 4,
  // §5.5). The board ends the pause by itself, so a closed app never leaves it on.
  pauseKeysMouse(seconds: number): Promise<void> {
    if (!this.has5(FEATURES5.keysMouse)) return Promise.resolve();
    return this.command(FUNC.buttonsPause, [1, Math.max(0, Math.min(10, Math.round(seconds)))]).then(() => undefined);
  }

  // 0xF6 0x22: a layout runs for now (RAM only, a game's; [58] bit 6), or (null) ends it.
  runLayoutForNow(set: TensionSet | null): Promise<void> {
    return this.tensionOp(async () => {
      if (!set) {
        await this.command(FUNC.runSetForNow, [TENSION_WIRE_VER_BUTTONS, 0]);
        return;
      }
      const crc = await this.stageTension(set);
      await this.command(FUNC.runSetForNow, [TENSION_WIRE_VER_BUTTONS, 1, ...crcBytes(crc)]);
    });
  }

  // Protocol 1.22+ (the first release with them, firmware 0.9.5-dev.21): the
  // loss counters in 0xFD; null on older firmware (not read) or a short answer.
  async readLossCounters(): Promise<LossCounters | null> {
    const p = this.protocol;
    if (!p || !(p.major > 1 || p.minor >= LOSS_COUNTERS_MINOR)) return null;
    return decodeLossCounters(await this.transport.getReport(REPORT.bridgeDiag, BRIDGE_DIAG_BYTES));
  }
}

// 0xFD (firmware src/cmd.cpp, the bridge-diagnostics report): its loss
// counters. The firmware answers what it has, up to the length asked: 50
// bytes before 0.9.5-dev.21, 62 from it. [50..53] u32 Bluetooth output
// reports dropped because the queue was full (OLED "BT drop"); [54..61] four
// u16, the low 16 bits of counts since boot (they wrap at 65536): mic Opus
// packets dropped coming in (mic_fifo full, OLED "Mic i"), decoded mic frames
// dropped (jitter buffer full, "Mic b"), 1 ms silent mic slices while playing
// (jitter buffer empty, "Mic u"), and times the PC's speaker FIFO was found
// full or overrun ("USB ovr": a lower bound, an overrun past twice the FIFO
// reads as just full). Little-endian.
export const LOSS_COUNTERS_MINOR = 22;
export const BRIDGE_DIAG_BYTES = 62;
export interface LossCounters {
  btSendDrops: number;
  // [54..61]; null when the answer stops before them.
  inside: { micInDrops: number; micBufDrops: number; micUnderruns: number; usbOutOverruns: number } | null;
}
export function decodeLossCounters(bytes: Uint8Array): LossCounters | null {
  if (bytes.length < 54) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const inside =
    bytes.length >= BRIDGE_DIAG_BYTES
      ? { micInDrops: view.getUint16(54, true), micBufDrops: view.getUint16(56, true), micUnderruns: view.getUint16(58, true), usbOutOverruns: view.getUint16(60, true) }
      : null;
  return { btSendDrops: view.getUint32(50, true), inside };
}

// 0xF5: the 15 counters, then core1's health when the firmware sends the
// 63-byte layout (see CORE1_HEALTH_LAYOUT). core1FreeHeap is in bytes (KiB
// precision), undefined while not known; core1Stage only with that layout.
export function decodeAudioCounters(bytes: Uint8Array): AudioCounters {
  const base = AUDIO_COUNTER_NAMES.length * 4;
  const view = toView(bytes, base);
  const out = {} as AudioCounters;
  // loop: HOT-PATH-OK — N = 15 counters
  AUDIO_COUNTER_NAMES.forEach((name, i) => (out[name] = view.getUint32(i * 4, true)));
  if (view.byteLength >= AUDIO_COUNTERS_BYTES && (bytes[base] & CORE1_HEALTH_LAYOUT) !== 0) {
    out.core1Flags = bytes[base] & ~(CORE1_HEALTH_LAYOUT | CORE1_STAGE_MASK);
    out.core1Stage = (bytes[base] & CORE1_STAGE_MASK) >> CORE1_STAGE_SHIFT;
    const kib = view.getUint16(base + 1, true);
    if (kib > 0) out.core1FreeHeap = kib * 1024;
  }
  return out;
}

function toView(bytes: Uint8Array, need: number): DataView {
  if (bytes.length < need) throw new KeyedError("desktop.errors.board.short");
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function sleep(ms: number): Promise<void> {
  // lifetime: OK — fires once (sleep between status polls)
  return new Promise((resolve) => setTimeout(resolve, ms));
}

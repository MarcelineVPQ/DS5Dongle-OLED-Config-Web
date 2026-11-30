// Linux keys relay (firmware docs/TENSION_BUTTONS.md 5.6, issue #30): the
// board's keyboard and mouse reports become uinput events, the board's
// stranded interface is found in sysfs (and left alone when a HID driver has
// it), and the relay starts, types and stops with fake devices. The real
// usbfs and uinput are never opened here.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EV_KEY, EV_REL, EV_SYN, MODIFIER_KEYS, MOUSE_BUTTONS, REL_HWHEEL, REL_WHEEL, REL_X, REL_Y, ReportTranslator, USAGE_TO_KEY, type InputEvent } from "../../electron/main/keysRelay/hidToEvdev";
import {
  BUS_VIRTUAL,
  DISCONNECT_CLAIM_SIZE,
  INPUT_EVENT_SIZE,
  RelayOpenError,
  UINPUT,
  UINPUT_SETUP_SIZE,
  URB_SIZE,
  USB_IOCTL_SIZE,
  USBDEVFS,
  encodeDisconnectClaim,
  encodeEvents,
  encodeUinputSetup,
  type ReadResult,
  type RelayIo,
} from "../../electron/main/keysRelay/linuxIo";
import { KeysRelay, scanBoards, type SysRoots } from "../../electron/main/keysRelay/keysRelay";
import { KEYS } from "../../src/protocol/keys";
import type { KeysRelayStatus } from "../../src/desktop/api";

const KEY_A = 30;
const KEY_B = 48;
const KEY_LEFTSHIFT = 42;
const BTN_LEFT = 272;
const kb = (mods: number, ...keys: number[]) => Uint8Array.from([1, mods, 0, ...keys, ...Array<number>(6 - keys.length).fill(0)]);
function mouse(buttons: number, x: number, y: number, wheel = 0, pan = 0) {
  const b = new Uint8Array(8);
  const v = new DataView(b.buffer);
  b[0] = 2;
  b[1] = buttons;
  v.setInt16(2, x, true);
  v.setInt16(4, y, true);
  v.setInt8(6, wheel);
  v.setInt8(7, pan);
  return b;
}
const key = (code: number, value: number): InputEvent => ({ type: EV_KEY, code, value });
const SYN: InputEvent = { type: EV_SYN, code: 0, value: 0 };

describe("the keyboard and mouse reports as input events", () => {
  it("types each key the Key tab offers (src/protocol/keys.ts), and the modifiers and mouse buttons", () => {
    // loop: test — every key the app can pick
    for (const k of KEYS) expect(USAGE_TO_KEY.has(k.usage), `${k.name} (0x${k.usage.toString(16)})`).toBe(true);
    expect(USAGE_TO_KEY.get(0x04)).toBe(KEY_A);
    expect(USAGE_TO_KEY.get(0x05)).toBe(KEY_B);
    expect(MODIFIER_KEYS[1]).toBe(KEY_LEFTSHIFT);
    expect(MOUSE_BUTTONS[0]).toBe(BTN_LEFT);
  });

  it("sends only what changed: a press, a held key, the release", () => {
    const t = new ReportTranslator();
    expect(t.translate(kb(0x02, 0x04))).toEqual([key(KEY_LEFTSHIFT, 1), key(KEY_A, 1), SYN]);
    expect(t.translate(kb(0x02, 0x04))).toEqual([]); // nothing changed
    expect(t.translate(kb(0x02, 0x04, 0x05))).toEqual([key(KEY_B, 1), SYN]);
    expect(t.translate(kb(0x00, 0x05))).toEqual([key(KEY_LEFTSHIFT, 0), key(KEY_A, 0), SYN]);
    expect(t.translate(kb(0x00))).toEqual([key(KEY_B, 0), SYN]);
  });

  it("keeps the last keys on a rollover report, and counts a key it can't type once per press", () => {
    const t = new ReportTranslator();
    t.translate(kb(0, 0x04));
    expect(t.translate(kb(0, 1, 1, 1, 1, 1, 1))).toEqual([]);
    expect(t.translate(kb(0, 0x04, 0x8d))).toEqual([]); // 0x8D (International 7) has no evdev key
    expect(t.translate(kb(0, 0x04, 0x8d))).toEqual([]);
    expect(t.unmapped).toBe(1);
    t.translate(kb(0, 0x04));
    t.translate(kb(0, 0x04, 0x8d));
    expect(t.unmapped).toBe(2);
  });

  it("moves the mouse with signed motion, wheel and pan, and its buttons", () => {
    const t = new ReportTranslator();
    expect(t.translate(mouse(0x01, -300, 12, -1, 2))).toEqual([
      key(BTN_LEFT, 1),
      { type: EV_REL, code: REL_X, value: -300 },
      { type: EV_REL, code: REL_Y, value: 12 },
      { type: EV_REL, code: REL_WHEEL, value: -1 },
      { type: EV_REL, code: REL_HWHEEL, value: 2 },
      SYN,
    ]);
    expect(t.translate(mouse(0x01, 0, 0))).toEqual([]);
    expect(t.translate(mouse(0x00, 0, 0))).toEqual([key(BTN_LEFT, 0), SYN]);
  });

  it("lets go of everything still down, and ignores what isn't one of its reports", () => {
    const t = new ReportTranslator();
    t.translate(kb(0x02, 0x04));
    t.translate(mouse(0x01, 0, 0));
    expect(t.releaseAll()).toEqual([key(KEY_A, 0), key(KEY_LEFTSHIFT, 0), key(BTN_LEFT, 0), SYN]);
    expect(t.releaseAll()).toEqual([]);
    expect(t.translate(Uint8Array.from([1, 0, 0]))).toEqual([]);
    expect(t.translate(Uint8Array.from([9, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual([]);
    expect(t.malformed).toBe(2);
  });
});

// _IOC(dir, 'U', nr, size) as <asm-generic/ioctl.h> builds it.
const ioc = (dir: number, nr: number, size: number) => ((dir << 30) | (size << 16) | (0x55 << 8) | nr) >>> 0;
const [NONE, WRITE, READ] = [0, 1, 2];

describe("the ioctl numbers and struct layouts (x86-64)", () => {
  it("match <linux/usbdevice_fs.h> and <linux/uinput.h>", () => {
    expect(USBDEVFS.SUBMITURB).toBe(ioc(READ, 10, URB_SIZE));
    expect(USBDEVFS.DISCARDURB).toBe(ioc(NONE, 11, 0));
    expect(USBDEVFS.REAPURB).toBe(ioc(WRITE, 12, 8));
    expect(USBDEVFS.RELEASEINTERFACE).toBe(ioc(READ, 16, 4));
    expect(USBDEVFS.IOCTL).toBe(ioc(READ | WRITE, 18, USB_IOCTL_SIZE));
    expect(USBDEVFS.CONNECT).toBe(ioc(NONE, 23, 0));
    expect(USBDEVFS.DISCONNECT_CLAIM).toBe(ioc(READ, 27, DISCONNECT_CLAIM_SIZE));
    expect(UINPUT.SET_EVBIT).toBe(ioc(WRITE, 100, 4));
    expect(UINPUT.SET_KEYBIT).toBe(ioc(WRITE, 101, 4));
    expect(UINPUT.SET_RELBIT).toBe(ioc(WRITE, 102, 4));
    expect(UINPUT.DEV_SETUP).toBe(ioc(WRITE, 3, UINPUT_SETUP_SIZE));
    expect(UINPUT.DEV_CREATE).toBe(ioc(NONE, 1, 0));
    expect(UINPUT.DEV_DESTROY).toBe(ioc(NONE, 2, 0));
  });

  it("claims only from usbhid", () => {
    const b = encodeDisconnectClaim(5, "usbhid");
    const v = new DataView(b.buffer);
    expect(b.length).toBe(DISCONNECT_CLAIM_SIZE);
    expect(v.getUint32(0, true)).toBe(5);
    expect(v.getUint32(4, true)).toBe(1); // USBDEVFS_DISCONNECT_CLAIM_IF_DRIVER
    expect(new TextDecoder().decode(b.subarray(8, 14))).toBe("usbhid");
    expect(b[14]).toBe(0);
  });

  it("names a virtual device (not Sony's IDs) and writes 24-byte events", () => {
    const s = encodeUinputSetup("DS5 Dongle keys and mouse");
    const v = new DataView(s.buffer);
    expect(v.getUint16(0, true)).toBe(BUS_VIRTUAL);
    expect(v.getUint16(2, true)).toBe(0);
    expect(new TextDecoder().decode(s.subarray(8, 33))).toBe("DS5 Dongle keys and mouse");
    const e = encodeEvents([{ type: EV_REL, code: REL_X, value: -2 }, SYN]);
    const ev = new DataView(e.buffer);
    expect(e.length).toBe(2 * INPUT_EVENT_SIZE);
    expect([ev.getUint16(16, true), ev.getUint16(18, true), ev.getInt32(20, true)]).toEqual([EV_REL, REL_X, -2]);
  });
});

// --- sysfs and the relay -------------------------------------------------

let dir = "";
let roots: SysRoots;
const posix = process.platform !== "win32";

// A board: audio, audio, HID (the DualSense, ep 0x84), configurator (ff),
// then the keys + mouse interface (HID, ep 0x87) and its HID child, with
// `hidDriver` its driver ("" = none, the stranded case).
function board(name: string, bus: number, dev: number, opts: { keys?: boolean; hidDriver?: string; itfDriver?: string } = {}) {
  const d = join(roots.sys, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "idVendor"), "054c\n");
  writeFileSync(join(d, "idProduct"), "0df2\n");
  writeFileSync(join(d, "busnum"), `${bus}\n`);
  writeFileSync(join(d, "devnum"), `${dev}\n`);
  const itfs: [string, string][] = [
    ["01", ""],
    ["01", ""],
    ["03", "ep_84"],
    ["ff", ""],
  ];
  if (opts.keys !== false) itfs.push(["03", "ep_87"]);
  // loop: test — a board's 4-5 interfaces
  itfs.forEach(([cls, ep], i) => {
    const itf = join(d, `${name}:1.${i}`);
    mkdirSync(itf);
    writeFileSync(join(itf, "bInterfaceClass"), `${cls}\n`);
    writeFileSync(join(itf, "bInterfaceNumber"), `0${i}\n`);
    if (ep) mkdirSync(join(itf, ep));
    if (ep === "ep_87") {
      symlinkSync(`../../../../bus/usb/drivers/${opts.itfDriver ?? "usbhid"}`, join(itf, "driver"));
      const hid = join(itf, "0003:054C:0DF2.0036");
      mkdirSync(hid);
      if (opts.hidDriver) symlinkSync(`../../../../../bus/hid/drivers/${opts.hidDriver}`, join(hid, "driver"));
    }
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ds5-keys-"));
  roots = { sys: join(dir, "sys"), dev: "/dev/bus/usb" };
  mkdirSync(roots.sys);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.runIf(posix)("finding the stranded keys + mouse interface", () => {
  it("is interface 5 of a board when no HID driver took it", async () => {
    board("3-1", 3, 9);
    expect(await scanBoards(roots)).toEqual({ stranded: [{ node: "/dev/bus/usb/003/009", ifno: 4, endpoint: 0x87 }], bound: 0 });
  });

  it("leaves it alone when a HID driver has it (a kernel with the fix), or another program holds it", async () => {
    board("3-1", 3, 9, { hidDriver: "playstation" });
    board("3-2", 3, 10, { itfDriver: "usbfs" });
    expect(await scanBoards(roots)).toEqual({ stranded: [], bound: 1 });
  });

  it("finds nothing on a board with keys and mouse off", async () => {
    board("3-1", 3, 9, { keys: false });
    expect(await scanBoards(roots)).toEqual({ stranded: [], bound: 0 });
  });
});

// Fake devices: reads come from a queue the test fills; cancel ends a waiting read.
class FakeIo implements RelayIo {
  typed: InputEvent[][] = [];
  log: string[] = [];
  uinputFails: RelayOpenError | null = null;
  usbFails: RelayOpenError | null = null;
  private pending: ((r: ReadResult) => void) | null = null;
  private queued: ReadResult[] = [];

  push(r: ReadResult) {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      p(r);
    } else this.queued.push(r);
  }

  openUinput() {
    if (this.uinputFails) throw this.uinputFails;
    this.log.push("uinput open");
    return {
      emit: (events: readonly InputEvent[]) => {
        if (events.length > 0) this.typed.push([...events]);
      },
      close: () => this.log.push("uinput close"),
    };
  }

  openUsb(node: string, ifno: number) {
    if (this.usbFails) throw this.usbFails;
    this.log.push(`usb open ${node} ${ifno}`);
    return {
      read: () => {
        const next = this.queued.shift();
        if (next) return Promise.resolve(next);
        return new Promise<ReadResult>((resolve) => (this.pending = resolve));
      },
      cancel: () => this.push({ kind: "stopped" }),
      close: () => this.log.push("usb close"),
    };
  }
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe.runIf(posix)("the relay", () => {
  it("types what the board sends, and lets go and gives the interface back when the board leaves", async () => {
    board("3-1", 3, 9);
    const io = new FakeIo();
    const changes: KeysRelayStatus[] = [];
    const relay = new KeysRelay(
      () => Promise.resolve(io),
      roots,
      (s) => changes.push(s),
    );
    expect(await relay.refresh()).toBe("running");
    expect(io.log).toEqual(["uinput open", "usb open /dev/bus/usb/003/009 4"]);
    io.push({ kind: "report", bytes: kb(0, 0x04) });
    await settle();
    expect(io.typed).toEqual([[key(KEY_A, 1), SYN]]);
    io.push({ kind: "gone" });
    await settle();
    expect(io.typed.at(-1)).toEqual([key(KEY_A, 0), SYN]);
    expect(io.log.slice(-2)).toEqual(["uinput close", "usb close"]);
    expect(relay.status()).toBe("off");
    expect(changes).toEqual(["running", "off"]);
  });

  it("starts once per board however often the page asks, and stop() ends it", async () => {
    board("3-1", 3, 9);
    const io = new FakeIo();
    const relay = new KeysRelay(() => Promise.resolve(io), roots);
    await Promise.all([relay.refresh(), relay.refresh()]);
    await relay.refresh();
    expect(io.log.filter((l) => l.startsWith("usb open"))).toHaveLength(1);
    await relay.stop();
    expect(io.log.slice(-2)).toEqual(["uinput close", "usb close"]);
    expect(relay.status()).toBe("off");
  });

  it("says why it couldn't start, and never takes the interface without uinput", async () => {
    board("3-1", 3, 9);
    const io = new FakeIo();
    io.uinputFails = new RelayOpenError("noUinput", "open /dev/uinput");
    const relay = new KeysRelay(() => Promise.resolve(io), roots);
    expect(await relay.refresh()).toBe("noUinput");
    expect(io.log).toEqual([]);
    io.uinputFails = null;
    io.usbFails = new RelayOpenError("noUsbAccess", "open");
    expect(await relay.refresh()).toBe("noUsbAccess");
    expect(io.log).toEqual(["uinput open", "uinput close"]);
  });

  it("does nothing when the kernel handles the interface", async () => {
    board("3-1", 3, 9, { hidDriver: "playstation" });
    const io = new FakeIo();
    const relay = new KeysRelay(() => Promise.resolve(io), roots);
    expect(await relay.refresh()).toBe("kernel");
    expect(io.log).toEqual([]);
  });
});

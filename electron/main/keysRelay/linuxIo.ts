// The keys relay's two Linux devices (firmware docs/TENSION_BUTTONS.md
// section 5.6, issue #30), through libc with koffi:
//  - the board's usbfs node: interface 5 (keyboard + mouse) taken from usbhid
//    with USBDEVFS_DISCONNECT_CLAIM (only from usbhid, no root needed with the
//    node's uaccess), one interrupt URB on its IN endpoint, reaped on koffi's
//    async pool (a blocked call, so nothing polls); at the end the interface is
//    released and usbhid put back (USBDEVFS_CONNECT);
//  - /dev/uinput: one virtual keyboard + mouse (BUS_VIRTUAL, not Sony's IDs).
// The ioctl numbers and struct layouts were printed from <linux/usbdevice_fs.h>
// and <linux/uinput.h> (x86-64, the only Linux build) and are pinned in
// tests/unit/keysRelay.test.ts.
import { ALL_KEY_CODES, ALL_REL_CODES, EV_KEY, EV_REL, EV_SYN, type InputEvent } from "./hidToEvdev";

export const USBDEVFS = {
  SUBMITURB: 0x8038550a,
  DISCARDURB: 0x550b,
  REAPURB: 0x4008550c,
  RELEASEINTERFACE: 0x80045510,
  IOCTL: 0xc0105512,
  CONNECT: 0x5517,
  DISCONNECT_CLAIM: 0x8108551b,
} as const;
export const DISCONNECT_CLAIM_IF_DRIVER = 0x01;
export const URB_TYPE_INTERRUPT = 1;
export const URB_SIZE = 56; // type@0 endpoint@1 status@4 flags@8 buffer@16 buffer_length@24 actual_length@28
export const DISCONNECT_CLAIM_SIZE = 264; // interface@0 flags@4 driver[256]@8
export const USB_IOCTL_SIZE = 16; // ifno@0 ioctl_code@4 data@8

export const UINPUT = {
  SET_EVBIT: 0x40045564,
  SET_KEYBIT: 0x40045565,
  SET_RELBIT: 0x40045566,
  DEV_SETUP: 0x405c5503,
  DEV_CREATE: 0x5501,
  DEV_DESTROY: 0x5502,
} as const;
export const UINPUT_SETUP_SIZE = 92; // input_id {bustype, vendor, product, version}@0 name[80]@8 ff_effects_max@88
export const INPUT_EVENT_SIZE = 24; // timeval@0 type@16 code@18 value@20
export const BUS_VIRTUAL = 0x06;
export const UINPUT_NAME = "DS5 Dongle keys and mouse";
const O_RDWR = 0o2;
const O_CLOEXEC = 0o2000000;
const O_NONBLOCK = 0o4000;
const REPORT_BUFFER = 16; // the endpoint's wMaxPacketSize
const ENOENT = 2;

// Why a device couldn't be opened, for the app's notice.
export type OpenFailure = "noUsbAccess" | "busy" | "noUinput" | "failed";
export class RelayOpenError extends Error {
  constructor(
    readonly failure: OpenFailure,
    detail: string,
  ) {
    super(detail);
  }
}

export type ReadResult = { kind: "report"; bytes: Uint8Array } | { kind: "stopped" } | { kind: "gone" };
export interface UsbIn {
  read(): Promise<ReadResult>;
  // Ends a waiting read with "stopped" (from the main thread).
  cancel(): void;
  // Releases the interface and gives it back to usbhid.
  close(): void;
}
export interface UinputOut {
  emit(events: readonly InputEvent[]): void;
  close(): void;
}
export interface RelayIo {
  openUsb(node: string, ifno: number, endpoint: number): UsbIn;
  openUinput(): UinputOut;
}

// --- Pure encoders (tested) ------------------------------------------------

export function encodeDisconnectClaim(ifno: number, driver: string): Uint8Array {
  const b = new Uint8Array(DISCONNECT_CLAIM_SIZE);
  const v = new DataView(b.buffer);
  v.setUint32(0, ifno, true);
  v.setUint32(4, DISCONNECT_CLAIM_IF_DRIVER, true);
  b.set(new TextEncoder().encode(driver).subarray(0, 255), 8);
  return b;
}

export function encodeUinputSetup(name: string): Uint8Array {
  const b = new Uint8Array(UINPUT_SETUP_SIZE);
  const v = new DataView(b.buffer);
  v.setUint16(0, BUS_VIRTUAL, true);
  v.setUint16(2, 0, true); // vendor
  v.setUint16(4, 0, true); // product
  v.setUint16(6, 1, true); // version
  b.set(new TextEncoder().encode(name).subarray(0, 79), 8);
  return b;
}

export function encodeEvents(events: readonly InputEvent[]): Uint8Array {
  const b = new Uint8Array(events.length * INPUT_EVENT_SIZE);
  const v = new DataView(b.buffer);
  // loop: HOT-PATH-OK — N ≤ 22 events per report (8 modifiers, 12 key changes, SYN), per report
  events.forEach((e, i) => {
    const o = i * INPUT_EVENT_SIZE; // the time stays 0: the kernel stamps it
    v.setUint16(o + 16, e.type, true);
    v.setUint16(o + 18, e.code, true);
    v.setInt32(o + 20, e.value, true);
  });
  return b;
}

// --- libc through koffi (Linux only, loaded on first use) -------------------

interface Libc {
  open(path: string, flags: number): number;
  close(fd: number): number;
  write(fd: number, buf: Uint8Array, n: number): number;
  ioctlPtr(fd: number, req: number, arg: Uint8Array | unknown): number;
  ioctlVal(fd: number, req: number, arg: number | bigint): number;
  reapAsync(fd: number, req: number, out: unknown[], cb: (err: unknown, res: number) => void): void;
  errno(): number;
  alloc(len: number): unknown;
  free(ptr: unknown): void;
  address(ptr: unknown): bigint;
  // Copies out of and into unmanaged memory. Never koffi.view(): Electron forbids external buffers and ends the app.
  read(ptr: unknown, len: number): Uint8Array;
  fill(ptr: unknown, bytes: Uint8Array): void;
}

// cache: OK — key=none (libc never changes); invalidated=never; bound=one handle per app run
let libcHandle: Promise<Libc> | null = null;
export async function loadLibc(): Promise<Libc> {
  const koffi = (await import("koffi")).default;
  const libc = koffi.load("libc.so.6");
  const open = libc.func("int open(const char *path, int flags)");
  const close = libc.func("int close(int fd)");
  const write = libc.func("long write(int fd, const void *buf, unsigned long count)");
  // ioctl is variadic; these fixed prototypes match its ABI on x86-64 for one
  // pointer or integer argument, and a fixed prototype is what koffi's async
  // call needs (variadic functions can't be called async).
  const ioctlPtr = libc.func("ioctl", "int", ["int", "ulong", "void *"]);
  const ioctlVal = libc.func("ioctl", "int", ["int", "ulong", "uintptr_t"]);
  const ioctlReap = libc.func("ioctl", "int", ["int", "ulong", koffi.out(koffi.pointer("void *"))]);
  return {
    open: (p, f) => open(p, f) as number,
    close: (fd) => close(fd) as number,
    write: (fd, b, n) => Number(write(fd, b, n)),
    ioctlPtr: (fd, r, a) => ioctlPtr(fd, r, a) as number,
    ioctlVal: (fd, r, a) => ioctlVal(fd, r, a) as number,
    reapAsync: (fd, r, out, cb) => ioctlReap.async(fd, r, out, cb),
    errno: () => koffi.errno(),
    alloc: (len) => koffi.alloc("uint8_t", len),
    free: (p) => koffi.free(p),
    address: (p) => koffi.address(p),
    read: (p, len) => koffi.decode(p, "uint8_t", len) as Uint8Array,
    fill: (p, bytes) => koffi.encode(p, "uint8_t", bytes, bytes.length),
  };
}
const libc = () => (libcHandle ??= loadLibc());

const openFailure = (errno: number): OpenFailure => (errno === 13 /* EACCES */ || errno === 1 /* EPERM */ ? "noUsbAccess" : errno === 16 /* EBUSY */ ? "busy" : "failed");

export class UsbfsIn implements UsbIn {
  private urb: unknown;
  private data: unknown;
  private submitted = false;
  private cancelled = false;
  private closed = false;

  constructor(
    private readonly c: Libc,
    private readonly fd: number,
    private readonly ifno: number,
    private readonly endpoint: number,
  ) {
    // lifetime: OK — freed in close(), after the URB is reaped or discarded
    this.urb = c.alloc(URB_SIZE);
    // lifetime: OK — freed in close(), with the URB that points at it
    this.data = c.alloc(REPORT_BUFFER);
  }

  read(): Promise<ReadResult> {
    if (this.cancelled || this.closed) return Promise.resolve({ kind: "stopped" });
    const u = new Uint8Array(URB_SIZE);
    const v = new DataView(u.buffer);
    v.setUint8(0, URB_TYPE_INTERRUPT);
    v.setUint8(1, this.endpoint);
    v.setBigUint64(16, this.c.address(this.data), true);
    v.setInt32(24, REPORT_BUFFER, true);
    this.c.fill(this.urb, u);
    if (this.c.ioctlPtr(this.fd, USBDEVFS.SUBMITURB, this.urb) !== 0) {
      // error: PASSES-ON — a refused submit is the board leaving (ENODEV/ESHUTDOWN); the relay stops and says so
      return Promise.resolve({ kind: "gone" });
    }
    this.submitted = true;
    return new Promise((resolve) => {
      // lifetime: OK — one async reap per submitted URB; it returns when the board answers, cancel() discards it, or the board leaves
      this.c.reapAsync(this.fd, USBDEVFS.REAPURB, [null], (err, res) => {
        this.submitted = false;
        // error: PASSES-ON — a failed reap is the board leaving (the fd and URB are ours and valid until close); the relay stops
        if (err || res !== 0) return resolve({ kind: this.cancelled ? "stopped" : "gone" });
        const reaped = this.c.read(this.urb, URB_SIZE);
        const rv = new DataView(reaped.buffer, reaped.byteOffset, URB_SIZE);
        const status = rv.getInt32(4, true);
        if (status === -ENOENT || this.cancelled) return resolve({ kind: "stopped" });
        if (status !== 0) return resolve({ kind: "gone" });
        const n = Math.max(0, Math.min(REPORT_BUFFER, rv.getInt32(28, true)));
        resolve({ kind: "report", bytes: this.c.read(this.data, REPORT_BUFFER).slice(0, n) });
      });
    });
  }

  cancel(): void {
    this.cancelled = true;
    // error: NOT-WORTH — no URB in flight (EINVAL): the next read() returns "stopped" anyway
    if (this.submitted) this.c.ioctlVal(this.fd, USBDEVFS.DISCARDURB, this.c.address(this.urb));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const ifno = new Uint8Array(4);
    new DataView(ifno.buffer).setUint32(0, this.ifno, true);
    // error: LOGGED-OK — the board already left (ENODEV): nothing to give back
    this.c.ioctlPtr(this.fd, USBDEVFS.RELEASEINTERFACE, ifno);
    const req = new Uint8Array(USB_IOCTL_SIZE);
    const rv = new DataView(req.buffer);
    rv.setInt32(0, this.ifno, true);
    rv.setInt32(4, USBDEVFS.CONNECT, true);
    // error: LOGGED-OK — usbhid not put back (the board left, or it's already bound): the next plug binds it anyway
    this.c.ioctlPtr(this.fd, USBDEVFS.IOCTL, req);
    this.c.close(this.fd);
    // A URB still in flight would be written after free: only free once none is.
    if (!this.submitted) {
      this.c.free(this.urb);
      this.c.free(this.data);
    }
  }
}

class UinputDevice implements UinputOut {
  private closed = false;
  constructor(
    private readonly c: Libc,
    private readonly fd: number,
  ) {}

  emit(events: readonly InputEvent[]): void {
    if (this.closed || events.length === 0) return;
    const b = encodeEvents(events);
    // error: LOGGED-OK — a write to our own uinput device fails only if it's gone (app quitting); the relay stops with the board anyway
    this.c.write(this.fd, b, b.length);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // error: NOT-WORTH — destroy on our own fd; close() below destroys the device too
    this.c.ioctlVal(this.fd, UINPUT.DEV_DESTROY, 0);
    this.c.close(this.fd);
  }
}

export async function linuxRelayIo(): Promise<RelayIo> {
  const c = await libc();
  return {
    openUsb(node, ifno, endpoint) {
      // lifetime: OK — closed by UsbfsIn.close() when the relay stops (board gone, keys off, app quit)
      const fd = c.open(node, O_RDWR | O_CLOEXEC);
      if (fd < 0) throw new RelayOpenError(openFailure(c.errno()), `open ${node}`);
      if (c.ioctlPtr(fd, USBDEVFS.DISCONNECT_CLAIM, encodeDisconnectClaim(ifno, "usbhid")) !== 0) {
        const e = c.errno();
        c.close(fd);
        throw new RelayOpenError(openFailure(e), `claim interface ${ifno}`);
      }
      return new UsbfsIn(c, fd, ifno, endpoint);
    },
    openUinput() {
      // lifetime: OK — closed by UinputDevice.close() when the relay stops
      const fd = c.open("/dev/uinput", O_RDWR | O_CLOEXEC | O_NONBLOCK);
      if (fd < 0) {
        const e = c.errno();
        throw new RelayOpenError(e === 13 || e === 1 || e === 2 ? "noUinput" : "failed", "open /dev/uinput");
      }
      const fail = (what: string): never => {
        const e = c.errno();
        c.close(fd);
        throw new RelayOpenError("failed", `${what} (errno ${e})`);
      };
      // loop: NOT-WORTH — N = 3 event types, once per relay start
      for (const ev of [EV_SYN, EV_KEY, EV_REL]) if (c.ioctlVal(fd, UINPUT.SET_EVBIT, ev) !== 0) fail("UI_SET_EVBIT");
      // loop: NOT-WORTH — N ≈ 140 key codes, once per relay start
      for (const k of ALL_KEY_CODES) if (c.ioctlVal(fd, UINPUT.SET_KEYBIT, k) !== 0) fail("UI_SET_KEYBIT");
      // loop: NOT-WORTH — N = 4 axes, once per relay start
      for (const r of ALL_REL_CODES) if (c.ioctlVal(fd, UINPUT.SET_RELBIT, r) !== 0) fail("UI_SET_RELBIT");
      if (c.ioctlPtr(fd, UINPUT.DEV_SETUP, encodeUinputSetup(UINPUT_NAME)) !== 0) fail("UI_DEV_SETUP");
      if (c.ioctlVal(fd, UINPUT.DEV_CREATE, 0) !== 0) fail("UI_DEV_CREATE");
      return new UinputDevice(c, fd);
    },
  };
}

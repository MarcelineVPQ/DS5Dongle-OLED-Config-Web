// Linux: keys and mouse from the controller, through the app (firmware
// docs/TENSION_BUTTONS.md section 5.6, issue #30). The kernel's
// hid-playstation claims the board's keyboard + mouse interface (it has
// Sony's IDs), fails on it and leaves it with no HID driver, so nothing the
// board sends there reaches the desktop. While the app runs, this reads that
// interface and types what it reads through /dev/uinput.
//
// It starts only for an interface that really has no HID driver: on a kernel
// with the hid-playstation fix (docs/kernel in the firmware repo) the
// interface is bound and this does nothing. The page asks for a refresh when
// a board comes or goes or its keys+mouse state changes; each relay stops on
// its own when its board leaves.
import { readlink } from "node:fs/promises";
import { join } from "node:path";
import type { KeysRelayStatus } from "../../../src/desktop/api";
import { logged } from "../../../src/errorText";
import { boardDevices, sysList, sysRead } from "../usbSysfs";
import { ReportTranslator } from "./hidToEvdev";
import { RelayOpenError, type RelayIo, type UinputOut, type UsbIn } from "./linuxIo";

const HID_CLASS = "03";
const KEYS_ENDPOINT = 0x87; // firmware TENSION_BUTTONS.md 5.4: the keys+mouse interface's interrupt IN

export interface SysRoots {
  sys: string; // /sys/bus/usb/devices
  dev: string; // /dev/bus/usb
}
const REAL_ROOTS: SysRoots = { sys: "/sys/bus/usb/devices", dev: "/dev/bus/usb" };

// A board's keyboard + mouse interface that no HID driver has taken.
export interface StrandedInterface {
  node: string; // /dev/bus/usb/BBB/DDD
  ifno: number;
  endpoint: number;
}
export interface ScanResult {
  stranded: StrandedInterface[];
  bound: number; // keys interfaces a HID driver has (a fixed kernel): nothing to do
}

const HID_CHILD = /^[0-9a-f]{4}:054c:0(ce6|df2)\.[0-9a-f]{4}$/i;

export async function scanBoards(roots: SysRoots = REAL_ROOTS): Promise<ScanResult> {
  const result: ScanResult = { stranded: [], bound: 0 };
  // loop: NOT-WORTH — the boards on USB (usually 1), once per refresh (a board plugged, keys turned on)
  for (const board of await boardDevices(roots)) {
    // loop: NOT-WORTH — a board's 3-6 interfaces, once per refresh
    for (const itf of board.interfaces) {
      if (itf.cls !== HID_CLASS) continue;
      const entries = await sysList(itf.dir);
      if (!entries.includes(`ep_${KEYS_ENDPOINT.toString(16)}`)) continue; // the DualSense's interface
      const ifno = parseInt((await sysRead(join(itf.dir, "bInterfaceNumber"))) ?? "", 16);
      if (!Number.isInteger(ifno)) continue;
      // error: NOT-WORTH — no driver link: the interface is unbound (ours to take only if usbhid had it; the claim checks)
      const itfDriver = await readlink(join(itf.dir, "driver")).catch(() => null);
      if (itfDriver && !itfDriver.endsWith("/usbhid")) continue; // usbfs (a relay holds it already) or something else
      // loop: NOT-WORTH — one interface's few sysfs entries, once per refresh
      const hid = entries.find((n) => HID_CHILD.test(n));
      // error: NOT-WORTH — no driver link = no HID driver took the interface (the case this relay is for)
      const hidDriver = hid ? await readlink(join(itf.dir, hid, "driver")).catch(() => null) : null;
      if (hidDriver) result.bound++;
      else result.stranded.push({ node: board.node, ifno, endpoint: KEYS_ENDPOINT });
    }
  }
  return result;
}

interface Running {
  usb: UsbIn;
  out: UinputOut;
  done: Promise<void>;
}

export class KeysRelay {
  // cache: OK — key=usbfs node + interface; invalidated=the relay's loop deletes its row when the board leaves or stop(); bound=one per board plugged in
  private readonly running = new Map<string, Running>();
  // cache: OK — key=the last refresh; invalidated=every refresh() sets it again; bound=1 value
  private lastFailure: KeysRelayStatus | null = null;
  // cache: OK — key=the last refresh's scan; invalidated=every refresh() scans again; bound=1 number
  private lastBound = 0; // keys interfaces a HID driver had at the last scan
  // Serializes refresh() and stop(): two refreshes must not open one interface twice.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly io: () => Promise<RelayIo>,
    private readonly roots: SysRoots = REAL_ROOTS,
    private readonly onChange: (status: KeysRelayStatus) => void = () => undefined,
  ) {}

  refresh(): Promise<KeysRelayStatus> {
    const next = this.queue.then(() => this.doRefresh());
    // error: PASSES-ON — the caller gets the same promise's result
    this.queue = next.catch(() => undefined);
    return next;
  }

  stop(): Promise<void> {
    const next = this.queue.then(() => this.stopAll());
    // error: PASSES-ON — the caller gets the same promise's result
    this.queue = next.catch(() => undefined);
    return next;
  }

  status(): KeysRelayStatus {
    if (this.running.size > 0) return "running";
    if (this.lastFailure) return this.lastFailure;
    return this.lastBound > 0 ? "kernel" : "off";
  }

  private async doRefresh(): Promise<KeysRelayStatus> {
    const scan = await scanBoards(this.roots);
    this.lastFailure = null;
    this.lastBound = scan.bound;
    // loop: SERIAL-REQUIRED — data dependency: each start opens and claims a device before the next; N = boards plugged in (usually 1)
    for (const s of scan.stranded) {
      const key = `${s.node}#${s.ifno}`;
      if (this.running.has(key)) continue;
      try {
        this.start(key, s, await this.io());
      } catch (e) {
        // error: SHOWN — desktop.buttons.linuxKeys.noAccess / .busy / .failed: the status goes to the page (KeysLinux), with its fix; logged too
        logged("keys relay: start failed")(e);
        this.lastFailure = e instanceof RelayOpenError ? e.failure : "failed";
      }
    }
    return this.status();
  }

  private start(key: string, s: StrandedInterface, io: RelayIo) {
    const out = io.openUinput(); // first: without uinput there is nothing to type with, so don't take the interface
    let usb: UsbIn;
    try {
      usb = io.openUsb(s.node, s.ifno, s.endpoint);
    } catch (e) {
      out.close();
      throw e;
    }
    const translator = new ReportTranslator();
    const done = (async () => {
      // loop: SERIAL-REQUIRED — data dependency: one URB in flight, each read waits for the board's next report
      for (;;) {
        const r = await usb.read();
        if (r.kind !== "report") break;
        out.emit(translator.translate(r.bytes));
      }
      out.emit(translator.releaseAll());
      out.close();
      usb.close();
      this.running.delete(key);
      this.onChange(this.status());
    })();
    // lifetime: OK — the row is removed by the loop above when the board leaves or stop() cancels it
    this.running.set(key, { usb, out, done });
    this.onChange(this.status());
  }

  private async stopAll(): Promise<void> {
    const all = [...this.running.values()];
    // loop: NOT-WORTH — N = boards plugged in (usually 1), once at quit
    for (const r of all) r.usb.cancel();
    // loop: NOT-WORTH — N = boards plugged in, once at quit
    await Promise.all(all.map((r) => r.done));
  }
}

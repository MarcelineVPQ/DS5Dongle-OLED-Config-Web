// The board in Linux's sysfs (read-only): 054C:0CE6 / 054C:0DF2 with the
// firmware's vendor-class configurator interface, so a real DualSense on a
// USB cable is never taken for it. One scan for both users: naming what holds
// the board (boardHolders.ts) and the keys relay (keysRelay/keysRelay.ts).
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const BOARD_IDS = new Set(["054c:0ce6", "054c:0df2"]);
const VENDOR_CLASS = "ff";

export const sysRead = (path: string) =>
  // error: NOT-WORTH — a sysfs/proc file that's gone or unreadable (another user's process, a device leaving): treated as absent
  readFile(path, "utf8").then(
    (s) => s.trim(),
    () => null,
  );
export const sysList = (path: string) =>
  // error: NOT-WORTH — a sysfs folder that's gone (a device leaving): empty
  readdir(path).catch(() => [] as string[]);

export interface BoardInterface {
  dir: string; // its sysfs folder
  cls: string | null; // bInterfaceClass, two hex digits
}
export interface BoardDevice {
  node: string; // /dev/bus/usb/BBB/DDD
  interfaces: BoardInterface[];
}

// Every board on USB: its device node and its interfaces.
export async function boardDevices(roots: { sys: string; dev: string }): Promise<BoardDevice[]> {
  const boards: BoardDevice[] = [];
  // loop: NOT-WORTH — the USB devices on the system (tens), only when asked (a busy board, a relay refresh)
  for (const entry of await sysList(roots.sys)) {
    if (entry.includes(":")) continue; // an interface, not a device
    const dir = join(roots.sys, entry);
    const ids = `${await sysRead(join(dir, "idVendor"))}:${await sysRead(join(dir, "idProduct"))}`;
    if (!BOARD_IDS.has(ids.toLowerCase())) continue;
    // loop: NOT-WORTH — one device's few sysfs entries
    const names = (await sysList(dir)).filter((n) => n.startsWith(`${entry}:`));
    // loop: NOT-WORTH — a board's 3-6 interfaces
    const interfaces = await Promise.all(names.map(async (n) => ({ dir: join(dir, n), cls: await sysRead(join(dir, n, "bInterfaceClass")) })));
    // loop: NOT-WORTH — a board's 3-6 interfaces
    if (!interfaces.some((i) => i.cls === VENDOR_CLASS)) continue; // a DualSense on a cable has no configurator interface
    const bus = Number(await sysRead(join(dir, "busnum")));
    const num = Number(await sysRead(join(dir, "devnum")));
    if (bus > 0 && num > 0) boards.push({ node: join(roots.dev, String(bus).padStart(3, "0"), String(num).padStart(3, "0")), interfaces });
  }
  return boards;
}

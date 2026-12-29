// Issue #30: the keys relay's libc calls run inside Electron itself. Plain node
// allows memory views that Electron forbids (0.10.1 ended there), so a fake or
// a node-only test can't see it. No window opens (ELECTRON_RUN_AS_NODE), and no
// board is touched: the USB read runs on /dev/null.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSync } from "esbuild";
import { afterEach, expect, it } from "vitest";

const PROBE = `
import { loadLibc, UsbfsIn, URB_SIZE } from "./linuxIo.mjs";
const c = await loadLibc();
const p = c.alloc(URB_SIZE);
c.fill(p, Uint8Array.from({ length: URB_SIZE }, (_, i) => i));
const copied = c.read(p, URB_SIZE).every((x, i) => x === i);
c.free(p);
const usb = new UsbfsIn(c, c.open("/dev/null", 2), 5, 0x87);
const read = await usb.read();
usb.close();
console.log(JSON.stringify({ electron: !!process.versions.electron, copied, read }));
`;

let dir = "";
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

it.runIf(process.platform === "linux")(
  "reads and writes unmanaged memory inside Electron",
  () => {
    dir = mkdtempSync(join(tmpdir(), "ds5-relay-"));
    symlinkSync(resolve("node_modules"), join(dir, "node_modules"));
    buildSync({ entryPoints: ["electron/main/keysRelay/linuxIo.ts"], bundle: true, platform: "node", format: "esm", external: ["koffi"], outfile: join(dir, "linuxIo.mjs") });
    writeFileSync(join(dir, "probe.mjs"), PROBE);
    const electron = createRequire(import.meta.url)("electron") as unknown as string;
    const out = execFileSync(electron, [join(dir, "probe.mjs")], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8", timeout: 20_000 });
    expect(JSON.parse(out)).toEqual({ electron: true, copied: true, read: { kind: "gone" } });
  },
  120_000,
); // on a fresh checkout Electron downloads its program on first use

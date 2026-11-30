// One-time Linux setup ("Set up USB access", the one name in the app): install
// the udev rule that gives the logged-in user access to the dongle and the
// RP2350 boot device (the app's WebUSB) and to the controller's hidraw node
// (games' direct path: adaptive triggers, haptic feedback) in one file
// (resources/linux/), and, on
// systems that restrict user namespaces (Ubuntu 23.10+), the AppArmor profile
// that lets Chromium's sandbox run (without it the AppImage starts with
// --no-sandbox; docs/SECURITY_AUDIT.md O1). Needs root once, via pkexec
// (graphical password prompt, runPkexec below). The script is fixed text
// with no user input; the rule file is copied from the app's own resources
// (through a temporary copy root can read). "Remove USB access setup" undoes
// it (removeUsbRule below, the same pkexec path).
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { errorText, keyedText } from "../../src/errorText";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { REMOVE_SCRIPT, SANDBOX_PROFILE_PATH, USB_RULE_PATH } from "../../src/desktop/linuxRemoveScript";

const RULE_NAME = "70-ds5-dongle.rules";
const RULE_DEST = USB_RULE_PATH; // /etc/udev/rules.d/70-ds5-dongle.rules
const PROFILE_NAME = "ds5-dongle-configurator.apparmor";
const PROFILE_DEST = SANDBOX_PROFILE_PATH;

// The profile is needed (and possible) when the kernel restricts user
// namespaces to profiled apps, AppArmor's parser is there, and this is the
// AppImage (the profile matches its /tmp/.mount_* path).
export function sandboxProfileNeeded(): boolean {
  if (process.platform !== "linux" || !process.env.APPIMAGE) return false;
  try {
    const restricted = readFileSync("/proc/sys/kernel/apparmor_restrict_unprivileged_userns", "utf8").trim() === "1";
    return restricted && (existsSync("/usr/sbin/apparmor_parser") || existsSync("/sbin/apparmor_parser"));
  } catch {
    // error: NOT-WORTH — no AppArmor knob: no sandbox profile needed
    return false;
  }
}

function sameFile(dest: string, source: string): boolean {
  try {
    return existsSync(dest) && readFileSync(dest, "utf8") === readFileSync(source, "utf8");
  } catch {
    // error: NOT-WORTH — unreadable: treated as different, so the file is installed again
    return false;
  }
}

export interface SetupResult {
  // error: SHOWN — desktop.usbAccess.result.* (keyed text, the page's shownText) under Set up USB access
  ok: boolean;
  message: string;
}

// Everything the setup installs is in place (the rule, and the sandbox
// profile where it's needed).
export function usbRuleInstalled(resourcesDir: string): boolean {
  if (process.platform !== "linux") return true;
  const rule = sameFile(RULE_DEST, join(resourcesDir, "linux", RULE_NAME));
  return rule && (!sandboxProfileNeeded() || sameFile(PROFILE_DEST, join(resourcesDir, "linux", PROFILE_NAME)));
}

export function installUsbRule(resourcesDir: string): Promise<SetupResult> {
  if (process.platform !== "linux") return Promise.resolve({ ok: true, message: keyedText("desktop.usbAccess.result.notNeeded") });
  // Root can't read inside the AppImage's FUSE mount (it's private to this
  // user), so the rule goes through a temporary copy.
  let dir: string;
  let source: string;
  let profile = "";
  const withProfile = sandboxProfileNeeded();
  try {
    dir = mkdtempSync(join(tmpdir(), "ds5-setup-"));
    source = join(dir, RULE_NAME);
    writeFileSync(source, readFileSync(join(resourcesDir, "linux", RULE_NAME)), { mode: 0o644 });
    if (withProfile) {
      profile = join(dir, PROFILE_NAME);
      writeFileSync(profile, readFileSync(join(resourcesDir, "linux", PROFILE_NAME)), { mode: 0o644 });
    }
    chmodSync(dir, 0o755);
  } catch (cause) {
    // error: SHOWN — desktop.usbAccess.result.failed under Set up USB access
    return Promise.resolve({ ok: false, message: keyedText("desktop.usbAccess.result.failed", { detail: errorText(cause) }) });
  }
  // Positional args ($1/$2 = rule source/dest, $3/$4 = profile source/dest,
  // empty when not needed) instead of string interpolation. Exit 3 = no
  // udevadm.
  const script =
    'command -v udevadm >/dev/null || exit 3; install -m 0644 "$1" "$2" && udevadm control --reload-rules && udevadm trigger --subsystem-match=usb --subsystem-match=hidraw' +
    // /dev/uinput (the Linux keys relay): load the module so its device exists
    // (best effort: built in on some kernels), then apply the rule to it alone.
    " && { modprobe uinput 2>/dev/null; true; } && udevadm trigger --subsystem-match=misc --sysname-match=uinput" +
    ' && { [ -z "$3" ] || { install -m 0644 "$3" "$4" && apparmor_parser -r "$4"; }; }';
  return runPkexec(["/bin/sh", "-c", script, "ds5-setup", source, RULE_DEST, profile, withProfile ? PROFILE_DEST : ""]).then((result) => {
    rmSync(dir, { recursive: true, force: true });
    if (result.ok)
      return {
        ok: true,
        message: keyedText(withProfile ? "desktop.usbAccess.result.doneSandbox" : "desktop.usbAccess.result.done"),
      };
    if (result.reason === "missing") return { ok: false, message: keyedText("desktop.usbAccess.result.noPkexec") };
    if (result.code === 3) return { ok: false, message: keyedText("desktop.usbAccess.result.noUdevadm") };
    if (result.reason === "cancelled") return { ok: false, message: keyedText("desktop.usbAccess.result.cancelled") };
    return { ok: false, message: keyedText("desktop.usbAccess.result.failed", { detail: result.message }) };
  });
}

// The app's one way to run something as root (Linux): pkexec, which shows the
// desktop's own password prompt. Callers pass a fixed argv (no shell unless the
// caller's fixed script is the program, as above); every caller explains what
// runs and why on the page before it asks. Used by the USB access setup and its
// removal (above and below) and by the controller volume fix (games/system.ts: `alsactl store <card>`).
// error: PASSES-ON — each caller shows the outcome (the USB setup message; the Games Done list / Undo note)
export type PkexecResult = { ok: true } | { ok: false; reason: "missing" | "cancelled" | "failed"; code: number | null; message: string };
export type PkexecRunner = (argv: string[]) => Promise<PkexecResult>;

export const runPkexec: PkexecRunner = (argv) =>
  new Promise((resolve) => {
    // lifetime: OK — exits when the user answers the password prompt; no timeout on purpose (a person types)
    // error: PASSES-ON — the outcome goes to the caller, which shows it (USB setup message, the Games Done list / Undo note)
    execFile("pkexec", argv, (error) => {
      if (!error) resolve({ ok: true });
      // 126/127 are pkexec's "dismissed" / "not authorized".
      else if ((error as NodeJS.ErrnoException).code === "ENOENT") resolve({ ok: false, reason: "missing", code: null, message: keyedText("desktop.errors.main.noPkexec") });
      else if (error.code === 126 || error.code === 127) resolve({ ok: false, reason: "cancelled", code: Number(error.code), message: keyedText("desktop.errors.main.cancelled") });
      else resolve({ ok: false, reason: "failed", code: typeof error.code === "number" ? error.code : null, message: error.message });
    });
  });

// What "Remove USB access setup" deletes: the files the setup installs that
// are there now (the rule, the sandbox profile), whatever their content (a
// rule copied by hand from the README is the same file).
export function usbAccessFiles(exists: (path: string) => boolean = existsSync): string[] {
  if (process.platform !== "linux") return [];
  // loop: NOT-WORTH — the 2 files the setup installs
  return [RULE_DEST, PROFILE_DEST].filter((path) => exists(path));
}

// "Remove USB access setup" (Linux; the Pico 2 W page's USB section, after the
// page showed the files and the exact script and the user pressed Remove): the
// setup's undo, as root through the same pkexec path. Only the two fixed
// paths, as positional arguments to the fixed REMOVE_SCRIPT, never anything
// from the page. Set up USB access puts both back.
export async function removeUsbRule(run: PkexecRunner = runPkexec, exists: (path: string) => boolean = existsSync): Promise<SetupResult> {
  if (process.platform !== "linux") return { ok: true, message: keyedText("desktop.usbAccess.result.notNeeded") };
  const files = usbAccessFiles(exists);
  if (files.length === 0) return { ok: true, message: keyedText("desktop.usbAccess.remove.nothing") };
  const profile = files.includes(PROFILE_DEST);
  const result = await run(["/bin/sh", "-c", REMOVE_SCRIPT, "ds5-remove", files.includes(RULE_DEST) ? RULE_DEST : "", profile ? PROFILE_DEST : ""]);
  if (result.ok) return { ok: true, message: keyedText(profile ? "desktop.usbAccess.remove.doneSandbox" : "desktop.usbAccess.remove.done") };
  if (result.reason === "missing") return { ok: false, message: keyedText("desktop.usbAccess.remove.noPkexec") };
  if (result.reason === "cancelled") return { ok: false, message: keyedText("desktop.usbAccess.result.cancelled") };
  return { ok: false, message: keyedText("desktop.usbAccess.remove.failed", { detail: result.message }) };
}

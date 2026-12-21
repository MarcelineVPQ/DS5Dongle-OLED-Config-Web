// Installs our GE-Proton DualSense build. The tarball comes from the update
// manifest (URL + size + SHA-256, ADR-0003) and is verified before anything is
// unpacked. Before unpacking, every archive path must sit inside the one folder
// it creates; after unpacking (in an isolated staging folder), every symlink must
// point inside that folder too. Only then does the folder appear in the
// launcher's directory (rename). Existing builds are never replaced or removed
// by an install: a new version has a new folder name. The Proton card's Remove
// takes one of our builds away, only after the user confirmed it and only
// while no game or launcher default uses it (removeBuild, buildUsers).
import { execFile } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, renameSync, rmSync, statfsSync, symlinkSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import type { ProtonProgress } from "../../../src/desktop/api";
import type { GamesReport, InstalledProton } from "../../../src/desktop/games/types";
import { compareProtonNames, PROTON_NAME, type Download } from "../../../src/update/manifest";
import { readParsed } from "./files";
import { KeyedError, keyedText } from "../../../src/errorText";

const run = promisify(execFile);

export interface ProtonBuild {
  name: string; // folder name, e.g. GE-Proton11-7-DualSense
  tarball: Download;
}

// Every entry must live under `<name>/`, with no absolute paths or `..`.
export function checkArchiveEntries(entries: string[], name: string): string | null {
  if (entries.length === 0) return keyedText("desktop.errors.main.archiveEmpty");
  for (const raw of entries) {
    const e = raw.replace(/^\.\//, "");
    if (e.startsWith("/") || e.split("/").includes("..")) return keyedText("desktop.errors.main.archiveUnsafe", { entry: raw });
    if (e !== `${name}/` && e !== name && !e.startsWith(`${name}/`)) return keyedText("desktop.errors.main.archiveOutside", { entry: raw, name });
  }
  return null;
}

// After unpacking: the build folder is a real folder and every symlink in it
// resolves inside it (absolute or escaping targets are refused).
export function checkUnpackedTree(root: string): string | null {
  if (!lstatSync(root).isDirectory()) return keyedText("desktop.errors.main.archiveTop");
  const walk = (dir: string): string | null => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      const st = lstatSync(path);
      if (st.isSymbolicLink()) {
        const to = readlinkSync(path);
        const rel = relative(root, resolve(dirname(path), to));
        if (isAbsolute(to) || rel.startsWith("..") || isAbsolute(rel)) return keyedText("desktop.errors.main.archiveLink", { path: relative(root, path), to });
      } else if (st.isDirectory()) {
        const problem = walk(path);
        if (problem) return problem;
      }
    }
    return null;
  };
  return walk(root);
}

export function hasBuild(dir: string, name: string): boolean {
  return existsSync(join(dir, name, "proton"));
}

// Folder names in `dir` that hold a Proton build (a `proton` script).
export function protonBuilds(dir: string): string[] {
  try {
    // loop: NOT-WORTH — folders in one tools dir, a stat each
    return readdirSync(dir).filter((d) => hasBuild(dir, d));
  } catch {
    // error: NOT-WORTH — no tools folder: no builds
    return [];
  }
}

// ---- What a build's name says ----
// Our builds are GE-Proton<major>-<minor>-DualSense; a rebuild of the same GE
// version adds .N to the minor (GE-Proton11-7.2-DualSense). One reading of
// the folder name and the build's `version` file ("<timestamp> <name>"),
// used by the PROTON_PREFER_SDL check.
export interface BuildName {
  ours: boolean; // one of our DualSense builds
  major: number; // GE-Proton major version, 0 when not a GE-Proton name
  minor: number; // GE-Proton minor version, 0 when not a GE-Proton name
  revision: number; // our .N rebuild number (1 without one)
}
export function dualSenseBuild(name: string, versionText?: string | null): BuildName {
  const texts = [name, versionText ?? ""];
  // loop: NOT-WORTH — 2 texts (name, version file)
  const first = (re: RegExp) => texts.map((t) => re.exec(t)?.[1]).find((v) => v !== undefined);
  return {
    // loop: NOT-WORTH — 2 texts (name, version file)
    ours: texts.some((t) => /DualSense/i.test(t)),
    major: Number(first(/GE-Proton(\d+)/) ?? 0),
    minor: Number(first(/GE-Proton\d+-(\d+)/) ?? 0),
    // loop: NOT-WORTH — 2 texts (name, version file)
    revision: Math.max(1, ...texts.map((t) => Number(/GE-Proton\d+-\d+\.(\d+)-DualSense\b/i.exec(t)?.[1] ?? 1))),
  };
}

// ---- PROTON_PREFER_SDL (standard gamepad for XInput-only games) ----
// Our DualSense builds up to GE-Proton11-7-DualSense pass the DualSense raw
// whatever the game asks for, so they ignore PROTON_PREFER_SDL. The fix came
// with the GE-Proton11-7.2-DualSense rebuild (folder name, or the build's
// `version` file) and is in every build on a newer GE version (GE carries it
// upstream from GE-Proton11-19), as stock GE-Proton and Valve's Proton always have.
export function honoursPreferSdl(name: string, versionText?: string | null): boolean {
  const b = dualSenseBuild(name, versionText);
  return !b.ours || b.revision >= 2 || b.major > 11 || (b.major === 11 && b.minor > 7);
}

// A build's `version` file ("<timestamp> <name>"), from the first of these
// build folders that has one; null when none does.
// During a library scan each file is read once (readParsed's scan texts), so
// the games sharing a build don't read its `version` again.
export function buildVersion(folders: string[]): string | null {
  // loop: NOT-WORTH — 1-3 build folders; each version file read once per scan (readParsed's scan texts, loop pass batch 3)
  for (const folder of folders) {
    const text = readParsed(join(folder, "version"), (t) => t.slice(0, 200).trim());
    if (text !== null) return text;
  }
  return null;
}

// Does the build `name` (found in one of `dirs`) honour PROTON_PREFER_SDL?
// loop: NOT-WORTH — 1-3 build folders
export const buildHonoursPreferSdl = (name: string, dirs: string[]) => honoursPreferSdl(name, buildVersion(dirs.map((d) => join(d, name))));

// A build's GE version [major, minor, our .N revision], from its `version`
// file (GE-Proton-latest says which build it is) or else its folder name;
// null when neither names a GE-Proton version (Valve's Proton, Wine builds).
export function buildVersionKey(name: string, dirs: string[]): number[] | null {
  // loop: NOT-WORTH — 1-3 build folders
  const fromFile = buildVersion(dirs.map((d) => join(d, name)))?.split(/\s+/)[1] ?? "";
  // loop: NOT-WORTH — 2 texts (version file, name)
  for (const text of [fromFile, name]) {
    const m = /GE-Proton(\d+)-(\d+)(?:\.(\d+))?/.exec(text);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3] ?? 1)];
  }
  return null;
}
// loop: NOT-WORTH — 3-part version keys
const compareKeys = (a: number[], b: number[]) => a.reduce((d, v, i) => d || v - (b[i] ?? 0), 0);

// The build to move a game to: the newest of our builds that `ok` accepts,
// else the newest stock GE-Proton it accepts; ordered by GE version (not by
// folder name), and never one older than the game's `current` build.
export function pickBuild(names: string[], dirs: string[], ok: (name: string) => boolean, current?: string | null): string | null {
  const floor = current ? buildVersionKey(current, dirs) : null;
  // loop: NOT-WORTH — installed builds, only for games that need a switch
  const keyed = names.flatMap((n) => {
    const key = buildVersionKey(n, dirs);
    return key && (!floor || compareKeys(key, floor) >= 0) && ok(n) ? [{ n, key }] : [];
  });
  // loop: NOT-WORTH — installed builds, copied and sorted
  const newest = (list: typeof keyed) => [...list].sort((a, b) => compareKeys(b.key, a.key) || compareProtonNames(b.n, a.n))[0]?.n ?? null;
  // loop: NOT-WORTH — installed builds
  return newest(keyed.filter((b) => PROTON_NAME.test(b.n))) ?? newest(keyed.filter((b) => /^GE-Proton/.test(b.n) && !/DualSense|DS5/i.test(b.n)));
}

// The build to move a game to when its runner ignores PROTON_PREFER_SDL.
export const preferSdlBuild = (names: string[], dirs: string[], current?: string | null) => pickBuild(names, dirs, (n) => buildHonoursPreferSdl(n, dirs), current);

function freeBytes(dir: string): number {
  try {
    const s = statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    // error: NOT-WORTH — free space unknown: the install goes ahead, and a full disk fails it with its own message
    return Number.POSITIVE_INFINITY;
  }
}

export interface InstallDeps {
  download: (d: Download, path: string, progress: (got: number, total: number) => void) => Promise<void>;
}

// Leftovers from an install that was interrupted (app closed, crash).
function cleanStaging(dir: string): void {
  try {
    for (const d of readdirSync(dir)) if (d.startsWith(".ds5-staging-")) rmSync(join(dir, d), { recursive: true, force: true });
  } catch {
    // error: NOT-WORTH — dir not there yet
  }
}

export interface ExtraTarget {
  dir: string;
  link: boolean; // native launcher: a symlink to the primary copy; Flatpak: a real copy (the sandbox can't follow it)
}

// Install into `primary` (unpacked from the tarball), then make it visible in
// each extra launcher directory.
export async function installProton(build: ProtonBuild, primary: string, copies: ExtraTarget[], deps: InstallDeps, progress: (p: ProtonProgress) => void): Promise<string[]> {
  if (!PROTON_NAME.test(build.name)) throw new KeyedError("desktop.errors.main.protonName");
  mkdirSync(primary, { recursive: true });
  for (const dir of [primary, ...copies.map((c) => c.dir)]) cleanStaging(dir);
  // Tarball + unpacked (~3x) in the primary folder, plus a full copy per Flatpak launcher.
  const unpacked = build.tarball.size * 3;
  const needs = new Map<string, number>([[primary, build.tarball.size + unpacked]]);
  for (const c of copies) if (!c.link && !hasBuild(c.dir, build.name)) needs.set(c.dir, (needs.get(c.dir) ?? 0) + unpacked);
  for (const [dir, needed] of needs) {
    mkdirSync(dir, { recursive: true });
    if (freeBytes(dir) < needed) throw new KeyedError("desktop.errors.main.diskSpace", { dir, gb: Math.ceil(needed / 1e9) });
  }

  const installed: string[] = [];
  if (!hasBuild(primary, build.name)) {
    // Staging lives next to the target so the final rename never crosses filesystems.
    const staging = mkdtempSync(join(primary, ".ds5-staging-"));
    try {
      const archive = join(staging, `${build.name}.tar.gz`);
      await deps.download(build.tarball, archive, (got, total) => progress({ phase: "downloading", got, total }));
      progress({ phase: "verifying" });
      const { stdout } = await run("tar", ["-tzf", archive], { maxBuffer: 256 * 1024 * 1024 });
      const problem = checkArchiveEntries(stdout.split("\n").filter(Boolean), build.name);
      if (problem) throw new Error(problem); // keyed text (checkArchiveEntries)
      progress({ phase: "unpacking" });
      const out = join(staging, "out");
      mkdirSync(out);
      await run("tar", ["-xzf", archive, "-C", out, "--no-same-owner"], { maxBuffer: 16 * 1024 * 1024 });
      if (!hasBuild(out, build.name)) throw new KeyedError("desktop.errors.main.archiveNoBuild");
      const unsafe = checkUnpackedTree(join(out, build.name));
      if (unsafe) throw new Error(unsafe); // keyed text (checkUnpackedTree)
      renameSync(join(out, build.name), join(primary, build.name));
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  installed.push(join(primary, build.name));

  // loop: SERIAL-REQUIRED — install order: each copy or link of the one unpacked build, then report
  for (const { dir: target, link } of copies) {
    if (hasBuild(target, build.name)) {
      installed.push(join(target, build.name));
      continue;
    }
    mkdirSync(target, { recursive: true });
    const existing = join(target, build.name);
    const there = lstatSync(existing, { throwIfNoEntry: false });
    // A folder of that name without a build in it (an interrupted manual
    // copy?) isn't ours to replace: that launcher is skipped, the rest go on.
    if (there && !there.isSymbolicLink()) continue;
    if (link) {
      // A dangling link from an earlier, removed build is replaced; anything else is left alone.
      if (there?.isSymbolicLink()) rmSync(existing);
      symlinkSync(join(primary, build.name), existing, "dir");
    } else {
      progress({ phase: "copying", target });
      const staging = mkdtempSync(join(target, ".ds5-staging-"));
      try {
        await run("cp", ["-a", join(primary, build.name), join(staging, build.name)]);
        renameSync(join(staging, build.name), join(target, build.name));
      } finally {
        rmSync(staging, { recursive: true, force: true });
      }
    }
    installed.push(join(target, build.name));
  }
  return installed;
}

// ---- Removing one of our builds (the Proton card's Remove) ----
// Where the build `name` is: each launcher folder's entry of that name, a
// real folder with a build in it, or a link (installProton's extra launchers;
// a dangling one too). Only our own build names (PROTON_NAME, no "/" in it);
// a folder of that name without a build in it isn't ours and is left alone.
export function buildPlaces(name: string, dirs: string[]): Array<{ path: string; link: boolean }> {
  if (!PROTON_NAME.test(name)) return [];
  // loop: NOT-WORTH — 1-6 launcher folders, an lstat each
  return [...new Set(dirs)].flatMap((dir): Array<{ path: string; link: boolean }> => {
    const path = join(dir, name);
    const st = lstatSync(path, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) return [{ path, link: true }];
    return st?.isDirectory() && hasBuild(dir, name) ? [{ path, link: false }] : [];
  });
}

// Our builds in the launchers' folders, newest first, with where each one is
// and what still selects it (from a scan of the same moment).
export function installedBuilds(dirs: string[], report: Pick<GamesReport, "games" | "launchers">): InstalledProton[] {
  // loop: NOT-WORTH — 1-6 launcher folders' entries, once per scan
  const names = [...new Set(dirs.flatMap((dir) => protonBuilds(dir)))].filter((n) => PROTON_NAME.test(n)).sort((a, b) => compareProtonNames(b, a));
  // loop: NOT-WORTH — a few builds, once per scan
  return names.map((name) => ({ name, paths: buildPlaces(name, dirs).map((p) => p.path), usedBy: buildUsers(report, name) }));
}

// What still runs with the build `name`: games whose runner is it (their own
// setting or the launcher's default) and launchers whose default it is.
// Remove is refused while either list has anything in it.
export function buildUsers(report: Pick<GamesReport, "games" | "launchers">, name: string): InstalledProton["usedBy"] {
  return {
    // loop: NOT-WORTH — N = games (hundreds), once per build on a scan or a Remove
    games: report.games.filter((g) => g.runner === name).map((g) => g.title),
    // loop: NOT-WORTH — N ≤ 5 launchers
    launchers: report.launchers.filter((l) => l.defaultRunner === name).map((l) => l.id),
  };
}

// Removes the build `name` from every launcher folder in `dirs`: the links
// first, then the folders they point to. Returns what was removed.
export function removeBuild(name: string, dirs: string[]): string[] {
  // loop: NOT-WORTH — 2 entries per sort; the links go before the folders they point to
  const places = buildPlaces(name, dirs).sort((a, b) => Number(b.link) - Number(a.link));
  // loop: SERIAL-REQUIRED — data dependency: a link is removed before the folder it points to
  for (const p of places) rmSync(p.path, p.link ? {} : { recursive: true, force: true });
  return places.map((p) => p.path);
}

// Stops a build whose app.asar lacks a package the main process loads.
// 0.10.0's Linux app was packed without koffi (left out by electron-builder.yml
// from when only Windows used it), so the keys relay couldn't start (issue
// #30); the tests run from the source tree, where the package is there.
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";

// Packages a system's code never loads, left out of its app on purpose.
const NOT_USED = { darwin: ["koffi"] };

// builder-util's Arch, as Node names them.
const ARCH = { 0: "ia32", 1: "x64", 3: "arm64" };

// The packages a bundle still loads at run time ("koffi" from import("koffi")).
export function externalPackages(code) {
  const names = [...code.matchAll(/\b(?:from\s*|import\s*\(?\s*|require\(\s*)["']([a-z@][\w@./-]*)["']/g)].map((m) => m[1]);
  const packages = names.map((n) =>
    n
      .split("/")
      .slice(0, n.startsWith("@") ? 2 : 1)
      .join("/"),
  );
  return [...new Set(packages)].filter((n) => n !== "electron" && !builtinModules.includes(n)).sort();
}

// The file tree in an asar's header: four sizes (16 bytes), then JSON.
export function asarTree(asar) {
  return JSON.parse(asar.toString("utf8", 16, 16 + asar.readUInt32LE(12)));
}

const inAsar = (tree, path) => path.split("/").reduce((dir, name) => dir?.files?.[name], tree) !== undefined;

// What the packed app lacks. A package with one binary package per system
// (koffi's optionalDependencies) also needs this system's.
export function missingPackages({ needed, tree, platform, arch, optionalOf }) {
  return needed
    .filter((n) => !NOT_USED[platform]?.includes(n))
    .flatMap((n) => [n, ...optionalOf(n).filter((o) => o.endsWith(`-${platform}-${arch}`))])
    .filter((n) => !inAsar(tree, `node_modules/${n}/package.json`));
}

export function checkPackedDeps({ packager, appOutDir, electronPlatformName: platform, arch }) {
  const main = join(packager.projectDir, "out", "main");
  const code = readdirSync(main, { recursive: true })
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(join(main, f), "utf8"));
  const needed = externalPackages(code.join("\n"));
  const missing = missingPackages({
    needed,
    tree: asarTree(readFileSync(join(packager.getResourcesDir(appOutDir), "app.asar"))),
    platform,
    arch: ARCH[arch],
    optionalOf: (n) => Object.keys(JSON.parse(readFileSync(join(packager.projectDir, "node_modules", n, "package.json"), "utf8")).optionalDependencies ?? {}),
  });
  if (missing.length > 0) throw new Error(`The packed ${platform} app is missing ${missing.join(", ")}: see "files" in electron-builder.yml`);
  console.log(`  • packages the app loads: ${needed.join(", ")} (checked)`);
}

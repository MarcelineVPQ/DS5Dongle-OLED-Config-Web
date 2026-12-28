import { describe, expect, it } from "vitest";
import { asarTree, externalPackages, missingPackages, type AsarDir } from "../../tools/packed_deps.mjs";

// Issue #30: 0.10.0's Linux app was packed without koffi, which it loads.
describe("the packed app holds every package it loads", () => {
  const dir = (files: Record<string, unknown>): AsarDir => ({ files });
  const pkg = dir({ "package.json": { size: 1 } });
  const koffi = {
    needed: ["koffi"],
    arch: "x64",
    optionalOf: () => ["@koromix/koffi-linux-x64", "@koromix/koffi-linux-arm64", "@koromix/koffi-win32-x64"],
  };

  it("finds the packages a bundle loads, not Node's, Electron's or its own files", () => {
    const code = `import { app } from "electron"; import fs from "node:fs"; import path from "path"; import x from "./chunks/a.js";
      const k = (await import("koffi")).default; import { y } from "@scope/name/sub";`;
    expect(externalPackages(code)).toEqual(["@scope/name", "koffi"]);
  });

  it("names the package and its binary when they're left out, and not on macOS, which never loads them", () => {
    const tree = dir({ out: dir({}) });
    expect(missingPackages({ ...koffi, tree, platform: "linux" })).toEqual(["koffi", "@koromix/koffi-linux-x64"]);
    expect(missingPackages({ ...koffi, tree, platform: "darwin" })).toEqual([]);
  });

  it("wants this system's binary, not another's", () => {
    const tree = dir({ node_modules: dir({ koffi: pkg, "@koromix": dir({ "koffi-linux-x64": pkg }) }) });
    expect(missingPackages({ ...koffi, tree, platform: "linux" })).toEqual([]);
    expect(missingPackages({ ...koffi, tree, platform: "win32" })).toEqual(["@koromix/koffi-win32-x64"]);
  });

  it("reads the file tree from an asar's header", () => {
    const tree = dir({ "package.json": { size: 2 } });
    const json = JSON.stringify(tree);
    const head = Buffer.alloc(16);
    head.writeUInt32LE(json.length, 12);
    expect(asarTree(Buffer.concat([head, Buffer.from(json), Buffer.from("{}")]))).toEqual(tree);
  });
});

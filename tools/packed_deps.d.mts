// Types for tools/packed_deps.mjs (for tests/unit/packedDeps.test.ts).
export interface AsarDir {
  files: Record<string, unknown>;
}
export function externalPackages(code: string): string[];
export function asarTree(asar: Uint8Array): AsarDir;
export function missingPackages(options: { needed: string[]; tree: AsarDir; platform: string; arch: string | undefined; optionalOf: (name: string) => string[] }): string[];

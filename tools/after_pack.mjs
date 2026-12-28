// electron-builder's afterPack hook (electron-builder.yml): what happens to
// every packed app before it's signed and wrapped.
import inspectFuse from "./inspect_fuse.mjs";
import { checkPackedDeps } from "./packed_deps.mjs";

export default async function afterPack(context) {
  checkPackedDeps(context);
  await inspectFuse(context);
}

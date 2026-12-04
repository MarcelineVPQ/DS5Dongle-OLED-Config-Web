#!/usr/bin/env node
// The npm audit gate (.github/workflows/npm-audit.yml): every advisory npm
// audit reports, for shipped and dev dependencies alike, is either fixed or
// listed in ALLOWED below with why it can't be fixed yet and what removes it.
// An entry that no longer matches a reported advisory fails too, so the list
// can't go stale (CLAUDE.md: an allowlist entry names the finding and the
// batch that removes it).
//
//   npx -y npm@11.6.2 audit --json > npm_audit_full.json
//   node tools/audit_gate.mjs npm_audit_full.json
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED = [
  {
    advisory: "GHSA-g3hv-75wg-m249",
    package: "minimatch",
    why: "dev only (eslint, typescript-eslint, electron-builder's glob, filelist, asar and dir-compare); fixed only in minimatch 11.0.1 (2026-10-27), a new major that none of them accept (they need 3.x, 5.x, 9.x or 10.x); they match our own build and lint patterns, never untrusted input",
    removedBy: "the tools' own releases moving to minimatch 11 (docs/BACKLOG.md, Major dependency upgrades)",
  },
  {
    advisory: "GHSA-c859-jr93-m5j4",
    package: "minimatch",
    why: "dev only (the same tools as GHSA-g3hv-75wg-m249); fixed only in minimatch 11.0.8 (2026-11-11), the same new major none of them accept; escape() is never called on untrusted input in our build or lint",
    removedBy: "the tools' own releases moving to minimatch 11 (docs/BACKLOG.md, Major dependency upgrades)",
  },
  // cross-spawn 7.1.0 (2026-11-28) fixes both, inside the ^7 that eslint and
  // electron-builder's builder-util / @malept/cross-spawn-promise accept.
  ...["GHSA-ghv9-86vm-4v8m", "GHSA-m6qr-m48x-3xhh"].map((advisory) => ({
    advisory,
    package: "cross-spawn",
    why: "dev only (eslint, electron-builder); both are Windows batch-file / argument injection, and our build and lint spawn fixed commands, not untrusted arguments; the fix, cross-spawn 7.1.0, came out 2026-11-28, under the 14-day minimum age",
    removedBy: "taking cross-spawn 7.1.0 from 2026-12-12 (docs/BACKLOG.md, Dev tool advisories 2026-12)",
  })),
  // tar 8.0.0 / 8.0.2 (2026-11-28) fix them all, a new major that node-gyp 12
  // and app-builder-lib 26 (both ^7) don't accept yet.
  ...[
    "GHSA-25mm-r35j-6hgm",
    "GHSA-mhqm-9wj8-w7r4",
    "GHSA-jmj2-9c5q-vw73",
    "GHSA-hqgx-p3r3-2cfg",
    "GHSA-gvrf-jx37-rjv5",
    "GHSA-6wwr-g865-f46r",
    "GHSA-4pf9-5fpx-xmr6",
    "GHSA-3wwj-8j6r-q339",
    "GHSA-98v3-7xjr-fg83",
    "GHSA-wpwg-r92p-fjjh",
    "GHSA-rgjp-p5j7-w36x",
    "GHSA-qv2w-fc3h-pm27",
    "GHSA-p96f-8xj2-g85p",
    "GHSA-mpg7-vg3p-wc3m",
    "GHSA-ffhw-4r4q-5cwv",
    "GHSA-7c32-79xj-j3jp",
    "GHSA-72fp-85cc-g945",
    "GHSA-ph3c-p786-j4rp",
    "GHSA-xm6h-2993-3ch9",
    "GHSA-9hmx-4f52-v64x",
  ].map((advisory) => ({
    advisory,
    package: "tar",
    why: "dev only (electron-builder's app-builder-lib and node-gyp); it unpacks the Electron and native-module archives our build downloads from their pinned, checked sources, never a user's archive; fixed in tar 8.0.0 / 8.0.2 (2026-11-28), a new major under the 14-day minimum age that node-gyp 12 and app-builder-lib 26 don't accept",
    removedBy: "electron-builder / node-gyp releases on tar 8, or an exact tar 8.0.2 override from 2026-12-12 once the build passes with it (docs/BACKLOG.md, Dev tool advisories 2026-12)",
  })),
];

/** npm audit --json -> [{ advisory, package, severity, title }], one per advisory and package. */
export function advisories(report) {
  const found = new Map();
  // loop: NOT-WORTH — the report's vulnerable packages x their causes (tens), once per CI run
  for (const v of Object.values(report?.vulnerabilities ?? {})) {
    for (const via of v.via ?? []) {
      if (typeof via !== "object" || !via) continue; // a string: the advisory sits on that package's own entry
      const advisory = String(via.url ?? via.source)
        .split("/")
        .pop();
      found.set(`${advisory} ${via.name}`, { advisory, package: via.name, severity: via.severity, title: via.title });
    }
  }
  return [...found.values()];
}

/** -> problems ([] when every advisory is allowed and every allowlist entry still matches one). */
export function auditProblems(report, allowed = ALLOWED) {
  if (!report || typeof report !== "object" || report.error || !report.vulnerabilities)
    return [`npm audit gave no report (${report?.error?.summary ?? "no vulnerabilities object"}): run it again; the gate never passes on a missing report`];
  const found = advisories(report);
  const isAllowed = (a) => allowed.some((e) => e.advisory === a.advisory && e.package === a.package);
  const problems = found
    .filter((a) => !isAllowed(a))
    .map(
      (a) =>
        `${a.package}: ${a.advisory} (${a.severity}) ${a.title}: update it to a patched exact version at least 14 days old, or add an ALLOWED entry that says why it can't be yet and what removes it`,
    );
  // loop: NOT-WORTH — the allowlist (a handful) x the advisories found (tens)
  for (const e of allowed)
    if (!found.some((a) => a.advisory === e.advisory && a.package === e.package))
      problems.push(`${e.package}: ${e.advisory} is allowlisted but npm audit no longer reports it: remove its ALLOWED entry`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node tools/audit_gate.mjs <npm audit --json output>");
    process.exit(2);
  }
  const report = JSON.parse(readFileSync(file, "utf8"));
  const problems = auditProblems(report);
  console.log(`audit_gate: ${advisories(report).length} advisories reported, ${ALLOWED.length} allowlisted`);
  // loop: NOT-WORTH — the problems found
  for (const p of problems) console.log(`  ✗ ${p}`);
  process.exit(problems.length ? 1 : 0);
}

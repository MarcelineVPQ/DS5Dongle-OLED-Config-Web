// tools/doc_gates.mjs: the changelog, refs, version, privacy, quotes and community gates catch
// what they're for, and pass what they should.
import { describe, expect, it } from "vitest";
// @ts-expect-error -- a plain ESM tool script without types
import * as gates from "../../tools/doc_gates.mjs";

type Commit = { hash: string; subject: string; body: string; files: string[] };
const g = gates as {
  changelogProblems: (a: { changelog: string; commits: Commit[]; shipped: (f: string) => boolean; lastTag?: string | null }) => string[];
  SHIPPED: Record<"app" | "firmware", (f: string) => boolean>;
  refProblems: (docs: { name: string; text: string }[], ctx: object) => string[];
  versionProblems: (a: { version: string; changelog: string; firmwareChangelog?: string | null }) => string[];
  privacyProblems: (texts: { name: string; text: string }[], hashes: Set<string>) => string[];
  phraseHash: (p: string) => string;
  secretNames: (md: string) => string[];
  quoteProblems: (texts: { name: string; text: string }[]) => string[];
  communityProblems: (tracked: string[]) => string[];
  versionCmp: (a: string, b: string) => number;
};

const commit = (subject: string, files: string[], body = "", hash = "a1b2c3d4e5"): Commit => ({ hash, subject, body, files });
const LOG = "# Changelog\n\n## [Unreleased]\n\n### Fixed\n\n- A thing.\n\n## [0.9.5-dev.19] — Release Candidate 1 — 2026-10-17\n\n- Old.\n";

describe("changelog gate", () => {
  const shipped = g.SHIPPED.app;
  it("passes a fix that changes the CHANGELOG with it", () => {
    expect(g.changelogProblems({ changelog: LOG, commits: [commit("fix(games): x", ["src/a.ts", "CHANGELOG.md"])], shipped })).toEqual([]);
  });
  it("fails a feat / fix / perf on shipped files without it, naming the commit", () => {
    const p = g.changelogProblems({ changelog: LOG, commits: [commit("perf(tray): y", ["electron/main/tray.ts"])], shipped });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("a1b2c3d perf(tray): y");
  });
  it("passes one that says No user-facing change, or touches only tests and tools", () => {
    expect(g.changelogProblems({ changelog: LOG, commits: [commit("fix(x): z", ["src/a.ts"], "No user-facing change: a dev-only path.")], shipped })).toEqual([]);
    expect(g.changelogProblems({ changelog: LOG, commits: [commit("fix(tools): z", ["tools/a.mjs", "tests/unit/a.test.ts"])], shipped })).toEqual([]);
    expect(g.changelogProblems({ changelog: LOG, commits: [commit("docs: z", ["src/a.ts"])], shipped })).toEqual([]);
  });
  it("passes one a later docs(changelog) commit names by its short hash", () => {
    const commits = [commit("docs(changelog): a1b2c3d's fix", ["CHANGELOG.md"], "", "ffff000011"), commit("fix(x): z", ["src/a.ts"])];
    expect(g.changelogProblems({ changelog: LOG, commits, shipped })).toEqual([]);
  });
  it("takes the section of a release being prepared (newer than the last tag) for an empty [Unreleased]", () => {
    const prepared = "# Changelog\n\n## [Unreleased]\n\n## [0.10.0] - 2026-12-21\n\n### Fixed\n\n- A thing.\n\n## [0.9.5-dev.23] - 2026-11-15\n\n- Old.\n";
    const commits = [commit("fix(x): z", ["src/a.ts", "CHANGELOG.md"])];
    expect(g.changelogProblems({ changelog: prepared, commits, shipped, lastTag: "v0.9.5-dev.23-oled-edition" })).toEqual([]);
    // Already released (the newest section is the last tag's): [Unreleased] must say what changed.
    expect(g.changelogProblems({ changelog: prepared, commits, shipped, lastTag: "v0.10.0-oled-edition" })[0]).toContain("[Unreleased] is empty");
  });

  it("fails an empty [Unreleased] when user-facing work landed", () => {
    const empty = LOG.replace("### Fixed\n\n- A thing.\n", "");
    expect(g.changelogProblems({ changelog: empty, commits: [commit("fix(x): z", ["src/a.ts", "CHANGELOG.md"])], shipped })[0]).toContain("[Unreleased] is empty");
  });
  it("knows what the firmware ships", () => {
    expect(["src/cmd.cpp", "CMakeLists.txt"].every(g.SHIPPED.firmware)).toBe(true);
    expect(["tools/list_loops.py", "tests/host/test_cmd.cpp", "README.md"].some(g.SHIPPED.firmware)).toBe(false);
  });
});

describe("refs gate", () => {
  const ctx = { tracked: ["src/a.ts", "docs/GUIDE.md", "tools/x.mjs"], scripts: ["check"], other: null, localTops: { src: true, docs: true, tools: true }, code: 'write("game-library-2.json")' };
  const doc = (text: string) => [{ name: "docs/X.md", text }];
  it("passes names that exist, data files the code writes, and examples", () => {
    expect(g.refProblems(doc("See `src/a.ts`, tools/x.mjs, [the guide](GUIDE.md), `npm run check`, `game-library-2.json` and `x.sh`."), ctx)).toEqual([]);
  });
  it("fails a missing file, a dead link and an unknown script", () => {
    const p = g.refProblems(doc("See `src/missing.ts`.\nAnd [this](NOPE.md).\nRun `npm run nothing`."), ctx);
    expect(p.map((x) => x.split(":")[1])).toEqual(["1", "2", "3"]);
  });
  it("leaves alone lines that say a file is gone or planned, code blocks and BACKLOG rows still to do", () => {
    expect(g.refProblems(doc("`src/old.ts` was removed in 0.9.\n```\nsrc/gone.ts\n```"), ctx)).toEqual([]);
    expect(g.refProblems([{ name: "docs/BACKLOG.md", text: "| Idea | Open. A new `src/new.ts` | Low | - |" }], ctx)).toEqual([]);
  });
});

describe("version gate", () => {
  it("passes one version in both CHANGELOGs", () => {
    expect(g.versionProblems({ version: "0.9.5-dev.19", changelog: LOG, firmwareChangelog: "## [Unreleased]\n\n## [0.9.5-dev.19-oled-edition] — Release Candidate 1 — 2026-10-17\n" })).toEqual([]);
  });
  it("fails a newer section, a stale version and a firmware CHANGELOG on another release", () => {
    expect(g.versionProblems({ version: "0.9.5-dev.18", changelog: LOG })[0]).toContain("newer than");
    expect(g.versionProblems({ version: "0.9.5", changelog: LOG })[0]).toContain("newest section is [0.9.5-dev.19]");
    expect(g.versionProblems({ version: "0.9.5-dev.19", changelog: LOG, firmwareChangelog: "## [0.9.5-dev.18-oled-edition] - x\n" })[0]).toContain("firmware");
  });
  it("orders a dev build before its stable release", () => {
    expect(g.versionCmp("0.9.5-dev.19", "0.9.5")).toBe(-1);
    expect(g.versionCmp("0.9.5-dev.20", "0.9.5-dev.19")).toBe(1);
  });
});

describe("backlog gate", () => {
  const { backlogProblems } = gates as { backlogProblems: (a: { commits: Commit[]; shipped: (f: string) => boolean }) => string[] };
  const shipped = g.SHIPPED.app;
  it("passes a feat that updates docs/BACKLOG.md, says why not, or is named by a later docs(backlog) commit", () => {
    expect(backlogProblems({ commits: [commit("feat(ui): a", ["src/a.ts", "docs/BACKLOG.md"])], shipped })).toEqual([]);
    expect(backlogProblems({ commits: [commit("feat(ui): a", ["src/a.ts"], "No backlog change: a tweak without a row")], shipped })).toEqual([]);
    expect(backlogProblems({ commits: [commit("feat(ui): a", ["src/a.ts"]), commit("docs(backlog): a1b2c3d shipped", ["docs/BACKLOG.md"], "", "f00f00f00f")], shipped })).toEqual([]);
  });
  it("fails a shipped feat without its row, and leaves fixes and tooling alone", () => {
    expect(backlogProblems({ commits: [commit("feat(ui): a", ["src/a.ts"])], shipped })[0]).toContain("docs/BACKLOG.md");
    expect(backlogProblems({ commits: [commit("fix(ui): a", ["src/a.ts"]), commit("feat(tools): b", ["tools/b.mjs"])], shipped })).toEqual([]);
  });
});

describe("commits gate", () => {
  const { commitProblems } = gates as { commitProblems: (commits: Commit[], before?: Set<string>) => string[] };
  it("passes Conventional Commits and git's own reverts", () => {
    const ok = ["feat(board): x", "fix: y", "build(deps): bump z", "ci!: w", "docs(changelog, backlog): v", 'Revert "feat: x"'];
    expect(commitProblems(ok.map((s) => commit(s, [])))).toEqual([]);
  });
  it("fails anything else, except the commits made before the gate", () => {
    expect(commitProblems([commit("deps: bump the group", []), commit("Board page: tidy", [], "", "b0b0b0b0b0")])).toHaveLength(2);
    expect(commitProblems([commit("deps: bump the group", [])], new Set(["a1b2c3d4e5"]))).toEqual([]);
  });
});

describe("privacy gate", () => {
  // A made-up name: the real ones are only in SECRET_PROJECTS.md (untracked).
  const hashes = new Set([g.phraseHash("Velvet Otter")]);
  it("takes each project's name from SECRET_PROJECTS.md's headings", () => {
    expect(g.secretNames("# Secret projects\n\n## 1. The Velvet Otter (surprise, 2026-10-14)\n\ntext\n## 2. Moon Kite\n")).toEqual(["Velvet Otter", "Moon Kite"]);
  });
  it("finds the name in any case and spacing, and never prints it", () => {
    const p = g.privacyProblems([{ name: "docs/BACKLOG.md", text: "fine\nthe VELVET   otter, soon" }], hashes);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/^docs\/BACKLOG\.md:2: words 2-3/);
    expect(p[0].toLowerCase()).not.toContain("velvet");
  });
  it("passes its words apart, and a line marked privacy-ok", () => {
    expect(g.privacyProblems([{ name: "a", text: "a velvet cushion; an otter" }], hashes)).toEqual([]);
    expect(g.privacyProblems([{ name: "a", text: "velvet otter (privacy-ok: the toy's brand)" }], hashes)).toEqual([]);
  });
});

describe("quotes gate", () => {
  // Built from a quote character so this file's own lines don't quote anyone.
  const q = String.fromCharCode(34);
  const check = (text: string) => g.quoteProblems([{ name: "docs/BACKLOG.md", text }]);
  it("finds a quotation attributed to Marcy or the owner, also one that runs on to the next line", () => {
    expect(check(`fine\n(Marcy 2026-10-19: ${q}we could reuse those ideas${q})`)[0]).toMatch(/^docs\/BACKLOG\.md:2: /);
    expect(check(`**Question (owner, 2026-10-13):** ${q}is it the best it can be?${q}`)).toHaveLength(1);
    expect(check(`Marcy's requirement (2026-10-17), as she said ${q}make it complete${q}`)).toHaveLength(1);
    expect(check(`// (owner: ${q}five\n// stars read as a game rating${q})`)).toHaveLength(1);
  });
  it("passes neutral wording, a quoted label or name in another sentence, short words and quote-ok", () => {
    expect(check("(Marcy 2026-10-19: reuse their ideas)")).toEqual([]);
    expect(check(`Open (Marcy 2026-10-12). Now favoured: ${q}PixelLink OLED${q}`)).toEqual([]);
    expect(check(`In progress (Marcy 2026-10-12): Developer ${q}Pretend more controllers${q} shipped`)).toEqual([]);
    expect(check(`{ path: file, owner: ${q}heroic${q} }`)).toEqual([]);
    expect(check(`Marcy: ${q}a quoted line kept on purpose${q} (quote-ok: the reason)`)).toEqual([]);
  });
});

describe("community gate", () => {
  const all = [
    "README.md",
    "CODE_OF_CONDUCT.md",
    "docs/CONTRIBUTING.md",
    "LICENSE",
    "SECURITY.md",
    ".github/ISSUE_TEMPLATE/bug_report.yml",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/pull_request_template.md",
  ];
  it("passes with all seven, in the root, docs/ or .github/", () => {
    expect(g.communityProblems(all)).toEqual([]);
    expect(g.communityProblems(all.map((f) => f.replace(/^SECURITY\.md$/, ".github/SECURITY.md")))).toEqual([]);
  });
  it("fails on each one that's missing, and an ISSUE_TEMPLATE with only config.yml", () => {
    expect(g.communityProblems(all.filter((f) => f !== "CODE_OF_CONDUCT.md"))).toEqual([expect.stringMatching(/^CODE_OF_CONDUCT\.md is not tracked/)]);
    expect(g.communityProblems(all.filter((f) => f !== ".github/ISSUE_TEMPLATE/bug_report.yml"))).toHaveLength(1);
    expect(g.communityProblems(all.filter((f) => f !== ".github/pull_request_template.md"))).toHaveLength(1);
    expect(g.communityProblems([])).toHaveLength(7);
  });
});

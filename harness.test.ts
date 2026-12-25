// The harness: q.ts, the stamp, the git hooks, config.ts,
// packet.ts and board.ts (bun test). Each test makes its repositories in a
// family folder of its own under the system's temp folder, git kept from the
// user's own configuration.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { add, before, cardId, cards, conflicts, format, holders, holding, isHeld, lines, mayWrite, options, parseCard, repoList, set, setSection, slug, strangers, waitingOn, warnings } from "./board";
import { eventLine, eventsPath, logEvent, repoOf } from "./events";
import { HOOKS, hooksHome } from "./hooks";
import { packet, sizeLine, packetRange, range, subjectProblem, trailerProblem } from "./packet";
import { clean, headTree, LOG_KEEP, matters, parse, pointAt, pruneLogs, stampDir, stampOf, verdict, workTree } from "./q";
import { parseReview, pushProblem, record, reviewOf, waived } from "./review";
import { outgoing, readArgs, text } from "./outgoing";
import { linkedWorktree, loadConfig, projectRoot, projectTree, repoDir, repoName, toolsPath, treeConfig, workDir } from "./config";
import { FAMILY_TOML, useBoardGuard, writeFamilyConfig } from "./testing";

const KIT = import.meta.dir;
const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};
const saved: Record<string, string | undefined> = {};
let tmp: string;
let defaultRoot = "";
/** HARNESS_ROOT back to the default fixture, the alias cleared. */
const resetRoot = () => {
  process.env.HARNESS_ROOT = defaultRoot;
  delete process.env.WOW_ADDONS_ROOT;
};
/** Names `root` as the project for in-process calls until resetRoot(). */
const setRoot = (root: string) => {
  process.env.HARNESS_ROOT = root;
  delete process.env.WOW_ADDONS_ROOT;
};
useBoardGuard();
// Every tool's event line goes here, never into the family folder's log.
let events: string;

beforeAll(() => {
  for (const k of [...Object.keys(GIT_ENV), "WOW_ADDONS_ROOT", "HARNESS_ROOT", "HARNESS_EVENTS", "CLAUDE_CODE_SESSION_ID", "CI"]) saved[k] = process.env[k];
  Object.assign(process.env, GIT_ENV);
  // (a root for everything no test scopes by hand: an unscoped call falls on a fixture, never on the real family folder this checkout may sit in)
  defaultRoot = join(realpathSync(mkdtempSync(join(tmpdir(), "harness-default-"))));
  writeFamilyConfig(defaultRoot);
  resetRoot();
  // (the tests' commits are a person's: the lock's gate is tested on its own)
  delete process.env.CLAUDE_CODE_SESSION_ID;
  delete process.env.CI;
  tmp = realpathSync(mkdtempSync(join(tmpdir(), "harness-test-")));
  events = join(tmp, "events.log");
  process.env.HARNESS_EVENTS = events;
});

// The event lines written since the last call, as [source, tone, repo, text].
function newEvents(): string[][] {
  if (!existsSync(events)) return [];
  const rows = readFileSync(events, "utf8").trimEnd().split("\n").filter(Boolean).map((l) => l.split("\t").slice(1));
  rmSync(events);
  return rows;
}
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k];
  else process.env[k] = v;
  rmSync(tmp, { recursive: true, force: true });
  rmSync(defaultRoot, { recursive: true, force: true });
});

function run(cwd: string, cmd: string[], env: Record<string, string> = {}) {
  // (a root given as the alias is given as HARNESS_ROOT too: the default fixture's must not win or clash)
  const named = env.HARNESS_ROOT ?? env.WOW_ADDONS_ROOT;
  const roots = named ? { HARNESS_ROOT: named, WOW_ADDONS_ROOT: named } : {};
  const p = Bun.spawnSync(cmd, { cwd, env: { ...process.env, ...env, ...roots }, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}
const git = (cwd: string, ...args: string[]) => run(cwd, ["git", ...args]);
const q = (cwd: string, ...args: string[]) => run(cwd, ["bun", join(KIT, "q.ts"), ...args]);
// The log a verdict line names: its last field.
const logOf = (out: string) => out.split("\n")[0]!.split(" · ").at(-1)!;

let n = 0;
// A family-shaped project root (harness.toml, addon-kit/, wow-data/) holding one repository with a commit.
function family(files: Record<string, string> = { "a.txt": "one\n" }) {
  const root = join(tmp, `family-${++n}`);
  mkdirSync(join(root, "wow-data"), { recursive: true });
  writeFamilyConfig(root);
  const repo = join(root, "repo");
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(repo, f, ".."), { recursive: true });
    writeFileSync(join(repo, f), text);
  }
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "chore: first");
  // (the repository's own check, as every repository of the family has one: `true` unless package.json says)
  if (!files["package.json"]) git(repo, "config", "harness.check", "true");
  return { root, repo };
}

describe("q", () => {
  test("the lines that matter", () => {
    // short: the whole of it
    expect(matters(clean("building\n\x1b[31mx.lua:12: attempt to index nil\x1b[0m\n 3 pass\n 1 fail\n 0 errors\n"))).toEqual([
      "building",
      "x.lua:12: attempt to index nil",
      " 3 pass",
      " 1 fail",
      " 0 errors",
    ]);
    // the flagged lines, then the end whatever it says (a diff, a crash: no word of BAD names it)
    const noisy = [...Array.from({ length: 10 }, (_, i) => `step ${i}`), "x.lua:4: boom", "ids: ok, none missing", "0 parse errors", ...Array.from({ length: 10 }, (_, i) => `step ${10 + i}`), "Diff in addon/A.lua:", "-local a=1", "+local a = 1"];
    expect(matters(noisy)).toEqual(["x.lua:4: boom", "…", "step 18", "step 19", "Diff in addon/A.lua:", "-local a=1", "+local a = 1"]);
    // nothing that looks like an error: the end of the output
    const plain = Array.from({ length: 30 }, (_, i) => `line ${i}`);
    expect(matters(plain)).toEqual(plain.slice(-20));
    // more than 20: the first ones, how many were left out, the last five
    const many = matters(Array.from({ length: 50 }, (_, i) => `error ${i}`));
    expect(many).toHaveLength(20);
    expect(many[11]).toBe("… 31 more in the log");
    expect(many.at(-1)).toBe("error 49");
    expect(clean("10%\r50%\r100%\n\n")).toEqual(["100%"]);
  });

  test("the verdict line and the arguments", () => {
    expect(verdict("check", 0, 41_200)).toBe("check: ok (41s)");
    expect(verdict("test", 1, 3_000)).toBe("test: FAILED (exit 1, 3.0s)");
    expect(parse(["check", "--", "bun", "run", "check"])).toEqual({ name: "check", command: ["bun", "run", "check"] });
    expect(parse(["check", "bun"])).toBeString();
    expect(parse(["check", "--"])).toBeString();
    expect(parse(["a/b", "--", "true"])).toBeString();
  });

  test("the exit code passes through, the output to the log", () => {
    const { repo } = family();
    const ok = q(repo, "demo", "--", "sh", "-c", "echo fine");
    expect(ok.code).toBe(0);
    expect(ok.out).toMatch(/^demo: ok \(\d+\.\ds\) · \.cache\/logs\/demo-\d{8}T\d{6}Z-\d+\.log\n$/);
    const bad = q(repo, "demo", "--", "sh", "-c", "echo building; echo 'x.lua:3: boom' >&2; exit 3");
    expect(bad.code).toBe(3);
    expect(bad.out.split("\n")[0]).toMatch(/^demo: FAILED \(exit 3, .*\) · \.cache\/logs\/demo-\d{8}T\d{6}Z-\d+\.log$/);
    expect(bad.out).toContain("  x.lua:3: boom");
    expect(bad.out).toContain("  building");
    const log = readFileSync(join(repo, logOf(bad.out)), "utf8");
    expect(log).toContain("$ sh -c echo building");
    expect(log).toContain("building\nx.lua:3: boom\n");
    expect(log).toContain("[exit 3,");
    // the cache stays out of git, the repository's .gitignore untouched
    expect(git(repo, "status", "--porcelain").out).toBe("");
    expect(q(repo, "demo", "--", "no-such-command-anywhere").code).toBe(127);
    // twenty lines at most under the verdict
    const loud = q(repo, "demo", "--", "sh", "-c", "for i in $(seq 40); do echo error $i; done; exit 1");
    expect(loud.out.trimEnd().split("\n")).toHaveLength(21);
    expect(q(repo, "demo").code).toBe(2);
    // killed by a signal: 128 and its number, as a shell says it
    expect(q(repo, "demo", "--", "sh", "-c", "kill -TERM $$").code).toBe(143);
  });

  test("two runs of one name keep a log each, and each verdict names its own", () => {
    const { repo } = family();
    const dir = join(repo, ".cache", "logs");
    const alias = join(dir, "demo.log");
    // (an older q's plain file under the name: replaced by the link)
    mkdirSync(dir, { recursive: true });
    writeFileSync(alias, "old q\n");
    const a = q(repo, "demo", "--", "sh", "-c", "echo first-run");
    const b = q(repo, "demo", "--", "sh", "-c", "echo second-run; exit 4");
    const [la, lb] = [logOf(a.out), logOf(b.out)];
    expect(la).toMatch(/^\.cache\/logs\/demo-\d{8}T\d{6}Z-\d+\.log$/);
    expect(lb).toMatch(/^\.cache\/logs\/demo-\d{8}T\d{6}Z-\d+\.log$/);
    expect(lb).not.toBe(la);
    expect(readFileSync(join(repo, la), "utf8")).toContain("first-run\n");
    expect(readFileSync(join(repo, la), "utf8")).not.toContain("second-run");
    expect(readFileSync(join(repo, lb), "utf8")).toContain("second-run\n");
    expect(readFileSync(join(repo, lb), "utf8")).toContain("[exit 4,");
    // the name alone is the latest run started, a link beside the logs
    expect(lstatSync(alias).isSymbolicLink()).toBe(true);
    expect(readlinkSync(alias)).toBe(basename(lb));
    expect(readFileSync(alias, "utf8")).toBe(readFileSync(join(repo, lb), "utf8"));
    expect(readdirSync(dir).sort()).toEqual([basename(la), basename(lb), "demo.log"].sort());
    expect(git(repo, "status", "--porcelain").out).toBe("");
  });

  test("two runs going on together keep a log each", async () => {
    const { repo } = family();
    // (both sleep, so both are certainly running at once)
    const start = (word: string) => Bun.spawn([process.execPath, join(KIT, "q.ts"), "demo", "--", "sh", "-c", `echo start-${word}; sleep 1; echo end-${word}`], { cwd: repo, stdout: "pipe", stderr: "pipe" });
    const [one, two] = [start("one"), start("two")];
    const [outOne, outTwo] = await Promise.all([new Response(one.stdout).text(), new Response(two.stdout).text()]);
    expect(await one.exited).toBe(0);
    expect(await two.exited).toBe(0);
    const [l1, l2] = [logOf(outOne), logOf(outTwo)];
    expect(l1).not.toBe(l2);
    const [t1, t2] = [readFileSync(join(repo, l1), "utf8"), readFileSync(join(repo, l2), "utf8")];
    expect(t1).toContain("start-one\nend-one\n");
    expect(t1).not.toContain("-two");
    expect(t2).toContain("start-two\nend-two\n");
    expect(t2).not.toContain("-one");
  });

  test("the logs of a name are pruned to the last ten written, nothing else touched", () => {
    const dir = join(tmp, `logs-${++n}`);
    mkdirSync(dir, { recursive: true });
    const stamp = (i: number) => `20261118T0000${String(i).padStart(2, "0")}Z`;
    const base = Date.now() - 3_600_000;
    // (the file's mtime is what ranks it: stamp i written i seconds after the first)
    const make = (f: string, i = 0) => {
      writeFileSync(join(dir, f), "log\n");
      utimesSync(join(dir, f), new Date(base + i * 1000), new Date(base + i * 1000));
    };
    for (let i = 0; i < 13; i++) make(`demo-${stamp(i)}-${100 + i}.log`, i);
    make(`demo-${stamp(13)}-7-1.log`, 13); // (a run of the same process and second: a counter after the pid)
    for (const f of [`demo-foo-${stamp(0)}-5.log`, `other-${stamp(0)}-5.log`, `demoXlog-${stamp(0)}-5.log`, "ids-missing.json", "demo.log.bak", ".demo.log.77"]) make(f);
    // the first run started is still writing: its mtime is fresh, so it stays and the oldest written goes instead
    utimesSync(join(dir, `demo-${stamp(0)}-100.log`), new Date(), new Date());
    symlinkSync(`demo-${stamp(13)}-7-1.log`, join(dir, "demo.log"));
    pruneLogs(dir, "demo");
    const left = readdirSync(dir).sort();
    expect(LOG_KEEP).toBe(10);
    expect(left.filter((f) => /^demo-\d/.test(f))).toEqual([`demo-${stamp(0)}-100.log`, ...Array.from({ length: 8 }, (_, i) => `demo-${stamp(i + 5)}-${105 + i}.log`), `demo-${stamp(13)}-7-1.log`]);
    // the others, the link and the files of other tools are as they were
    for (const f of [`demo-foo-${stamp(0)}-5.log`, `other-${stamp(0)}-5.log`, `demoXlog-${stamp(0)}-5.log`, "ids-missing.json", "demo.log.bak", ".demo.log.77", "demo.log"]) expect(left).toContain(f);
    // the log just made stays whatever its mtime says (a clock set back), the ten counting it
    const fresh = `demo-${stamp(14)}-9.log`;
    make(fresh, -50);
    pruneLogs(dir, "demo", LOG_KEEP, fresh);
    const after = readdirSync(dir).filter((f) => /^demo-\d/.test(f));
    expect(after).toHaveLength(10);
    expect(after).toContain(fresh);
    // a name with a dot is matched literally
    make(`aXb-${stamp(0)}-1.log`);
    make(`a.b-${stamp(0)}-1.log`);
    pruneLogs(dir, "a.b", 0);
    expect(existsSync(join(dir, `aXb-${stamp(0)}-1.log`))).toBe(true);
    expect(existsSync(join(dir, `a.b-${stamp(0)}-1.log`))).toBe(false);
    pruneLogs(join(tmp, "no-such-folder"), "demo");
    // through a run: ten stay, the new one among them
    const { repo } = family();
    const logs = join(repo, ".cache", "logs");
    mkdirSync(logs, { recursive: true });
    for (let i = 0; i < 12; i++) writeFileSync(join(logs, `demo-2020010${1 + (i % 9)}T0000${String(i).padStart(2, "0")}Z-${i}.log`), "old\n");
    const ran = q(repo, "demo", "--", "true");
    const kept = readdirSync(logs).filter((f) => /^demo-\d/.test(f));
    expect(kept).toHaveLength(10);
    expect(kept).toContain(basename(logOf(ran.out)));
  });

  test("a name that can't be linked is left without a log, never with an older run's, and the run goes on", () => {
    const { repo } = family();
    const dir = join(repo, ".cache", "logs");
    const first = q(repo, "demo", "--", "sh", "-c", "echo one");
    // (a folder where the link goes: the rename over it fails)
    rmSync(join(dir, "demo.log"));
    mkdirSync(join(dir, "demo.log"));
    const second = q(repo, "demo", "--", "sh", "-c", "echo two");
    expect(second.code).toBe(0);
    expect(readFileSync(join(repo, logOf(second.out)), "utf8")).toContain("two\n");
    expect(readFileSync(join(repo, logOf(first.out)), "utf8")).toContain("one\n");
    // the link itself: moved to the new run, and where it can't be made, removed rather than left on the older run
    const own = join(tmp, `link-${++n}`);
    mkdirSync(own);
    for (const f of ["demo-20261118T000001Z-1.log", "demo-20261118T000002Z-2.log", "demo-20261118T000003Z-3.log"]) writeFileSync(join(own, f), "log\n");
    pointAt(own, "demo", join(own, "demo-20261118T000001Z-1.log"));
    pointAt(own, "demo", join(own, "demo-20261118T000002Z-2.log"));
    expect(readlinkSync(join(own, "demo.log"))).toBe("demo-20261118T000002Z-2.log");
    mkdirSync(join(own, `.demo.log.${process.pid}`, "in the way"), { recursive: true });
    pointAt(own, "demo", join(own, "demo-20261118T000003Z-3.log"));
    expect(existsSync(join(own, "demo.log"))).toBe(false);
    expect(lstatSync(join(own, "demo-20261118T000002Z-2.log")).isFile()).toBe(true);
  });

  test("a passing check stamps the tree it ran on, a failing one takes it back", () => {
    const { repo } = family();
    const tree = headTree(repo)!;
    expect(q(repo, "check", "--", "true").out).toContain(`stamped ${tree.slice(0, 7)}`);
    expect(stampOf(repo, tree)).toMatchObject({ tree, command: "true" });
    // another name never stamps
    expect(q(repo, "test", "--", "true").out).not.toContain("stamped");
    expect(q(repo, "check", "--", "false").code).toBe(1);
    expect(stampOf(repo, tree)).toBeUndefined();
    // the working files, uncommitted: their tree, the one their commit has
    writeFileSync(join(repo, "b.txt"), "two\n");
    q(repo, "check", "--", "true");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "feat: two");
    expect(stampOf(repo, headTree(repo))).toBeDefined();
    // a check that changes the files isn't stamped
    git(repo, "config", "harness.check", "sh -c echo three > c.txt");
    const moving = q(repo, "check", "--", "sh", "-c", "echo three > c.txt");
    expect(moving.out).toContain("not stamped: the files changed");
    expect(stampOf(repo, workTree(repo))).toBeUndefined();
  });

  test("a repository with no check known stamps nothing", () => {
    const { repo } = family();
    git(repo, "config", "--unset", "harness.check");
    expect(q(repo, "check", "--", "true").out).toContain("not stamped: no check known here");
    expect(stampOf(repo, headTree(repo))).toBeUndefined();
  });

  test("stamps older than a month go; gone hooks are said", () => {
    const { repo } = family();
    const dir = join(git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir").out.trim(), "harness");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "check-old"), "{}\n");
    const old = new Date(Date.now() - 40 * 86_400_000);
    utimesSync(join(dir, "check-old"), old, old);
    git(repo, "config", "core.hooksPath", join(tmp, "no-such-hooks"));
    const out = q(repo, "check", "--", "true").out;
    expect(out).toContain("stamped");
    expect(out).toContain("hooks gone:");
    expect(existsSync(join(dir, "check-old"))).toBe(false);
    git(repo, "config", "core.hooksPath", HOOKS);
    expect(q(repo, "check", "--", "true").out).not.toContain("hooks gone");
  });

  test("q stopped stops its command", async () => {
    const { repo } = family();
    const p = Bun.spawn([process.execPath, join(KIT, "q.ts"), "slow", "--", "sh", "-c", "sleep 2; echo late"], { cwd: repo, stdout: "pipe", stderr: "pipe" });
    // (not a fixed wait: on a busy machine q takes seconds to start, and killed before its command it has nothing to stop)
    const log = join(repo, ".cache", "logs", "slow.log");
    for (let i = 0; i < 400 && !existsSync(log); i++) await Bun.sleep(25);
    await Bun.sleep(400);
    p.kill("SIGTERM");
    expect(await p.exited).toBe(143);
    await Bun.sleep(2000);
    expect(readFileSync(join(repo, ".cache", "logs", "slow.log"), "utf8")).not.toContain("\nlate\n");
  });

  test("only the repository's own check stamps", () => {
    const { repo } = family({ "package.json": '{"scripts":{"check":"true"}}\n' });
    const tree = headTree(repo)!;
    expect(q(repo, "check", "--", "true").out).toContain("not stamped: this repository's check is `bun run check`");
    expect(stampOf(repo, tree)).toBeUndefined();
    expect(q(repo, "check", "--", "bun", "run", "check").out).toContain("stamped");
    git(repo, "config", "harness.check", "sh -c true");
    q(repo, "check", "--", "false");
    expect(q(repo, "check", "--", "bun", "run", "check").out).toContain("not stamped");
    expect(q(repo, "check", "--", "sh", "-c", "true").out).toContain("stamped");
  });
});

describe("events", () => {
  test("a line of five fields, no tab or line break inside one", () => {
    const at = new Date("2026-10-20T12:00:00.000Z");
    expect(eventLine("check", "ok", "yonder", "check: ok\t(41s)\n· stamped", at)).toBe("2026-10-20T12:00:00.000Z\tcheck\tok\tyonder\tcheck: ok (41s) · stamped\n");
  });

  test("the family folder's .cache by default, another file or none by HARNESS_EVENTS", () => {
    const { root, repo } = family();
    try {
      delete process.env.HARNESS_EVENTS;
      setRoot(root);
      expect(eventsPath()).toBe(join(root, ".cache", "harness", "events.log"));
      logEvent("board", "wait", "yonder", "a card");
      expect(readFileSync(join(root, ".cache", "harness", "events.log"), "utf8")).toContain("\tboard\twait\tyonder\ta card\n");
      process.env.HARNESS_EVENTS = "off";
      expect(eventsPath()).toBeUndefined();
      logEvent("board", "wait", "yonder", "nothing written");
    } finally {
      resetRoot();
      process.env.HARNESS_EVENTS = events;
    }
    expect(repoOf(repo)).toBe("repo");
    // A worktree is its main checkout's repository.
    const wt = join(tmp, `wt-${n}`);
    git(repo, "worktree", "add", "-q", wt);
    expect(repoOf(wt)).toBe("repo");
  });

  test("a q run has a file of its own beside the log while it runs, gone by its verdict; a dead run's file swept", () => {
    const { repo } = family();
    const dir = join(tmp, "running");
    // A run killed before its end left its file: a pid that lives no more.
    const dead = Bun.spawnSync(["true"]).pid;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${dead}.json`), "{}\n");
    expect(q(repo, "demo", "--", "sh", "-c", `cat "${dir}"/*.json`).code).toBe(0);
    const seen = readFileSync(join(repo, ".cache", "logs", "demo.log"), "utf8")
      .split("\n")
      .filter((l) => l.startsWith("{"))
      .map((l) => JSON.parse(l));
    expect(seen).toEqual([{ pid: expect.any(Number), name: "demo", repo: "repo", at: expect.any(Number) }]);
    expect(seen[0].pid).not.toBe(dead);
    expect(readdirSync(dir)).toEqual([]);
    newEvents();
  });

  test("a long log keeps its last 500 lines", () => {
    const file = join(tmp, "long.log");
    process.env.HARNESS_EVENTS = file;
    try {
      for (let i = 0; i < 2200; i++) logEvent("check", "ok", "r", `run ${i} ${"x".repeat(100)}`);
    } finally {
      process.env.HARNESS_EVENTS = events;
    }
    const lines = readFileSync(file, "utf8").trimEnd().split("\n");
    expect(lines.length).toBeLessThanOrEqual(2200);
    expect(lines.length).toBeGreaterThanOrEqual(500);
    expect(lines.at(-1)).toContain("run 2199");
  });

  test("q, review and board write theirs: a verdict, a stamp, a card added and moved", () => {
    const { root, repo } = family();
    newEvents();
    q(repo, "check", "--", "true");
    q(repo, "check", "--", "false");
    q(repo, "test", "--", "true");
    expect(newEvents().map((e) => [e[0], e[1], e[2], e[3]!.replace(/\(.*?\)/, "(t)")])).toEqual([
      ["check", "ok", "repo", expect.stringMatching(/^check: ok \(t\) · stamped [0-9a-f]{7} · \.cache\/logs\/check-\d{8}T\d{6}Z-\d+\.log$/)],
      ["check", "fail", "repo", expect.stringMatching(/^check: FAILED \(t\) · \.cache\/logs\/check-\d{8}T\d{6}Z-\d+\.log$/)],
      ["test", "ok", "repo", expect.stringMatching(/^test: ok \(t\) · \.cache\/logs\/test-\d{8}T\d{6}Z-\d+\.log$/)],
    ]);
    record(repo, "2 findings");
    expect(newEvents()).toEqual([["review", "", "repo", `${git(repo, "rev-parse", "--short=7", "HEAD").out.trim()} 2 findings`]]);
    setRoot(root);
    try {
      const card = add("yonder", "Eight riddles", { status: "waiting-test" });
      set(card.id, { try: "nothing moved" });
      set(card.id, { status: "done" });
    } finally {
      resetRoot();
    }
    expect(newEvents()).toEqual([
      ["board", "wait", "yonder", "Eight riddles added, waiting-test"],
      ["board", "ok", "yonder", "Eight riddles waiting-test → done"],
    ]);
  });
});

describe("git hooks", () => {
  test("never installed in CI: a job's push has no stamp to show", () => {
    const f = family();
    expect(run(f.repo, ["bun", join(KIT, "hooks.ts"), "install", f.repo], { CI: "true" }).out).toContain("skipped in CI");
    expect(git(f.repo, "config", "core.hooksPath").code).not.toBe(0);
  });
  function hooked() {
    const f = family();
    expect(run(f.repo, ["bun", join(KIT, "hooks.ts"), "install", f.repo], { CI: "" }).out).toContain("installed");
    expect(git(f.repo, "config", "core.hooksPath").out.trim()).toBe(hooksHome());
    const remote = join(f.root, "remote.git");
    git(f.root, "init", "-q", "--bare", remote);
    git(f.repo, "remote", "add", "origin", remote);
    return { ...f, remote };
  }
  const commit = (repo: string, msg: string) => {
    writeFileSync(join(repo, "a.txt"), `${Math.random()}\n`);
    git(repo, "add", "-A");
    return git(repo, "commit", "-q", "-m", msg);
  };

  test("commit-msg refuses an AI co-author or a generated-with line", () => {
    const { repo } = hooked();
    const coauthor = commit(repo, "feat: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");
    expect(coauthor.code).not.toBe(0);
    expect(coauthor.err).toContain("Co-Authored-By: Claude Opus 5.5");
    expect(commit(repo, "feat: x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)").code).not.toBe(0);
    expect(commit(repo, "fix: y\n\nGenerated by GitHub Copilot").code).not.toBe(0);
    for (const line of ["Co-Authored-By: Claude", "Generated with Claude", "Generated-by: Claude Code", "Assisted-by: Claude Opus", "Co-authored-by: Cursor Agent <cursoragent@cursor.com>"])
      expect([line, commit(repo, `fix: y\n\n${line}`).code]).not.toEqual([line, 0]);
    expect(git(repo, "log", "--format=%s").out.trim()).toBe("chore: first");
    const refused = newEvents();
    expect(refused.length).toBeGreaterThanOrEqual(8);
    expect(refused[0]).toEqual(["hook", "fail", "repo", "commit-msg refused an AI trailer: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"]);
    // a person, a generated file: fine
    expect(commit(repo, "chore: Text_frFR generated with locales.ts").code).toBe(0);
    expect(commit(repo, "feat: z\n\nGenerated with scripts/build.ts, then read.\n\nCo-authored-by: Egypt Smith <e@example.com>").code).toBe(0);
    expect(commit(repo, "feat(pages): the codex's\ngenerated with locales.ts, the Codex's own pages\n- generated by the cursor helper").code).toBe(0);
    newEvents();
    // packet.ts asking the hook about old commits writes no refusal
    expect(trailerProblem("feat: a\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n")).toContain("Claude");
    expect(trailerProblem("feat: a\n")).toBeUndefined();
    expect(newEvents()).toEqual([]);
  }, 180_000);

  test("pre-push refuses an unchecked tree and lets a checked one through", () => {
    const { repo, remote } = hooked();
    let refused = git(repo, "push", "-q", "origin", "main");
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("pre-push: no review stands behind");
    expect((packet(repo), record(repo, "clean"))).not.toBeString();
    refused = git(repo, "push", "-q", "origin", "main");
    expect(refused.err).toContain("pre-push: no passing check");
    expect(refused.err).toContain(`bun ${KIT}/q.ts check -- `);
    expect(newEvents().slice(-3)).toEqual([["hook", "fail", "repo", expect.stringMatching(/: no review$/)], ["review", "", "repo", expect.stringContaining("clean")], ["hook", "fail", "repo", expect.stringMatching(/^pre-push refused main \([0-9a-f]+\): no passing check$/)]]);
    expect(git(remote, "rev-parse", "-q", "--verify", "main").code).not.toBe(0);
    q(repo, "check", "--", "true");
    expect(git(repo, "push", "-q", "origin", "main").code).toBe(0);
    expect(git(remote, "rev-parse", "main").out).toBe(git(repo, "rev-parse", "HEAD").out);
    // a commit after the check: refused again; a branch deleted: no tree to check
    commit(repo, "feat: later");
    expect(git(repo, "push", "-q", "origin", "main").err).toContain("no review");
    // reviewed before its commit: the verdict lands on the tree committed unchanged
    writeFileSync(join(repo, "b.txt"), "b\n");
    expect((packet(repo), record(repo, "clean"))).not.toBeString();
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "feat: b");
    expect(reviewOf(repo)?.verdict).toBe("clean");
    expect(git(repo, "push", "-q", "origin", "main").err).toContain("no passing check");
    q(repo, "check", "--", "true");
    expect(git(repo, "push", "-q", "origin", "main").code).toBe(0);
    // docs after the review ride along, code doesn't
    writeFileSync(join(repo, "README.md"), "n\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "docs: notes");
    expect(pushProblem(repo, "HEAD", git(repo, "rev-parse", "origin/main").out.trim())).toBeUndefined();
    commit(repo, "feat: unreviewed code");
    writeFileSync(join(repo, "c.lua"), "c\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "feat: c");
    expect(pushProblem(repo, "HEAD", git(repo, "rev-parse", "origin/main").out.trim())).toContain("c.lua");
    // the kit's copies in an addon, never the kit's own sources
    expect(waived("addon/Yonder/Kit.lua", "yonder", repo)).toBe(true);
    expect(waived("scripts/root.ts", "yonder", repo)).toBe(true);
    expect(waived("Kit.lua", "addon-kit", repo)).toBe(false);
    expect(waived("atlas/x.md", "yonder", repo)).toBe(false);
    expect(waived("README.md", "addon-kit", repo)).toBe(true);
    git(repo, "reset", "-q", "--hard", "origin/main");
    expect(git(repo, "push", "-q", "origin", "--delete", "main").code).toBe(0);
  }, 180_000);

  test("review.ts --push refuses where it can't see: no repository, no such object, no argument; a deletion and a plain push are as they were", () => {
    const { repo } = hooked();
    const remote = git(repo, "rev-parse", "HEAD").out.trim();
    const push = (cwd: string, ...args: string[]) => {
      const p = Bun.spawnSync(["bun", join(KIT, "review.ts"), "--push", ...args], { cwd, env: { ...process.env }, stdout: "pipe", stderr: "pipe" });
      return { code: p.exitCode, err: p.stderr.toString().trim() };
    };
    // a folder that is no repository (the family root is one): it used to pass, vacuously
    const none = mkdtempSync(join(tmpdir(), "no-repo-"));
    try {
      const r = push(none, "HEAD", "origin/main");
      expect(r.code).toBe(1);
      expect(r.err).toContain("is no git repository, so this gate sees nothing there");
      expect(pushProblem(none, "HEAD", "0".repeat(40))).toContain("no git repository");
      expect(push(none, "0".repeat(40), "0".repeat(40)).code).toBe(1);
    } finally {
      rmSync(none, { recursive: true, force: true });
    }
    // inside one: a name that isn't there is no push to look at, a deletion sends nothing, no argument is a usage error
    expect(pushProblem(repo, "no-such-branch", remote)).toContain("no-such-branch is no object of the repository");
    expect(push(repo, "no-such-branch", remote).code).toBe(1);
    expect(pushProblem(repo, "0".repeat(40), remote)).toBeUndefined();
    expect(push(repo, "0".repeat(40), remote).code).toBe(0);
    expect(push(repo).code).toBe(2);
    // a commit that sends nothing new is still no problem, and one that sends an unreviewed change still is
    expect(pushProblem(repo, "HEAD", remote)).toBeUndefined();
    expect(push(repo, "HEAD", remote).code).toBe(0);
    // an object that is no commit (the tree of HEAD) is the hook's own business, as it always was
    expect(pushProblem(repo, git(repo, "rev-parse", "HEAD^{tree}").out.trim(), remote)).toBeUndefined();
  }, 180_000);

  test("the AI filter: every trailer form, nothing legitimate", () => {
    const ai = (msg: string) => Bun.spawnSync([join(HOOKS, "_ai")], { stdin: Buffer.from(`${msg}\n`), env: { ...process.env } }).exitCode;
    for (const bad of ["co-authored-by:claude", "Signed-off-by: Claude", "Reviewed-by: GPT-5", "Co-Developed-By: Claude", "Made with Claude", "Written with Claude Code", "Built with ChatGPT", "Made-with: Cursor", "Generated with [x](https://x.y)"])
      expect([bad, ai(bad)]).toEqual([bad, 1]);
    for (const fine of ["fix: claude-mem notes", "feat: the Claude Docs page", "chore: generated with locales.ts", "Co-Authored-By: Jane Doe <jane@x.org>", "made with love", "Signed-off-by: Max <m@x>"])
      expect([fine, ai(fine)]).toEqual([fine, 0]);
  });

  test("pre-push reads what it sends: a trailer brought in by a hookless commit is refused", () => {
    const { repo } = hooked();
    (packet(repo), record(repo, "clean"));
    q(repo, "check", "--", "true");
    expect(git(repo, "push", "-q", "origin", "main").code).toBe(0);
    writeFileSync(join(repo, "a.txt"), "picked\n");
    git(repo, "add", "-A");
    // (as a cherry-pick or a rebase would: no commit-msg ran)
    (packet(repo), record(repo, "clean"));
    git(repo, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "feat: picked\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
    q(repo, "check", "--", "true");
    const refused = git(repo, "push", "-q", "origin", "main");
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("feat: picked");
    git(repo, "commit", "-q", "--amend", "-m", "feat: picked");
    q(repo, "check", "--", "true");
    expect(git(repo, "push", "-q", "origin", "main").code).toBe(0);
    newEvents();
  }, 180_000);

  test("outgoing.ts says what pre-push will: each gate as the hook judges it, then the push agrees", () => {
    const { repo } = hooked();
    const says = () => outgoing("git push origin main", repo).pushes[0]!;
    const push = () => git(repo, "push", "-q", "origin", "main");
    // nothing reviewed, nothing checked: both gates say so, in the hook's own words
    let p = says();
    expect([p.repo, p.remote, p.harness, p.note]).toEqual(["repo", "origin", true, undefined]);
    let f = p.refs[0]!;
    expect([f.local, f.remoteRef, f.remoteSha, f.count, f.force]).toEqual(["main", "main", undefined, 1, false]);
    expect(f.commits.map((c) => c.subject)).toEqual(["chore: first"]);
    expect([f.gates!.review.ok, f.gates!.stamp.ok, f.gates!.trailers.ok]).toEqual([false, false, true]);
    let refused = push();
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain(f.gates!.review.why!);
    // reviewed, not checked
    expect((packet(repo), record(repo, "clean"))).not.toBeString();
    f = says().refs[0]!;
    expect(f.gates!.review).toEqual({ on: true, ok: true, why: undefined });
    expect(f.gates!.stamp.ok).toBe(false);
    expect(push().err).toContain("no passing check");
    // both: the push goes through, and then it sends nothing
    q(repo, "check", "--", "true");
    f = says().refs[0]!;
    expect(Object.values(f.gates!).every((g) => g.on && g.ok)).toBe(true);
    expect(text(outgoing("git push origin main", repo))[0]).toMatch(/^repo main → origin\/main: 1 commit \(new, [0-9a-f]{7}\), check ✓, review ✓, trailers ✓ \[never fetched\]$/);
    expect(push().code).toBe(0);
    f = says().refs[0]!;
    expect([f.count, f.remoteSha, f.gates]).toEqual([0, git(repo, "rev-parse", "HEAD").out.trim(), undefined]);
    // a commit no commit-msg read, with a trailer: the trailer gate and the hook both refuse it
    writeFileSync(join(repo, "a.txt"), "picked\n");
    git(repo, "add", "-A");
    (packet(repo), record(repo, "clean"));
    git(repo, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "feat: picked\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
    q(repo, "check", "--", "true");
    f = says().refs[0]!;
    expect([f.count, f.remoteSha!.length, f.gates!.stamp.ok, f.gates!.review.ok, f.gates!.trailers.ok]).toEqual([1, 40, true, true, false]);
    expect(f.gates!.trailers.why).toContain(git(repo, "rev-parse", "--short=7", "HEAD").out.trim());
    refused = push();
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("feat: picked");
    // a force push lists what it would drop; a bare push goes to the upstream; a gate switched off says so
    git(repo, "reset", "-q", "--hard", "HEAD~1");
    writeFileSync(join(repo, "a.txt"), "other\n");
    git(repo, "commit", "-q", "-am", "feat: other");
    const forced = outgoing("git push --force-with-lease origin main", repo).pushes[0]!.refs[0]!;
    expect(forced.force).toBe(true);
    expect(forced.dropped).toEqual([]);
    git(repo, "branch", "-q", "--set-upstream-to=origin/main");
    const bare = outgoing("git push", repo).pushes[0]!;
    expect([bare.remote, bare.refs[0]!.remoteRef, bare.refs[0]!.count]).toEqual(["origin", "main", 1]);
    const side = outgoing("git push origin HEAD:refs/heads/side", repo).pushes[0]!.refs[0]!;
    expect([side.local, side.remoteRef, side.remoteSha]).toEqual(["HEAD", "side", undefined]);
    // a commit behind the remote's: nothing new, said so
    git(repo, "-c", "core.hooksPath=/dev/null", "push", "-q", "origin", "main");
    const behind = outgoing("git push origin HEAD~1:main", repo).pushes[0]!.refs[0]!;
    expect([behind.count, behind.behind]).toEqual([0, true]);
    expect(text(outgoing("git push origin HEAD~1:main", repo))[0]).toContain("nothing new (");
    expect(behind.gates).toBeUndefined();
    // a new branch at a commit the remote has: no commit to send, but pre-push judges the ref, and so does this
    const branch = outgoing("git push origin HEAD:refs/heads/fresh", repo).pushes[0]!.refs[0]!;
    expect([branch.count, branch.remoteSha, branch.gates?.stamp.on]).toEqual([0, undefined, true]);
    // --no-verify skips pre-push and `git -c` can turn the hooks off: said instead of any gate
    git(repo, "commit", "-q", "--allow-empty", "-m", "feat: unverified");
    const skipped = outgoing("git push --no-verify origin main", repo).pushes[0]!;
    expect([skipped.skipped, skipped.harness, skipped.refs[0]!.count, skipped.refs[0]!.gates]).toEqual(["--no-verify skips pre-push: no gate runs", false, 1, undefined]);
    expect(text({ pushes: [skipped] })[0]).toContain(", --no-verify skips pre-push: no gate runs");
    expect(outgoing("git -c core.hooksPath=/dev/null push origin main", repo).pushes[0]!.skipped).toBe("git -c can change the hooks: the gates aren't judged");
    expect(readArgs(["--no-verify", "origin"]).noVerify).toBe(true);
    newEvents();
  }, 180_000);

  test("outgoing.ts: a repository without the harness's hooks, a push it can't measure, a command with no push", () => {
    const { repo } = hooked();
    git(repo, "config", "--unset", "core.hooksPath");
    const plain = outgoing("git push origin main", repo).pushes[0]!;
    expect([plain.harness, plain.refs[0]!.count, plain.refs[0]!.gates]).toEqual([false, 1, undefined]);
    expect(text({ pushes: [plain] })[0]).toContain("no harness gates here");
    const notes = (cmd: string) => outgoing(cmd, repo).pushes.map((p) => p.note);
    expect(notes("git push --tags")).toEqual(["--tags sends more than a ref: not measured, pre-push checks each"]);
    expect(notes("git push origin --delete old")).toEqual(["a delete sends no commit"]);
    expect(notes("git push origin :old")).toEqual([":old deletes old: no commit sent"]);
    expect(notes("git push origin $BRANCH")).toEqual(["its words hold a variable: not measured"]);
    expect(notes("cd $X && git push")).toEqual(["its folder can't be told from the command"]);
    expect(notes("git push origin nope")).toEqual(["nope: where it goes on the remote can't be told"]);
    expect(outgoing("git status && echo push", repo).pushes).toEqual([]);
    expect(readArgs(["-uf", "origin", "+main", "a:b"])).toEqual({ remote: "origin", specs: ["+main", "a:b"], force: true, del: false });
    expect(readArgs(["--repo", "up", "-o", "ci.skip", "--", "main"])).toEqual({ remote: "up", specs: ["main"], force: false, del: false });
    newEvents();
  }, 180_000);

  test("a hooks folder gone is said, and the chain never runs the harness again", () => {
    const { repo } = hooked();
    // the chain pointed at our own folder by another path: a commit still ends
    const link = join(tmp, `hooks-link-${n}`);
    Bun.spawnSync(["ln", "-s", hooksHome(), link]);
    git(repo, "config", "harness.chain", link);
    const p = Bun.spawnSync(["git", "commit", "-q", "--allow-empty", "-m", "chore: chained"], { cwd: repo, timeout: 10_000, stderr: "pipe", env: { ...process.env } });
    expect([p.exitCode, p.stderr.toString()]).toEqual([0, ""]);
    git(repo, "config", "--unset", "harness.chain");
    // installed through the link: already ours, never chained to itself
    git(repo, "config", "core.hooksPath", link);
    expect(run(repo, ["bun", join(KIT, "hooks.ts"), "install", repo], { CI: "" }).out).toContain("already");
    // gone: status says so and fails
    git(repo, "config", "core.hooksPath", join(tmp, "no-such-hooks"));
    const s = run(repo, ["bun", join(KIT, "hooks.ts"), "status", repo]);
    expect(s.code).toBe(1);
    expect(s.out).toContain("hooks MISSING");
  });

  test("the board as the lock: a session's commit wants its running card", () => {
    const { root, repo } = hooked();
    const env = { HARNESS_ROOT: root, WOW_ADDONS_ROOT: root, CLAUDE_CODE_SESSION_ID: "s-lock", CI: "" };
    const commit = () => run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: locked"], env);
    const refused = commit();
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("this session has no card");
    const card = run(root, ["bun", join(KIT, "board.ts"), "add", "repo", "the task"], env);
    expect(card.code).toBe(0);
    expect(commit().code).toBe(0);
    // another session's card there first: held
    const other = { ...env, CLAUDE_CODE_SESSION_ID: "s-other" };
    run(root, ["bun", join(KIT, "board.ts"), "add", "repo", "another task"], other);
    expect(run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: other"], other).err).toContain("is held by");
    // a person's commit is never asked
    expect(run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: mine"], { HARNESS_ROOT: root, WOW_ADDONS_ROOT: root }).code).toBe(0);
    newEvents();
  });

  test("a config that can't be read is said, never quietly: the gates stay on", () => {
    const { root, repo } = hooked();
    const env = { HARNESS_ROOT: root, WOW_ADDONS_ROOT: root, CLAUDE_CODE_SESSION_ID: "s-cfg", CI: "" };
    writeFileSync(join(root, "harness.toml"), `${FAMILY_TOML}\n[hooks]\nlock = "false"\n`);
    // a session's commit: refused, and the person is told why (the config's own words, not a bare "no card")
    const session = run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: x"], env);
    expect(session.code).not.toBe(0);
    expect(session.err).toContain("the config can't be read");
    expect(session.err).toContain('[hooks] lock is true or false, not "false"');
    // a person's: let through (the gates can't be told off by a typo), the message still said
    const person = run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: y"], { ...env, CLAUDE_CODE_SESSION_ID: "" });
    expect(person.code).toBe(0);
    expect(person.err).toContain("the config can't be read");
    // mended: no card, no refusal, the switch read as off
    writeFileSync(join(root, "harness.toml"), `${FAMILY_TOML}\n[hooks]\nlock = false\n`);
    const free = run(repo, ["git", "commit", "-q", "--allow-empty", "-m", "chore: z"], env);
    expect(free.code).toBe(0);
    expect(free.err).toBe("");
    newEvents();
  });

  test("hooks.ts install refuses in a linked worktree: core.hooksPath is every worktree's", () => {
    const f = family();
    const wt = join(tmp, `hookwt-${++n}`);
    expect(git(f.repo, "worktree", "add", "-q", "-b", "hookside", wt).code).toBe(0);
    const out = run(wt, ["bun", join(KIT, "hooks.ts"), "install", wt], { CI: "" }).out;
    expect(out).toContain("a linked worktree");
    expect(out).toContain(f.repo);
    expect(git(f.repo, "config", "core.hooksPath").code).not.toBe(0);
    expect(run(f.repo, ["bun", join(KIT, "hooks.ts"), "install", f.repo], { CI: "" }).out).toContain("installed");
  });

  test("the repository's own hooks still run, and come back on uninstall", () => {
    const { repo } = family();
    mkdirSync(join(repo, ".husky", "_"), { recursive: true });
    writeFileSync(join(repo, ".husky", "_", "pre-commit"), "#!/bin/sh\necho ran >> \"$(git rev-parse --show-toplevel)/.git/marker\"\n", { mode: 0o755 });
    git(repo, "config", "core.hooksPath", ".husky/_");
    expect(run(repo, ["bun", join(KIT, "hooks.ts"), "install", repo], { CI: "" }).out).toContain(".husky/_ chained");
    writeFileSync(join(repo, "a.txt"), "changed\n");
    git(repo, "commit", "-qam", "fix: one");
    expect(readFileSync(join(repo, ".git", "marker"), "utf8")).toBe("ran\n");
    run(repo, ["bun", join(KIT, "hooks.ts"), "uninstall", repo]);
    expect(git(repo, "config", "core.hooksPath").out.trim()).toBe(".husky/_");
    expect(git(repo, "config", "harness.chain").code).not.toBe(0);
  });
});

describe("config", () => {
  // (the root is what these tests discover or name themselves: no default fixture under them)
  beforeEach(() => {
    delete process.env.HARNESS_ROOT;
    delete process.env.WOW_ADDONS_ROOT;
  });
  afterEach(resetRoot);

  test("the root from a worktree anywhere, and WOW_ADDONS_ROOT as HARNESS_ROOT's alias", () => {
    const { root, repo } = family();
    const outside = join(tmp, `elsewhere-${n}`, "wt");
    expect(git(repo, "worktree", "add", "-q", outside).code).toBe(0);
    expect(projectRoot(join(repo, "."))).toBe(root);
    expect(projectRoot(outside)).toBe(root);
    expect(run(outside, ["bun", join(KIT, "config.ts"), "root"]).out.trim()).toBe(root);
    expect(run(outside, ["bun", join(KIT, "config.ts"), "repo-name"]).out.trim()).toBe("repo");
    delete process.env.HARNESS_ROOT;
    process.env.WOW_ADDONS_ROOT = root;
    try {
      expect(projectRoot("/")).toBe(root);
      process.env.WOW_ADDONS_ROOT = join(tmp, "no-such-folder");
      expect(() => projectRoot()).toThrow("is no folder");
      delete process.env.WOW_ADDONS_ROOT;
      process.env.HARNESS_ROOT = root;
      expect(projectRoot("/")).toBe(root);
    } finally {
      resetRoot();
    }
  });

  test("a project that is one repository: a name that is not the folder's, and one board for every worktree", () => {
    const dir = join(tmp, `single-${++n}`, "geoguessr-web");
    mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q", "-b", "main");
    writeFileSync(join(dir, "harness.toml"), '[project]\nname = "geoguessr"\n');
    writeFileSync(join(dir, "a.txt"), "x\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "chore: first");
    const wt = join(tmp, `single-wt-${n}`);
    git(dir, "worktree", "add", "-q", wt);
    expect(existsSync(join(wt, "harness.toml"))).toBe(true);
    const conf = loadConfig(dir);
    expect(conf.repos.map((r) => [r.name, r.path])).toEqual([["geoguessr", "."]]);
    expect(conf.boardDir).toBe(join(dir, ".harness", "board"));
    expect(repoDir("geoguessr", dir)).toBe(dir);
    expect(repoName(dir)).toBe("geoguessr");
    // the worktree resolves to the main checkout's root: one board, one lock
    expect(projectRoot(wt)).toBe(dir);
    expect(repoName(wt)).toBe("geoguessr");
    expect(run(wt, ["bun", join(KIT, "config.ts"), "repo-name"]).out.trim()).toBe("geoguessr");
  });

  test("an included file inside a repository does not make that repository the root", () => {
    const root = join(tmp, `incl-${++n}`);
    const kit = join(root, "kit");
    mkdirSync(kit, { recursive: true });
    git(kit, "init", "-q", "-b", "main");
    writeFileSync(join(kit, "harness.family.toml"), '[project]\nname = "fam"\n[state]\nboard = "board"\n');
    writeFileSync(join(root, "harness.toml"), 'include = "kit/harness.family.toml"\n');
    delete process.env.HARNESS_ROOT;
    delete process.env.WOW_ADDONS_ROOT;
    try {
      expect(projectRoot(kit)).toBe(root);
      expect(run(kit, ["bun", join(KIT, "config.ts"), "root"]).out.trim()).toBe(root);
      expect(repoName(kit)).toBe("kit");
      expect(loadConfig(kit).boardDir).toBe(join(root, "board"));
    } finally {
      resetRoot();
    }
  });

  test("two different roots in the environment are an error, never a silent pick", () => {
    const { root } = family();
    const { root: other } = family();
    process.env.HARNESS_ROOT = root;
    process.env.WOW_ADDONS_ROOT = other;
    try {
      expect(() => projectRoot()).toThrow("name different projects");
      process.env.WOW_ADDONS_ROOT = root;
      expect(projectRoot()).toBe(root);
    } finally {
      resetRoot();
    }
  });

  test("an env root with no harness.toml is refused, said plainly", () => {
    const bare = join(tmp, `bare-${++n}`);
    mkdirSync(bare);
    process.env.HARNESS_ROOT = bare;
    try {
      expect(() => projectRoot()).toThrow("holds no harness.toml");
    } finally {
      resetRoot();
    }
  });

  test("include, the defaults and the hook switches", () => {
    const root = join(tmp, `inc-${++n}`);
    mkdirSync(join(root, "tools"), { recursive: true });
    writeFileSync(join(root, "tools", "base.toml"), '[project]\nname = "base"\nterm = "family"\n[hooks]\nreview = false\n');
    writeFileSync(join(root, "harness.toml"), 'include = "tools/base.toml"\n[project]\nname = "own"\n');
    const c = loadConfig(root);
    expect([c.name, c.term, c.hooks.review, c.hooks.stamp]).toEqual(["own", "family", false, true]);
    expect(c.review.waive.some((r) => r.test("docs/x.md"))).toBe(true);
    process.env.HARNESS_ROOT = root;
    try {
      expect(run(root, ["bun", join(KIT, "config.ts"), "hook", "review"]).out.trim()).toBe("off");
      expect(run(root, ["bun", join(KIT, "config.ts"), "hook", "stamp"]).out.trim()).toBe("on");
    } finally {
      resetRoot();
    }
  });
});

describe("config: the switches", () => {
  beforeEach(() => {
    delete process.env.HARNESS_ROOT;
    delete process.env.WOW_ADDONS_ROOT;
  });
  afterEach(resetRoot);
  const rootWith = (toml: string) => {
    const root = join(tmp, `sw-${++n}`);
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, "harness.toml"), toml);
    return root;
  };
  const hook = (root: string, name: string) => run(root, ["bun", join(KIT, "config.ts"), "hook", name], { HARNESS_ROOT: root });

  test("the lock is on and the children share a checkout unless the file says otherwise", () => {
    expect(loadConfig(rootWith("")).hooks).toEqual({ trailers: true, lock: true, stamp: true, review: true });
    expect(loadConfig(rootWith("")).session.worktrees).toBe(false);
    const c = loadConfig(rootWith("[hooks]\nlock = false\n[session]\nworktrees = true\n"));
    expect([c.hooks.lock, c.session.worktrees]).toEqual([false, true]);
  });

  test("decisions are asked of the user in the opener unless the file says the child", () => {
    expect(loadConfig(rootWith("")).session.decisions).toBe("opener");
    expect(loadConfig(rootWith('[session]\ndecisions = "child"\n')).session.decisions).toBe("child");
    expect(() => loadConfig(rootWith('[session]\ndecisions = "dispatch"\n'))).toThrow('[session] decisions is "child" or "opener", not "dispatch"');
    expect(() => loadConfig(rootWith("[session]\ndecisions = true\n"))).toThrow('[session] decisions is "child" or "opener", not true');
  });

  test("a switch that is not true or false is an error, never the default", () => {
    expect(() => loadConfig(rootWith('[hooks]\nlock = "false"\n'))).toThrow('[hooks] lock is true or false, not "false"');
    expect(() => loadConfig(rootWith("[session]\nworktrees = 1\n"))).toThrow("[session] worktrees is true or false, not 1");
  });

  test("config.ts hook: a name it knows, on or off; one it doesn't is refused", () => {
    const root = rootWith("[hooks]\nlock = false\n");
    expect(hook(root, "lock").out.trim()).toBe("off");
    expect(hook(root, "stamp").out.trim()).toBe("on");
    const bad = hook(root, "lok");
    expect(bad.code).toBe(2);
    expect(bad.err).toContain('no hook "lok"');
    expect(hook(root, "").code).toBe(2);
  });

  test("config.ts hook: a file that can't be read says so on stderr and answers on", () => {
    const syntax = hook(rootWith("[hooks\nlock = false\n"), "lock");
    expect(syntax.code).toBe(0);
    expect(syntax.out.trim()).toBe("on");
    expect(syntax.err).toContain("the config can't be read, so every gate stays on");
    const typo = hook(rootWith('[hooks]\nlock = "false"\n'), "lock");
    expect([typo.out.trim(), typo.err.includes('lock is true or false, not "false"')]).toEqual(["on", true]);
  });
});

describe("worktrees", () => {
  beforeEach(() => {
    delete process.env.HARNESS_ROOT;
    delete process.env.WOW_ADDONS_ROOT;
  });
  afterEach(resetRoot);
  function withWorktree() {
    const f = family();
    setRoot(f.root);
    const wt = join(tmp, `wt-${++n}`);
    expect(git(f.repo, "worktree", "add", "-q", "-b", "side", wt).code).toBe(0);
    return { ...f, wt };
  }

  test("workDir: the worktree the working directory is in when it is the repository's, else the main checkout", () => {
    const { root, repo, wt } = withWorktree();
    mkdirSync(join(wt, "sub"));
    expect(workDir("repo", wt)).toBe(wt);
    expect(workDir("repo", join(wt, "sub"))).toBe(wt);
    expect(workDir("repo", repo)).toBe(repo);
    expect(workDir("repo", root)).toBe(repo);
    // (what status, hooks and doctor want stays the main checkout)
    expect(repoDir("repo", wt)).toBe(repo);
    expect(linkedWorktree(wt)).toMatchObject({ top: wt, branch: "side" });
    expect(linkedWorktree(repo)).toBeUndefined();
    expect(linkedWorktree(root)).toBeUndefined();
    // a worktree of another repository is none of this one's
    const other = join(root, "other");
    mkdirSync(other);
    git(other, "init", "-q", "-b", "main");
    git(other, "commit", "-q", "--allow-empty", "-m", "chore: first");
    const owt = join(tmp, `owt-${++n}`);
    expect(git(other, "worktree", "add", "-q", "-b", "oside", owt).code).toBe(0);
    expect(workDir("repo", owt)).toBe(repo);
  });

  test("projectTree: the worktree of a one-repository project's root is its own tree, the main checkout and the family's root stay the root", () => {
    // a one-repository project: harness.toml inside the repository
    const main = join(tmp, `one-${++n}`);
    mkdirSync(main);
    git(main, "init", "-q", "-b", "main");
    writeFileSync(join(main, "harness.toml"), '[tools]\ndir = "tools"\n');
    git(main, "add", "-A");
    git(main, "commit", "-q", "-m", "chore: first");
    const wt = join(tmp, `onewt-${++n}`);
    expect(git(main, "worktree", "add", "-q", "-b", "side", wt).code).toBe(0);
    mkdirSync(join(wt, "sub"));
    expect(projectTree(main)).toBe(main);
    expect(projectTree(wt)).toBe(wt);
    expect(projectTree(join(wt, "sub"))).toBe(wt);
    expect(loadConfig(wt).root).toBe(main);
    expect(toolsPath(wt)).toBe(join(wt, "tools"));
    expect(toolsPath(main)).toBe(join(main, "tools"));
    // the worktree's own file is the tree's config (a branch may change a switch); the shared one is the main's
    writeFileSync(join(wt, "harness.toml"), '[tools]\ndir = "kit"\n[session]\ndecisions = "child"\n');
    expect([treeConfig(wt).session.decisions, treeConfig(wt).toolsDir]).toEqual(["child", "kit"]);
    expect(toolsPath(wt)).toBe(join(wt, "kit"));
    expect(loadConfig(wt).session.decisions).toBe("opener");
    expect(treeConfig(main)).toBe(loadConfig(main));
    // a worktree without its own file reads the shared one
    rmSync(join(wt, "harness.toml"));
    expect(treeConfig(wt).toolsDir).toBe("tools");
    // the family's shape: a worktree of one of its repositories is no tree of the root, which is no repository
    const { root, repo } = family();
    setRoot(root);
    const fwt = join(tmp, `fwt-${++n}`);
    expect(git(repo, "worktree", "add", "-q", "-b", "fside", fwt).code).toBe(0);
    expect(projectTree(root)).toBe(root);
    expect(projectTree(repo)).toBe(root);
    expect(projectTree(fwt)).toBe(root);
    expect(toolsPath(fwt)).toBe(join(root, "addon-kit"));
  });

  test("packet.ts and review.ts given a repository's name, from its worktree, read and record that worktree", () => {
    const { root, repo, wt } = withWorktree();
    writeFileSync(join(wt, "only-here.txt"), "x\n");
    const p = run(wt, ["bun", join(KIT, "packet.ts"), "repo"], { HARNESS_ROOT: root });
    expect(p.code).toBe(0);
    expect(p.err).toContain(`the worktree ${wt}`);
    const file = p.out.split("\n")[0]!;
    expect(file.startsWith(wt)).toBe(true);
    const text = readFileSync(file, "utf8");
    expect(text).toContain("only-here.txt");
    expect(text).not.toContain(repo + "/only-here");
    const r = run(wt, ["bun", join(KIT, "review.ts"), "repo", "clean"], { HARNESS_ROOT: root });
    expect(r.code).toBe(0);
    expect(r.err).toContain(`the worktree ${wt}`);
    // the verdict is of the worktree's tree, not the main checkout's
    expect(existsSync(join(stampDir(wt)!, `review-tree-${workTree(wt)}`))).toBe(true);
    expect(workTree(repo)).not.toBe(workTree(wt));
    expect(existsSync(join(stampDir(repo)!, `review-tree-${workTree(repo)}`))).toBe(false);
    // from the family folder the name is the main checkout again
    const main = run(root, ["bun", join(KIT, "packet.ts"), "repo"], { HARNESS_ROOT: root });
    expect(main.out.split("\n")[0]!.startsWith(repo)).toBe(true);
    expect(main.err).toBe("");
  });

  test("a fresh branch with nothing unpushed: the uncommitted files alone, not the last commit", () => {
    const { repo } = family();
    const sha = (rev: string) => git(repo, "rev-parse", rev).out.trim();
    const remote = join(tmp, `remote-${++n}.git`);
    git(tmp, "init", "-q", "--bare", remote);
    git(repo, "remote", "add", "origin", remote);
    git(repo, "push", "-q", "origin", "main");
    git(repo, "checkout", "-q", "-b", "fresh");
    expect(range(repo)).toMatchObject({ base: sha("HEAD"), tip: sha("HEAD"), working: true });
    expect((range(repo) as { label: string }).label).toContain("the uncommitted files (nothing unpushed");
    writeFileSync(join(repo, "u.txt"), "u\n");
    const res = packet(repo);
    if (typeof res === "string") throw new Error(res);
    const text = readFileSync(res.file, "utf8");
    expect(text).toContain("## Commits (0)");
    expect(text).toContain("u.txt");
    expect(text).not.toContain("chore: first");
    expect(res.summary).toContain("1 file");
    // an explicit range still reads the last commit
    expect(range(repo, "HEAD")).toMatchObject({ base: "4b825dc642cb6eb9a060e54bf8d69288fbee4904", tip: sha("HEAD"), working: false });
  });

  test("a card names the worktree its own session writes it from, and no other session's set changes it", () => {
    const { root, repo, wt } = withWorktree();
    const env = { HARNESS_ROOT: root, CLAUDE_CODE_SESSION_ID: "s-wtcard", CI: "" };
    const board = (cwd: string, e: Record<string, string>, ...args: string[]) => run(cwd, ["bun", join(KIT, "board.ts"), ...args], { ...env, ...e });
    const added = board(wt, {}, "add", "repo", "in a worktree");
    expect(added.code).toBe(0);
    const id = added.out.trim();
    const read = () => readFileSync(join(root, "board", `${id}.md`), "utf8");
    expect(read()).toContain(`worktree: ${wt}`);
    expect(parseCard(id, read()).worktree).toBe(wt);
    // an opener moving the card from the main checkout, as another session, leaves it
    board(repo, { CLAUDE_CODE_SESSION_ID: "s-opener" }, "set", id, "--status", "waiting-test");
    expect(parseCard(id, read())).toMatchObject({ worktree: wt, status: "waiting-test" });
    // the card's own session, from the main checkout: kept, not cleared
    board(repo, {}, "set", id, "--status", "running");
    expect(parseCard(id, read()).worktree).toBe(wt);
    // a card written from the main checkout, or by no session, names none
    const plain = board(repo, {}, "add", "repo", "in the main one");
    expect(readFileSync(join(root, "board", `${plain.out.trim()}.md`), "utf8")).not.toContain("worktree:");
    const nobody = board(wt, { CLAUDE_CODE_SESSION_ID: "" }, "add", "repo", "no session");
    expect(readFileSync(join(root, "board", `${nobody.out.trim()}.md`), "utf8")).not.toContain("worktree:");
    // the format round-trips with a path that needs quoting
    const odd = "/tmp/Application Support/x: y";
    expect(parseCard("c", format({ ...parseCard("c", `---\nrepo: r\nstatus: running\nsession: s\nupdated: x\n---\n`), worktree: odd })).worktree).toBe(odd);
  });
});

describe("the lock switch, in the board's words", () => {
  const card = (id: string, status: string, session: string, repos: string[], since = "2026-10-20T21:00:00+02:00", waits = "") =>
    parseCard(id, `---\nrepo: ${repos[0]}\nstatus: ${status}\nsession: ${session}\nupdated: "${since}"\nrepos: "${repos.join(", ")}"\nsince: "${since}"\n${waits ? `waits: ${waits}\n` : ""}---\n`);
  const a = card("hundo-first", "running", "A", ["hundo"], "2026-10-20T20:00:00+02:00");
  const b = card("hundo-second", "running", "B", ["hundo", "wow-data"], "2026-10-20T21:00:00+02:00");
  const stopped = card("hundo-older", "waiting-test", "D", ["hundo"]);
  const list = [a, b, stopped];

  test("no lock: whoever else is running there is a note, nobody is told to wait or to write nothing", () => {
    expect(warnings(b, list, undefined, false)).toEqual([
      "note: hundo has hundo-first running too (since 20:00, session A): nothing makes either of you wait, so keep to your own files and say so to that session",
      "note: hundo has hundo-older (waiting-test) with unpushed work: its commits go out with the next push",
    ]);
    // the first to run is told the same of the second: no queue, no "told to wait"
    expect(warnings(a, list, undefined, false)[0]).toContain("has hundo-second running too");
    expect(warnings(a, list, undefined, false).join("\n")).not.toMatch(/held|wait until|told to wait|write nothing/);
    // the lock on, as ever
    expect(warnings(b, list)[0]).toStartWith("held: hundo by hundo-first");
  });

  test("no lock: a blocked card is told what runs, or that it is free, and nothing holds", () => {
    const blocked = card("hundo-third", "blocked", "C", ["hundo"], "2026-10-20T22:00:00+02:00", "hundo-first");
    expect(warnings(blocked, list, undefined, false)).toEqual(["still running: hundo by hundo-first (running): you blocked this card on a choice, nothing makes it wait", "still running: hundo by hundo-second (running): you blocked this card on a choice, nothing makes it wait"]);
    expect(warnings(blocked, [blocked, stopped], undefined, false)).toEqual(["free: no other card is running in hundo: set hundo-third --status running"]);
    expect(warnings(blocked, list)[0]).toStartWith("still held: hundo by hundo-first");
  });

  test("mayWrite: the card is asked either way, the holder only with the lock", () => {
    // B came second: held with the lock, free without
    expect(mayWrite("hundo", list, "B")).toContain("is held by hundo-first");
    expect(mayWrite("hundo", list, "B", false)).toBeUndefined();
    // no card of its own: asked with the lock on or off (board.ts may says it as a note when the lock is off)
    expect(mayWrite("hundo", list, "Z", false)).toContain("this session has no card");
    expect(mayWrite("hundo", list, "")).toBeUndefined();
  });

  test("board.ts held and may, with the lock off: a list, never a refusal", () => {
    const root = join(tmp, `lockoff-${++n}`);
    mkdirSync(join(root, "hundo"), { recursive: true });
    writeFileSync(join(root, "harness.toml"), '[hooks]\nlock = false\n[state]\nboard = "board"\n');
    const env = { HARNESS_ROOT: root, CI: "" };
    const board = (session: string, ...args: string[]) => run(root, ["bun", join(KIT, "board.ts"), ...args], { ...env, CLAUDE_CODE_SESSION_ID: session });
    board("s-one", "add", "hundo", "first", "--repos", "hundo");
    const second = board("s-two", "add", "hundo", "second", "--repos", "hundo");
    expect(second.err).toContain("has hundo-first running too");
    expect(second.err).not.toContain("held:");
    const held = board("s-two", "held", "hundo");
    expect(held.code).toBe(0);
    expect(held.out).toContain("running");
    expect(held.out).toContain("the lock is off");
    const may = board("s-two", "may", "hundo");
    expect(may.code).toBe(0);
    expect(may.out).toContain("the lock is off");
    // no card at all: still not a refusal, said as a note
    const none = board("s-three", "may", "hundo");
    expect(none.code).toBe(0);
    expect(none.err).toContain("this session has no card");
  });
});

describe("packet", () => {
  test("commit subjects", () => {
    expect(subjectProblem("feat(expeditions): eight riddles more")).toBeUndefined();
    expect(subjectProblem("fix: Pool of Tears's quests")).toContain("capital");
    expect(subjectProblem("Added riddles")).toBe("not a Conventional Commit");
  });

  test("a repository never pushed anywhere: its whole history", () => {
    const { repo } = family();
    for (const n of [2, 3, 4]) {
      writeFileSync(join(repo, `f${n}.txt`), `${n}\n`);
      git(repo, "add", "-A");
      git(repo, "commit", "-qm", `feat: ${n}`);
    }
    expect(range(repo)).toMatchObject({ base: "4b825dc642cb6eb9a060e54bf8d69288fbee4904", label: "the whole history (never pushed) and the uncommitted files" });
    git(repo, "remote", "add", "origin", join(tmp, "nowhere.git"));
    expect(range(repo)).toMatchObject({ base: "4b825dc642cb6eb9a060e54bf8d69288fbee4904" });
  });

  test("the size line: lines to read, a large change read biggest first", () => {
    expect(sizeLine("3\t1\ta.ts\n-\t-\timg.png\n")).toBe("Size: 2 files, +3 −1 lines. Read every changed file's diff, several in one turn.");
    // (untracked files are all added: a change of new files counts)
    expect(sizeLine("", 3000, 4)).toContain("Size: 4 files, +3000 −0 lines. Large");
    expect(sizeLine("2000\t600\tbig.lua\n")).toContain("Large (over 2500): read the biggest files");
  });

  test("the packet: commits, files, the stamp, the project's extension", () => {
    const { repo } = family({ "notes/a.md": "one\n", "a.txt": "one\n" });
    // (pushed once: its first commit on a remote, a branch of its own never pushed)
    git(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
    writeFileSync(join(repo, "notes", "a.md"), "two\n");
    git(repo, "commit", "-qam", "feat(notes): a second line\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
    q(repo, "check", "--", "true");
    writeFileSync(join(repo, "new.txt"), "untracked\n");

    const res = packet(repo);
    if (typeof res === "string") throw new Error(res);
    const text = readFileSync(res.file, "utf8");
    expect(res.file).toBe(join(repo, ".cache", "review", `${git(repo, "rev-parse", "HEAD").out.slice(0, 12)}.md`));
    expect(text).toContain("Range: everything no remote has (no upstream) and the uncommitted files.");
    // Its range written for review.ts, whole.
    expect(packetRange(text)).toEqual({ base: git(repo, "rev-parse", "HEAD~1").out.trim(), tip: git(repo, "rev-parse", "HEAD").out.trim() });
    expect(text).toContain("- check: passed on HEAD's tree");
    expect(text).toContain("- the uncommitted files have no passing check of their own.");
    expect(text).toContain("feat(notes): a second line");
    expect(text).toContain('trailers: AI co-author or "generated with" found');
    expect(text).toContain("- M notes/a.md");
    expect(text).toMatch(/Size: 2 files, \+2 −1 lines\. Read every changed file's diff/);
    expect(text).toContain("- A new.txt (untracked)");
    // the extension of harness.toml [extensions] packet: handed the files, its lines in the packet, its count in the summary
    expect(text).toContain("## Extra\nfiles: notes/a.md,new.txt");
    expect(res.summary).toContain("2 files");
    expect(git(repo, "status", "--porcelain").out).toBe("?? new.txt\n");
    expect(packetRange("# Review packet\n\nno range here\n")).toBeUndefined();
  });

  test("by default, everything a push would send: past the upstream, else all no remote has", () => {
    const { repo } = family();
    const sha = (rev: string) => git(repo, "rev-parse", rev).out.trim();
    const remote = join(tmp, `remote-${++n}.git`);
    git(tmp, "init", "-q", "--bare", remote);
    git(repo, "remote", "add", "origin", remote);
    git(repo, "push", "-q", "origin", "main");
    const pushed = sha("HEAD");
    // A branch never pushed, three commits on: all three, though it has no upstream.
    git(repo, "checkout", "-q", "-b", "side");
    for (const s of ["one", "two", "three"]) git(repo, "commit", "-q", "--allow-empty", "-m", `feat: ${s}`);
    expect(range(repo)).toMatchObject({ base: pushed, tip: sha("HEAD"), label: "everything no remote has (no upstream) and the uncommitted files" });
    // Its upstream set: past it.
    git(repo, "push", "-q", "-u", "origin", "side");
    git(repo, "commit", "-q", "--allow-empty", "-m", "feat: four");
    expect(range(repo)).toMatchObject({ base: sha("HEAD~1"), label: "origin/side..HEAD and the uncommitted files" });
  });
});

describe("review", () => {
  test("a verdict recorded for HEAD, first line first", () => {
    const { repo } = family();
    const head = git(repo, "rev-parse", "HEAD").out.trim();
    expect(reviewOf(repo)).toBeUndefined();
    expect(packet(repo)).not.toBeString();
    const r = record(repo, "2 findings,\n fixed");
    if (typeof r === "string") throw new Error(r);
    const text = readFileSync(join(stampDir(repo)!, `review-tree-${git(repo, "rev-parse", "HEAD^{tree}").out.trim()}`), "utf8");
    expect(text.split("\n")[0]).toBe("verdict: 2 findings, fixed");
    expect(text).toContain(`packet: ${join(repo, ".cache", "review", `${head.slice(0, 12)}.md`)}`);
    expect(reviewOf(repo)).toMatchObject({ verdict: "2 findings, fixed", head });
    expect(run(repo, ["bun", join(KIT, "review.ts"), repo]).out).toStartWith("2 findings, fixed (");
    expect(record(repo, "  ")).toBe("the verdict is empty");
    expect(parseReview("verdict: clean\nhead: abc\n")).toEqual({ verdict: "clean", head: "abc", tree: undefined, at: undefined, packet: undefined });
    // the same tree under a new commit keeps its verdict, another tree has none
    git(repo, "commit", "-q", "--allow-empty", "-m", "chore: later");
    expect(reviewOf(repo)?.verdict).toBe("2 findings, fixed");
    writeFileSync(join(repo, "other.txt"), "x\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "chore: other");
    expect(reviewOf(repo)).toBeUndefined();
  });

  test("a review before the commit: the tree to commit, the fixes since the packet written down", () => {
    const { repo } = family();
    writeFileSync(join(repo, "new.txt"), "one\n");
    const made = packet(repo);
    if (typeof made === "string") throw new Error(made);
    expect(readFileSync(made.file, "utf8")).toMatch(/^<!-- tree: [0-9a-f]{40} -->$/m);
    // the reviewer's finding fixed before the commit
    writeFileSync(join(repo, "new.txt"), "one\ntwo\n");
    const r = record(repo, "1 finding, fixed");
    if (typeof r === "string") throw new Error(r);
    expect(r.edited).toContain("1 insertion");
    expect(reviewOf(repo)).toBeUndefined(); // (not committed yet: HEAD's tree is another)
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "feat: new");
    expect(reviewOf(repo)).toMatchObject({ verdict: "1 finding, fixed", edited: r.edited });
    // an edit after the record: the committed tree has no verdict
    writeFileSync(join(repo, "new.txt"), "three\n");
    git(repo, "commit", "-q", "-am", "fix: three");
    expect(reviewOf(repo)).toBeUndefined();
    expect(record(repo, "again")).not.toBeString();
    expect(record(repo, "twice")).toContain("already has a verdict");
  });

  test("a verdict is for one tree and doesn't overwrite one without --again", () => {
    const { repo } = family();
    writeFileSync(join(repo, "untracked.txt"), "x\n");
    const first = record(repo, "first");
    if (typeof first === "string") throw new Error(first);
    // the tree has a record: refused, the old verdict named, until --again.
    const again = record(repo, "second");
    expect(again).toContain("already has a verdict (first)");
    expect(again).toContain("--again");
    expect(run(repo, ["bun", join(KIT, "review.ts"), repo, "second"]).code).toBe(1);
    expect(run(repo, ["bun", join(KIT, "review.ts"), repo, "--again", "second"]).code).toBe(0);
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "chore: x");
    expect(reviewOf(repo)?.verdict).toBe("second");
  });

  test("the verdict keeps the range its reviewer read: HEAD's packet, else the newest HEAD is built on", () => {
    const { repo } = family();
    const sha = (rev: string) => git(repo, "rev-parse", rev).out.trim();
    const commit = (subject: string) => git(repo, "commit", "-q", "--allow-empty", "-m", subject);
    commit("feat: two");
    // The reviewer reads HEAD~1..HEAD; its findings are fixed in a commit on top, the verdict recorded there.
    expect(packet(repo, "HEAD~1..HEAD")).not.toBeString();
    const reviewed = sha("HEAD");
    commit("fix: the findings");
    // A packet made since on another line of work isn't the one read.
    git(repo, "checkout", "-q", "-b", "side", "HEAD~2");
    commit("feat: elsewhere");
    expect(packet(repo, "HEAD~1..HEAD")).not.toBeString();
    git(repo, "checkout", "-q", "main");
    const r = record(repo, "clean (1 finding fixed)");
    if (typeof r === "string") throw new Error(r);
    expect([r.base, r.tip]).toEqual([sha(`${reviewed}~1`), reviewed]);
    expect(reviewOf(repo)).toMatchObject({ verdict: "clean (1 finding fixed)", base: sha(`${reviewed}~1`), tip: reviewed });
    expect(readFileSync(join(stampDir(repo)!, `review-tree-${git(repo, "rev-parse", "HEAD^{tree}").out.trim()}`), "utf8")).toContain(`\nbase: ${sha(`${reviewed}~1`)}\ntip: ${reviewed}\n`);
    // what came after the tip, unread by the reviewer, written down
    expect(r.after).toEqual([`${sha("HEAD").slice(0, 7)} fix: the findings`]);
    expect(reviewOf(repo)?.after).toEqual(r.after);
    // HEAD's own packet first, though an older one would do.
    expect(packet(repo)).not.toBeString();
    const own = record(repo, "clean", true);
    if (typeof own === "string") throw new Error(own);
    expect(own.tip).toBe(sha("HEAD"));
    // Pushed: next week's commit, its verdict recorded with no new packet, isn't
    // covered by this one (its tip went out with the last push).
    const remote = join(tmp, `remote-${++n}.git`);
    git(tmp, "init", "-q", "--bare", remote);
    git(repo, "remote", "add", "origin", remote);
    git(repo, "push", "-q", "-u", "origin", "main");
    commit("feat: next week");
    const later = record(repo, "clean", true);
    if (typeof later === "string") throw new Error(later);
    expect([later.packet, later.base]).toEqual([undefined, undefined]);
    // No packet at all: no range, the verdict still kept.
    const bare = family().repo;
    const none = record(bare, "clean");
    if (typeof none === "string") throw new Error(none);
    expect([none.packet, none.base]).toEqual([undefined, undefined]);
  });
});

describe("board", () => {
  test("a card's text round-trips", () => {
    const card = { id: "yonder-x", repo: "yonder", title: "Eight riddles: the review's fixes", status: "waiting-test" as const, session: "", updated: "2026-10-20T09:00:00+02:00", repos: ["yonder"], waits: "", since: {}, body: "## Try\n\nFreewind\n" };
    const text = format(card);
    expect(text).toContain('title: "Eight riddles: the review\'s fixes"');
    expect(text).toContain('updated: "2026-10-20T09:00:00+02:00"');
    expect(parseCard("x", '---\ntitle: "A: b" # a note\n---\n').title).toBe("A: b");
    expect(text).toContain('session: ""');
    expect(parseCard("yonder-x", text)).toEqual(card);
    expect(format({ ...card, title: "true" })).toContain('title: "true"');
    expect(slug("Yonder: Kel'Theril, à nouveau")).toBe("yonder-keltheril-a-nouveau");
    // A card's own repo is its repos, unwritten (every older card reads so); others and a wait are written.
    expect(text).not.toContain("repos:");
    const wide = { ...card, status: "blocked" as const, repos: ["wow-data", "mealbook", "yonder"], waits: "yonder-y" };
    expect(format(wide)).toContain('repos: wow-data, mealbook, yonder\nwaits: yonder-y\n');
    expect(parseCard("yonder-x", format(wide))).toEqual(wide);
    expect(parseCard("x", "---\nrepo: every repo\n---\n").repos).toEqual([]);
    expect(parseCard("x", "---\nrepo: root .claude\n---\n").repos).toEqual([]);
    expect(repoList(" yonder,wow-data , yonder,")).toEqual(["yonder", "wow-data"]);
  });

  test("the board is the lock: the first to hold a repository holds it, a stopped card only notes its unpushed work", () => {
    const card = (id: string, status: string, session: string, repos: string[], since = "2026-10-20T21:00:00+02:00", waits = "") =>
      parseCard(id, `---\nrepo: ${repos[0]}\nstatus: ${status}\nsession: ${session}\nupdated: "${since}"\nrepos: "${repos.join(", ")}"\nsince: "${since}"\n${waits ? `waits: ${waits}\n` : ""}---\n`);
    const a = card("yonder-riddles", "running", "A", ["yonder"], "2026-10-20T20:00:00+02:00");
    const c = card("codex-german", "waiting-test", "C", ["lorekeepers-codex"]);
    const old = card("yonder-older", "ready-to-push", "D", ["yonder"]);
    const done = card("yonder-done", "done", "E", ["yonder"]);
    const mine = card("wow-data-other", "running", "B", ["wow-data"]);
    const b = card("mealbook-trainers", "running", "B", ["wow-data", "mealbook", "yonder", "lorekeepers-codex"], "2026-10-20T21:00:00+02:00");
    const list = [a, c, old, done, mine, b];
    const found = conflicts(b, list);
    expect(found.held.map((x) => [x.card.id, x.repos])).toEqual([["yonder-riddles", ["yonder"]]]);
    expect(found.pending.map((x) => x.card.id)).toEqual(["codex-german", "yonder-older"]);
    expect(warnings(b, list)).toEqual([
      "held: yonder by yonder-riddles (there since 20:00, session A): drop yonder (set mealbook-trainers --repos wow-data,mealbook,lorekeepers-codex) and go on, or commit what you have, set mealbook-trainers --on yonder-riddles and write nothing until it's free",
      "note: lorekeepers-codex has codex-german (waiting-test) with unpushed work: its commits go out with the next push",
      "note: yonder has yonder-older (ready-to-push) with unpushed work: its commits go out with the next push",
    ]);
    // The first to hold is told nothing to wait for, only that B came after.
    expect(warnings(a, list)).toEqual([
      "note: yonder has mealbook-trainers running there since after this card: it was told to wait",
      "note: yonder has yonder-older (ready-to-push) with unpushed work: its commits go out with the next push",
    ]);
    expect(warnings(c, list)).toEqual([]);

    // B blocked on A: it holds nothing, so A is never told to block on its waiter.
    const blocked = { ...b, status: "blocked" as const, waits: "yonder-riddles", since: {} };
    const withB = [a, blocked, old];
    expect(warnings(a, withB).some((w) => w.startsWith("held:"))).toBe(false);
    expect(warnings(blocked, withB)).toEqual(["still held: yonder by yonder-riddles (running): write nothing until it's free"]);
    expect(waitingOn("yonder-riddles", withB)).toEqual([blocked]);
    expect([isHeld("yonder", withB, "B"), isHeld("yonder", withB, "A")]).toEqual([true, false]);

    // A stops: B and C, both blocked on it, are both free; the first to run again holds, the other waits on it.
    const aStopped = { ...a, status: "waiting-test" as const, since: {} };
    const cBlocked = card("codex-yonder", "blocked", "C2", ["yonder"], "2026-10-20T21:05:00+02:00", "yonder-riddles");
    const freed = [aStopped, blocked, cBlocked];
    expect(warnings(blocked, freed)).toEqual(["free: nothing holds wow-data, mealbook, yonder, lorekeepers-codex: set mealbook-trainers --status running (held again if another got there first)"]);
    // Free too once the holder drops the repository and runs on; held again by another that comes to hold one.
    const aDropped = { ...a, repos: ["keyring"], since: { keyring: a.since.yonder! } };
    expect(warnings(blocked, [aDropped, blocked])[0]).toStartWith("free: nothing holds");
    const other = card("codex-other", "running", "X", ["lorekeepers-codex"]);
    expect(warnings(blocked, [aDropped, blocked, other])).toEqual(["still held: lorekeepers-codex by codex-other (running): write nothing until it's free"]);
    expect([isHeld("yonder", freed, "B"), isHeld("yonder", freed, "C2")]).toEqual([false, false]);
    const bRuns = { ...blocked, status: "running" as const, waits: "", since: { yonder: "2026-10-20T22:00:00+02:00" } };
    const cRuns = { ...cBlocked, status: "running" as const, waits: "", since: { yonder: "2026-10-20T22:00:05+02:00" } };
    expect(warnings(cRuns, [aStopped, bRuns, cRuns])[0]).toStartWith("held: yonder by mealbook-trainers");
    expect(warnings(bRuns, [aStopped, bRuns, cRuns]).some((w) => w.startsWith("held:"))).toBe(false);
    expect([isHeld("yonder", [aStopped, bRuns, cRuns], "B"), isHeld("yonder", [aStopped, bRuns, cRuns], "C2")]).toEqual([false, true]);
    // The same millisecond: the id breaks the tie, one of them waits.
    const x = { ...cRuns, id: "x", since: bRuns.since };
    expect([before(bRuns, x, "yonder"), before(x, bRuns, "yonder")]).toEqual([true, false]);

    // Widening queues the new repository at the back: A, in the Codex since 10:00, adds yonder at 10:30,
    // where B has run since 10:15. A is held, B isn't (the reviewer's case).
    const wide = { ...card("a-codex", "running", "A", ["lorekeepers-codex", "yonder"]), since: { "lorekeepers-codex": "2026-10-20T10:00:00+02:00", yonder: "2026-10-20T10:30:00+02:00" } };
    const bYonder = card("b-yonder", "running", "B", ["yonder"], "2026-10-20T10:15:00+02:00");
    expect(warnings(wide, [wide, bYonder])[0]).toStartWith("held: yonder by b-yonder (there since 10:15");
    expect([isHeld("yonder", [wide, bYonder], "A"), isHeld("yonder", [wide, bYonder], "B")]).toEqual([true, false]);
    // Times compare as times: across the clock change, 02:50+02:00 came before 02:10+01:00.
    const summer = card("summer", "running", "S", ["yonder"], "2026-10-25T02:50:00+02:00");
    const winter = card("winter", "running", "W", ["yonder"], "2026-10-25T02:10:00+01:00");
    expect(before(summer, winter, "yonder")).toBe(true);

    expect(holders(list, ["yonder"]).map((h) => [h.card.id, h.kind])).toEqual([
      ["yonder-riddles", "held"],
      ["mealbook-trainers", "held"],
      ["yonder-older", "pending"],
    ]);
    expect(lines([blocked], Date.parse("2026-10-20T21:00:00+02:00"))[0]).toBe("blocked        wow-data+mealbook+yonder+lorekeepers-codex  mealbook-trainers  mealbook-trainers (on yonder-riddles)  0m");
  });

  test("an id names the repo once", () => {
    expect(cardId("addon-kit", "addon-kit: the kit audited")).toBe("addon-kit-the-kit-audited");
    expect(cardId("yours-truly", "Yours Truly: Zephras Isle's letters")).toBe("yours-truly-zephras-isles-letters");
    expect(cardId("yonder", "Eight riddles")).toBe("yonder-eight-riddles");
    expect(cardId("yonder", "Yonderland")).toBe("yonder-yonderland");
  });

  test("a card cut short or written on Windows", () => {
    expect(parseCard("x", "---\r\nrepo: yonder\r\ntitle: T\r\nstatus: blocked\r\n---\r\nbody\r\n")).toMatchObject({ repo: "yonder", status: "blocked", repos: ["yonder"] });
    expect(parseCard("x", "---\nrepo: yonder\ntitle: T\nsta").broken).toBe(true);
    expect(parseCard("x", "").broken).toBe(true);
    expect(parseCard("x", "---\nrepo: yonder\nstatus: running\n---\n").broken).toBeUndefined();
    expect(lines([parseCard("x", "")])[0]).toStartWith("BROKEN");
  });

  test("adds at once under one title never share a card", async () => {
    const { root } = family();
    const procs = Array.from({ length: 6 }, (_, i) =>
      Bun.spawn(["bun", join(KIT, "board.ts"), "add", "yonder", "Yonder: the riddles of the Barrens"], {
        env: { ...process.env, HARNESS_ROOT: root, WOW_ADDONS_ROOT: root, CLAUDE_CODE_SESSION_ID: `s${i}` },
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    const ids = await Promise.all(procs.map(async (p) => (await new Response(p.stdout).text()).trim()));
    expect(new Set(ids).size).toBe(6);
    expect(readdirSync(join(root, "board")).filter((f) => f.endsWith(".md"))).toHaveLength(6);
    expect(readdirSync(join(root, "board")).some((f) => f.includes(".part"))).toBe(false);
    // (one holds, five are told they're held)
    const told = await Promise.all(procs.map(async (p) => await new Response(p.stderr).text()));
    expect(told.filter((t) => t.includes("held: yonder")).length).toBe(5);
  });

  test("a section replaced in its place", () => {
    const body = "## Try\n\nold\n\n## Committed\n\nabc\n\n## Left\n\n";
    expect(setSection(body, "Try", "new")).toBe("## Try\n\nnew\n\n## Committed\n\nabc\n\n## Left\n");
    expect(setSection("## Left\n\nmore\n", "Try", "go")).toBe("## Try\n\ngo\n\n## Left\n\nmore\n");
    // (a heading of its own stays after the three, in its place)
    expect(setSection("## Notes\n\nn\n\n## Left\n\nl\n", "Try", "t")).toBe("## Try\n\nt\n\n## Left\n\nl\n\n## Notes\n\nn\n");
  });

  test("add, set, list", () => {
    const { root } = family();
    setRoot(root);
    try {
      const a = add("yonder", "Eight riddles", { status: "waiting-test", try: "Freewind at night" });
      expect(a.id).toBe("yonder-eight-riddles");
      expect(add("yonder", "Eight riddles").id).toBe("yonder-eight-riddles-2");
      const b = set("yonder-eight-riddles", { status: "ready-to-push", committed: "f4ab31a", session: "s1" });
      if (typeof b === "string") throw new Error(b);
      const back = parseCard(b.id, readFileSync(join(root, "board", `${b.id}.md`), "utf8"));
      expect(back).toMatchObject({ repo: "yonder", title: "Eight riddles", status: "ready-to-push", session: "s1" });
      expect(back.body).toBe("## Try\n\nFreewind at night\n\n## Committed\n\nf4ab31a\n\n## Left\n");
      expect(set("nope", {})).toContain("no card nope");
      set("yonder-eight-riddles-2", { status: "done" });
      expect(cards().map((c) => c.id)).toEqual(["yonder-eight-riddles"]);
      expect(cards(true)).toHaveLength(2);
      expect(lines(cards())[0]).toMatch(/^ready-to-push +yonder +yonder-eight-riddles +Eight riddles +0m$/);
      expect(readdirSync(join(root, "board"))).toHaveLength(2);
      expect(options(["--status", "later"])).toBeString();
      expect(options(["--nope"])).toBeString();
      expect(options(["--on", "x", "--status", "running"])).toBeString();
      expect(options(["--repos", " , "])).toBeString();
      // --on blocks a card on another; leaving blocked forgets it.
      const c = set("yonder-eight-riddles", { on: "wow-data-x", repos: "yonder, wow-data" });
      if (typeof c === "string") throw new Error(c);
      expect([c.status, c.waits, c.repos]).toEqual(["blocked", "wow-data-x", ["yonder", "wow-data"]]);
      expect(set("yonder-eight-riddles", { on: "yonder-eight-riddles" })).toContain("can't wait on itself");
      const d = set("yonder-eight-riddles", { status: "running" });
      if (typeof d === "string") throw new Error(d);
      // Running again: its wait forgotten, its place in each queue taken now, to the millisecond.
      const ms = d.updated.slice(0, 19);
      expect([d.status, d.waits, Object.keys(d.since)]).toEqual(["running", "", ["yonder", "wow-data"]]);
      expect(Object.values(d.since).every((t) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/.test(t) && t.startsWith(ms))).toBe(true);
      const e = set("yonder-eight-riddles", { committed: "abc" });
      if (typeof e === "string") throw new Error(e);
      expect(e.since).toEqual(d.since);
      // Widened, the new repository queues now, the others keep their place; written and read back so.
      Bun.sleepSync(1100);
      const f = set("yonder-eight-riddles", { repos: "yonder,wow-data,mealbook" });
      if (typeof f === "string") throw new Error(f);
      expect([f.since.yonder, f.since["wow-data"], f.since.mealbook!.startsWith(f.updated.slice(0, 19)), Date.parse(f.since.mealbook!) > Date.parse(d.since.yonder!)]).toEqual([d.since.yonder, d.since["wow-data"], true, true]);
      expect(parseCard(f.id, readFileSync(join(root, "board", `${f.id}.md`), "utf8")).since).toEqual(f.since);
      set("yonder-eight-riddles", { status: "ready-to-push" });
      mkdirSync(join(root, "yonder"), { recursive: true });
      expect(strangers(["yonder", "yondr"])).toEqual(["yondr"]);
      expect(existsSync(join(root, "board", "yonder-eight-riddles.md"))).toBe(true);
    } finally {
      resetRoot();
    }
  });
});

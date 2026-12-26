// The plugin (plugin/): its session start, the gates through the shell it sets up, `harness` and the stand-ins.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLUGIN = join(import.meta.dir, "plugin");
const V2 = 'version = 2\ncheck = "test -f ok"\n';

let base: string;
let repo: string;
let envFile: string;

// An environment with no hooks of the machine's: neither the owner's git config nor a running plugin's.
const clean = (): Record<string, string> => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|HARNESS_|CLAUDE)/.test(k))) as Record<string, string>;
  return { ...env, GIT_CONFIG_GLOBAL: join(base, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", XDG_CACHE_HOME: join(base, "cache"), PATH: env.PATH!.split(":").filter((p) => !p.includes("harness-plugin")).join(":") };
};
const exec = (cmd: string[], cwd: string, env: Record<string, string>) => {
  const p = Bun.spawnSync(cmd, { cwd, env, stdin: "ignore" });
  return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
};
/** SessionStart in `dir`: what it prints, its env file rewritten. */
const start = (dir = repo, plugin = PLUGIN) => {
  writeFileSync(envFile, "");
  return exec(["sh", join(plugin, "hooks/start.sh")], dir, { ...clean(), CLAUDE_PROJECT_DIR: dir, CLAUDE_ENV_FILE: envFile }).out;
};
/** The copy the gates run from, as the last start left it. */
const placed = () => /HARNESS_PLUGIN='(.*)'/.exec(readFileSync(envFile, "utf8"))![1]!;
/** A command as Claude runs it: the env file first. */
const claude = (script: string, { cwd = repo, shell = "bash", env = {} as Record<string, string> } = {}) =>
  exec([shell, "-c", `. '${envFile}'\n${script}`], cwd, { ...clean(), ...env});
/** A command from a terminal the plugin never touched. */
const owner = (script: string, cwd = repo) => exec(["bash", "-c", script], cwd, clean());
const hook = (path: string, body: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
};

beforeAll(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "plug in-"))); // (a space on purpose)
  envFile = join(base, "env");
  // (no upkeep in the background: beside it, rmSync can stop halfway without a word, and git init takes up what is left)
  writeFileSync(join(base, "gitconfig"), "[user]\n name = T\n email = t@t\n[init]\n defaultBranch = main\n[maintenance]\n auto = false\n[gc]\n auto = 0\n[receive]\n autogc = false\n");
});
afterAll(() => {
  exec(["chmod", "-R", "u+w", base], "/", clean()); // (the copies are read-only)
  rmSync(base, { recursive: true, force: true });
});
beforeEach(() => {
  repo = join(base, "repo");
  for (const d of [repo, join(base, "remote.git"), join(base, "wt")]) rmSync(d, { recursive: true, force: true });
  mkdirSync(repo);
  writeFileSync(join(repo, "harness.toml"), V2);
  writeFileSync(join(repo, "ok"), "");
  const made = owner("git init -q && git init -q --bare ../remote.git && git remote add origin ../remote.git && git add -A && git commit -qm 'chore: start'");
  expect(made).toEqual({ code: 0, out: "" });
  start();
});

describe("the session start", () => {
  test("gives the rules under the 10,000 characters a hook may add", () => {
    expect(start()).toBe(readFileSync(join(PLUGIN, "rules.md"), "utf8"));
    expect(start().length).toBeLessThan(10_000);
  });
  test("says and does nothing without version = 2", () => {
    for (const toml of ['[project]\nname = "x"\n', 'check = "true"\n', "[tools]\nversion = 2\n", "version = 20\n"]) {
      writeFileSync(join(repo, "harness.toml"), toml);
      expect(start()).toBe("");
      expect(readFileSync(envFile, "utf8")).toBe("");
    }
    rmSync(join(repo, "harness.toml"));
    expect(start()).toBe("");
  });
  test("finds the project from a folder inside it", () => {
    mkdirSync(join(repo, "sub"));
    expect(start(join(repo, "sub"))).toContain("Harness rules");
  });
  test("finds the projects under a folder that is no repository, as a cloud thread starts", () => {
    const above = join(base, "above");
    for (const d of ["in", "out"]) mkdirSync(join(above, d), { recursive: true });
    writeFileSync(join(above, "out/harness.toml"), '[project]\nname = "x"\n');
    expect(start(above)).toBe("");
    const cloud = exec(["sh", join(PLUGIN, "hooks/start.sh")], above, { ...clean(), CLAUDE_PROJECT_DIR: above, CLAUDE_ENV_FILE: envFile, CLAUDE_CODE_REMOTE: "true" });
    expect(cloud.out).toContain("its gates are OFF");
    writeFileSync(join(above, "in/harness.toml"), V2);
    for (const d of ["in", "out"]) owner("git init -q", join(above, d));
    expect(start(above)).toStartWith(`The harness holds in: ${above}/in. Run its commands from inside.\n# Harness rules`);
    const at = (d: string) => ({ cwd: join(above, d) });
    expect(claude("cd in && harness status", { cwd: above }).out).toContain("git gates: on");
    const credit = "git commit -q --allow-empty -m x -m 'Co-Authored-By: Claude <a@b.c>'";
    expect(claude(credit, at("in")).code).toBe(1);
    expect(claude(credit, at("out")).code).toBe(0);
    owner("git init -q", above); // (a workspace folder kept in git)
    expect(start(above)).toContain("# Harness rules");
  });
  test("adds to a git environment already there, once, in bash and zsh", () => {
    const env = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.name", GIT_CONFIG_VALUE_0: "Kept" };
    for (const shell of ["bash", "zsh"].filter((s) => Bun.which(s))) {
      const r = claude(`. '${envFile}'; git config user.name; git config core.hooksPath; echo $GIT_CONFIG_COUNT; echo "$PATH" | tr : '\\n' | grep -c "$HARNESS_PLUGIN/path"`, { shell, env });
      expect(r.out).toBe(`Kept\n${placed()}/githooks\n2\n1\n`);
    }
  });
  test("the gates outlive the plugin's folder, and say so when their own is gone", () => {
    const copy = join(base, "it's a copy");
    cpSync(PLUGIN, copy, { recursive: true });
    chmodSync(join(copy, "githooks/pre-push"), 0o644); // (an install that lost the file modes)
    start(repo, copy);
    rmSync(copy, { recursive: true });
    expect(claude("harness status").out).toContain("git gates: on");
    exec(["chmod", "-R", "u+w", placed()], "/", clean());
    rmSync(placed(), { recursive: true });
    expect(claude("true").out).toContain("the gates are OFF");
  });
  test("a cache that cannot be written is said", () => {
    writeFileSync(join(base, "file"), "");
    const r = exec(["sh", join(PLUGIN, "hooks/start.sh")], repo, { ...clean(), CLAUDE_PROJECT_DIR: repo, CLAUDE_ENV_FILE: envFile, XDG_CACHE_HOME: join(base, "file") });
    expect(r.out).toContain("could NOT be turned on");
    expect(r.out).toContain("Harness rules");
  });
  test("a hook written over is refused; one changed all the same is said, and the next session puts it back", () => {
    const over = 'd=$(git rev-parse --git-path hooks); mv "$d/pre-push" "$d/pre-push.old" && echo exit 0 > "$d/pre-push"';
    if (process.getuid?.() !== 0) expect(claude(over).code).not.toBe(0);
    expect(claude("harness status").out).toContain("git gates: on");
    exec(["chmod", "-R", "u+w", placed()], "/", clean());
    expect(claude(over).code).toBe(0);
    const r = claude("harness status");
    expect(r.code).toBe(1);
    expect(r.out).toContain("something wrote over them");
    start();
    expect(claude("harness status").out).toContain("git gates: on");
    exec(["chmod", "a-x", join(placed(), "githooks/pre-push")], "/", clean());
    expect(claude("harness status").code).toBe(1);
    start();
    expect(claude("harness status").code).toBe(0);
  });
  test("sessions that start at once all get the gates, and leave one copy", async () => {
    for (let round = 0; round < 5; round++) {
      const cache = join(base, `cache-${round}`);
      const all = Array.from({ length: 8 }, (_, i) => {
        const env = { ...clean(), CLAUDE_PROJECT_DIR: repo, CLAUDE_ENV_FILE: join(base, `env-${i}`), XDG_CACHE_HOME: cache };
        return Bun.spawn(["sh", join(PLUGIN, "hooks/start.sh")], { cwd: repo, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
      });
      for (const p of all) expect(await new Response(p.stdout).text()).not.toContain("NOT");
      const copies = readdirSync(join(cache, "harness-plugin"));
      expect(copies).toHaveLength(1);
      expect(readdirSync(join(cache, "harness-plugin", copies[0]!)).sort()).toEqual([".claude-plugin", "env.sh", "githooks", "lib.sh", "path"]);
    }
  });
  test.skipIf(!Bun.which("lefthook"))("lefthook's install leaves the gates alone, and goes through without them", () => {
    writeFileSync(join(repo, "lefthook.yml"), "pre-commit:\n  commands:\n    x:\n      run: echo lefthook-ran\n");
    expect(claude("lefthook install").code).not.toBe(0);
    expect(claude("harness status").out).toContain("git gates: on");
    expect(claude("GIT_CONFIG_COUNT=0 lefthook install").code).toBe(0);
    expect(claude("git add -A && git commit -m 'feat: x'").out).toContain("lefthook-ran");
  });
});

describe("commit-msg", () => {
  const commit = (msg: string, run = claude) => run(`git commit -q --allow-empty -m '${msg}'`);
  test("refuses an AI credit, takes a person's", () => {
    for (const line of ["Co-Authored-By: Claude Opus <noreply@anthropic.com>", "🤖 Generated with [Claude Code](https://claude.com)"]) {
      const r = commit(`feat: x\n\n${line}`);
      expect(r.code).toBe(1);
      expect(r.out).toContain("credits an AI");
    }
    expect(commit("feat: x\n\nCo-Authored-By: Ada <a@b.c>").code).toBe(0);
    expect(commit("fix: the reviewer kills claude sessions").code).toBe(0);
  });
  test("tells a credit from a name, a tool or a sentence, whatever the bytes", () => {
    const judge = (line: string, env = {}) => {
      const p = Bun.spawnSync(["sh", join(PLUGIN, "githooks/_ai")], { stdin: Buffer.concat([Buffer.from("feat: x\n\n"), Buffer.from(line, "latin1")]), env: { ...clean(), ...env } });
      return p.exitCode === 0 ? "takes" : "refuses";
    };
    for (const line of ["Co-authored-by: Claude Dupont <claude@dupont.fr>", "Generated by [openapi-generator](https://openapi-generator.tech)", "built with the Gemini API behind a flag", "Created by the claude-api route, not the client.", "Built with cursor-based paging", "Created with cursor: pointer on the button", "Co-authored-by: Jean-Claude <jc@x.fr>", "Co-authored-by: Dupont Claude <c@dupont.fr>", "Co-authored-by: Claude Aimard <c@aimard.fr>", "Co-authored-by: Ada <ada@openai.com>", "Made-by: Ada <ada@anthropic.com>"]) expect([line, judge(line)]).toEqual([line, "takes"]);
    for (const line of ["Co-Authored-By: Claude <a@b.c>", "Co-Authored-By: Claude Mythos <noreply@anthropic.com>", "# Generated with Claude", "Claude-Session: https://claude.ai/x", "Generated by GitHub Copilot", "Written with the help of ChatGPT.", "Built with Claude Opus 5.6", "Co-authored-by: claude[bot] <1+claude[bot]@users.noreply.github.com>", "Co-authored-by: codex <codex@x.com>", "Generated with **Claude Code**", "Generated with Claude Code via Happy"]) expect([line, judge(line)]).toEqual([line, "refuses"]);
    expect(judge("caf\xe9\n\nCo-Authored-By: Claude <a@b.c>", { LC_ALL: "en_US.UTF-8" })).toBe("refuses");
  });
  test("leaves the owner's own terminal alone, and the repository's config untouched", () => {
    expect(commit("feat: x\n\nCo-Authored-By: Claude <a@b.c>", owner).code).toBe(0);
    expect(owner("git config --local core.hooksPath").out).toBe("");
  });
  test("refuses an AI as the author or the committer, and a push of one", () => {
    writeFileSync(join(repo, "harness.toml"), `${V2}owner = "Ada B <a@b.c>"\n`);
    const as = "git -c user.name=Claude -c user.email=noreply@anthropic.com commit -q --allow-empty -m x";
    const r = claude(as);
    expect(r.code).toBe(1);
    expect(r.out).toContain("an AI is its author: Claude <noreply@anthropic.com>");
    expect(r.out).toContain("to Ada B <a@b.c>, then");
    expect(claude(`${as} --author='Ada B <a@b.c>'`).out).toContain("an AI is its committer");
    owner(`${as} --author='Ada B <a@b.c>'`);
    claude("harness check");
    expect(claude("git push -q origin main").out).toContain("author or committer");
  });
  test("in the cloud the owner makes the commits, unsigned; on this computer git's config stays as it is", () => {
    writeFileSync(join(repo, "harness.toml"), `${V2}owner = "Ada B <a@b.c>"\n`);
    start();
    expect(owner("git config --local user.name").out).toBe("");
    const env = { GIT_AUTHOR_NAME: "Claude", GIT_AUTHOR_EMAIL: "noreply@anthropic.com", GIT_COMMITTER_NAME: "Claude", GIT_COMMITTER_EMAIL: "noreply@anthropic.com" };
    owner("git config user.name Claude && git config user.email noreply@anthropic.com && git config commit.gpgsign true && git config gpg.program false");
    writeFileSync(envFile, "");
    exec(["sh", join(PLUGIN, "hooks/start.sh")], base, { ...clean(), CLAUDE_ENV_FILE: envFile, CLAUDE_CODE_REMOTE: "true" });
    expect(claude("git commit -q --allow-empty -m x && git log -1 --format='%an <%ae> %cn <%ce> %G?'", { env })).toEqual({ code: 0, out: "Ada B <a@b.c> Ada B <a@b.c> N\n" });
  });
  test("the cloud's identity goes to the repository's top alone, never through a folder inside one", () => {
    const outer = join(base, "outer");
    for (const d of ["p/clone", "p/fixture"]) mkdirSync(join(outer, d), { recursive: true });
    owner("git init -q", outer);
    owner("git init -q", join(outer, "p/clone"));
    writeFileSync(join(outer, "p/clone/harness.toml"), `${V2}owner = "Ada B <a@b.c>"\n`);
    writeFileSync(join(outer, "p/fixture/harness.toml"), `${V2}owner = "Fix Ture <x@y.z>"\n`);
    exec(["sh", join(PLUGIN, "hooks/start.sh")], join(outer, "p"), { ...clean(), CLAUDE_ENV_FILE: envFile, CLAUDE_CODE_REMOTE: "true" });
    expect(owner("git config --local user.name", outer).out).toBe("");
    expect(owner("git config --local user.name", join(outer, "p/clone")).out).toBe("Ada B\n");
  });
  test("trailers = false allows it", () => {
    writeFileSync(join(repo, "harness.toml"), `${V2}trailers = false # ours\n`);
    expect(commit("feat: x\n\nCo-Authored-By: Claude <a@b.c>").code).toBe(0);
  });
  test("a repository that does not opt in is not judged, its own hooks still run", () => {
    const other = join(base, "other");
    mkdirSync(other, { recursive: true });
    owner("git init -q", other);
    hook(join(other, ".git/hooks/commit-msg"), "echo own-ran");
    const r = claude("git commit -q --allow-empty -m 'x' -m 'Co-Authored-By: Claude <a@b.c>' && git push -q ../remote.git HEAD:other", { cwd: other });
    expect(r).toEqual({ code: 0, out: "own-ran\n" });
  });
});

describe("the check and pre-push", () => {
  const push = "git push -q origin main";
  test("an unchecked tree is refused, from a script too, a checked one goes", () => {
    expect(claude(push).out).toContain("no passing check for main");
    expect(claude(`sh -c '${push}'`).code).not.toBe(0);
    expect(claude("harness check").out).toMatch(/^check: ok \(\d+s\) · recorded \w{7} · \.cache\/logs\/check-/);
    expect(claude(push)).toEqual({ code: 0, out: "" });
  });
  test("a check on uncommitted files holds for the commit that takes exactly them", () => {
    expect(claude("echo a > new && harness check && git status --porcelain").out).toContain("?? new\n");
    expect(claude(`git add new && git commit -qm 'feat: new' && ${push}`).code).toBe(0);
    expect(claude(`echo b > new && git commit -qam 'feat: more' && ${push}`).code).not.toBe(0);
  });
  test("names the files a check counted that HEAD does not hold", () => {
    owner("git worktree add -q .claude/worktrees/a -b a");
    expect(claude("harness check").out).toContain("and for no other:\n  .claude/worktrees/a\n");
    expect(claude(push).code).not.toBe(0);
    owner("git worktree remove .claude/worktrees/a");
    expect(claude("harness check").out).not.toContain("no other");
    expect(claude(push).code).toBe(0);
  });
  test("an edit of the same size, in the second of the last add, is in the tree it records", () => {
    Bun.sleepSync(1000 - (Date.now() % 1000)); // (git compares whole seconds: all three inside one, the check in a later one)
    owner("echo x1 > f; git add f; echo y1 > f");
    Bun.sleepSync(1100);
    claude("harness check");
    const tree = owner("git add f && git write-tree").out.trim();
    expect(owner("git show :f").out).toBe("y1\n");
    expect(existsSync(join(repo, ".git/harness", `check-${tree}`))).toBe(true);
  });
  test("a tree git cannot make is said, with git's own words", () => {
    owner("git init -q empty");
    const r = claude("harness check");
    expect(r.code).toBe(2);
    expect(r.out).toContain("does not have a commit checked out");
    expect(r.out).toContain("no check can be recorded");
  });
  test("a failure shows its end, keeps its exit code and takes the record back", () => {
    claude("harness check");
    writeFileSync(join(repo, "harness.toml"), 'version = 2\ncheck = "echo \\"why\\"; exit 3"\n');
    const r = claude("harness check");
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/^why\ncheck: FAILED \(exit 3, \d+s\)/);
    expect(existsSync(join(repo, ".cache/logs/.gitignore"))).toBe(true);
  });
  test("files changed by the check itself are not recorded", () => {
    writeFileSync(join(repo, "harness.toml"), "version = 2\ncheck = 'date +%s%N >> made'\n");
    const r = claude("harness check");
    expect(r.code).toBe(1);
    expect(r.out).toContain("NOT recorded");
    expect(r.out).toContain("\n  made\n");
    expect(readdirSync(join(repo, ".git")).includes("harness")).toBe(false);
  });
  test("a commit made elsewhere with an AI credit is refused, one the remote has is not", () => {
    owner("git commit -q --allow-empty -m 'feat: x' -m 'Co-Authored-By: Claude <a@b.c>'");
    claude("harness check");
    expect(claude(push).out).toContain("this commit credits an AI");
    owner(push);
    expect(claude(`git commit -q --allow-empty -m 'feat: y' && ${push}`)).toEqual({ code: 0, out: "" });
    expect(claude("git push -q origin main:topic").code).toBe(0);
    expect(claude("git push -q origin :topic").code).toBe(0);
  });
  test("a linked worktree is covered and shares the records", () => {
    owner("git worktree add -q ../wt -b side");
    const at = { cwd: join(base, "wt") };
    expect(claude("git push -q origin side", at).out).toContain("no passing check for side");
    claude("harness check");
    expect(claude("git push -q origin side", at).code).toBe(0);
  });
});

describe("the project's own hooks", () => {
  test("run from .git/hooks and from a local core.hooksPath, with their arguments and input", () => {
    hook(join(repo, ".git/hooks/pre-commit"), "echo pre-commit-ran; exit 1");
    expect(claude("git commit -q --allow-empty -m x")).toEqual({ code: 1, out: "pre-commit-ran\n" });
    hook(join(repo, ".husky/_/pre-push"), 'echo "own $1"; cat');
    owner("git config core.hooksPath .husky/_ && git add -A && git commit -qm 'chore: husky'");
    claude("harness check");
    const r = claude("mkdir -p deep && cd deep && git push origin main");
    expect(r.out).toContain("own origin\nrefs/heads/main ");
    hook(join(repo, ".husky/_/pre-push"), "echo own-refused; exit 1");
    owner("git add -A && git commit -qm 'chore: stricter'");
    claude("harness check");
    expect(claude("git push origin main")).toMatchObject({ code: 1, out: expect.stringContaining("own-refused") });
  });
  test("run from the folder harness.toml names, with no install, in a new worktree too", () => {
    writeFileSync(join(repo, "harness.toml"), `${V2}hooks = ".husky"\n`);
    expect(claude("harness status").out).toContain("harness.toml names .husky, which is not there");
    mkdirSync(join(repo, ".husky"));
    writeFileSync(join(repo, ".husky/pre-commit"), "tool\n"); // (husky's files: no #!, not always executable)
    hook(join(repo, ".husky/post-checkout"), "echo own-checkout");
    hook(join(repo, "node_modules/.bin/tool"), "echo tool-ran");
    const r = claude("git add -f . && git commit -q -m x && git worktree add -q ../wt -b side");
    expect(r.code).toBe(0);
    expect(r.out).toContain("tool-ran\n");
    expect(r.out).toContain("own-checkout\n");
    writeFileSync(join(repo, ".husky/pre-commit"), "false\necho on\n");
    expect(claude("git commit -q --allow-empty -m y")).toEqual({ code: 1, out: "" });
    hook(join(repo, ".husky/pre-commit"), "false\necho on"); // (husky's sh -e, whatever its first line says)
    expect(claude("git commit -q --allow-empty -m y").code).toBe(1);
    expect(claude("HUSKY=0 git commit -q --allow-empty -m y").code).toBe(0);
    writeFileSync(join(repo, "harness.toml"), `${V2}hooks = ".githooks"\n`);
    hook(join(repo, ".githooks/pre-commit"), "false\necho as-git");
    expect(claude("git commit -q --allow-empty -m y")).toEqual({ code: 0, out: "as-git\n" });
    writeFileSync(join(repo, ".githooks/pre-commit"), "import sys\n");
    chmodSync(join(repo, ".githooks/pre-commit"), 0o644);
    expect(claude("git commit -q --allow-empty -m y")).toEqual({ code: 0, out: "" });
  });
  test("one the plugin does not forward is named by harness status", () => {
    hook(join(repo, ".git/hooks/reference-transaction"), "exit 0");
    expect(claude("harness status").out).toContain("the project's own reference-transaction hook does NOT run");
  });
});

describe("the stand-ins", () => {
  test("refuse what can reach another session, let the shell stop its own job", () => {
    for (const cmd of ["pkill -f nothing-zzz", "killall nothing-zzz", "echo 999999 | xargs kill", "fuser -k 3000/tcp", "fuser -vk 3000/tcp"]) expect(claude(cmd).out).toContain("refused");
    expect(claude("sleep 30 & kill $! && echo stopped").out).toContain("stopped");
    expect(claude("echo 'pkill -f node' > notes && cat notes")).toEqual({ code: 0, out: "pkill -f node\n" });
  });
});

describe("harness status", () => {
  test("on in Claude's shell, OFF and a failure outside it", () => {
    const on = claude("harness status");
    expect(on.code).toBe(0);
    expect(on.out).toContain("git gates: on\nkill stand-ins: on\ncheck: test -f ok\nHEAD: no passing check");
    const off = owner(`'${PLUGIN}/path/harness' status`);
    expect(off.code).toBe(1);
    expect(off.out).toContain("git gates: OFF\nkill stand-ins: OFF");
  });
});

test("the workflow takes Claude's lines out of a pull request's text, and touches no other", () => {
  const { jobs } = Bun.YAML.parse(readFileSync(join(PLUGIN, "skills/init/pr-text.yml"), "utf8")) as { jobs: { clean: { steps: { shell: string; run: string }[] } } };
  const gh = join(base, "gh-bin/gh");
  hook(gh, '[ -f body.md ] || exit 1\nif [ "$2" = -X ]; then cp "${6#body=@}" edited.md; else cat body.md; fi');
  expect(jobs.clean.steps[0]!.shell).toBe("bash");
  const step = (cwd: string) => exec(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", jobs.clean.steps[0]!.run], cwd, { ...clean(), PULL: "repos/a/b/pulls/1", PATH: `${join(base, "gh-bin")}:${process.env.PATH}` });
  const run = (body: string) => {
    const cwd = mkdtempSync(join(base, "pr-"));
    writeFileSync(join(cwd, "body.md"), body);
    expect(step(cwd).code).toBe(0);
    return existsSync(join(cwd, "edited.md")) ? readFileSync(join(cwd, "edited.md"), "utf8") : null;
  };
  const text = "<!-- claude-projects-attribution: {} -->\n\nA change.\n\n---\n\nMore of it.\n";
  const asked = "_Requested by **Max** · [project thread](https://claude.ai/code/project/x?thread=y)_\n";
  for (const link of ["https://claude.ai/code", "https://claude.ai/code/session_01"]) expect(run(`${text}\n\n---\n_Generated by [Claude Code](${link})_\n`)).toBe(text);
  expect(run(`${asked}${text}`)).toBe(text);
  expect(run(`A.\r\n\r\n🤖 Generated with [Claude Code](https://claude.ai/code)\r\n`)).toBe("A.\n");
  expect(run("_Generated by [Claude Code](https://claude.ai/code)_\n")).toBe("");
  expect(run("A.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)  \n\nhttps://claude.ai/code/session_01\n")).toBe("A.\n");
  expect(run("Generated by scripts/x.ts, as the docs say (https://claude.ai/code/docs)\n")).toBeNull();
  expect(step(mkdtempSync(join(base, "pr-"))).code).not.toBe(0); // (a text that cannot be read)
  expect(run("The docs link to [Claude Code](https://claude.ai/code) now.\n")).toBeNull();
});

test.skipIf(!Bun.which("claude"))("the manifests are valid", () => {
  for (const dir of [import.meta.dir, PLUGIN]) expect(Bun.spawnSync(["claude", "plugin", "validate", dir]).exitCode).toBe(0);
});

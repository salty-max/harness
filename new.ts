/**
 * A new project's repository from a stack, then the harness in it (init.ts, light by default):
 *
 *   bun new.ts <folder> --stack <stack> [--name n] [--prefix p] [--profile light|full] [--tools dir] [--dry-run] [--dirty]
 *
 * 1. the folder (made if missing) and its git repository (`git init -b main`, local only)
 * 2. the stack's skeleton from templates/stacks/<stack>/: each `.tmpl` file copied with the
 *    suffix dropped, a path segment's leading `_` turned into `.` (`_gitignore.tmpl` is
 *    `.gitignore`), and {{NAME}}, {{PREFIX}}, {{PREFIX_UPPER}} and {{TOOLS}} filled in, in
 *    paths and text. A file already there is kept, never overwritten (a folder with docs in it
 *    already, Marrow's, takes the skeleton around them)
 * 3. the stack's setup (stack.json `setup`, `bun install` for ts)
 * 4. init.ts with the stack's check (stack.json `check`)
 *
 * The suffix keeps a skeleton's files inert here: no `bun test` of this repository finds its
 * test, no tool reads its package.json or tsconfig. A new stack is a folder of its own with a
 * stack.json ({ about, check, setup }), one test and a check that passes on the bare skeleton.
 * Commits nothing: the project's CLAUDE.md, README and decisions file are the session's to
 * write first (skills/harness-init, "A new project from a pitch").
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const SRC = dirname(new URL(import.meta.url).pathname);
const STACKS = join(SRC, "templates", "stacks");

export type Stack = { about: string; check: string; setup: string[][] };
type Opts = { dir: string; stack?: string; name?: string; prefix?: string; profile?: string; tools: string; dry: boolean; dirty: boolean };

/** Target names CMake keeps for itself (Makefiles and Ninja alike): a library named so won't configure. */
const CMAKE_RESERVED = ["all", "clean", "help", "install", "package", "package_source", "test", "edit_cache", "rebuild_cache", "list_install_components"];

export const USAGE = "usage: bun new.ts <folder> --stack <stack> [--name n] [--prefix p] [--profile light|full] [--tools dir] [--dry-run] [--dirty]";

/** The stacks there are: every folder of templates/stacks with a stack.json. */
export const stacks = (): string[] =>
  readdirSync(STACKS)
    .filter((d) => existsSync(join(STACKS, d, "stack.json")))
    .sort();

export function readStack(name: string): Stack {
  const s = JSON.parse(readFileSync(join(STACKS, name, "stack.json"), "utf8")) as Partial<Stack>;
  if (typeof s.check !== "string" || !s.check) throw new Error(`templates/stacks/${name}/stack.json: no check`);
  return { about: s.about ?? "", check: s.check, setup: Array.isArray(s.setup) ? s.setup : [] };
}

export function parseArgs(argv: string[]): Opts | string {
  const o: Opts = { dir: "", tools: "harness", dry: false, dirty: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") o.dry = true;
    else if (a === "--dirty") o.dirty = true;
    else if (["--stack", "--name", "--prefix", "--profile", "--tools"].includes(a)) {
      const v = argv[++i];
      if (!v) return `${a} takes a value`;
      const key = a.slice(2) as "stack" | "name" | "prefix" | "profile" | "tools";
      o[key] = v;
    } else if (a.startsWith("--")) return `unknown option ${a}`;
    else if (o.dir) return "one project folder only";
    else o.dir = resolve(a);
  }
  if (!o.dir) return "the project folder first";
  if (!o.stack) return `--stack is one of ${stacks().join(", ")}`;
  if (!stacks().includes(o.stack)) return `no stack ${o.stack} (${stacks().join(", ")}): a new one is a folder of templates/stacks with a stack.json`;
  const name = o.name ?? basename(o.dir);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return `the name ${JSON.stringify(name)} is lowercase letters, digits and dashes (it names the package, the repository and the GitHub remote): --name`;
  o.name = name;
  o.prefix ??= name.replace(/-/g, "_").replace(/^(\d)/, "_$1");
  if (!/^[a-z_][a-z0-9_]*$/.test(o.prefix)) return `the prefix ${JSON.stringify(o.prefix)} is a C identifier, lowercase: --prefix`;
  if (CMAKE_RESERVED.includes(o.prefix)) return `the prefix ${o.prefix} names the library's target, and CMake keeps ${o.prefix} for itself: --prefix`;
  if (existsSync(o.dir) && !statSync(o.dir).isDirectory()) return `${o.dir} is a file, not a folder`;
  return o;
}

/** A template's path and text filled in. */
export function fillStack(text: string, v: { name: string; prefix: string; tools: string }): string {
  return text.replaceAll("{{NAME}}", v.name).replaceAll("{{PREFIX_UPPER}}", v.prefix.toUpperCase()).replaceAll("{{PREFIX}}", v.prefix).replaceAll("{{TOOLS}}", v.tools);
}

/** Where a template file lands: `.tmpl` dropped, a segment's leading `_` a dot, the placeholders filled. */
export const target = (rel: string, v: { name: string; prefix: string; tools: string }): string =>
  fillStack(
    rel
      .replace(/\.tmpl$/, "")
      .split("/")
      .map((seg) => seg.replace(/^_/, "."))
      .join("/"),
    v,
  );

/** Every `.tmpl` file of a stack, relative to its folder. */
export function templateFiles(stack: string): string[] {
  const root = join(STACKS, stack);
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (e.endsWith(".tmpl")) out.push(relative(root, p));
    }
  };
  walk(root);
  return out.sort();
}

if (import.meta.main) {
  const o = parseArgs(process.argv.slice(2));
  if (typeof o === "string") {
    console.error(`new: ${o}\n${USAGE}`);
    process.exit(2);
  }
  const stack = readStack(o.stack!);
  const v = { name: o.name!, prefix: o.prefix!, tools: o.tools };
  const say = (m: string) => console.log(o.dry ? `would ${m}` : m);
  // (a dry run runs nothing: the caller's own line says what would happen)
  const run = (cmd: string[], what: string) => {
    if (o.dry) return;
    const p = Bun.spawnSync(cmd, { cwd: o.dir, stdout: "pipe", stderr: "pipe" });
    if (p.exitCode !== 0) {
      console.error(`new: ${what} failed (exit ${p.exitCode}):\n${(p.stdout.toString() + p.stderr.toString()).trim()}`);
      process.exit(1);
    }
  };

  // 1. the folder and its repository
  if (!existsSync(o.dir)) {
    say(`make ${o.dir}`);
    if (!o.dry) mkdirSync(o.dir, { recursive: true });
  }
  if (existsSync(join(o.dir, ".git"))) console.log("git: a repository already (kept)");
  else {
    run(["git", "init", "-q", "-b", "main"], "git init");
    say("git init -b main (local only: no remote)");
  }

  // 2. the skeleton
  let wrote = 0;
  for (const rel of templateFiles(o.stack!)) {
    const to = target(rel, v);
    if (existsSync(join(o.dir, to))) {
      console.log(`${to}: kept`);
      continue;
    }
    wrote++;
    if (!o.dry) {
      mkdirSync(dirname(join(o.dir, to)), { recursive: true });
      writeFileSync(join(o.dir, to), fillStack(readFileSync(join(STACKS, o.stack!, rel), "utf8"), v));
    }
  }
  say(`write the ${o.stack} skeleton (${stack.about}): ${wrote} files`);

  // 3. the stack's setup
  for (const cmd of stack.setup) {
    run(cmd, cmd.join(" "));
    say(o.dry ? `run ${cmd.join(" ")}` : `${cmd.join(" ")}: done`);
  }

  // 4. the harness, with the stack's check
  const args = [o.dir, "--name", v.name, "--check", stack.check, "--tools", o.tools, ...(o.profile ? ["--profile", o.profile] : []), ...(o.dry ? ["--dry-run"] : []), ...(o.dirty ? ["--dirty"] : [])];
  if (o.dry && !existsSync(o.dir)) console.log(`would run bun init.ts ${args.join(" ")}`);
  else {
    const p = Bun.spawnSync(["bun", join(SRC, "init.ts"), ...args], { cwd: SRC, env: { ...process.env, HARNESS_ROOT: o.dir, WOW_ADDONS_ROOT: o.dir }, stdout: "pipe", stderr: "pipe" });
    const text = (p.stdout.toString() + p.stderr.toString()).trim();
    console.log(`\ninit.ts:\n${text.replace(/^/gm, "  ")}`);
    if (p.exitCode !== 0) process.exit(p.exitCode ?? 1);
  }

  console.log(`
Next, in ${o.dir} (nothing is committed):
  1. write the project's part of CLAUDE.md above <!-- harness:start -->, README.md and docs/decisions.md
  2. bun ${o.tools}/q.ts check -- ${stack.check}
  3. bun ${join(SRC, "doctor.ts")} ${o.dir}
  4. git add -A && git commit -m "chore: start ${v.name}"
  5. the project's Punaise board, when the session has Punaise's tools (the harness-init skill, "The Punaise board")`);
}

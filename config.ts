/**
 * The project's config, `harness.toml`, and the root it sits in: every tool
 * takes its paths and names from here, never from a folder it assumes.
 *
 *   bun harness/config.ts root              the project root
 *   bun harness/config.ts repo-name [dir]   the repository's name (cwd's by default)
 *   bun harness/config.ts events-path       the event log's file ("" when off)
 *   bun harness/config.ts show              the whole config as JSON
 *   bun harness/config.ts hook <name>       a git hook's switch, on or off (trailers, lock, stamp, review)
 *
 * The root, in this order:
 *   1. HARNESS_ROOT, or WOW_ADDONS_ROOT as its alias (the family's name for
 *      it): that folder, which must hold a harness.toml. Both set to different
 *      folders is an error, never a silent pick
 *   2. up from the working directory to a folder holding harness.toml
 *   3. up from the repository's main checkout (git's common dir: a worktree
 *      anywhere on the disk still belongs to its main checkout)
 *   4. up from this file
 * A harness.toml inside a repository (a one-repository project) is read from
 * the main checkout when the working directory is one of its worktrees, so
 * every worktree shares one board and one lock.
 *
 * `include = "<path>"` in the file reads that file (from the root) first and
 * the file's own keys override it: the family's root file points at a
 * versioned one. Every key is optional; the defaults are for a project that
 * is one repository (docs/design.md, section 2).
 */
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

export const CONFIG_FILE = "harness.toml";

type Table = Record<string, unknown>;
export type RepoConf = { name: string; path: string; check?: string; rules?: string };
export type Config = {
  root: string;
  name: string;
  /** What the messages call the project: "project", the family's "family". */
  term: string;
  /** How much of the harness the project runs (`[project] profile`): "full", the board, its lock and the review gate (unset: every project set up before the profiles); "light", one Claude session writing at a time, so no board, no lock and no review gate, only the check stamp, the trailers and the no-kill gates. */
  profile: Profile;
  stateDir: string;
  boardDir: string;
  cacheDir: string;
  /** Where the harness's tools are vendored, relative to the root. */
  toolsDir: string;
  repos: RepoConf[];
  defaults: { check?: string; rules: string };
  groups: Record<string, { hasScript?: string; hasFile?: string; list?: string[] }>;
  hooks: { trailers: boolean; lock: boolean; stamp: boolean; review: boolean };
  review: { waive: RegExp[]; copies: { patterns: RegExp[]; except: string[] } };
  extensions: { packet?: string; status?: string };
  /** queue: one `check` at a time on the machine, the others wait (queue.ts). queueLimit: the minutes a queued run may take before q stops it (0: no limit), undefined when the file doesn't say (queue.ts's default). */
  checks: { queue: boolean; queueLimit?: number };
  /** worktrees: the project opens each child session in a worktree of its own (a project that shares one checkout leaves it false). */
  session: { rules: string; models: { code: string; prose: string }; worktrees: boolean; decisions: Decisions };
};
/** Where a child's questions and go-aheads are asked of the user: in the child's own session (the default), or in its opener, the child sending them there (a project whose user takes every decision in the dispatch: hundo, Jellycat, the WoW family since 21 November 2026). */
export type Decisions = "child" | "opener";
/** How much of the harness a project runs (docs/design.md, "Profiles"). */
export type Profile = "full" | "light";

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const git = (cwd: string, ...args: string[]) => {
  if (!isDir(cwd)) return undefined;
  const p = Bun.spawnSync(["git", ...args], { cwd, stderr: "ignore" });
  return p.exitCode === 0 ? p.stdout.toString().trim() : undefined;
};

/** The main checkout of the repository `from` is in (a worktree's too), or undefined. */
function mainCheckout(from: string): string | undefined {
  const common = git(from, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return common?.endsWith("/.git") ? dirname(common) : undefined;
}
/** Where a bare repository's worktrees look for the root too: the folder holding the common dir. */
const commonParent = (from: string) => {
  const common = git(from, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return common ? dirname(common) : undefined;
};

export function findUp(from: string): string | undefined {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, CONFIG_FILE))) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

export function projectRoot(from: string = process.cwd()): string {
  const given = [process.env.HARNESS_ROOT, process.env.WOW_ADDONS_ROOT].filter(Boolean) as string[];
  // (an inherited variable must not quietly win over the one a caller set on purpose, and the board of a real project is no place to find out)
  if (given.length === 2 && realpath(given[0]) !== realpath(given[1]))
    throw new Error(`HARNESS_ROOT=${given[0]} and WOW_ADDONS_ROOT=${given[1]} name different projects: unset one`);
  const env = given[0];
  if (env) {
    if (!isDir(env)) throw new Error(`HARNESS_ROOT=${env} is no folder`);
    if (!existsSync(join(env, CONFIG_FILE))) throw new Error(`HARNESS_ROOT=${env} holds no ${CONFIG_FILE}`);
    return resolve(env);
  }
  const main = mainCheckout(from);
  let found = findUp(from);
  // (a harness.toml inside the repository itself: the main checkout's, so worktrees share the board)
  if (found && main && found !== main && git(found, "rev-parse", "--show-toplevel") === realpath(found) && existsSync(join(main, CONFIG_FILE))) found = main;
  const parent = commonParent(from);
  found ??= (main && findUp(main)) ?? (parent && findUp(parent)) ?? findUp(import.meta.dir);
  if (found) return found;
  throw new Error(`no ${CONFIG_FILE} above ${from}: run harness init, or set HARNESS_ROOT`);
}

const realpath = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

export const projectPath = (...parts: string[]) => join(projectRoot(), ...parts);

export function readToml(file: string, root: string, depth = 0): Table {
  const own = Bun.TOML.parse(readFileSync(file, "utf8")) as Table;
  const inc = own.include;
  if (typeof inc !== "string" || depth > 3) return own;
  const path = isAbsolute(inc) ? inc : join(root, inc);
  if (!existsSync(path)) throw new Error(`${file}: include ${inc} is not there`);
  return merge(readToml(path, dirname(path), depth + 1), own);
}
function merge(a: Table, b: Table): Table {
  const out: Table = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const old = out[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && old && typeof old === "object" && !Array.isArray(old) ? merge(old as Table, v as Table) : v;
  }
  return out;
}
const table = (v: unknown): Table => (v && typeof v === "object" && !Array.isArray(v) ? (v as Table) : {});
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
/** A switch: true or false, the default when unset. Anything else is a typo (`lock = "false"`), and must not pass for the default. */
const flag = (v: unknown, d: boolean, label: string): boolean => {
  if (v === undefined) return d;
  if (typeof v === "boolean") return v;
  throw new Error(`${CONFIG_FILE}: ${label} is true or false, not ${JSON.stringify(v)}`);
};

/** A number of minutes, 0 or more (0: none), undefined when unset. Anything else is a typo, and must not pass for the default. */
const minutes = (v: unknown, label: string): number | undefined => {
  if (v === undefined) return undefined;
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  throw new Error(`${CONFIG_FILE}: ${label} is a number of minutes (0: no limit), not ${JSON.stringify(v)}`);
};

/** One of a few words, the default when unset. Anything else is a typo, and must not pass for the default. */
const word = <T extends string>(v: unknown, allowed: readonly T[], d: T, label: string): T => {
  if (v === undefined) return d;
  if (typeof v === "string" && (allowed as readonly string[]).includes(v)) return v as T;
  throw new Error(`${CONFIG_FILE}: ${label} is ${allowed.map((a) => `"${a}"`).join(" or ")}, not ${JSON.stringify(v)}`);
};

/** The repositories: those listed, else the root itself when it is one, else every folder under it with a .git. */
function discover(root: string, name: string, ignore: string[]): string[] {
  if (existsSync(join(root, ".git"))) return [name];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !ignore.includes(d.name) && existsSync(join(root, d.name, ".git")))
    .map((d) => d.name)
    .sort();
}

export function parseConfig(root: string, raw: Table): Config {
  const project = table(raw.project);
  const name = str(project.name) ?? basename(root);
  const profile = word(project.profile, ["full", "light"], "full", "[project] profile");
  // (light turns the lock and the review gate off by default: an explicit switch still wins, and doctor names the clash)
  const light = profile === "light";
  const state = table(raw.state);
  const stateDir = str(state.dir) ?? ".harness";
  const defaults = table(raw.defaults);
  const reposRaw = table(raw.repos);
  const ignore = Array.isArray(reposRaw.ignore) ? (reposRaw.ignore as string[]) : ["harness"];
  const listed = Object.entries(reposRaw).filter(([k, v]) => k !== "ignore" && v && typeof v === "object");
  const names = listed.length ? listed.map(([k]) => k) : discover(root, name, ignore);
  const repos = names.map((n): RepoConf => {
    const t = table(reposRaw[n]);
    return { name: n, path: str(t.path) ?? (n === name && existsSync(join(root, ".git")) ? "." : n), check: str(t.check), rules: str(t.rules) };
  });
  const groups: Config["groups"] = {};
  for (const [k, v] of Object.entries(table(raw.groups))) {
    if (Array.isArray(v)) groups[k] = { list: v as string[] };
    else groups[k] = { hasScript: str(table(v).has_script), hasFile: str(table(v).has_file) };
  }
  const hooks = table(raw.hooks);
  const review = table(raw.review);
  const waive = Array.isArray(review.waive) ? (review.waive as string[]) : ["^docs/", "(^|/)(README|CLAUDE)\\.md$"];
  const copies = table(review.copies);
  const ext = table(raw.extensions);
  const checks = table(raw.checks);
  const session = table(raw.session);
  const models = table(session.models);
  return {
    root,
    name,
    term: str(project.term) ?? "project",
    profile,
    stateDir,
    boardDir: join(root, str(state.board) ?? join(stateDir, "board")),
    cacheDir: join(root, str(state.cache) ?? join(stateDir, "cache")),
    toolsDir: str(table(raw.tools).dir) ?? "harness",
    repos,
    defaults: { check: str(defaults.check), rules: str(defaults.rules) ?? "CLAUDE.md" },
    groups,
    hooks: {
      trailers: flag(hooks.trailers, true, "[hooks] trailers"),
      lock: flag(hooks.lock, !light, "[hooks] lock"),
      stamp: flag(hooks.stamp, true, "[hooks] stamp"),
      review: flag(hooks.review, !light, "[hooks] review"),
    },
    review: {
      waive: waive.map((w) => new RegExp(w, "i")),
      copies: { patterns: (Array.isArray(copies.patterns) ? (copies.patterns as string[]) : []).map((w) => new RegExp(w)), except: Array.isArray(copies.except) ? (copies.except as string[]) : [] },
    },
    extensions: { packet: str(ext.packet), status: str(ext.status) },
    checks: { queue: flag(checks.queue, false, "[checks] queue"), queueLimit: minutes(checks.queue_limit, "[checks] queue_limit") },
    session: {
      rules: str(session.rules) ?? str(defaults.rules) ?? "CLAUDE.md",
      models: { code: str(models.code) ?? "opusplan", prose: str(models.prose) ?? "opus" },
      worktrees: flag(session.worktrees, false, "[session] worktrees"),
      decisions: word(session.decisions, ["child", "opener"], "child", "[session] decisions"),
    },
  };
}

const cache = new Map<string, Config>();
export function loadConfig(from: string = process.cwd()): Config {
  const root = projectRoot(from);
  const hit = cache.get(root);
  if (hit) return hit;
  const file = join(root, CONFIG_FILE);
  const conf = parseConfig(root, existsSync(file) ? readToml(file, root) : {});
  cache.set(root, conf);
  return conf;
}

/** The repository's folder, absolute (a name need not be its folder's). */
export function repoDir(name: string, from?: string): string {
  const c = loadConfig(from);
  const r = c.repos.find((x) => x.name === name);
  return resolve(c.root, r ? r.path : name);
}
export const repoNames = (from?: string) => loadConfig(from).repos.map((r) => r.name);

/** The linked worktree `from` is in (its folder and branch), or undefined: not in a repository, or in its main checkout. */
export function linkedWorktree(from: string = process.cwd()): { top: string; branch?: string } | undefined {
  const top = git(from, "rev-parse", "--show-toplevel");
  const dir = git(from, "rev-parse", "--path-format=absolute", "--git-dir");
  const common = git(from, "rev-parse", "--path-format=absolute", "--git-common-dir");
  if (!top || !dir || !common || realpath(dir) === realpath(common)) return undefined;
  const branch = git(from, "symbolic-ref", "--short", "-q", "HEAD");
  return { top, ...(branch ? { branch } : {}) };
}

/**
 * The folder to work in for the repository `name`: the worktree `from` (the
 * working directory) is in when it is one of that repository's, else its main
 * checkout (`repoDir`). A tool given a repository's name from inside a
 * worktree reads and writes that worktree, never the main checkout beside it.
 */
export function workDir(name: string, from: string = process.cwd()): string {
  const main = repoDir(name, from);
  const own = linkedWorktree(from);
  const home = own && mainCheckout(own.top);
  return own && home && realpath(home) === realpath(main) ? own.top : main;
}

/**
 * The folder of the project's own tree that `from` is in: the linked worktree
 * when `from` is in one of the root's repository (a one-repository project: its
 * root is the main checkout, whatever worktree the config is read from), else
 * the root. What a tool writes or judges of the project's tracked files (the
 * vendored tools, CLAUDE.md, .claude/settings.json) is read there, never at
 * `root`: that would be the main checkout. A project whose root is no
 * repository (the family's) has no worktree of it: the root, unchanged.
 */
export function projectTree(from: string = process.cwd()): string {
  const root = loadConfig(from).root;
  const own = linkedWorktree(from);
  const home = own && mainCheckout(own.top);
  return own && home && realpath(home) === realpath(root) ? own.top : root;
}

/**
 * The config of the tree `from` is in, for what is written into that tree: its
 * own harness.toml when it is a linked worktree of the root's repository and
 * carries one (a branch may change a switch or the tools folder, and its
 * CLAUDE.md is rendered from its own), else the shared config. Only the
 * switches and names are the tree's: the board, the lock and the stamps stay
 * the shared one's (`loadConfig`), and its `root` and paths are the tree's.
 */
export function treeConfig(from: string = process.cwd()): Config {
  const shared = loadConfig(from);
  const tree = projectTree(from);
  const file = join(tree, CONFIG_FILE);
  return tree === shared.root || !existsSync(file) ? shared : parseConfig(tree, readToml(file, tree));
}

/** The harness's tools folder in the tree `from` is in (a worktree's own copy, else the root's). */
export const toolsPath = (from?: string): string => join(projectTree(from), treeConfig(from).toolsDir);

/** The repository's name from any folder in it, a worktree too: the configured one, else the main checkout's folder name. */
export function repoName(cwd: string = process.cwd()): string {
  const main = mainCheckout(cwd);
  const dir = main ?? resolve(cwd);
  try {
    const c = loadConfig(cwd);
    const hit = c.repos.find((r) => realpath(resolve(c.root, r.path)) === realpath(dir));
    if (hit) return hit.name;
  } catch {}
  return basename(dir);
}

/** A tool of the harness as a command to type from the root, `bun addon-kit/board.ts` where the tools are vendored there. */
export const toolCmd = (tool: string, from?: string) => `bun ${loadConfig(from).toolsDir}/${tool}.ts`;

/** The configured entry of the repository `dir` is in, if it has one. */
export function repoConf(dir: string): RepoConf | undefined {
  try {
    const c = loadConfig(dir);
    return c.repos.find((r) => realpath(resolve(c.root, r.path)) === realpath(mainCheckout(dir) ?? dir));
  } catch {
    return undefined;
  }
}

/** The check a repository's push is gated on, per the config: its own entry's, else the default. */
export function configuredCheck(dir: string): string | undefined {
  return repoConf(dir)?.check;
}

/** What config.ts check prints for a hook's hint: the repository's own check, else the default where package.json has none. */
function checkHint(dir: string): string | undefined {
  const own = configuredCheck(dir);
  if (own) return own;
  try {
    if (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts?.check) return undefined;
  } catch {}
  return loadConfig(dir).defaults.check;
}

/** A tool as a command to type inside a repository: its path from the repository's folder (`bun ../addon-kit/q.ts` from a family repository). */
export function toolCmdIn(tool: string, repo: string): string {
  const c = loadConfig();
  const rel = relative(repoDir(repo), join(c.root, c.toolsDir)) || ".";
  return `bun ${rel}/${tool}.ts`;
}

/** The event log's file: HARNESS_EVENTS, "off" for none, else the project's cache folder. */
export function eventsFile(): string | undefined {
  const set = process.env.HARNESS_EVENTS;
  if (set === "off") return undefined;
  if (set) return set;
  try {
    return join(loadConfig().cacheDir, "events.log");
  } catch {
    return undefined;
  }
}

const HOOK_NAMES = ["trailers", "lock", "stamp", "review"] as const;

/**
 * What the git hooks ask: a switch's state, `on` or `off`. A config that can't
 * be read says so on stderr (the hooks let it through to the person) and
 * answers `on`: every gate stays on until the file is mended, never off, and
 * never quietly.
 */
function hookSwitch(name: string | undefined): void {
  if (!(HOOK_NAMES as readonly string[]).includes(name ?? "")) {
    console.error(`config.ts hook: ${name ? `no hook ${JSON.stringify(name)}` : "a hook name"} (${HOOK_NAMES.join(", ")})`);
    process.exit(2);
  }
  try {
    console.log(loadConfig().hooks[name as (typeof HOOK_NAMES)[number]] === false ? "off" : "on");
  } catch (e) {
    console.error(`harness: the config can't be read, so every gate stays on until it is mended:\n  ${(e as Error).message}`);
    console.log("on");
  }
}

if (import.meta.main) {
  const [cmd, arg] = process.argv.slice(2);
  try {
    if (cmd === "root") console.log(projectRoot());
    else if (cmd === "repo-name") console.log(repoName(arg ?? process.cwd()));
    else if (cmd === "hook") hookSwitch(arg);
    else if (cmd === "check") console.log(checkHint(process.cwd()) ?? "");
    else if (cmd === "term") console.log(loadConfig().term);
    else if (cmd === "events-path") console.log(eventsFile() ?? "");
    else if (cmd === "show") console.log(JSON.stringify(loadConfig(), (k, v) => (v instanceof RegExp ? v.source : v), 2));
    else {
      console.error("usage: config.ts root | repo-name [dir] | events-path | show | hook <name>");
      process.exit(2);
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

/**
 * Adopts the harness in a project, in one command, from the harness repository:
 *
 *   bun init.ts [project folder] [--profile light|full] [--name n] [--check "<cmd>"] [--tools dir] [--dry-run] [--dirty] [--section-only]
 *
 * The profile (docs/design.md, "Profiles"): light, the default, for a project where one Claude
 * session writes at a time (no board, no card lock, no review gate: the check stamp, the
 * trailers and the no-kill gates stay); full for one where several write at once (the WoW
 * family). It goes into a new harness.toml as `[project] profile`; an existing file keeps its own.
 *
 * It prints what it writes, then (idempotent: what is there is kept, a second
 * run only brings the copies up to date):
 *   1. harness.toml, with the shape it found (the folder a git repository: one
 *      repository, else the child repositories) and the check it found
 *      (package.json's `check`, else its `test`, else `bun test`)
 *   2. the tools and git hooks, vendored and stamped into <tools dir> (harness-sync.ts)
 *   3. the git hooks installed in each repository (hooks.ts install --all)
 *   4. .claude/settings.json: the asks (push, release, deploy, GitHub and Vercel writes, secrets) merged
 *      into what is there, never replacing a key, except the asks `[asks] skip` in harness.toml names (those are
 *      left out, and taken out if the file has them)
 *   5. .claude/agents/reviewer.md and architect.md, where there are none (one
 *      that is there is kept as it is, and says which marked rules of the template it lacks, and whether
 *      its frontmatter lacks the hook that runs nokill.ts)
 *   6. a "Harness" section in CLAUDE.md between <!-- harness:start --> and
 *      <!-- harness:end --> markers, so a later run replaces only that block
 *      (its text follows the config: `[hooks] lock = false` leaves the lock out of
 *      it, `[session] worktrees = true` adds the worktree rules, `[session] decisions
 *      = "child"` leaves the questions and the go in the child)
 *   7. .gitignore: .harness/ and .cache/
 * Commits nothing: review the diff. --dirty is harness-sync.ts's trial copy.
 * Run in a linked worktree of the project, it adopts that worktree's own files
 * (its copies, CLAUDE.md, settings), never the main checkout's, and leaves the
 * hooks to the main checkout.
 * --section-only does step 6 alone, for a folder that already has its harness.toml
 * (the WoW family's root, no repository, tools vendored elsewhere).
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { sync } from "./harness-sync";
import { type Config, type Profile, linkedWorktree, parseConfig, projectTree, readToml, treeConfig } from "./config";

const SRC = dirname(new URL(import.meta.url).pathname);
const read = (p: string) => readFileSync(p, "utf8");

type Opts = { dir: string; name?: string; check?: string; tools: string; profile: Profile; profileSet: boolean; dry: boolean; dirty: boolean; section: boolean };

export const USAGE = 'usage: bun init.ts [project folder] [--profile light|full] [--name n] [--check "<cmd>"] [--tools dir] [--dry-run] [--dirty] [--section-only]';

export function parseArgs(argv: string[]): Opts | string {
  const o: Opts = { dir: process.cwd(), tools: "harness", profile: "light", profileSet: false, dry: false, dirty: false, section: false };
  let dirSet = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") o.dry = true;
    else if (a === "--dirty") o.dirty = true;
    else if (a === "--section-only") o.section = true;
    else if (a === "--name" || a === "--check" || a === "--tools" || a === "--profile") {
      const v = argv[++i];
      if (!v) return `${a} takes a value`;
      if (a === "--profile") {
        if (v !== "light" && v !== "full") return `--profile is light or full, not ${v}`;
        (o.profile = v), (o.profileSet = true);
      } else if (a === "--name") o.name = v;
      else if (a === "--check") o.check = v;
      else o.tools = v;
    } else if (a.startsWith("--")) return `unknown option ${a}`;
    else if (dirSet) return "one project folder only";
    else (o.dir = resolve(a)), (dirSet = true);
  }
  if (o.section && o.profileSet) return "--section-only renders the profile harness.toml names: change [project] profile there";
  return o;
}

/** The check a project runs: package.json's check, else its test, else bun test. */
export function detectCheck(dir: string): string {
  try {
    const scripts = JSON.parse(read(join(dir, "package.json"))).scripts ?? {};
    if (scripts.check) return "bun run check";
    if (scripts.test) return "bun run test";
  } catch {}
  return "bun test";
}

export function renderToml(name: string, check: string, tools: string, profile: Profile = "full"): string {
  const head = `# The harness's config (docs: harness/docs/design.md in the harness repository).
[project]
name = "${name}"
${profile === "light" ? `profile = "light"   # one Claude session writes at a time: no board, no card lock, no review gate\n` : ""}
[tools]
dir = "${tools}"

[defaults]
check = "${check}"
rules = "CLAUDE.md"
`;
  if (profile === "light")
    return `${head}
# [hooks]           # what the light profile runs; set one to change it
# trailers = true   # refuse AI co-author / "generated with" trailers
# stamp    = true   # a push wants a passing check on the tree
# lock     = false  # true: a Claude session's commit wants its running card (the full profile)
# review   = false  # true: a push wants a recorded review (the full profile)
`;
  return `${head}
# [hooks]
# trailers = true   # refuse AI co-author / "generated with" trailers
# lock     = true   # a Claude session's commit wants its running card
# stamp    = true   # a push wants a passing check on the tree
# review   = true   # a push wants a recorded review
# A project whose every child session works in a git worktree of its own sets lock = false
# (nothing is shared to queue for) and:
# [session]
# worktrees = true
# A child asks the user nothing, it sends each question to its opener, which leads. To have
# the user answer each child in its own session instead:
# decisions = "child"
`;
}

/** The switches a template's blocks follow: `lock` is `[hooks] lock`, `worktrees` is `[session] worktrees`, `opener` is `[session] decisions = "opener"` (the default), `light` is `[project] profile = "light"`. */
export type Flags = { lock: boolean; worktrees: boolean; opener: boolean; light: boolean };
/** The defaults a project's config switches: the lock, every child in the one shared checkout, the decisions in the opener, the full profile. */
export const DEFAULT_FLAGS: Flags = { lock: true, worktrees: false, opener: true, light: false };
export const flagsOf = (c: Pick<Config, "hooks" | "session" | "profile">): Flags => ({ lock: c.hooks.lock, worktrees: c.session.worktrees, opener: c.session.decisions === "opener", light: c.profile === "light" });

const BLOCK = /^\{\{([#^])(\w+)\}\}\n([\s\S]*?)^\{\{\/\2\}\}\n/gm;
/**
 * A template filled in: its `{{#name}}…{{/name}}` blocks kept when that switch is on (`{{^name}}` when off),
 * each marker alone on its line and gone with it, then {{TOOLS}} and {{RULES}}. A block may hold blocks of
 * other switches (the outer one is settled first, then what it kept), never one of its own name.
 */
export function fill(text: string, tools: string, rules: string, flags: Flags = DEFAULT_FLAGS): string {
  let kept = text;
  for (let prev = ""; prev !== kept; ) {
    prev = kept;
    kept = kept.replace(BLOCK, (_m, kind: string, name: string, body: string) => {
      if (!(name in flags)) throw new Error(`the template has a block for ${name}, which is no switch (${Object.keys(flags).join(", ")})`);
      return flags[name as keyof Flags] === (kind === "#") ? body : "";
    });
  }
  const stray = kept.match(/^\{\{[#^/]\w+\}\}$/m);
  if (stray) throw new Error(`the template has a block marker ${stray[0]} with no match (or a block inside one of its own name)`);
  return kept.replaceAll("{{TOOLS}}", tools).replaceAll("{{RULES}}", rules);
}

/** The helpers init writes into .claude/agents/, each from templates/agents/<name>.md. */
export const AGENTS = ["reviewer", "architect"];
/** A rule a template's block carries, marked on a line of its own: `<!-- harness:rule bash -->`. */
const RULE_MARK = /<!--\s*harness:rule\s+([\w-]+)\s*-->/g;
export const ruleNames = (text: string): string[] => [...text.matchAll(RULE_MARK)].map((m) => m[1]);

/**
 * The rules the template of an agent has that a project's copy lacks, by their marks. A copy is the project's
 * (init keeps it), so only the mark is judged, never the words: it may reword the block as it likes.
 */
export function lackedRules(agent: string, copy: string): string[] {
  const have = new Set(ruleNames(copy));
  return ruleNames(read(join(SRC, "templates", "agents", `${agent}.md`))).filter((r) => !have.has(r));
}

/** The line that says what a kept agent copy lacks (init's "kept" line and doctor's problem both end in it). */
export const lackedSay = (agent: string, lacks: string[]): string =>
  `lacks the template's ${lacks.length > 1 ? "rules" : "rule"} marked ${lacks.map((r) => `<!-- harness:rule ${r} -->`).join(", ")}: add ${lacks.length > 1 ? "each block" : "the block"} from templates/agents/${agent}.md in the harness repository (reword it, keep the mark)`;

/** The frontmatter of an agent file (between its first two --- lines), or undefined when it has none. */
export const frontmatter = (text: string): string | undefined => text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];

/** Whether a hook's `matcher` covers the Bash tool: none, "" or "*" cover every tool, anything else is a pattern matched against the whole tool name (`Bash`, `Bash|Edit`, `.*`). */
const matchesBash = (matcher: unknown): boolean => {
  const m = matcher === undefined || matcher === null ? "" : String(matcher);
  if (m === "" || m === "*") return true;
  try {
    return new RegExp(`^(?:${m})$`).test("Bash");
  } catch {
    return /\bBash\b/.test(m);
  }
};

/**
 * Why an agent copy's no-kill gate isn't there, or undefined when it is: a PreToolUse hook on Bash in its frontmatter
 * whose command runs nokill.ts and ends in `|| exit 2` (judged by those alone, never the command's other words), and, given the project's
 * `tree`, the nokill.ts it names is in it (a hook that points where there is no file refuses every Bash call of the helper).
 */
export function lackedGate(copy: string, tree?: string): string | undefined {
  const front = frontmatter(copy);
  let command: string | undefined;
  try {
    const found = front === undefined ? undefined : (Bun.YAML.parse(front) as { hooks?: { PreToolUse?: { matcher?: unknown; hooks?: { type?: unknown; command?: unknown }[] }[] } } | null);
    for (const e of found?.hooks?.PreToolUse ?? []) {
      if (!matchesBash(e?.matcher)) continue;
      for (const h of e.hooks ?? []) if (h?.type === "command" && /\bnokill\.ts\b/.test(String(h.command))) command ??= String(h.command);
    }
  } catch {
    return "its frontmatter can't be read as YAML, so Claude Code can't read the hook in it either";
  }
  if (!command) return "its frontmatter has no PreToolUse hook on Bash that runs nokill.ts (the gate behind the bash rule)";
  // (a hook that exits 127 or 1 when bun or the file is missing lets the call through: only `|| exit 2` turns that into a refusal)
  if (!/\|\|\s*exit\s+2\b/.test(command)) return "its hook runs nokill.ts but isn't fail-closed (no `|| exit 2` after the command), so a missing bun or a missing file exits 127 or 1 and the call runs ungated";
  const rel = command.match(/\$\{?CLAUDE_PROJECT_DIR\}?"?\/([^\s"']*nokill\.ts)/)?.[1];
  if (tree && rel && !existsSync(join(tree, rel))) return `its hook runs ${rel}, which this project doesn't have, so every Bash call of the helper is refused until it does (harness-sync.ts copies it)`;
  return undefined;
}

/** The line that says a kept agent copy has no gate: what to add, from where. */
export const gateSay = (agent: string, why: string): string => `${why}: add the \`hooks:\` block of templates/agents/${agent}.md in the harness repository to its frontmatter (its {{TOOLS}} is the project's tools dir)`;

/** The Harness section a project's config renders. */
export const renderSection = (c: Pick<Config, "toolsDir" | "defaults" | "hooks" | "session" | "profile">): string =>
  fill(read(join(SRC, "templates", "rules-section.md")), c.toolsDir, c.defaults.rules, flagsOf(c));
const START = "<!-- harness:start -->";
const END = "<!-- harness:end -->";

/** CLAUDE.md with the harness section put in, or replaced between its markers. */
export function withSection(current: string | undefined, section: string): string {
  const block = `${START}\n\n${section.trimEnd()}\n\n${END}\n`; // blank lines inside the markers: Markdown formatters (Prettier) put them there
  if (current === undefined) return block;
  const a = current.indexOf(START);
  const b = current.indexOf(END);
  if (a >= 0 && b > a) return current.slice(0, a) + block + current.slice(b + END.length).replace(/^\n/, "");
  return `${current.trimEnd()}\n\n${block}`;
}

/**
 * settings.json with the asks merged in (existing entries and every other key kept), except the ones `skip` names
 * (`[asks] skip`): those are not merged, and are taken out of the list when it holds them, so the config is the one
 * truth about which asks a project carries.
 */
export function withAsks(current: Record<string, any> | undefined, asks: string[], skip: string[] = []): Record<string, any> {
  const out = { ...(current ?? {}) };
  const perms = { ...(out.permissions ?? {}) };
  const ask: string[] = Array.isArray(perms.ask) ? perms.ask.filter((a: string) => !skip.includes(a)) : [];
  for (const a of asks) if (!skip.includes(a) && !ask.includes(a)) ask.push(a);
  out.permissions = { ...perms, ask };
  return out;
}

/** A hook entry of settings.json: a matcher and its commands. */
export type HookGroup = { matcher?: string; hooks: { type: string; command: string }[] };
/** The session's no-kill gate, among a settings file's hooks: a command that runs nokill.ts with --session. */
export const SESSION_GATE = /\bnokill\.ts\b["']?\s+--session\b/;
const gateHook = (h: any): boolean => h?.type === "command" && SESSION_GATE.test(String(h?.command ?? ""));

/** The session's no-kill gate as templates/settings-hooks.json has it, its {{TOOLS}} the project's tools dir: the PreToolUse groups init merges into .claude/settings.json. */
export function sessionGate(tools: string): HookGroup[] {
  const t = JSON.parse(read(join(SRC, "templates", "settings-hooks.json"))) as { PreToolUse: HookGroup[] };
  return t.PreToolUse.map((g) => ({ ...g, hooks: g.hooks.map((h) => ({ ...h, command: h.command.replaceAll("{{TOOLS}}", tools) })) }));
}

/**
 * settings.json with the session's no-kill gate in its hooks (every other key, hook and event kept): the template's
 * group when no gate is there, the gate replaced (taken out wherever it sits, the template's group added last) when
 * the one there isn't the template's. A file that has it exactly comes back as it was.
 */
export function withHooks(current: Record<string, any> | undefined, gate: HookGroup[]): Record<string, any> {
  const hooks = current?.hooks;
  if (hooks !== undefined && (hooks === null || typeof hooks !== "object" || Array.isArray(hooks))) throw new Error("its hooks aren't an object (Claude Code's settings shape): fix the file by hand, init writes nothing into it");
  if (hooks?.PreToolUse !== undefined && !Array.isArray(hooks.PreToolUse)) throw new Error("its hooks.PreToolUse isn't a list (Claude Code's settings shape): fix the file by hand, init writes nothing into it");
  const pre: any[] = Array.isArray(current?.hooks?.PreToolUse) ? current!.hooks.PreToolUse : [];
  const have = pre.flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks.filter(gateHook).map((h: any) => ({ matcher: g.matcher, command: h.command })) : []));
  const want = gate.flatMap((g) => g.hooks.map((h) => ({ matcher: g.matcher, command: h.command })));
  if (JSON.stringify(have) === JSON.stringify(want)) return current ?? {};
  const kept = pre.map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h: any) => !gateHook(h)) } : g)).filter((g) => !Array.isArray(g?.hooks) || g.hooks.length);
  const out = { ...(current ?? {}) };
  out.hooks = { ...(out.hooks ?? {}), PreToolUse: [...kept, ...gate] };
  return out;
}

/**
 * Why a project's .claude/settings.json has no working session gate, or undefined when it has the template's: none
 * there, one that isn't the template's (init replaces it), or one that runs a nokill.ts the tree lacks.
 */
export function lackedSessionGate(settings: Record<string, any> | undefined, tools: string, tree?: string): string | undefined {
  const gate = sessionGate(tools);
  let merged: Record<string, any>;
  try {
    merged = withHooks(settings, gate);
  } catch (error) {
    return (error as Error).message;
  }
  if (merged === (settings ?? {})) {
    const rel = gate[0]?.hooks[0]?.command.match(/\$\{?CLAUDE_PROJECT_DIR\}?"?\/([^\s"']*nokill\.ts)/)?.[1];
    return tree && rel && !existsSync(join(tree, rel)) ? `its session no-kill gate runs ${rel}, which this project doesn't have (harness-sync.ts copies it)` : undefined;
  }
  const pre: any[] = Array.isArray(settings?.hooks?.PreToolUse) ? settings!.hooks.PreToolUse : [];
  return pre.some((g) => Array.isArray(g?.hooks) && g.hooks.some(gateHook))
    ? "its session no-kill gate isn't the template's (templates/settings-hooks.json): bun init.ts replaces it"
    : "no session no-kill gate (a PreToolUse hook running nokill.ts --session): bun init.ts writes it";
}

/**
 * The asks a project's harness.toml leaves out, `[asks] skip = ["Bash(git push *)", …]`: exact strings of
 * templates/settings-asks.json. A project whose branch protection or review stands in for one of the harness's
 * asks says so here, in one place, where `init.ts` and `doctor.ts` both read it. It is read here and not in
 * config.ts on purpose: only these two (neither is vendored) need it, so a project's copy of config.ts, and the
 * copies' stamps, don't move for it. A typo (not a list of strings) is an error, never an empty list.
 */
export function askSkip(raw: Record<string, unknown>): string[] | { error: string } {
  const asks = raw.asks;
  if (asks === undefined) return [];
  const skip = asks && typeof asks === "object" && !Array.isArray(asks) ? (asks as Record<string, unknown>).skip : undefined;
  if (skip === undefined) return [];
  if (!Array.isArray(skip) || skip.some((s) => typeof s !== "string" || !s)) return { error: `harness.toml: [asks] skip is a list of the template's ask strings, not ${JSON.stringify(skip)}` };
  return skip as string[];
}

export function withIgnore(current: string | undefined, lines: string[]): string {
  const have = new Set((current ?? "").split("\n").map((l) => l.trim()));
  const add = lines.filter((l) => !have.has(l));
  if (!add.length) return current ?? "";
  const head = current ? `${current.replace(/\n*$/, "\n")}\n` : "";
  return `${head}# the harness's local state\n${add.join("\n")}\n`;
}

if (import.meta.main) {
  const o = parseArgs(process.argv.slice(2));
  if (typeof o === "string") {
    console.error(`init: ${o}\n${USAGE}`);
    process.exit(2);
  }
  if (!existsSync(o.dir)) {
    console.error(`init: ${o.dir} is no folder`);
    process.exit(2);
  }
  const say = (m: string) => console.log(o.dry ? `would ${m}` : m);
  const put = (rel: string, text: string) => {
    const path = join(o.dir, rel);
    if (!o.dry) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
  };
  if (o.section) {
    if (!existsSync(join(o.dir, "harness.toml"))) {
      console.error("init: --section-only wants an existing harness.toml");
      process.exit(2);
    }
    const c = treeConfig(resolve(o.dir));
    // (a linked worktree of the project is its own tree: its CLAUDE.md is the one written)
    if (realpathSync(projectTree(resolve(o.dir))) !== realpathSync(resolve(o.dir))) {
      console.error(`init: the config found is ${c.root}'s, not ${resolve(o.dir)}'s (HARNESS_ROOT or WOW_ADDONS_ROOT set?)`);
      process.exit(2);
    }
    const path = join(o.dir, "CLAUDE.md");
    const next = withSection(existsSync(path) ? read(path) : undefined, renderSection(c));
    if (existsSync(path) && next === read(path)) console.log("CLAUDE.md: the harness section is current");
    else {
      say("put the Harness section into CLAUDE.md");
      put("CLAUDE.md", next);
    }
    process.exit(0);
  }
  const name = o.name ?? basename(o.dir);
  const check = o.check ?? detectCheck(o.dir);
  const tomlPath = join(o.dir, "harness.toml");

  // 1. the config
  const fresh = renderToml(name, check, o.tools, o.profile);
  if (existsSync(tomlPath)) console.log("harness.toml: kept");
  else {
    say(`write harness.toml (project ${name}, profile ${o.profile}, check "${check}", tools in ${o.tools}/)`);
    put("harness.toml", fresh);
  }
  // (the merged file: an include's switches count as the project's own)
  const conf = parseConfig(resolve(o.dir), existsSync(tomlPath) ? readToml(tomlPath, resolve(o.dir)) : (Bun.TOML.parse(fresh) as any));
  if (existsSync(tomlPath) && o.profileSet && conf.profile !== o.profile) console.log(`profile: harness.toml says ${conf.profile}, kept (--profile only shapes a new file: change [project] profile, then run again)`);
  const tools = conf.toolsDir;
  const rules = conf.defaults.rules;
  console.log(`shape: ${existsSync(join(o.dir, ".git")) ? "one repository" : `${conf.repos.length} repositories under the folder`} (${conf.repos.map((r) => r.name).join(", ") || "none yet"})`);

  // 2. the copies
  if (o.dry) console.log(`would vendor the tools and git hooks into ${tools}/`);
  else {
    const res = sync(o.dir, o.dirty);
    if ("error" in res) {
      console.error(`init: ${res.error}`);
      process.exit(1);
    }
    console.log(`${tools}/: ${res.length ? `${res.length} files written` : "the copies are current"}`);
  }

  // 3. the hooks (core.hooksPath is the repository's, every worktree's: never set from a worktree)
  if (linkedWorktree(o.dir)) console.log(`hooks: not installed from a linked worktree (core.hooksPath is shared by all of them): from the main checkout, bun ${tools}/hooks.ts install --all`);
  else if (o.dry) console.log("would install the git hooks in each repository");
  else {
    const p = Bun.spawnSync(["bun", join(o.dir, tools, "hooks.ts"), "install", "--all"], { cwd: o.dir, env: { ...process.env, HARNESS_ROOT: o.dir } });
    const text = (p.stdout.toString() + p.stderr.toString()).trim();
    console.log(`hooks: ${text || (p.exitCode === 0 ? "installed" : `failed (exit ${p.exitCode})`)}`);
  }

  // 4. permissions
  const asks = JSON.parse(read(join(SRC, "templates", "settings-asks.json"))) as string[];
  const settingsPath = join(o.dir, ".claude", "settings.json");
  const settings = existsSync(settingsPath) ? JSON.parse(read(settingsPath)) : undefined;
  const skipped = askSkip(existsSync(tomlPath) ? readToml(tomlPath, resolve(o.dir)) : {});
  if ("error" in skipped) {
    console.error(`init: ${skipped.error}`);
    process.exit(1);
  }
  const asked = withAsks(settings, asks, skipped);
  const left = asks.filter((a) => !skipped.includes(a)).length;
  const have: string[] = Array.isArray(settings?.permissions?.ask) ? settings.permissions.ask : [];
  const dropped = skipped.filter((a) => have.includes(a));
  if (JSON.stringify(asked) === JSON.stringify(settings)) console.log(`.claude/settings.json: the asks are there${skipped.length ? ` (${skipped.length} left out by [asks] skip)` : ""}`);
  else say(`merge ${left} asks (push, release, deploy, GitHub and Vercel writes, secrets) into .claude/settings.json${dropped.length ? `, and take out the ${dropped.length} that [asks] skip names` : ""}`);
  // (the session's no-kill gate: a PreToolUse hook on Bash running the project's nokill.ts --session)
  let gated: Record<string, any>;
  try {
    gated = withHooks(asked, sessionGate(tools));
  } catch (error) {
    console.error(`init: .claude/settings.json: ${(error as Error).message}`);
    process.exit(1);
  }
  if (gated === asked) console.log(".claude/settings.json: the session no-kill gate is there");
  else say(`${lackedSessionGate(asked, tools)?.includes("isn't the template's") ? "replace" : "add"} the session no-kill gate (a PreToolUse hook on Bash running ${tools}/nokill.ts --session) in .claude/settings.json`);
  if (JSON.stringify(gated) !== JSON.stringify(settings)) put(".claude/settings.json", JSON.stringify(gated, null, 2) + "\n");

  // 5. the helpers
  for (const agent of AGENTS) {
    const rel = join(".claude", "agents", `${agent}.md`);
    if (existsSync(join(o.dir, rel))) {
      const copy = read(join(o.dir, rel));
      const lacks = lackedRules(agent, copy);
      const gate = lackedGate(copy, o.dir);
      const says = [...(lacks.length ? [lackedSay(agent, lacks)] : []), ...(gate ? [gateSay(agent, gate)] : [])];
      console.log(`${rel}: kept${says.length ? ` (${says.join("; ")})` : ""}`);
    } else {
      say(`write ${rel}`);
      put(rel, fill(read(join(SRC, "templates", "agents", `${agent}.md`)), tools, rules, flagsOf(conf)));
    }
  }

  // 6. the rules section
  const claudePath = join(o.dir, "CLAUDE.md");
  const claude = withSection(existsSync(claudePath) ? read(claudePath) : undefined, renderSection(conf));
  if (existsSync(claudePath) && claude === read(claudePath)) console.log("CLAUDE.md: the harness section is current");
  else {
    say("put the Harness section into CLAUDE.md");
    put("CLAUDE.md", claude);
  }

  // 7. the ignore file
  const ignorePath = join(o.dir, ".gitignore");
  const ignore = withIgnore(existsSync(ignorePath) ? read(ignorePath) : undefined, [".harness/", ".cache/"]);
  if (existsSync(ignorePath) && ignore === read(ignorePath)) console.log(".gitignore: current");
  else {
    say("ignore .harness/ and .cache/ in .gitignore");
    put(".gitignore", ignore);
  }

  const first = conf.repos[0]?.name ?? name;
  const next = conf.profile === "light" ? `The light profile: no card to open. Before a push, the check:\n  bun ${tools}/q.ts check -- ${conf.defaults.check ?? check}` : `Your first write in a session is its card:\n  bun ${tools}/board.ts add ${first} "<title>" --repos ${first}`;
  console.log(`\nDone${o.dry ? " (a dry run: nothing written)" : ""}. Nothing is committed: read the diff.\n${next}`);
}

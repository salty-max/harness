// templates/settings-asks.json against the commands that must ask and the reads that must not, and
// doctor.ts's check that a project carries them (bun test).
// The matcher approximates Claude Code's own (code.claude.com/docs/en/permissions, read 15 November 2026):
// a `*` matches any text, spaces too; a command splits on && || ; | |& & and newlines outside quotes, and
// the bodies of $(…) and backticks are commands too; leading VAR=x assignments and the wrappers timeout,
// time, nice, nohup, stdbuf, command, builtin, noglob and a bare xargs come off first; an ask applies when
// any part matches. Not modelled: Claude Code's real parser (heredocs, functions, case), so a pass here
// says the patterns are right for the forms below, not that Claude Code behaves the same on every input.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asksProblems, missingAsks, problems } from "./doctor";
import { askSkip, withAsks } from "./init";

const ASKS = JSON.parse(readFileSync(join(import.meta.dir, "templates", "settings-asks.json"), "utf8")) as string[];

/** The parts of a command a rule is matched against. */
export function parts(command: string): string[] {
  const out: string[] = [];
  const nested: string[] = [];
  let cur = "";
  let quote = "";
  for (let i = 0; i < command.length; ) {
    const c = command[i]!;
    if (quote) {
      if (c === "\\" && quote === '"' && i + 1 < command.length) {
        cur += command.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === quote) quote = "";
      cur += c;
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      cur += c;
      i++;
      continue;
    }
    if (c === "\\" && i + 1 < command.length) {
      cur += command.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (command.startsWith("$(", i)) {
      let depth = 1;
      let j = i + 2;
      for (; j < command.length && depth; j++) depth += command[j] === "(" ? 1 : command[j] === ")" ? -1 : 0;
      nested.push(command.slice(i + 2, j - 1));
      cur += command.slice(i, j);
      i = j;
      continue;
    }
    if (c === "`") {
      const j = command.indexOf("`", i + 1);
      if (j > 0) {
        nested.push(command.slice(i + 1, j));
        cur += command.slice(i, j + 1);
        i = j + 1;
        continue;
      }
    }
    const op = ["&&", "||", "|&", ";", "|", "&", "\n"].find(
      (o) => command.startsWith(o, i) && !(o === "&" && (/[<>]/.test(command[i - 1] ?? "") || command[i + 1] === ">")),
    );
    if (op) {
      out.push(cur);
      cur = "";
      i += op.length;
      continue;
    }
    cur += c;
    i++;
  }
  out.push(cur);
  const count = (s: string, ch: string) => s.split(ch).length - 1;
  const unwrap = (p: string) => {
    // a subshell's or a group's own brackets come off, a $( … )'s stay
    while (/^[({]/.test(p) && count(p, p[0]!) > count(p, p[0] === "(" ? ")" : "}")) p = p.slice(1).trim();
    while (/[)}]$/.test(p) && count(p, p.at(-1)!) > count(p, p.at(-1) === ")" ? "(" : "{")) p = p.slice(0, -1).trim();
    return p;
  };
  const cleaned = out
    .map((p) => unwrap(p.trim()))
    .map((p) => p.replace(/^(?:then|do|else|if|while|!)\s+/, "").trim())
    .filter(Boolean);
  return [...cleaned, ...nested.flatMap(parts)];
}

const WRAPPER =
  /^(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+|timeout\s+(?:-\S+\s+)*\S+\s+|time\s+|nice\s+(?:-n\s*\S+\s+|-\d+\s+)?|nohup\s+|stdbuf\s+(?:-\S+\s+)*|command\s+(?!-v)|builtin\s+|noglob\s+|xargs\s+(?!-))/;

function bare(part: string): string {
  for (let m = WRAPPER.exec(part); m; m = WRAPPER.exec(part)) part = part.slice(m[0].length);
  return part;
}

function matches(rule: string, part: string): boolean {
  const pattern = rule.slice("Bash(".length, -1);
  if (!pattern.includes("*")) return part === pattern;
  if (pattern.endsWith(" *") && pattern.split("*").length === 2 && part === pattern.slice(0, -2)) return true;
  const rx = new RegExp(`^${pattern.split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "s");
  return rx.test(part);
}

/** The rules a command trips. */
export function asked(rules: string[], command: string): string[] {
  const hit = new Set<string>();
  for (const p of parts(command)) for (const r of rules) if (matches(r, bare(p)) || matches(r, p)) hit.add(r);
  return [...hit];
}

const MUST_ASK = [
  // past the hooks
  "git commit --no-verify -m x",
  "git push --no-verify origin main",
  "git -C api push --no-verify",
  "git -c core.hooksPath=/dev/null commit -m x",
  "git config --unset core.hooksPath",
  // a repository gone, and the token that gets past every gh rule
  "gh repo delete owner/repo --yes",
  'curl -s -X PUT -H "Authorization: Bearer $(gh auth token)" https://api.github.com/repos/owner/repo/pulls/1/merge',
  // production by hand
  "vercel --prod",
  "vercel somefolder --prod",
  "npx vercel --prod --yes",
  "cd web && vercel --prod --yes 2>&1 | tail -5",
  "timeout 300 vercel deploy --prod",
  "echo $(vercel deploy --prod)",
  // a deployment, a project, a variable or stored files gone
  "vercel remove dpl_123 --yes",
  "vercel env rm TAG production --yes",
  "npx vercel env rm TAG production --yes",
  "vercel env remove TAG production",
  "vercel project rm web --yes",
  "vercel projects remove web",
  "vercel blob del a.json",
  "vercel blob delete-store store_abc --yes",
  "vercel blob empty-store",
];

const MUST_NOT_ASK = [
  // what the owner's yes in the conversation already covers
  "git push origin main",
  "git -C api push -q",
  "gh release create v1.0.0",
  "gh pr merge 3 --squash",
  "gh workflow run release.yml",
  "gh run rerun 123 --failed",
  "gh repo create owner/repo --private",
  "gh api -X PUT repos/owner/repo/pulls/12/merge",
  "gh secret set X",
  "vercel deploy",
  "vercel link --yes --project web",
  "printf v | vercel env add TAG preview",
  // forms the short list lets through (docs/design.md, "What the template asks for")
  "npx vercel@latest --prod --yes",
  "vercel rm web --safe --yes",
  "gh -R owner/repo repo delete --yes",
  // reads
  "gh pr list -R owner/repo --json number,title",
  "gh pr view 12 -R owner/repo --json files",
  "gh pr checks 12",
  "gh pr diff 12",
  "gh run list -R owner/repo --limit 5",
  "gh run view 123 --log-failed",
  "gh run watch 123 --exit-status",
  "gh secret list -R owner/repo",
  "gh variable list",
  "gh repo view owner/repo --json visibility",
  "gh auth status",
  "gh api rate_limit",
  "gh api user --jq .login",
  "gh api repos/owner/repo/compare/main...abc --jq .behind_by",
  "gh api repos/owner/repo/vulnerability-alerts -i",
  "gh api repos/owner/repo/actions/runs --paginate --jq '.workflow_runs[].id'",
  "gh api 'repos/owner/repo/commits?per_page=5' -q '.[].sha'",
  "gh api repos/owner/repo/contents/README.md -H 'Accept: application/vnd.github.raw'",
  "gh api repos/owner/repo/pulls/7/files --jq '.[].filename' | grep -F data/",
  "gh api repos/owner/repo-forever/releases/latest --jq .tag_name",
  "vercel api /v2/user",
  "vercel api /v9/projects/web --scope team --raw",
  'vercel api "/v6/deployments?projectId=x&limit=1" --scope team',
  "vercel ls",
  "vercel ls web --scope team 2>&1 | head -8",
  "vercel ls --environment production",
  "vercel inspect https://web-abc-team.vercel.app --wait --timeout 5m",
  "vercel logs web.example.com --since 10m",
  "vercel env ls production",
  "vercel env pull /tmp/x.env --environment=production",
  "vercel pull --environment=production",
  "vercel whoami",
  "vercel teams ls",
  "vercel project ls",
  "vercel projects ls",
  "vercel project inspect web",
  "vercel blob list --prefix a/",
  "vercel blob get a.json",
  "vercel blob list-stores",
  "vercel crons ls",
  "vercel help",
  "vercel curl /api/health --deployment x.vercel.app",
  "cat web/.vercel/project.json",
  "ls web/.vercel 2>/dev/null",
  "bun run build:vercel 2>&1 | tail -6",
  "bun build src/vercel.ts --target=node --format=esm",
  'git commit -qm "feat(web): visits counted (vercel web analytics)"',
  "curl -s https://web.vercel.app/api/health",
];

/** Three asks of the template, for a project that leaves them out. */
const SKIP = ["Bash(gh repo delete *)", "Bash(*vercel env rm*)", "Bash(*vercel env remove*)"];

describe("the template's asks", () => {
  test("what cannot be undone, or gets past the hooks, asks", () => {
    expect(MUST_ASK.filter((c) => asked(ASKS, c).length === 0)).toEqual([]);
  });

  test("a push, a merge, a release and the reads never ask", () => {
    expect(MUST_NOT_ASK.map((c) => [c, asked(ASKS, c)]).filter(([, r]) => r!.length)).toEqual([]);
  });

  test("every rule is a Bash rule, each once", () => {
    for (const r of ASKS) expect(r).toMatch(/^Bash\(.+\)$/);
    expect(new Set(ASKS).size).toBe(ASKS.length);
  });

  test("doctor names the template's asks a project lacks, and none once init has merged them", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "asks-test-")));
    expect(missingAsks(root)[0]).toContain("not there");
    mkdirSync(join(root, ".claude"));
    const file = join(root, ".claude", "settings.json");
    writeFileSync(file, JSON.stringify({ permissions: { ask: [ASKS[0]] } }));
    expect(missingAsks(root)[0]).toContain(`${ASKS.length - 1} of the template's asks missing`);
    writeFileSync(file, JSON.stringify(withAsks({ model: "opus" }, ASKS)));
    expect(missingAsks(root)).toEqual([]);
  });

  test("[asks] skip leaves the named asks out of the merge and takes them out of a file that has them", () => {
    const skip = [...SKIP];
    const merged = withAsks({ model: "opus", permissions: { allow: ["Bash(ls)"], ask: [SKIP[0], "Bash(my own ask)"] } }, ASKS, skip);
    expect(merged.permissions.ask).toContain("Bash(my own ask)");
    expect(merged.permissions.ask).toContain("Bash(*core.hooksPath*)");
    expect(merged.permissions.ask.filter((a: string) => skip.includes(a))).toEqual([]);
    expect(merged.permissions.ask.length).toBe(ASKS.length - 3 + 1);
    expect(merged.permissions.allow).toEqual(["Bash(ls)"]);
    expect(merged.model).toBe("opus");
    // (a second run changes nothing, and no skip is the old merge)
    expect(withAsks(merged, ASKS, skip)).toEqual(merged);
    expect(withAsks({}, ASKS).permissions.ask).toEqual(ASKS);
  });

  test("askSkip reads the list, and a typo is an error and never an empty list", () => {
    expect(askSkip({})).toEqual([]);
    expect(askSkip({ asks: {} })).toEqual([]);
    expect(askSkip({ asks: { skip: ["Bash(git push *)"] } })).toEqual(["Bash(git push *)"]);
    for (const bad of ["Bash(git push *)", [1], [""], { push: true }, null]) expect(askSkip({ asks: { skip: bad } })).toHaveProperty("error");
  });

  test("doctor: a skipped ask is not missing, and is wrong while it is still in settings.json", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "asks-skip-")));
    mkdirSync(join(root, ".claude"));
    const skip = [...SKIP];
    const toml = (list: string) => writeFileSync(join(root, "harness.toml"), `[asks]\nskip = ${list}\n`);
    const settings = (ask: string[]) => writeFileSync(join(root, ".claude", "settings.json"), JSON.stringify({ permissions: { ask } }));
    toml(JSON.stringify(skip));
    settings(ASKS.filter((a) => !skip.includes(a)));
    expect(asksProblems(root)).toEqual([]);
    // (the template whole, the skipped asks still in it)
    settings(ASKS);
    expect(asksProblems(root)).toEqual([expect.stringContaining("3 of the asks [asks] skip leaves out are still there")]);
    // (a skip naming an ask the template lacks: a typo)
    toml('["Bash(gh repo delete)"]');
    settings(ASKS);
    expect(asksProblems(root).join("\n")).toContain("which the template (templates/settings-asks.json) doesn't have");
    // (not a list, and the template's asks missing as if there were no skip)
    toml('"Bash(gh repo delete *)"');
    settings(ASKS.slice(0, 5));
    expect(asksProblems(root)[0]).toContain("[asks] skip is a list of the template's ask strings");
    expect(asksProblems(root)[1]).toContain("of the template's asks missing");
    // (the table and its key are known to doctor)
    toml(JSON.stringify(skip));
    settings(ASKS.filter((a) => !skip.includes(a)));
    expect(problems(root).filter((l) => l.includes("unknown key"))).toEqual([]);
    writeFileSync(join(root, "harness.toml"), "[asks]\nskp = []\n");
    expect(problems(root).join("\n")).toContain("unknown key skp in [asks] (skip)");
  });

  test("the matcher splits, strips and globs as the docs say", () => {
    expect(parts("cd a && git push; echo $(vercel --prod) | tee x")).toEqual(["cd a", "git push", "echo $(vercel --prod)", "tee x", "vercel --prod"]);
    expect(parts("echo 'a && b' | cat")).toEqual(["echo 'a && b'", "cat"]);
    expect(bare("FOO=1 timeout 30 nice git push")).toBe("git push");
    expect(matches("Bash(ls *)", "ls")).toBe(true);
    expect(matches("Bash(ls *)", "lsof")).toBe(false);
    expect(matches("Bash(vercel)", "vercel ls")).toBe(false);
  });
});

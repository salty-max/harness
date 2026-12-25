# The harness as a plugin: the design

Not built. The harness that runs today is the vendored one (`docs/design.md`); this page is
what the plugin version is, what it leaves out, and how it is tried.

## What it is

One Claude Code plugin, `harness`, installed once and used by every project that opts in.
A project carries no copy of the tools: it has a `harness.toml` of a few lines and its own
rules in its `CLAUDE.md`. The same plugin reaches a session on this computer and a cloud
thread of a Claude Project.

Three principles decide what is in it:

- **It gates Claude, not the owner.** The gates exist in Claude's shell only. A push from the
  owner's own terminal is the owner's decision.
- **Git and the shell judge, never a parser.** A rule is enforced where the thing happens (a
  git hook, a stand-in command), not by reading a command line and guessing what it does.
- **Small, and grown only on evidence.** A piece comes back from the vendored harness when a
  real project misses it. The first version aims at 500 lines of code or fewer, tests apart
  (the vendored tools are about 5,500 in each project).

## What is in it

| Part | What it does |
|---|---|
| `hooks/hooks.json` | One hook, `SessionStart`: in a project that opts in, it sets up the shell and gives the session the rules |
| `githooks/` | `commit-msg` (no AI trailer), `pre-push` (a passing check on what is pushed, no AI trailer in it), and every other hook name, forwarding to the project's own |
| `shims/` | Stand-ins for `pkill`, `killall`, `fuser` and the external `kill`, which refuse (`fuser` only with `-k`) |
| `bin/harness` | The one command: `harness check`, `harness status` |
| `agents/` | `reviewer` and `architect` |
| `skills/` | `init` (a new project, or one to adopt) and `child` (open a task in its own session, see it through) |
| `rules.md` | The session rules, under 10,000 characters: the cap on what a hook may add |

## A project that opts in

```toml
version = 2
check = "sh scripts/check.sh"
# trailers = false     # allow AI trailers in commit messages (refused by default)
```

`version = 2` is the switch. Without that line the plugin does nothing: no variable, no rule,
no message. That is what lets it be installed on a computer whose other projects run the
vendored harness.

## How the gates work

At the start of a session, and again after a resume, a clear or a compaction, the hook writes
to `CLAUDE_ENV_FILE`, the file Claude Code reads before each Bash command:

- **git's hooks folder**, through git's own environment configuration (`GIT_CONFIG_COUNT`,
  `GIT_CONFIG_KEY_n`, `GIT_CONFIG_VALUE_n`, with `core.hooksPath` naming the plugin's
  `githooks/`). It adds to a count already set, never replaces it. Nothing is written in the
  repository, a worktree and a fresh clone are covered with no install step, and a push made
  by a script is judged like one Claude types.
- **the stand-ins' folder**, first in `PATH`.

**The project's own git hooks still run.** `core.hooksPath` replaces the whole folder, so a
hook the plugin does not ship would be skipped without a word. The plugin ships every client
hook name; each does its own work, then runs the project's (its local `core.hooksPath`, husky's
included, else `.git/hooks`) with the same arguments and input.

**The check stamp.** `harness check` runs the project's check, keeps the log in
`.cache/logs/`, prints one verdict line, and on a pass records the tree it ran on under the
repository's common git folder. `pre-push` refuses a commit whose tree has no record. The
stamp's place and name are the vendored harness's.

**Kills.** `pkill`, `killall`, `fuser -k` and `xargs kill` are refused, because they can reach
another session's server. The shell's own `kill <pid>` passes. The word in a document, a
script or a commit message is never looked at. A project's own script that calls `pkill` is
refused too when Claude runs it: it names its process by id instead.

### What gets past them

| Way round | What stands there |
|---|---|
| `git push --no-verify`, `git -c core.hooksPath=…`, unsetting the variables | A rule in `rules.md`; the user's own ask rule on `--no-verify` on this computer; CI |
| `/usr/bin/pkill`, `kill $(lsof -ti:3000)` | A rule in `rules.md` |
| The plugin off, or its folder gone | Nothing local: git ignores a missing hooks folder silently. `harness status` says whether the gates are on, and `rules.md` has a session run it before its first push |
| A pull request merged red | GitHub, where branch protection is available; else the owner, who merges |

These are gates against carelessness, not against intent.

**CI is the gate nobody skips.** `init` writes a workflow that runs the same check on a pull
request, one job, a newer push cancelling the older run. Slow jobs (end-to-end, Lighthouse)
run before a merge, not on each push.

## The rules a session gets

`rules.md` holds what is true in every project, in the present tense and short:

- The opener leads. The owner talks to it alone; a child asks its opener, which answers what
  is already settled and asks the owner the rest.
- A push, a merge, a release and a deploy each need the owner's go. In a Claude Project a
  thread pushes its own branch and opens a pull request without asking; the merge is the go.
- `harness check` before a push; the `reviewer` reads a code change before its commit, one
  round, a second only when the first led to a material change.
- One writer per checkout. Two tasks at once take two worktrees or two cloud threads.
- With a Punaise board, the card is the brief: claimed at the start, its criteria ticked with
  evidence, a handoff at the end.
- Stop only what you started. Report what is not verified as not verified.

What is particular to a project stays in its `CLAUDE.md`, which wins over `rules.md`.

## What it leaves out

| In the vendored harness | Here |
|---|---|
| The board, cards, the card lock | Punaise for the plan; one writer per checkout for safety |
| `session.ts`, opening and closing children from a terminal | The desktop app's sessions, and Claude Projects' threads |
| `packet.ts`, `review.ts`, the recorded review before a push | The `reviewer` helper, by rule |
| `nokill.ts`, `shell.ts` | The stand-ins |
| `outgoing.ts`, `pushes.ts`, the push pane | Nothing: the opener says what a push sends |
| The check queue, `each.ts`, multi-repository groups | Nothing |
| The desktop pane, usage and cost | Its own mod, `pane/`, unchanged |
| Vendored copies, stamps, `harness-sync.ts`, `doctor.ts` | One installed version; `harness status` |
| `light` and `full` profiles | One behaviour |

The WoW family uses the board, the lock and several repositories at once, so it stays on the
vendored harness. The two live side by side in this repository.

## Where it lives, and updates

`plugin/` in this repository, listed by `.claude-plugin/marketplace.json` at its root. The
repository is public, so a Claude account can add it as a marketplace.

- **On this computer** a third-party marketplace does not update by itself: a new version
  arrives when the owner updates it.
- **In the cloud** a session downloads the version the Claude account has. When that moves is
  not verified.
- One version serves every project, so a bad one reaches them all. A release therefore bumps
  the version, passes the plugin's tests, and runs on the dummy project first.

## What is proven

Tested on 25 December 2026 with Claude Code 2.1.358, a probe plugin loaded with
`--plugin-dir`, and a throwaway repository pushing to a local bare one:

| Claim | Result |
|---|---|
| A plugin's `SessionStart` hook gives the session a rule | Holds |
| The environment sets git's hooks folder for Claude's shell; the repository's config stays untouched | Holds |
| `commit-msg` refuses an AI trailer; `pre-push` refuses an unchecked tree, from a script too, and lets a checked one through | Holds |
| The project's own `commit-msg` runs after the plugin's | Holds |
| A project's hook the plugin does not ship | Skipped silently: hence every name is shipped |
| A linked worktree is covered with no install | Holds (with the variables set by hand) |
| `pkill` and `xargs kill` refused, the shell's `kill` of its own job allowed | Holds |
| The gates are still on after a resume and after a change of folder | Holds |
| A helper shipped by the plugin has the same gates and the `harness` command | Holds |

Not verified, each with the probe that settles it:

- The gates after a compaction and a clear: a session taken through each, then
  `harness status`.
- The plugin installed from the marketplace in the desktop app, rather than `--plugin-dir`:
  the dummy project, opened there.
- A plugin's hooks and `CLAUDE_ENV_FILE` in a cloud thread: the cloud trial. If they do not
  work there, the cloud keeps the skills and helpers, and CI is its only gate.
- Punaise's sign-in through its plugin in a cloud thread: the cloud trial.

## The trial: a dummy project

A throwaway repository, `harness-dummy`: a tiny Bun command-line tool with one test, one
check, and a `pre-commit` hook of its own. It carries nothing private and is deleted at the
end.

1. **On this computer.** The plugin from its local marketplace. Pass when, in a real desktop
   session: the rules arrive; the four gates (trailer, unchecked push, `pkill`, forwarding)
   behave as in the table; they still do after a compaction and in a child; a plain edit
   containing the word "kill" is not disturbed; and a project without `version = 2` sees
   nothing.
2. **In the cloud.** The dummy on GitHub, a Claude Project on it, one thread with one small
   task. Pass when the thread reports `harness status`, opens a pull request, and CI runs the
   check. The Punaise plugin is on, and the thread says whether it could read a card.
3. **Verdict.** What failed, what was missed, and whether Marrow is next.

## Moving a real project

One at a time, when no session is working in it: `init` replaces `harness.toml` with the
version 2 file, removes the vendored folder, the no-kill hook in `.claude/settings.json`, the
helpers' copies and the Harness section of `CLAUDE.md`, and unsets the local
`core.hooksPath` (putting husky's back). One commit, so one revert undoes it.

Order: the dummy, Marrow, then 2D6, Lucarne and Punaise. Hundo and Jellycat, which work
through worktrees and pull requests, come last.

## Still open

- Does a review stay a rule, or is it recorded and checked before a push as it is today? The
  design says a rule.
- Does the plugin ever replace the WoW family's harness? Nothing here needs it to.
- The cloud trial needs a GitHub repository, private or public, and access to the Projects
  beta.

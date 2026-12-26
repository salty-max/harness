# Harness, standalone: the design (29 October 2026, draft 2, after the architect's look)

The family's harness (addon-kit: board, q, hooks, packet, review, status, each,
usage, events, session) as a thing any project can adopt in one command. First
customer: the geoguessr web game (one repository, bun, a test command, no
addons, no kit). The WoW family stays the second user and must not change
behaviour. Nothing here is built yet: the user approves this file first.

## 1. What is generic, what is not (grepped, 29 October 2026)

Hard-coded family names are few: `grep` over the tools finds them in `board.ts`
(1: `familyPath("board")`), `packet.ts` (8: wow-data's `card.ts`, Yonder's
riddle files), `review.ts` (2: `repo !== "addon-kit"`, the COPIES regex),
`status.ts` (iCloud test builds, Ravenpost, `gh`), `each.ts` (what an "addon"
and a "kit" repository are), `hooks.ts` and `root.ts` (the family folder is the
one holding `addon-kit/` and `wow-data/`), `session.ts` (the CLAUDE.md path and
`bun addon-kit/board.ts …` in the child's prompt), and the git hooks' wording
("the family's rule") plus `_event`'s `WOW_ADDONS_ROOT`. Everything else is
already generic. Per file:

| File | Verdict | What changes |
|---|---|---|
| `q.ts` | generic | none: it already reads `harness.check` (git config) or `package.json` |
| `events.ts` | generic | log path from config instead of `familyPath` |
| `board.ts` | generic | board dir from config; `repo` names come from config |
| `githooks/*` | generic | messages say the project's name; `_event` finds the root by walking up to `harness.toml`; `pre-commit` takes the repo's name from config, not `basename` |
| `hooks.ts` | generic | repo list from config; hooks folder = the vendored copy's `githooks/` |
| `review.ts` | generic but for the waiver | `DOCS`/`COPIES` regexes move to config (`review.waive`), default = docs only |
| `packet.ts` | generic but for riddle cards | the cards section becomes an extension (`packet.extras`); the family's lives in addon-kit |
| `each.ts` | generic but for "addon"/"kit" | groups come from config (`[groups]`); `--all` and `--only` unchanged |
| `status.ts` | half | the table (ahead/behind, dirty, stamp, hooks, board cards, workflows, PRs) is generic; iCloud builds and Ravenpost are an extension (`status.extras`) |
| `usage.ts` | generic | the transcripts dir is derived from the project root, already so |
| `session.ts` | generic in the `claude --bg` path | prompt text from config (`[session]`); the desktop-only paths stay in addon-kit (see 6) |
| `root.ts` | rewritten | finds `harness.toml`, not the family (see 3). The old `root.ts` stays in addon-kit untouched: the addons carry copies of it for their own scripts |
| `harness.test.ts`, `tools.test.ts`, `session.test.ts`, `usage.test.ts` | move with the tools | the cases that name family folders get fixture names |

Not in the harness, stays in addon-kit: `Kit.lua` and everything the kit syncs,
`preflight.ts`, `release.sh`, `store.ts`, `store-ui.ts`, `sync.ts`,
`regional.ts`, `locales-lib.ts`, `package-lib.ts`, `ids.ts`, `secret.ts`,
`glossary.py`, `subzones.py`, `coldread.ts` (languages), all `wow-*` skills
(`wow-child` among them: the family's addendum to the harness's `child`), `data-scout`, `prose-reader`,
the family's CLAUDE.md rules.

The harness's own prose rules (what it enforces) live in the project's rules
file; the harness has no opinion about them. The reviewer enforces "the rules
file", whatever it is.

## 2. `harness.toml`

At the project root. Every key optional except the file's existence; the
defaults are for a one-repository project.

```toml
[project]
name = "geoguessr"                # used in messages and card ids
profile = "light"                 # "full" (the default: no key) or "light"; init.ts writes light (see "Profiles")

[state]                           # local state, never committed
dir   = ".harness"                # board/, cache/ (events log, opened children) inside
# board = "board"                 # override one piece (the family: board/)
# cache = ".cache/harness"        # (the family keeps its path)

[tools]
dir = "harness"                   # where the vendored copy lives (the family: addon-kit/harness)

[repos]                           # default: the root itself when it is a git repo,
                                  # else every directory under it with a .git
# hearthtale = { path = "hearthtale", check = "bun run check", rules = "CLAUDE.md" }
# any key a repo omits falls back to [defaults]
[defaults]
check = "bun run check"           # the fallback: q.ts takes git config harness.check, then a repo's own check here, then package.json's check, then this
rules = "CLAUDE.md"               # the file the reviewer's standard is; packet names it

[groups]                          # for each.ts: --kit, --addons ...
# kit    = { has_script = "kit:sync" }       # a package.json script
# addons = { has_file = "addon/*/*.toc" }    # a glob
# core   = ["hearthtale", "yonder"]          # or a list

[hooks]
trailers  = true                  # refuse AI co-author / "generated with" trailers
lock      = true                  # pre-commit: a Claude session's commit wants its running card, and the board queues who writes where
                                  # false: the board is a list (every child has a worktree of its own), the notes, `held` and `may` say who runs where and refuse nothing
stamp     = true                  # pre-push: a passing check on the tree
review    = true                  # pre-push backstop: a recorded review (review.ts --push)

[review]
waive = ['^docs/', '(^|/)(README|CLAUDE)\.md$']   # files a push may carry unreviewed
                                                    # (the family adds .toc and the kit's copies)
[extensions]                      # module paths from the root, each optional
# packet = "addon-kit/packet-extras.ts"   # export extras(ctx): string[] (lines for the packet)
# status = "addon-kit/status-extras.ts"   # export columns(repo): { label, value }[]

[checks]
queue = false                     # true: one `check` at a time on this machine, the others wait (queue.ts, below)

[session]                         # session.ts
rules  = "CLAUDE.md"              # what a child reads first
models = { code = "opusplan", prose = "opus" }
worktrees = false                 # true: every child works in a git worktree of its own (see "Worktrees" below)
decisions = "opener"              # the opener leads: a child asks the user nothing. "child": the user answers in the child

[asks]                            # read by init.ts and doctor.ts alone (not vendored), never config.ts
# skip = ["Bash(gh repo delete *)"]     # asks of templates/settings-asks.json this project leaves out, exact strings (see "Asks a project leaves out")
```

The reader (`config.ts`), in this order: `HARNESS_ROOT` (and `WOW_ADDONS_ROOT`
as its alias, first, since the existing tests and tools set it); a
`harness.toml` upward from the working directory; then upward from git's
common dir; last, upward from the tool file itself (`import.meta.dir`, the
old `root.ts` fallback). When the toml sits inside a repository (a one-repo
project), a worktree resolves the root from the main checkout (the common
dir's parent), never from its own copy of the file, so every worktree shares
one board and one lock. `include = "<path>"` lets a root file point at a
versioned one. It validates and fills
defaults, returns one typed object, and every tool takes its paths and names
from it. Parsed with bun's built-in TOML import (`Bun.TOML.parse`): no
dependency. One schema check (`harness doctor`) lists unknown keys and
missing paths.

**Worktrees** (15 November 2026, found by hundo, the first project to give
every child session a worktree and a branch). Two switches say so, and every
default is the shared checkout the family keeps: `[hooks] lock = false` (the
board is a list: `board.ts`'s `held:` lines become `note: … running too`,
`held` never exits 1, `may` never refuses, pre-commit asks nobody, and the
generated Harness section drops the lock's words) and `[session] worktrees =
true` (`session.ts`'s prompt tells the child it works in a worktree, a CLI
child gets `--worktree <name>`, the `child` skill passes `use_worktree: true`,
and the section adds the worktree rules). Both are read by `init.ts` when it
renders the section (`doctor.ts` names a section that no longer matches), and
a switch that is not `true` or `false` is an error, never the default.

A tool given a repository's name works on the worktree the working directory
is in when that is one of the repository's (`config.ts` `workDir`, `packet.ts`
and `review.ts` say which folder they read), else on its main checkout
(`repoDir`: what `status`, `hooks` and `doctor` want, the hooks path and the
board being the repository's). `session.ts check|close|children` read a child
in its own worktree: the `worktree:` its card names (`board.ts` writes it when
the card's own session adds or sets it from a linked worktree), else its live
session's `cwd`, else the main checkout, said when the repository has other
worktrees (a pushed, unmerged branch has no unpushed commits: the PR carries
it); in a project with `worktrees = true` that note is a refusal (`--force`,
on the user's word, goes past it), because the main checkout of such a project
is clean whatever its children did. `worktrees = true` is for a project that
is one repository: `claude --bg --worktree` makes the worktree of the
repository it starts in, so a root of many repositories gets none asked
(`doctor.ts` says so). `hooks.ts install` refuses in a linked worktree: `core.hooksPath` is
shared by all of them, and what install writes is the absolute path of the
main checkout's githooks, so a worktree's own copy of the tools is never the
hooks that run (a relative one, husky's `.husky/_`, is resolved from each
worktree). The copy of the tools in a worktree (a one-repository project's
branch carries its own) reads and writes it the same way: `hooks.ts status`
takes the main checkout's copy of its `githooks/` as ours beside its own (so
`status.ts` and `hooks.ts status` run from a worktree don't call installed hooks
missing), and `install` run from such a copy writes the main checkout's folder,
or refuses when the main checkout has none (the tools not merged yet) or there
is no main checkout to name (a bare repository's worktree, a separate git dir):
never a path that goes with the worktree. Another worktree's copy is neither.
A plain checkout, the family's, reads and writes its own folder only, as
before, and so does `status` in a worktree with no main checkout to name. A config the hooks can't read is said on stderr by
`config.ts hook` (answering `on`: every gate stays on, none quietly off).

*Leftovers* (15 November 2026, the same project using it):

- A tool that writes the project's own files given a worktree writes that worktree's:
  `config.ts`'s `projectTree` (the linked worktree of the root's repository `from`
  is in, else the root), `toolsPath` and `treeConfig` (the worktree's own
  `harness.toml`, for what is rendered into it: a branch may change a switch).
  `harness-sync.ts` writes and checks the worktree's copies, `init.ts` adopts the worktree
  (the hooks left to the main checkout), `doctor.ts` judges its tools, `CLAUDE.md`
  section, settings and config text, and the hooks as the repository has them. The
  board, the lock and the stamps stay the shared config's. A root that is no
  repository (the family's) has no worktree of it: nothing changes there.
- *Unpushed* (`trees.ts`, used by `session.ts check|close|children`) is counted
  by content, not by id: a project that merges by rebase leaves a child's
  commits with new ids on the remote's branch, which read unpushed for good. Of
  the commits of HEAD on no remote by id, none is left when `git merge-tree
  --write-tree` of HEAD into the upstream or the remote's default branch is that
  branch's own tree (its work is there, however the rebase moved the context
  lines: `git cherry`'s patch id, which takes context in, misses those); else
  the oldest ones that are, then those a `git cherry` `-` line says the branch has,
  are set aside, and the rest counted. A patch changed on the way counts: the
  safe side. A merge commit alone, with something no branch has, is 1. A commit
  that changes nothing is nothing to lose. The remote as last fetched: a branch
  merged since reads unpushed until `git fetch` (the close message says so).
- `status.ts` and the pane read each repository's linked worktrees (`worktreesOf`,
  only where `.git/worktrees` exists): a worktree with uncommitted files or commits
  no remote has is a row under its repository and wants a hand; the pane's
  Repositories box draws it, never `held` for a project whose lock is off
  (`running`), nor a lock's "on X" on its blocked cards; its Gates box says a check
  waits in the queue.
- `[session] decisions = "opener"`, the default, makes the opener the lead: the
  user talks to it alone and takes every decision there, never in a child
  (`"child"` is the choice of a project whose user answers each child in its own
  session). The user should never have to open a child to unblock it, and the
  opener is the one session that holds the whole project. `session.ts`'s
  prompt then tells the child it asks the user nothing: each question or go (a
  push, a merge, any choice) goes to its opener with the options and its
  recommendation, and it stops; the opener answers what the user's words, the docs
  or a ruling already settle, naming the source, and asks the user the rest, then
  pushes on the answer or relays it quoted. A test or a review only the user can do
  is asked there too. `--plan` is refused there (`planRefusal` in `session.ts`,
  exit 2, nothing started, `--dry-run` and `--desktop` too): leaving plan mode
  asks the user in the child's own session and nothing routes that to the
  opener, so a plan-first task is a `--kind prose` child (Opus, where the config
  maps it so) without `--plan` that takes its card, writes its plan, sets the card
  `waiting-review` and sends the plan to its opener, which asks the user ("Plan
  comes here", the user's answer of 21 November 2026) and, for a code task,
  moves a desktop child to Sonnet (`set_session_model`) before it relays the
  approval quoted; a CLI child can't be moved, so the build is a new
  `--kind code` child on the approved plan. The rules template follows the switch
  (`{{#opener}}`/`{{^opener}}`) in five places: the bullet that says the opener leads, those on questions and the go,
  the model bullet's last sentence (a plan child "once its plan is approved" is plan
  mode, so only the child-decisions rendering has it), and in the opener rendering
  one bullet of its own on the plan (it comes to the opener, no child in plan mode).
  The `child` skill describes both modes.

**The check queue** (15 November 2026, asked for by hundo: several child
sessions in parallel worktrees each ran a heavy `check` at once, the load
reached 86 to 140 and tests timed out at their 5 s). `queue.ts` is a lock for
`check` on the machine: `[checks] queue = true` in harness.toml makes every
`check` of the project wait its turn, whatever worktree or repository it runs
in (`q.ts --queue <name>` queues another run, `--no-queue` skips it once,
`HARNESS_QUEUE=off` is the escape hatch, `HARNESS_QUEUE=<folder>` another
folder than `~/.cache/harness/queue`). It is off by default, the family's
setting too (its sessions share checkouts and its checks overlap about one time
in ten, so it is the user's call: a waiting `check` can outlive an agent tool
call's timeout and be killed, losing its place). The lock is a link made whole
(as a card is), taken only by the oldest living waiter (tickets under
`waiting/`, first come first served); a holder or a ticket whose process is
gone, or whose pid was reused (started after its file), is dead, and a dead
holder or one past an hour (a wedged check) is taken over by the head waiter
alone. A waiting run says so in one line on stderr and takes its place before
its log, its panel file (so the panel lights only the check that runs) and the
tree it stamps are looked at; the verdict, stamp, event log and exit code are
what they are without it. The command a holder runs has `HARNESS_QUEUE_HELD`,
so a q run inside it (the harness's own tests drive q) never waits for its
own holder. Not covered: a holder killed with SIGKILL leaves its command
running while the lock looks stale, and a Mac that sleeps through the hour
makes a healthy holder look wedged (two checks overlap, load and never a
wrong stamp); a queue orders q's runs and nothing
else (a bare `bun test`, a check parallel inside itself, the sessions' own
work); the panel says a check waits (under the run, never lit) but lights
only what runs.

**The time limit** (19 November 2026, after a Playwright probe run as
`q.ts --queue shots -- node …` hung 52 minutes on a fetch that never answered,
held the one place, and kept two other sessions' runs waiting for 40 of
them; the dispatcher found it with `ps`). The queue frees a place only when
its holder dies, and a live but hung holder never does, so q now stops a run
that holds a place when it has run for 30 minutes (`DEFAULT_LIMIT` in
`queue.ts`: the family's longest check ran 9, hundo's whole Lighthouse job
about 15; a limit is what a hung run costs everyone behind it, and a false kill
costs a full rerun and another wait, so it sits at two or three times the
longest real run). `[checks] queue_limit = <minutes>` in harness.toml moves it
for a project (0: none, strict like the other switches), `--limit <minutes>`
for one run (decimals allowed, 0: none, and it applies to a run that holds no
place too: that run has no limit otherwise). A job that is known to run long
passes its own (hundo's Lighthouse job over many guides asks 45). The clock
starts with the command, not with the wait. Past it q sends SIGTERM to the
command and **every process below it as `ps` shows them** (found by parent pid,
not by process group: the command shares q's group, so a group kill would stop
q too, and `detached` would let the command outlive a group kill of q; and a
browser a Playwright script launched, in a group of its own, is still below the
script), SIGKILL after 10 seconds (`GRACE`, `HARNESS_QUEUE_GRACE` for tests) to
the ones still the same processes (the start `ps` gave is kept: a pid reused
meanwhile is left alone), waits up to 10 more seconds for them to go, gives the
place up, and ends with `check: FAILED (timed out after 30min, exit 124)` and
the log's path (124 is timeout(1)'s; the log's last lines print as for any
failure, where it stopped is the best clue to the hang). A `check` that times
out stamps nothing. A run inside a queued command (`HARNESS_QUEUE_HELD`) holds
no place and gets no limit of its own: its holder's covers it, killing its
tree. q stopped by a signal passes it to the command alone, as it always did
(the terminal's Ctrl-C has already reached the whole group, and a runner that
takes a second SIGINT for "force quit" must not get one), then SIGKILLs what is
left of the tree after the same grace (it used to wait for the command forever),
and a second signal kills everything at once. A config with a bad value is said
once (`check: harness.toml: [checks] queue_limit is …: running without the
queue`), not run on in silence. The holder writes its limit into `lock.json` (`limit`, seconds;
an older q's lock has none): a waiter's wedged-holder test is the hour or the
holder's limit and two minutes, whichever is longer, so the takeover stays what
it was (the backstop for a q that cannot stop its command, with the Mac-asleep
caveat above) and a limit above an hour is not pre-empted by it. A waiting
run's line names who holds the place (`hundo's shots in <folder> (pid 4821,
running 52min, limit 30min, 22min past it)`), says where to see the whole line
(`q.ts --queue-status`: the holder and the waiters in order, read and nothing
else, a dead one marked and left to a waiter's own sweep), and says it again
every 5 minutes, shorter, while it waits, so a session reading its own output
sees a stuck holder without `ps`. Not covered: a command that spawns a
process which escapes the tree before the limit (a double fork, reparented to
launchd) is not found; whether Bun's timer counts the time a Mac sleeps was not
checked.

**What the template asks for.** `templates/settings-asks.json` holds only what
cannot be undone (a repository, a Vercel project, deployment, variable or stored
files removed, `--prod` by hand) and what gets past the harness (`--no-verify`,
`core.hooksPath`, the GitHub token shown). A push, a merge, a release, a
workflow run or a deploy through git is not in it: each still waits for the user's go, asked
once in the conversation, and a prompt after that yes would ask the same thing
twice. The hooks still refuse a push with no passing check. The list is short
and matched as text, a guard and not a wall: a versioned runner (`npx
vercel@latest --prod`), `vercel rm` and `gh -R <repo> repo delete` go through
it, and the rule for all of them stays the go in the conversation.
`init.ts` only adds asks, so a project that holds more keeps them.

**Asks a project leaves out (`[asks] skip`).** `init.ts` merges
`templates/settings-asks.json` into `.claude/settings.json` additively, so
deleting an ask from the project's file brings it back at the next init. A
project whose own safeguards stand in for one names it in
`[asks] skip`: the exact strings of the template. `init.ts` neither merges them
nor keeps them (it takes a skipped ask out of a file that has it, so the config
is the one truth), and `doctor.ts` reports a skip entry the template doesn't
have (a typo), a skipped ask still in the file, and the template's other asks
as missing. A value that isn't a list of strings is an error, never an empty
list. It is parsed in `init.ts` (`askSkip`), not in `config.ts`, because only
init and doctor read it and neither is vendored: no project's copy of
`config.ts` moves for it.

The project's file is only one source of an ask, and an ask from any scope
wins ("a matching ask rule prompts even when a more specific allow rule also
matches", code.claude.com/docs/en/permissions), so a user-level ask for a push
prompts everywhere. For a user who wants that prompt everywhere but in
chosen repositories, `claude-hooks/ask-push.ts` is the user-level
side: a PreToolUse hook (matcher `Bash`) that answers "ask" for every
`git push` except a plain one (no force, delete, `--all`, `--tags`, `+` or `:`
refspec, other remote or option) to origin in a repository it is told to skip,
which it allows when the rest of the call is nothing but static cds, read-only
git and output filters (an allow covers the whole call, so anything else in it
gets no opinion and goes through the normal flow). A hook's "ask" works on its
own and can look at the folder, the words and the repository's push config
(another push remote, a mirror, a push URL, a branch whose remote isn't origin
all ask), which a rule can't; a hook can't
undo an ask rule (its allow doesn't override one either), which is why the
repositories are the hook's own `--skip` and the rule has to be in no settings file.
It decides by git (a worktree's common dir is its main checkout's, a nested
clone is another repository), reads `git -C`, a `cd` earlier in the command, `bash -c`, wrappers and oh-my-zsh's push
aliases, and asks when it can't tell (a variable in the path, `cd -`, a
subshell, `--git-dir`, a `git` behind sudo or xargs, another remote or a URL).
`bun claude-hooks/ask-push.ts --command --bun <bun> --skip <repository>` prints
the shell command for `~/.claude/settings.json`: it runs the script, and when
the script can't run (bun gone, the file moved, a crash) it asks if the call
mentions a push and stays silent otherwise, so a broken hook neither lets a
push through nor prompts for everything. It is not vendored (`TOOLS`) and not
a project's: it is the user's, and its tests are `claude-hooks/ask-push.test.ts`.

**The helpers' no-kill gate (`nokill.ts`, 21 November 2026).** A Jellycat
reviewer ran `pkill -f scripts/serve.mjs` and stopped every worktree's e2e
server; the first fix was prose in the helpers' files (`<!-- harness:rule bash
-->`), which a helper can ignore and a kept copy may never get. The gate is a
PreToolUse hook on `Bash` in the frontmatter of `reviewer.md` and
`architect.md` (so it runs only while that helper does: the session's own Bash
can restart its dev server), running the vendored `nokill.ts`, which refuses
with exit 2 and a reason on stderr any command that kills, signals or stops a
process: kill, pkill, killall, kill-port, `fuser -k`, behind `$(…)`, `bash -c`,
wrappers, `xargs`/`ssh`/`find -exec` and the npx family (the command a runner
runs is what is judged, so `xargs grep kill` is fine), the stop verbs of
launchctl, systemctl, docker, pm2, tmux and brew services, and an interpreter's
inline script that kills. A kill word as an argument is not one, so a reviewer
can still read code about killing. The reasoning behind each form is the header
of `nokill.ts` and its table in `nokill.test.ts`. It reads a command through
`shell.ts`, the shell-words splitter moved out of `claude-hooks/ask-push.ts` (a
splitter fix reaches both; both are the harness's, ask-push is unvendored,
nokill and shell are in `TOOLS`; its push reader went the same way into
`pushes.ts`, for `outgoing.ts`).

What a probe showed (real `claude --bg` children, Claude Code 2.1.295, haiku
agents with a hook that logged and refused): a frontmatter hook fires for the
subagent's Bash calls, with `agent_type` in its JSON, and not for the
session's; exit 2 and a JSON deny both block, the helper seeing
`PreToolUse:Bash hook error: [command]: reason`; `CLAUDE_PROJECT_DIR` is set in
the hook's environment (and not in the Bash tool's) and in a `--bg --worktree`
child it is the worktree, so `"$CLAUDE_PROJECT_DIR/<tools dir>/nokill.ts"` is
that worktree's own committed copy; a fresh worktree of a trusted repository
is trusted; and **in an untrusted folder the hook is silently skipped**
(trust is per folder, a subfolder of a trusted one does not inherit it;
`claude --bg` refuses to start in an untrusted git repository, and starts in an
untrusted plain folder with its project settings ignored). Not probed, from the Claude Code
docs as the architect read them on 20 November: a `-p` session is not trusted, and plugin agents ignore
frontmatter hooks.
So the gate holds for a helper called from a session in a trusted folder or
worktree, which is every use here, and says nothing where it can't run.

The command is `PATH="$PATH:$HOME/.bun/bin:$HOME/.volta/bin:/opt/homebrew/bin:/usr/local/bin" bun
"$CLAUDE_PROJECT_DIR/{{TOOLS}}/nokill.ts" || exit 2`: the PATH because a
desktop app may not carry the shell's (not probed there: the probes were CLI
`--bg` children; the user's push hook runs bun by absolute path, which an agent
file committed in a project can't), `|| exit 2` because a hook that exits with anything but 0 or 2 lets the
call through, so a missing bun or a worktree without the file is a refusal,
loud, instead of an ungated helper. `doctor.ts` names a kept copy with no such
hook (`lackedGate` in `init.ts`: the frontmatter's `hooks.PreToolUse` has a
`Bash` matcher and a command that runs `nokill.ts`, judged by that alone) and
one whose hook names a `nokill.ts` the project doesn't have. Not covered: a
script, make target or package script that kills inside (`bun run e2e`), a
program that signals through a library, a command built so the script can't
see it (`k=ki; ${k}ll`): it stops a careless helper, not a determined one. The
session's own Bash has a gate of its own since 25 November 2026, below.

**The sessions' no-kill gate (`nokill.ts --session`, 25 November 2026).** The
Harness section told a session "the helpers' Bash is gated on it, a session's is
not: this is on you", and a rule a session can ignore is advice. The same reader
now gates a session's own Bash, from a PreToolUse hook (matcher `Bash`) in the
project's `.claude/settings.json`: `init.ts` merges it from
`templates/settings-hooks.json` (`withHooks`: ours found by `nokill.ts --session`
in a command, replaced wherever it sits when it isn't the template's, every other
hook kept) and `doctor.ts` names it missing, not the template's, or running a
`nokill.ts` the project lacks (`lackedSessionGate`). The user's answers (relayed
by hundo's dispatcher, 25 November):

- *What passes.* Everything the helpers' gate refuses is refused but a kill of
  the call's own children: `kill` whose every target is `$!`, `${!}`, a job
  (`%1`, `%%`), or a variable set once from that `$!` whose name the whole line
  uses for nothing but plain reads (`soleAssignment`: never `for pid in`, `read
  pid`, `let`, `printf -v`, `unset`, `pid+=`, `${pid:=…}`, a second assignment,
  one later in a loop or a trap's handler), once the same line started a
  background job before it (an earlier command ending in `&`, outside any `( … )`
  or `{ … }`: `node serve.js & pid=$!; …; kill $pid`, `standing`), and `kill -0`
  or `-l`, which signal nothing. Those are the call's
  own by construction, so the gate proves whose a process is instead of guessing.
  The job before it is what makes it so: zsh, the Bash tool's shell, expands an
  unset `$!` to 0, so a bare `kill $!` (a server started in an earlier call) is
  `kill 0`, the whole process group. The signal is the first option alone, as the
  shells read it, so `kill -9 -0` is a kill of group 0 and refused (the reviewer
  found these, and the reassignments above, before the first commit). A subshell, an eval or a trap's handler
  inherits the line's jobs; a new shell (`bash -c`) starts with none. A literal pid is refused,
  and the refusal names the process (`ps`) and points at TaskStop (a background
  task) and a report: on macOS a process started with `&` or nohup is reparented
  to launchd once its shell exits, so a pid's parentage says nothing, and an ask
  would be a decision taken in the session that runs the call (a child's window,
  in a project whose decisions are the opener's). A kill behind a runner (xargs,
  sudo, ssh, find -exec) is refused: its targets come from elsewhere.
- *Where it lives.* The project's settings, not the user's (as ask-push is): the
  rule is the project's, so its gate ships with the project's copy and its
  worktrees (`$CLAUDE_PROJECT_DIR/<tools>/nokill.ts`, a worktree's own), and
  doctor sees it. The reason ask-push is the user's (an ask rule from any scope
  beats a project's skip) doesn't hold for a refusal. A project's settings hook
  runs for its subagents too, so the builder and the read-only agents are gated;
  the helpers keep their stricter frontmatter gate on top (any exit 2 refuses).
- *When it can't run.* The command runs the script; any exit but 0 or 2 (bun
  missing, the file gone, a crash) is caught by a `case` on the hook's input: a
  call that mentions a kill (`kill`, `fuser`, `SIG` anywhere in the JSON, its
  folder included) is refused with exit 2, and any other goes through with a
  warning to the user on each call (`{"systemMessage": …}`). Loud on every call,
  and the session can still run the sync that mends it, where the helpers'
  `|| exit 2` would refuse all of a session's Bash.
- *Its price.* An inline script that only mentions a kill (`python3 - <<EOF` that
  edits a doc about the gate, `awk '/pkill/'`) is refused, as for the helpers;
  the session's refusal says to put the script in a file and run that, or to
  search with grep or rg. The gate refused this very design's first edit so.

Probed on 25 November 2026: in the desktop app (2.1.325), a project settings hook
(written live into `.claude/settings.local.json`: a session picks up a hook added
to its settings while it runs, and keeps it after the file is gone, until it
restarts) refused `kill 999999` with the reason and the "no such process" line,
let `yes > /dev/null & kill $!` through, and refused the same kill from a
general-purpose subagent (its call carries `agent_type` and `agent_id`); the PATH
prefix finds bun there. In a terminal session (CLI 2.1.295) the broken gate's
`systemMessage` is drawn under the call: `PreToolUse:Bash says: The no-kill gate
failed (exit 1), so this Bash call ran ungated…`. Not covered: as for the helpers'
gate (an untrusted folder skips it, a script that kills inside), and a session
started with `--settings` or a managed policy that drops project hooks.

**The push pane (`outgoing.ts`, `pane/hooks/push.ts`, 25 November 2026).** When
Claude Code is about to ask the user about a `git push`, a pane beside the prompt
shows what it sends and how pre-push will judge it. Read in the mods API (2.1.325)
before any of it was built: a mod's `tool.call` hook runs above the PreToolUse
hooks and the prompt, so it can't tell whether a push will be asked; `tool.check`
runs after them and sees the verdict; the permission dialog is the engine's alone
(a mod may add a line under it with `$.ui.notice`). The user's answers:

- *Show only.* A `tool.check` hook on Bash: the verdict beneath first; on an
  `ask` for a command that names a push, the project's `outgoing.ts` measures it
  (the prompt waits 3 s at most for all of it, then gets its verdict), the line
  goes under the dialog, the Push pane opens without the keys,
  and the verdict goes back unchanged whatever happens (a failure is a debug log
  line, and no pane). The user answers in Claude Code's prompt, whose "No" takes
  a reason back to Claude; pre-push still decides. A Blast Radius hold (Proceed or
  Cancel, then the engine's prompt) would have been two asks a push, and buttons
  that answer for the prompt would move the authorisation from the engine's
  dialog to a mod. A `tool.call` hook closes the pane once its call resolves.
- *In `pane/`.* The hooks sit in `register.tsx`, spelled out: the host reads
  `on(...)` and every helper that takes `$` from the module's own source and
  refused one passed as `deps.where($)` (the whole pane failed to load: its
  tests caught it). `push.ts` holds the pure parts (the summary line, the
  drawing), built with the element calls, never JSX: JSX compiles to the global
  `h`, which the host gives the entry module alone (`h is not a function` in a
  live session). The tools folder is the session's project's (`pushWhere`: the
  family's addon-kit, else the one `roots.json` keeps, which now carries it).
- *No pane for an allowed push.* A push the rules let through (ask-push's allow
  in hundo) is never held, so it gets none; pre-push still refuses loudly. For
  those, an opener quotes `outgoing.ts --text` in its push question (the `child`
  skill says so).

`outgoing.ts` (vendored) finds the pushes with ask-push's reader, moved into a
vendored `pushes.ts` as `shell.ts` was (each push now carries its words, `args`,
and an alias's name), resolves each refspec (the remote named, else the branch's
push remote, else origin; a bare push to its upstream under push.default simple or
upstream; `src:dst`, `+` a force), and takes the remote's side **as of the last
fetch** (its tracking ref, FETCH_HEAD's age said): it fetches nothing, and
pre-push judges against the real remote. It judges the gates with the target
repository's own harness files, the ones its pre-push runs (core.hooksPath's
`../config.ts hook`, `../review.ts --push`, `_ai` on each message, the stamp
file), so the two agree by construction, a push into another project is judged
by that project's copy, and a repository whose hooks aren't ours says "no harness
gates". The gates are judged on every ref the push changes, as pre-push does (a
new branch at a commit the remote has too); `--no-verify` (pre-push skipped) and
`git -c` (it can turn the hooks off) are said in place of any gate, never a
"pre-push will refuse this" that won't come. The trailer gate reads the first 50
messages (pre-push reads all): past that, with none found, it is `?`, not judged,
never a pass. A test in `harness.test.ts` runs the real pre-push
hook beside it on the same commits (unreviewed, unchecked, both, a trailer, a
force, behind the remote, a new branch, `--no-verify`).
What it doesn't measure says so: --all, --mirror, --tags, a delete,
push.default matching, a detached HEAD, a variable, a folder it can't tell.

Probed on 25 November 2026 in a terminal session (CLI 2.1.295, Haiku, a copy of
the pane whose tools folder was the harness checkout, since addon-kit had no
`outgoing.ts` before the sync): `tool.check` fired on a rule's ask (`Bash(git -C *
push *)`, a scratch repository and a `--dry-run` in hundo) and on ask-push's own
ask (the `gp` alias, which no rule matches); each time the pane opened beside the
dialog with the commits and the gates ("check ✗ no passing check…", "review ✗ no
commit it sends has a review…") and closed once the call was declined. The notice
line was not drawn under the dialog in that build's terminal, set in `tool.check`
or in `tool.call`; a pane that isn't placed (a narrow terminal) toasts the line
instead. Not verified: the desktop app's permission card beside the pane and its
notice (the desktop can't be captured from a session: the first real push there
shows it), and the kit's hold flow, which the 2.1.295 test kit doesn't raise
(`push.test.tsx` tests the pure parts).

**Profiles (20 December 2026, from 2D6).** 2D6 went light in its commit
`6d703623`: its owner runs one dispatcher and one child at a time, so the board
and its lock guarded nothing (and never covered his GPT and Codex sessions), and
the review gate tied to the tree's hash was the main friction (« packet past the
remote » refusals, a clean worktree needed whenever foreign untracked files sat
in the tree). The light profile is that change made a choice of the harness:
`[project] profile = "light"` turns the lock and the review gate off by default
(`config.ts`: an explicit `[hooks]` switch still wins, and `doctor.ts` names a
light profile with the lock, the review gate or worktrees on, since its rules
section speaks of none of them). What stays a gate: the check stamp on a push,
the trailers on a commit and a push, the helpers' and the session's no-kill
hooks. What becomes a habit, written in the rules section: the reviewer once
per code, data or rule commit, at most one round; the architect for design;
committing only your own files when foreign edits sit in the tree; one child at
a time. The rules template is still one file: `{{#light}}`/`{{^light}}` blocks
beside the others, and `fill` now settles a block inside another of another
switch (outside in, so the light wording of the opener's plan bullet sits inside
`{{#opener}}`); the full renderings keep the full profile's words and none of the light's,
for every combination of the other three switches. The dispatch's role as the
user's project lead and partner in decisions is in both. The reviewer's template takes the same switch (light: it reads the
diff, not a packet), and `session.ts` leaves every card out of a light child's
prompt and doesn't refuse to close a child for having none. A file with no
profile is full: the WoW family, hundo and Jellycat set up before the profiles
and keep their behaviour with no edit. `init.ts` writes `profile = "light"` into
a new file unless `--profile full`, so light is what a new project starts with;
an existing file keeps its own (`--section-only` renders it). The light profile
still vendors every tool (board, packet, review, session's prompt): one copy
set for both profiles, so switching is one line and `--section-only`.

**The pane by profile, and each project's cost (20 December 2026).** The pane
(`pane/`) read no profile, so a light project showed the full project's
furniture empty: a review meter at 0/1, `no card` on every session, `nothing
held`, `no cards`. It now reads `[project] profile` (and the lock and the queue)
through the project's own `config.ts`, `readToml` then `parseConfig` with the root
given, so there is no second parser in the pane and a light profile's implied
`lock = false` is honoured (before, the pane's own reading held a light project
locked). An older copy without profiles reads as full. A light project's pane
has, in the gates' place, a box a repository (HEAD, its check stamp, what a push
sends, how many files a commit would still take: one `git status` more, read for
a light project alone), and no board, locks, review column or card column. The
same pass cut what didn't earn its room in every pane: the Today box (its figure
is the cost line's), `limits: …` before the limits are read, the brackets and
placeholders, the gates' sub-title, the way back to the lead at rest, the own
dispatcher's row above the sessions, other projects with nothing going on, the
Locks box unless it says what the repositories' dots don't (a queue, a gone
session, a write off the lock), the board's done rows and its waiting cards past
four (one line says how many and how old), and each review's sentence (one
word: reviewed, N findings, older review, partial, no packet).

The cost line under the title is the project's total in dollars at list price,
an estimate, since its oldest reply read, and today's part. `pane/bin/cost.ts`
makes it, apart from the snapshot (a cold read of every transcript takes ten
seconds or so; the snapshot runs every two): the snapshot attaches the last
`cost.json` and starts cost.ts, detached, once it is a minute old; cost.ts keeps
its own lock. It reads every transcript folder named after the project's folder,
kept when the transcripts' `cwd` is under it and under no deeper project, the
helpers' `subagents/` included, with the project's own `usage.ts` (`turns` for
the replies, `units` for the prices). Each reply counts once across the whole
project, by its message id and request id: a forked child's transcript carries a
copy of its opener's replies, and `usage.ts`'s per-session cache, which keeps
totals, can't tell those apart (measured that day: $21 of the family's $4,196,
counted twice). So cost.ts keeps its own cache, `~/.cache/harness-view/spend/
<the project's folder, encoded>/`, one file a transcript with each reply's key (hashed), dollars and
time and how far the file was read: a cold read is the only full pass, then
only the lines a transcript gained are read. It is the pane's, not the
project's `.cache/usage/`: it writes nothing into a project. A transcript
Claude Code has since deleted keeps its replies there, so a total never drops;
one still on the disk counts only while it is the project's, so a project added
under another takes its transcripts away (their entries leave its cache, or they
would count again once deleted) instead of both counting them. Across projects
nothing is shared: measured that day, no reply key sits in two projects' caches. The
cache is keyed by the project's folder, not its name: two projects of one name
never share it.

**A repository from a pitch (20 December 2026).** `new.ts <folder> --stack
<stack>` makes the folder and its git repository (`main`, no remote), copies the
stack's skeleton from `templates/stacks/<stack>/`, runs its setup, then
`init.ts` with the stack's check, light. A stack is a folder with `stack.json`
(`about`, `check`, `setup`) and files that end in `.tmpl`, so the harness's own
`bun test` and tools never read them (a `package.json` or a test file there
would be picked up), with `_` for a leading dot and `{{NAME}}`, `{{PREFIX}}`,
`{{PREFIX_UPPER}}`, `{{TOOLS}}` filled in paths and text. Two stacks: `ts`
(2D6's conventions: oxlint, prettier, tsc and `bun test` behind `bun run check`,
`minimumReleaseAge`, exact versions, the tools folder out of the linters) and
`c` (C17, CMake presets with Ninja, warnings as errors on every compiler,
CTest, clang-format, `sh scripts/check.sh`: Marrow's draft, §15, without its
vendored test header, which the project brings in when it vendors its first
dependency). Each has one test and a check that passes on the bare skeleton, so
`q.ts check` stamps on day one and the push gate works from the first commit. A
file already in the folder is kept, so a folder with docs in it takes the
skeleton around them. What is the project's own is not templated: the session
writes CLAUDE.md above the block, the README and `docs/decisions.md` from the
pitch, by `skills/harness-init/project-claude.md` (the owner's universal rules
with their reasons, and the blocks a pitch brings: someone else's IP, a game,
an engine, C, TypeScript, a server, transcribed data, text a user reads). A
template with blanks would read as one; the guide keeps the rules in one place
and the wording the project's. The skill asks at most three questions (the
name, the stack, private or public), only those the pitch leaves open, and
offers GitHub last, keeping it local unless the user says otherwise.

**The Punaise board.** Punaise (the owner's corkboard, reached through MCP) holds
a project's plan as cards a session can pick up with no chat. The pitch flow
looks for its tools, finds the project's workspace, or asks the user to create it
on the web (no tool creates a workspace or a grant), lays the first milestone's
cards, and writes a « Punaise board » section into the project's CLAUDE.md; the
`child` skill says how the dispatch works from it. All of it is words in the
skills: no tool here calls Punaise, no project's config names it, and a project
without it works the same, because the tools must run with no network and no
account. The section is the project's own text and not the rendered block's, since
what only the owner can tick differs in each. The harness's own board
(`board.ts`) is the full profile's lock between sessions, not a plan: a full
project may have both. The dispatch picks from the ready column with `list_cards`
rather than `next_card`, which would claim the card before its child exists.

A one-repository project: root = the repository; the repo's name is
`project.name`; the lock's unit (a card's `repos`) is that name. The name need
not be the folder's: `config.ts` exports `repoDir(name)` and `repoName(dir)`,
and every tool (`board.strangers`, `review`, `packet`, `session`, `usage`,
`hooks.target`, `events.repoOf`) and the shell hooks (`pre-commit`,
`_event`, which call `bun config.ts repo-name`) use those two, never
`join(root, name)` or `basename`. Discovery skips the harness source
folder (`[repos] ignore`, default `["harness"]` when it sits under the root). A family:
root = the folder above the repositories. Both are the same code.

## 3. Layout and how a project consumes it

Source repository: `harness/` next to the others (local git only until the
user's go to create GitHub). Same file names as addon-kit's today
(`board.ts`, `q.ts`, …) plus:

```
harness/
  config.ts  root finder, schema, defaults          init.ts  harness init
  sync.ts    copy into a project / --check          doctor.ts
  harness.ts dispatcher: `harness board|q|hooks|…`  githooks/ board.ts q.ts … *.test.ts
  templates/ rules-section.md  settings.json  agents/{reviewer,architect}.md
  docs/      design.md  README.md  (CLAUDE.md for the harness repo itself)
```

**Consumption: a vendored, stamped copy (the kit's pattern).** `harness sync`
copies the tool files and `githooks/` into the project's `[tools] dir`. Each
copy's first line stamps the harness commit it came from; `harness sync
--check` fails on a hand edit (the copy differs from the file at the stamped
sha) and *warns*, never fails, when the harness has moved on (the audit's
incident 1: a check that goes red because a sibling repository moved makes
no tree stampable. Staleness is measured against origin/main once the
harness has a remote, else its local HEAD). Why vendored, not a reference to
the harness folder: CI, a worktree on another disk, another machine and a
clone by someone else all work with nothing but the repository; the cost is
one `sync` and a commit per update, which the family already pays for the
kit.

**`harness init` (one command)**, run from the harness source against a
project: `bun ~/code/wow-addons/harness/init.ts [dir] [--name n] [--check
"<cmd>"] [--dry-run] [--yes]`. It prints what it will write, then, idempotently:

1. detects the shape (root a git repo → one repository; else the child
   repositories) and the check command (package.json `check`, else `test`
   as `bun run test`, else it asks);
2. writes `harness.toml`;
3. vendors the tools into `harness/` (stamped);
4. installs the git hooks in each repository (`hooks install`, chaining a
   husky folder as today);
5. writes `.claude/settings.json` asks (what cannot be undone, and a way
   past the hooks: merged into an existing file, never replacing a
   key, less what `[asks] skip` names; `templates/settings-asks.json`, tested by `asks.test.ts`) and
   `.claude/agents/{reviewer,architect}.md` with the project's rules file
   named (written only where there is none: a copy is the project's, and
   edits freely. A rule the helpers must keep, like what their Bash is for and
   never does, sits in the template behind a `<!-- harness:rule NAME -->`
   mark, and `doctor.ts` names an existing copy that lacks the mark, never
   one that merely words it differently. No overwriting sync. The prose is
   advice; the gate behind it is the hook in the same frontmatter, "The
   helpers' no-kill gate" below, which `doctor.ts` checks the same way);
6. appends a marked "Harness" section (about 250 words: one task per
   session, the card first, `q` for checks, packet and review before the
   commit) to CLAUDE.md between `<!-- harness:start -->` and `<!-- harness:end -->`
   markers so a later `sync` replaces only that block;
7. adds `.harness/` and `.cache/` to `.gitignore`;
8. prints the first command: `bun harness/board.ts add <repo> "<title>"`.

Nothing is committed by `init`; the user reviews the diff.

**The family becomes a user (changed after the architect's look).** The
harness is vendored into `addon-kit/` *at today's paths*: `[tools] dir =
"addon-kit"`. No shims, no symlink, no moved hooks folder. The generic tool
files in addon-kit (`board.ts`, `q.ts`, `githooks/*`, …) become the stamped
copies, so `bun addon-kit/board.ts …`, `bun ../addon-kit/q.ts …`, every
repository's `core.hooksPath`, `import.meta.dir`, the panel's dynamic imports
(it needs `parseCard`, `holders`, `mayWrite` and the stamp functions as real
exports) and every skill path stay exactly as they are. The family's own
code leaves the generic files and goes into extension modules in addon-kit
(`packet-extras.ts`: the riddle cards; `status-extras.ts`: iCloud builds).
`harness.toml` carries the WoW specifics: the repositories with their checks
(Ravenpost's, wow-locker's), `[groups]`, `[review].waive` (`.toc`, the kit's
copies), `[extensions]`, `[state] board = "board"`, `cache =
".cache/harness"`. The file is versioned in `addon-kit/harness.toml`, and
`~/code/wow-addons/harness.toml` is a one-line pointer to it (`include =
"addon-kit/harness.toml"`): the waivers pre-push enforces must survive a
fresh clone.

What is vendored: the tool files, `githooks/`, nothing else. Not vendored:
tests (they run in `harness/` only, so a project's own `bun test`, lint and
typecheck never see them), and `sync.ts`/`init.ts`/`doctor.ts` (they stay in
`harness/`, named `harness-sync.ts` there to never clash with the kit's
`sync.ts`). Stamp line: line 1 of a `.ts` copy (`// harness@<sha>, a copy:
edit it in harness/`), line 2 of a shell hook, after its `#!/bin/sh`.

## 4. Policies

All four of the audit's "make it a check, not a paragraph" ideas apply here
as defaults, not as code of the family: a policy is a boolean or a regex in
`harness.toml` and the hook enforces it. The family's CLAUDE.md prose about
them is out of scope (the audit's change 5 is its own task).

## 5. Tests and the no-behaviour-change proof

Slice 2 moves the tools and their tests together; the tests are the same
files, run from `harness/`. Slice 3 runs the old `addon-kit` suite against
the vendored files (the same assertions), addon-kit's own `check`, and the checks of
two addons; `board.ts list`, `status.ts --no-fetch` and `hooks.ts status`
output is diffed before and after on the real family (same text, same
exit). The extension hooks are exercised with the family's own extension
modules, lifted verbatim from `packet.ts` and `status.ts`.

## 6. Kept out, and the edges

- **Desktop vs background sessions.** `session.ts`'s `claude --bg` path and
  its registry reads go over as they are, flagged experimental in the
  README (the registry is an undocumented format). `--desktop`, `check
  <local_id>` and the `child` skill (they lean on Claude Desktop's session
  tool) went over too, flagged the same; a project without the desktop
  simply doesn't use them. If this proves too
  tangled in slice 2 the whole of `session.ts` stays out of v1 and is listed
  as not extracted. (Decide when the code is open.)
- **The panel** (`harness-view`) moved into this repository as `pane/` on 1
  November 2026 (it was addon-kit's, frozen by the audit). It reads the
  board, stamps and the event log by path; after slice 3 those paths are the
  same files, so it works unchanged.
- **Skills.** `skills/harness-init` and `skills/child` (1 November 2026: the
  generic `child` moved here from addon-kit, finding the project's tools
  through `config.ts show`; the family's rules for it are `wow-child` in
  addon-kit). The family's other skills are procedures of the WoW work.
- **Platform.** macOS and Linux, bun, git. No Windows (`sh` hooks), as today.
- **License and name.** For the user to choose (below).

## 7. The user's choices

1. **Name** of the thing (folder stays `harness/` as asked). Candidates:
   `harness` (plain), or something with a face. Recommendation: `harness`
   while it is private, rename on publication.
2. **How the family and projects consume it**: vendored stamped copy
   (recommended), a reference by path to the source folder (no copies, breaks
   CI and other machines), or a package installed from GitHub (needs the
   public repository first).
3. **License** (it has no remote yet): MIT as addon-kit (recommended, same
   author, nothing in it is secret), or keep it unlicensed until published.
4. **Board location in a one-repository project**: `.harness/board/` ignored
   by git (recommended: cards are local task state, and worktrees of the same
   clone share it), or committed so the board travels.

## 8. Slices

1. This file. User's approval.
2. Extract into `harness/`: `config.ts` first (root order, `repoDir`,
   `repoName`, include), then events, board, q, hooks and `githooks/`,
   review, packet, each, status, usage, session, each with its tests (same
   assertions; fixtures keep `WOW_ADDONS_ROOT` working through the alias);
   `harness-sync.ts`, `init.ts`, `doctor.ts`. Every path that used
   `import.meta.dir` for state (usage's cache, `--baseline`'s doc, the
   packet's printed `q.ts` path) goes through config. `bun test` green in
   `harness/` after each commit.
3. The family consumes it:
   - 3a: the vendored copy over addon-kit's generic files at today's paths,
     the extension modules, `addon-kit/harness.toml` and the pointer, the
     proofs (old `harness.test.ts` assertions against the vendored files,
     addon-kit's check, two addons' checks, `board.ts list`, `status.ts
     --no-fetch`, `hooks.ts status` diffed before and after).
   - 3b: the hook files last, committed in one go while `board.ts list`
     shows no running card but this one (every repository's hooks folder *is*
     addon-kit's working tree: a half-written `githooks/` refuses someone's
     commit).
4. The trial in a throwaway folder shaped like the geoguessr project
   (`init`, a card, `q check`, a refused trailer, an unstamped push refused,
   a packet and a review). Also a worktree of it, to prove one shared board.
   Nothing real is created.

## 9. Decided (the user, 29 October 2026)

Name `harness`; consumption a vendored, stamped copy; license MIT; a
one-repository project's board in `.harness/board/`, git-ignored. Waiting:
the user's approval of this design before slice 2.

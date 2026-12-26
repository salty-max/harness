# The harness as a plugin: the design

Built in `plugin/` and on trial: no real project uses it. The harness that projects run is the
vendored one (`docs/design.md`); this page is what the plugin version is, what it leaves out,
and how it is tried.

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
| `githooks/` | `commit-msg` (no AI trailer), `pre-push` (a passing check on what is pushed, no AI trailer in it), and the other client hook names, forwarding to the project's own |
| `path/` | What goes first in `PATH`: `harness` (`harness check`, `harness status`), and stand-ins for `pkill`, `killall`, `fuser` and the external `kill`, which refuse (`fuser` only with `-k`). Not `bin/`: claude.ai refuses a plugin that has one |
| `env.sh`, `lib.sh` | What the session start has Claude's shell read before each command; what the hooks and the command share |
| `agents/` | `reviewer` and `architect` |
| `skills/` | `init` (a new project, or one to adopt), `child` (open a task in its own session, see it through), `pr` (from a finished change to a pull request ready to merge), `bar` (accessibility, security, privacy and the law, before a feature and before a release), `decision` (settle a choice: the doc says the new state, the decisions file the reason). The last three carry what the owner's own `CLAUDE.md` says on this computer, which a cloud thread never reads |
| `rules.md` | The session rules, under 10,000 characters: the cap on what a hook may add |

## A project that opts in

```toml
version = 2
check = "sh scripts/check.sh"
owner = "Ada <ada@example.org>"   # who a cloud session's commits are by
hooks = ".husky"       # the project's own hooks, when it has a committed folder of them
# trailers = false     # allow AI trailers in commit messages (refused by default)
```

`version = 2` is the switch. Without that line the plugin does nothing: no variable, no rule,
no message. A session that starts in a folder above the repositories, as a cloud thread does,
gets the rules and the gates when one of them opts in; when none does, it is told so in the
cloud only. That is what lets it be installed on a computer whose other projects run the
vendored harness. From a folder that holds both kinds, the vendored `hooks.ts` is run with
`GIT_CONFIG_COUNT=0`, or it takes the plugin's hooks folder for the project's.

## How the gates work

At the start of a session, and again after a resume, a clear or a compaction, the hook writes
to `CLAUDE_ENV_FILE`, the file Claude Code reads before each Bash command:

- **git's hooks folder**, through git's own environment configuration (`GIT_CONFIG_COUNT`,
  `GIT_CONFIG_KEY_n`, `GIT_CONFIG_VALUE_n`, with `core.hooksPath` naming the plugin's
  `githooks/`). It adds to a count already set, never replaces it. Nothing is written in the
  repository but a cloud clone's identity, a worktree and a fresh clone are covered with no
  install step, and a push made by a script is judged like one Claude types.
- **`path/`**, first in `PATH`.

Both run from a read-only copy in `~/.cache/harness-plugin/`, named after the sum of its
contents. git tells a hook manager that this folder is the repository's hooks folder, so an
install such as lefthook's would otherwise write over the gates of every project. It stops
instead, and is run as `GIT_CONFIG_COUNT=0 lefthook install`, again after each change of
`lefthook.yml`: the sync lefthook tries when its hooks run cannot write there either. A copy also stays when an update
replaces the plugin under a running session. `harness status` compares the copy with its name,
and a session start puts a changed one back (read-only does not stop root, so there an install or a sync does write over the gates until then). A copy that is
gone is said by each command.

A repository is judged by its own `harness.toml`: another one reached from the
same session keeps its own hooks and is not judged.

**The project's own git hooks still run.** `core.hooksPath` replaces the whole folder, so a
hook the plugin does not ship would be skipped without a word. The plugin ships every client
hook name but `reference-transaction` and `post-index-change`, which git runs many times a
command (`harness status` names a project's hook that is not forwarded); each does its own work, then runs the project's (its local `core.hooksPath`, husky's
included, else `.git/hooks`) with the same arguments and input. When `harness.toml` names their
folder (`hooks`), they run from there with no install, so a fresh clone and a new worktree have
them at once: as husky runs them from `.husky`, as git does from any other.

**The check stamp.** `harness check` runs the project's check, keeps the log in
`.cache/logs/`, prints one verdict line, and on a pass records the tree it ran on under the
repository's common git folder. `pre-push` refuses a commit whose tree has no record. The
stamp's place and name are the vendored harness's. Every file git does not ignore counts, a
stray one included, so a check names the files it counted that `HEAD` does not hold.

**Kills.** `pkill`, `killall`, `fuser -k` and `xargs kill` are refused, because they can reach
another session's server. The shell's own `kill <pid>` passes. The word in a document, a
script or a commit message is never looked at. A project's own script that calls `pkill` is
refused too when Claude runs it: it names its process by id instead.

### What gets past them

| Way round | What stands there |
|---|---|
| `git push --no-verify`, `git -c core.hooksPath=…`, unsetting the variables | A rule in `rules.md`; the user's own ask rule on `--no-verify` on this computer; CI |
| `/usr/bin/pkill`, `kill $(lsof -ti:3000)` | A rule in `rules.md` |
| A push from a bare repository, or with `--git-dir` from another folder | Nothing local: there is no `harness.toml` to read. CI |
| The plugin off | Nothing local. `harness status` is then no command at all, and `rules.md` has a session run it before its first push |
| A pull request merged red | GitHub, where branch protection is available; else the owner, who merges |

These are gates against carelessness, not against intent.

Two limits. Without `hooks` in `harness.toml`, a relative `core.hooksPath` that git ignores
(husky's `.husky/_`) is looked up in the worktree at hand, so its `post-checkout` does not run
on `git worktree add`. And the first
push to a remote with no branch judges the whole history: a project with old AI credits says
`trailers = false`, by the owner's decision.

**CI is the gate nobody skips.** `init` writes a workflow that runs the same check on a pull
request, one job, a newer push cancelling the older run. Slow jobs (end-to-end, Lighthouse)
run before a merge, not on each push.

## The rules a session gets

`rules.md` holds what is true in every project, in the present tense and short:

- The session that leads is the owner's project lead and partner in decisions, not only the one
  that hands out cards: it argues, keeps the course and turns what is settled into cards.
- The opener leads. The owner talks to it alone; a child asks its opener, which answers what
  is already settled and asks the owner the rest.
- A push, a merge, a release and a deploy need the owner's go, asked once: the yes covers
  everything the question named and nothing else. In a Claude Project a thread pushes its
  own branch and opens a pull request without asking; the go is for the merge.
- `harness check` before a push; the `reviewer` reads a code change before its commit, one
  round, a second only when the first led to a material change.
- One writer per checkout. Two tasks at once take two worktrees or two cloud threads.
- With a Punaise board, the card is the brief: claimed at the start, its criteria ticked with
  evidence, a handoff at the end. It is done once its pull request is merged, and the session
  that leads moves it.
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

`plugin/` in this repository (its tests are `plugin.test.ts`, outside it), listed by `.claude-plugin/marketplace.json` at its root. The
repository is public, so a Claude account can add it as a marketplace.

- **The Claude account's copy** is the one to have. It moves to a pushed version by itself
  (0.2.4 was there within an hour), cloud sessions download it, and on a computer the start of a
  new session brings it down.
- **A copy installed by hand on a computer** hides the account's in the sessions opened
  there (a Project's local thread runs the account's), and does not update by itself.
  Uninstall it, and remove its marketplace, once the account has the plugin.
- One version serves every project, so a bad one reaches them all. A release therefore bumps
  the version, passes the plugin's tests, and runs on the dummy project first.

## What is proven

With Claude Code 2.1.358, the plugin installed from its local marketplace in the dummy
project, and a local bare repository as its remote:

| Claim | Result |
|---|---|
| In a desktop session, beside the owner's settings and other plugins: the rules, the trailer refused, the project's `pre-commit`, `harness check`, `pkill` refused | Holds |
| The session is given the rules | Holds, after a compaction too |
| `commit-msg` refuses an AI trailer; `pre-push` refuses an unchecked tree and lets a checked one through; the repository's config stays untouched | Holds |
| The project's own `pre-commit` runs | Holds |
| `pkill` refused, the word in a command's text left alone | Holds |
| The gates are on after a resume and a compaction, and in a helper the plugin ships | Holds |
| With the plugin on, a project without `version = 2` gets no rule, no variable and no `harness` command | Holds |

`plugin.test.ts` holds the rest: bash and zsh, a linked worktree, a push from a script, a git
environment already set, husky's folder, lefthook's install, `xargs kill`.

In a cloud thread of a Claude Project, the plugin installed on the Claude account from this
repository, the same gates hold: the rules, `harness status` on, the trailer and the unchecked
push refused, the checked push through, `pkill` refused, CI green on the pull request. What is
particular there:

- The session starts in `/home/user`, above the repository, with no `CLAUDE_PROJECT_DIR`.
- The rules can arrive with the result of the first command, so after the thread's first reply.
  The line `init` writes in `CLAUDE.md` has that first command be `harness status`.
- Hooks that an install turns on (husky, a `prepare` script) are off in its fresh clone, unless
  `harness.toml` names their folder.
- git's identity is Claude's, and the commits are signed as Claude. The session start makes
  the clone's identity the `owner` of `harness.toml`, author and committer, and leaves the
  commits unsigned, the key being Claude's. A commit made by an AI is refused. A repository
  that requires signed commits cannot take a thread's.
- The platform ends a pull request's text with "Generated by Claude Code" when a thread opens it,
  and again on each edit the thread makes. An edit from outside the cloud stays. `init` writes
  a workflow, `pr-text.yml`, that takes the line out on GitHub within a minute, and is skipped
  when there is none. A pull request already open when the workflow lands is brought up to date
  with the main branch first.
- The owner is author and committer of the thread's commits, and the project's hooks run with no
  install.
- Punaise, its plugin added on the Claude account and signed in there, runs a project from its
  board: the coordinator writes columns, labels, a milestone, cards and dependencies, a thread
  takes a card with `next_card` and brings it to review, and a second thread is refused the
  same card. Punaise sees one client for all the threads, so a claim looks like each one's own.
- A merge is picked up without a word from the owner: a thread asked to lead finds the pull
  request merged, moves its card to done, which releases the claim and frees the next card, and
  a second thread takes that one up to review. A later merge had its card in done within 30
  seconds. Neither asked permission for a write on the
  board, the owner having approved them all earlier in the same Project.
- `pr-text.yml` cleans a thread's own pull request seconds after it opens. It takes out the
  "Requested by" line too, which links to the Project's thread; the platform's hidden
  attribution comment stays.

In Marrow, a C engine with a Mac and a Windows build, one small card went from a cloud thread to
a local thread on the owner's Mac:

- The cloud thread wrote the change, passed `harness check` and opened the pull request 3
  minutes after claiming the card. The pull request's check took 64 seconds on GitHub.
- The coordinator does not open a local thread by itself. It said it could not, then opened one
  as soon as the owner sent, in the Project, the message it had written for them. So each card
  with a local step costs the owner one message, and waits for it.
- The local thread started in the folder above the repository, was given the rules, and found
  the gates on, in the main checkout and in a new worktree.
- A plugin installed on both the Claude account and the computer runs at the account's version
  in a local thread: it ran 0.2.2 with 0.2.3 installed on the computer. `harness status` names
  the version.
- A new worktree starts with no build. Marrow's full local CI took 43 minutes there, against
  4 minutes 16 seconds in the main checkout. A project with a heavy build needs a cache its
  worktrees share before it works this way.
- After the owner's play on both machines and their go, the coordinator merged the pull request,
  and the card was in done within a minute, its worktree removed.
- What the owner tests by hand must name its commit. The source archive sent to the Windows
  computer was the day before's, and its tests passed without the change in them. The missing
  test in the logs gave it away, and a second run on the right source settled it.

Not verified, each with the probe that settles it:

- The gates after a clear: `harness status` after one.
- The coordinator itself given the rules, "The session that leads" included, as its threads are:
  ask a new Project's coordinator to quote that section. Until then a Project's instructions say
  that role too.
- Threads writing on the board in a Project where the owner approved nothing beforehand: the
  first card handed out in a new Project.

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

## Harness

{{^light}}
This project runs under a small harness (`harness.toml`, tools in `{{TOOLS}}/`). The rules
below are checked by git hooks or by tools, so they are not advice.

- **One task, one session, one card.** A session's first write is its card:
  `bun {{TOOLS}}/board.ts add <repo> "<title>" --repos <repo> --try "…" --committed "(none yet)" --left "…"`.
{{#lock}}
  It holds the repositories it names, and a commit by a Claude session is refused unless
  its running card names the repository (`board.ts held` says who got there first). Move
  the card at each stop
{{/lock}}
{{^lock}}
  It names the repositories the task writes. Nothing refuses a commit for want of it
  (`[hooks] lock = false`): keeping it is the session's own rule. Move the card at each
  stop
{{/lock}}
  (`board.ts set <id> --status waiting-test|waiting-review|ready-to-push|done`).
{{/light}}
{{#light}}
This project runs under a light harness (`harness.toml`, `[project] profile = "light"`,
tools in `{{TOOLS}}/`). One Claude session writes at a time, so there is no board, no card
lock and no review gate. What the git hooks check:

{{/light}}
- **Checks go through q**: `bun {{TOOLS}}/q.ts check -- <the check>`. One verdict line,
  the log in `.cache/logs/`, the tree stamped. A push is refused for a tree with no
  passing check. Never pipe a check into `tail`; anything long goes to a file.
{{^light}}
{{#lock}}
- **The board is the lock.** A `held:` line means another card got there first: drop
  that repository from yours (`set <id> --repos …` without it) and go on with the rest,
  or commit what you have, `set <id> --on <holder>` and write nothing. A card whose
  session is gone still holds until the user moves it.
{{/lock}}
{{^lock}}
- **The board is a list, not a lock.** A `note:` that another card is running in a
  repository only says who else is there: keep to your own files and talk to that
  session by its id, don't wait for it. `board.ts held` shows who runs where. A card
  can still be `blocked --on` another, as a choice.
{{/lock}}
{{#worktrees}}
- **Each child works in a worktree of its own**, on a branch of its own
  (`[session] worktrees = true`): commit there, never in the main checkout. The board,
  its cards and the check stamps are shared by every worktree, and `{{TOOLS}}/packet.ts`,
  `review.ts` and `session.ts check` act on the worktree they are run from or asked
  about. The git hooks run from the main checkout (`core.hooksPath` is the absolute
  path `hooks.ts install` wrote there, so a worktree's own copy of the tools is never
  the one that runs) and the tools read `harness.toml` from it: install the hooks
  there (`bun {{TOOLS}}/hooks.ts install .`), never from a worktree.
{{/worktrees}}
- **Review before the commit**: `bun {{TOOLS}}/packet.ts <repo>` on the uncommitted files,
  the `reviewer` helper reads the packet, fix what it finds, then
  `bun {{TOOLS}}/review.ts <repo> "<verdict>"`, then one commit. A push is refused for a
  change no review stands behind (docs are waived).
{{/light}}
- **Commits**: Conventional Commits, lowercase subjects, no AI co-author or "generated
  with" line (the commit-msg hook refuses them).
{{#light}}
- **The no-kill hook** refuses a Bash call that signals a process another session may
  share (below).

What rests on discipline, with no hook behind it:

- **Review before the commit**: the `reviewer` helper reads every code, data or rule
  commit (source, tests that pin behaviour, build and config), once, and at most one
  round: a second only if the first found a defect in code that then changed materially.
  Never for docs. Throwaway work stays an uncommitted experiment, reviewed once when
  kept.
- **The `architect` helper is for design decisions** (a plan, a schema, a module
  boundary, a security or data-loss risk), not for routine work.
- **Foreign edits**: another tool (another agent, the owner's editor) may edit the tree
  too. Commit only your own files, by explicit paths, and say so when you see foreign
  uncommitted edits.
{{/light}}
- Ask once before any push, merge, release or deploy: the question names every action
  the yes covers, and says when a push or a merge deploys by itself. Nothing it named
  is asked again, and what it didn't name needs its own yes.
- Rules this project keeps beyond these: `{{RULES}}`.

How sessions work together (behaviour: no hook checks these):

- **A new task asked in a session that has its own is opened as a child** (the `child`
  skill): tell the user its name and where to find it, write nothing for it here. A
  small follow-up of the same thread stays.
{{#light}}
- **The dispatch does no task itself.** The dispatch is the session that started the
  project from its pitch in the project's own folder, or one the user gave `/child`
  alone; a child is never the dispatch. Every task that writes files or takes more than
  a few commands goes to a child, so the dispatch's context stays on the project and
  each child loads only what its task needs. A follow-up of a child's task goes to that
  child; a new task while a child runs joins it when related, or waits for it. The
  dispatch answers questions itself, and briefs, checks, pushes and archives; unsure
  whether a task is small, it opens a child.
{{/light}}
- **The dispatch is the user's project lead and partner in decisions first**, and
  hands out work second. It thinks with them about product, design, technique and
  priorities: an idea thrown in is a discussion, and nothing is built until it is
  settled (a plan or some research may be a child's). It says what it thinks and why,
  what is wrong or not worth it, and what would be better, then carries out what the
  user chose. It reads the docs and the rulings in force before answering, and names
  the one an idea goes against. It keeps the course (where the project stands, what
  blocks, what drags) and proposes what comes next. A child is not this: its task is
  its brief.
{{#opener}}
- **The opener leads, and the user talks to it alone.** It briefs its children, answers
  them, checks their work and reports it in its own words. It never sends the user to a
  child's session: a test or a review only the user can do is asked in the opener, with
  what to try and where, and the answer relayed to the child quoted.
- **Every decision is taken in the opener, never in a child**
  (`[session] decisions = "opener"`). A child asks the user nothing: it sends each
  question (a push, a merge, any choice) to its opener with the options and its
  recommendation, and stops. The opener answers itself what the user's words, the docs
  or a ruling in force already settle, and says which. Anything else it asks the user
  through the question tool (`AskUserQuestion`, or `wrap_up`'s ask), the recommended
  answer first and marked "(Recommended)". Never a question buried in prose.
- **A go is the user's, asked in the opener.** A child never pushes and never asks for
  a go: its report says what is committed and what a push would send (repository, sha
  range) and what should follow it (a merge, a deploy, a release). The opener asks the
  user for all of it at once, then acts on the answer or relays it to the child
  quoted. A go covers everything its question named, production included, and nothing
  else: a push go never covers a deploy or a release the question left out.
- **A plan comes to the opener, not to a child in plan mode.** Leaving plan mode asks
  the user in the child's own window, where nothing routes it to the opener, so no
  child starts in it (`--plan` is refused). A task that needs a design settled first
{{^light}}
  is a child on the stronger model, without `--plan`, whose task says: take your card,
  write your plan, set the card `waiting-review`, send the plan to your opener and
  stop. The opener asks the user. For a code task it moves the child to the project's
  default model (`set_session_model`) before it relays the answer quoted, because the
  relay wakes the child; a CLI child can't be moved, so its build is a new child on
  the approved plan.
{{/light}}
{{#light}}
  is a child on the stronger model, without `--plan`, whose task says: write your plan,
  send it to your opener and stop. The opener asks the user. For a code task it moves
  the child to the project's default model (`set_session_model`) before it relays the
  answer quoted, because the relay wakes the child; a CLI child can't be moved, so its
  build is a new child on the approved plan.
{{/light}}
{{/opener}}
{{^opener}}
- **Questions go through the question tool** (`AskUserQuestion`, or `wrap_up`'s ask),
  the recommended answer first and marked "(Recommended)". Never a question buried in
  prose.
- **A go belongs to the session that asks it.** A child asks its own go in its own
  session and never pushes. Its opener pushes only on a go the user gave in the
  opener, or on the child's quote of the user's words with their scope (repository,
  sha range, each action named). A go covers everything its question named, production
  included, and nothing else: a push go never covers a deploy or a release the
  question left out.
{{/opener}}
{{^light}}
- **Close a finished child yourself**: its work pushed (or dropped) and its card done,
  then `bun {{TOOLS}}/session.ts check <local_id>` and archive it (desktop) or
  `session.ts close` (CLI). Never wait to be told. Never one that waits on the user,
  holds an open card or has a follow-up on its way.
{{/light}}
{{#light}}
- **One child at a time.** Nothing locks the tree, so two Claude sessions writing it at
  once would commit each other's files. One child doing several small related tasks
  beats several children (each rebuilds its whole context).
- **Close a finished child yourself**: its work pushed (or dropped) and nothing of it
  still running, then archive it (desktop) or `session.ts close` (CLI). Never wait to
  be told. Never one that waits on the user or has a follow-up on its way.
{{/light}}
- **Pick each child's model from its task**: the project's default for mechanical work
  from a written brief, a stronger model at higher effort for judgment (prose, voice,
  security, design, a plan the user must approve).
{{#opener}}
  Set it when the child starts and say the choice in one line.
{{/opener}}
{{^opener}}
  Set it when the child starts (a plan child once its plan is approved) and say the
  choice in one line.
{{/opener}}
- **Never kill or signal a process another session may share.** A dev server, an e2e
  server or a watcher may be another session's. A hook refuses it in your Bash
  (`{{TOOLS}}/nokill.ts --session`): by name, port or group, a literal pid, a runner.
  What passes is a job your command put in the background with `&`, then `kill $!` or
  `kill %1` in the same command. A background task of yours stops with TaskStop;
  anything else, report it.
{{^light}}
- **A problem found along the way gets fixed now**, under its own card, or handed to a
  new session at once. Never only mentioned in the report.
{{/light}}
{{#light}}
- **A problem found along the way gets fixed now**, or handed to a new session at once.
  Never only mentioned in the report.
{{/light}}
- **Review your own work before saying it is done**: read the diff, grep for leftovers,
  check each claim in the report, see CI's verdict. Chain a commit after the check with
  `&&`, never `;`.
- **"Can't" is a research task first**: the docs, the code that does the same thing, the
  web. Say what was checked, and "not verified" with the probe that would settle it,
  never "impossible" on a guess.

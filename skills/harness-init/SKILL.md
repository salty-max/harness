---
name: harness-init
description: Start a new project from its pitch, or put the harness into a repository that lacks it. Use it, without being asked to, when the user describes or pitches a project to build (what it is, its stack, its platforms, its game) in an empty folder, a folder with no harness.toml above it, or a git repository with no harness.toml; run its pitch flow then (a local repository with git, a stack skeleton with one test and a passing check, the light harness, a CLAUDE.md written for the project, a README, docs/decisions.md, a first local commit, GitHub only on the user's go, its Punaise board when the session has Punaise's tools, then the session as the project's dispatch). Use it too when the user asks for the harness, its hooks, the light or full profile, the board or the review gates in a repository or a folder of repositories that lacks them, in the WoW family or outside it. Not for work inside a project that already has a harness.toml: that project's own CLAUDE.md governs.
---

# The harness in a project

`init.ts` lives in the harness repository. This skill is linked from
`~/.claude/skills/`, so the checkout is two folders above this file's real
path (`realpath` the link). Call it `$HARNESS` below. Needs bun and git,
nothing else. Design and reasons: `$HARNESS/docs/design.md`.

`init.ts` is idempotent (what is there is kept, a second run only brings the
copies up to date) and commits nothing.

Two modes: the harness in a project that exists (steps 1 to 4), or a new
project from a pitch (the last section, which ends in the same steps). A pitch
given in a folder with no `harness.toml` in it or above it is the pitch mode,
whether or not the user named the harness: run it, don't ask whether to. (Not
`config.ts root` to tell: it falls back to the harness checkout's own project.)
A pitch inside a project that has one belongs to that project's rules (in the
WoW family, a new addon is `wow-new-addon`'s).

## The profile

- **light** (the default): one Claude session writes at a time. The hooks check
  the q check stamp on a push, the commit message's trailers, and the no-kill
  gates; the reviewer and the architect are a habit written in CLAUDE.md, not a
  gate. No board, no card, no packet, no recorded review.
- **full** (`--profile full`): several sessions write at once in one checkout
  (the WoW family). The board is the lock, a push wants a recorded review.

The profile is `[project] profile` in `harness.toml`; a file without one is
full (every project set up before the profiles). Switching is an edit of that
line, then `--section-only`.

## 1. Look first

- Is the target a git repository, or a folder of them? Both work. No `.git`
  yet: `git init`, local only. Creating a GitHub repository or pushing is the
  user's go.
- Its check: `package.json`'s `check`, else `test`, else `bun test`. The push
  gate refuses a tree with no passing check stamp, so if the project's check
  is something else (make, go, cargo, pytest), pass it with `--check`.
- Already inside the WoW family (`~/code/wow-addons/<repo>`)? Then also load
  `wow-harness-init`: the family carries one stamped copy, not one per repo.

## 2. Run it

```bash
(cd $HARNESS && bun init.ts <project> --dry-run)
(cd $HARNESS && bun init.ts <project> [--profile light|full] [--name n] [--check "<cmd>"] [--tools dir])
```

It writes:

1. `harness.toml`: the profile, the shape and the check it found
2. the tools and githooks, vendored and stamped into `harness/` (`--tools`
   to rename the folder)
3. the hooks installed in each repository
4. `.claude/settings.json`: asks before what cannot be undone (a repository, a
   Vercel project, deployment, variable or stored files removed, `--prod` by
   hand) and what gets past the harness (`core.hooksPath`, `--no-verify`, the
   GitHub token shown), merged in, never replacing a key. A push, a merge, a
   release or a deploy through git raises none: the user's yes in the conversation is what
   allows it (`doctor.ts` names the template's asks a project lacks), less the
   ones `[asks] skip` names (below); and the session's no-kill gate, a
   PreToolUse hook on Bash running the vendored `nokill.ts --session`
   (`templates/settings-hooks.json`: a kill by name, port or group refused in
   the session's own Bash, its command's own children let through; when the
   gate can't run, a call that mentions a kill is refused and the others warn).
   `doctor.ts` names it missing, not the template's, or running a `nokill.ts`
   the project lacks
5. `.claude/agents/reviewer.md` and `architect.md`, where there are none; a
   copy that is there is the project's and is kept, and `doctor.ts` names one
   that lacks a rule of the template (a block marked `<!-- harness:rule NAME -->`,
   such as `bash`: what the helper's Bash is for and never does) or the gate
   behind it (a `hooks:` PreToolUse block on Bash in the frontmatter that runs
   the vendored `nokill.ts`, which refuses a kill; `doctor.ts` also names a
   hook whose `nokill.ts` the project lacks, which would refuse every Bash call
   of the helper). Add the block by hand, reworded as the copy likes, the mark
   kept, and the hook's `{{TOOLS}}` your tools dir. The hook is skipped in an
   untrusted folder: accept the workspace trust where the helpers run
6. a Harness block in `CLAUDE.md` between `<!-- harness:start -->` and
   `<!-- harness:end -->`, rendered for the profile: a later run replaces only
   the block
7. `.gitignore`: `.harness/` and `.cache/`

A vendored copy is never hand-edited: change the tool in `$HARNESS`, commit,
then `bun harness-sync.ts <project>` (`--check` fails on a hand edit).

The rest of this section is the full profile's. A project whose every child
session works in a git worktree of its own (a branch each, the work meeting in
pull requests) says so in `harness.toml`:

```toml
[hooks]
lock = false        # nothing is shared to queue for: the board is a list
[session]
worktrees = true    # session.ts and the child skill open every child in one
[checks]
queue = true        # optional: one check at a time on the machine, the others wait
# queue_limit = 30  # minutes a queued run may take before q stops it (0: none); `q.ts --limit <min>` for one run
[asks]
# skip = ["Bash(gh repo delete *)"]   # asks of the template this project leaves out, exact strings: only when its own
                                # safeguards stand in. init.ts then neither merges nor keeps them.
                                # A user-level ask is the user's: harness/claude-hooks/ask-push.ts keeps it per folder
```

and renders its Harness block again (`bun init.ts <project> --section-only`):
the lock's words go and the worktree rules come. In either profile a child asks
the user nothing: it sends each question and go to its opener, which leads
(`[session] decisions = "opener"`, the default; `"child"` has the user answer
each child in its own session). `doctor.ts` names a block that no
longer matches the config. Install the hooks from the main checkout only
(`hooks.ts install .` refuses a worktree: `core.hooksPath` is the
repository's, every worktree's, and what it writes is the absolute path of the
main checkout's githooks, so a worktree's own copy of the tools never replaces
them).

Given a worktree of the project, `init.ts`, `harness-sync.ts` and `doctor.ts`
write and judge that worktree's own files (its copies, `CLAUDE.md`,
`.claude/settings.json`, the config text a branch changed), never the main
checkout's; `init.ts` leaves the hooks to the main checkout and says so.

## 3. Check it took

```bash
(cd $HARNESS && bun doctor.ts <project>)     # exit 1 lists what is wrong
bun harness/q.ts check -- <the check>        # in the project: the first stamp
```

Then prove a gate once: a commit message with a "generated with" line is
refused, and `bun harness/hooks.ts status` shows the hooks and HEAD's check.
Nothing is pushed for the test. Two known traps: husky's `prepare` can take
`core.hooksPath` back on `bun install` (run `hooks.ts install .` after it),
and a check that isn't `bun run check` needs `git config harness.check`.

## 4. Commit

- First, with Punaise's tools in the session and no workspace named in the
  project's `CLAUDE.md`, offer it a board in one question (« The Punaise
  board » below). On a yes, write the « Punaise board » section of its
  `CLAUDE.md` (`project-claude.md` has it), outside the Harness block: without
  it no later session knows the board is there.
- Read the whole diff. The project's own `.claude/settings.json` keys and
  `CLAUDE.md` text must be intact: the project's own rules go above or below
  the Harness block, never inside it.
- One local commit, Conventional Commits, no AI trailers:
  `chore: the harness at <sha>` (the copies carry the harness repository's
  commit). Vendored copies and hooks are waived by the review gate, anything
  hand-written in the same commit isn't.
- Full profile only: the project's first task opens its card (`bun
  harness/board.ts add …`): the commit hook refuses a Claude session's commit
  without a running card. The light profile has none.

## A new project from a pitch

The input is a pitch: a few sentences on what the project is. The output is a
local repository set up whole. `new.ts` lays the deterministic part (git, the
skeleton, the harness); the session writes what must be the project's own
(CLAUDE.md above the block, the README, the decisions file).

1. **Derive** from the pitch, without asking: the name (a lowercase slug, the
   package's, the folder's and the remote's), the stack (`bun $HARNESS/new.ts x`
   with no `--stack` lists them: `ts`, TypeScript on bun; `c`, C17 with CMake), the
   C prefix if any, the kind (game, engine, tool, site), whether it builds on
   someone else's work, what sizes it, its platforms. The folder is the
   session's own working folder when it is empty, or the top folder of an
   empty repository, with no `harness.toml` in it or above it, because that is
   where the session and the children it opens work (a repository that holds
   code already takes the retrofit above, not a pitch); otherwise
   `~/code/<name>`. In the session's own folder the name is the folder's
   basename when that is a valid slug; when it isn't (`My Game`), the name
   question below offers slugs and says the folder keeps its own name. The
   commands from step 6 on run in the project's folder (`cd <folder>`). The
   GitHub owner the remote will name is `gh api user
   --jq .login` (a read: nothing is created). Read the owner's global `~/.claude/CLAUDE.md` and one model
   from `project-claude.md` beside this file.
2. **Ask** only what the pitch leaves open, in one call of the question tool
   (`AskUserQuestion`), each question standing on its own, the recommended
   answer first and marked « (Recommended) », at most these:
   - the name, when the pitch names nothing: two or three slugs drawn from it;
   - the stack, when the pitch implies none, or one with no stack folder yet
     (« Other »: the session writes that skeleton by the stack contract below);
   - private or public, when the pitch builds on someone else's work or is
     unclear about it: « Private, never published (Recommended) » first;
   - the board, when Punaise's tools are there and no workspace is the
     project's (« The Punaise board », its first two points, read first).
   A pitch that settles them all gets no question. In a child of a project
   whose decisions are the opener's, the questions go to the opener and the
   child stops.
3. **Lay it**, a dry run first:

   ```bash
   (cd $HARNESS && bun new.ts <folder> --stack <stack> [--name n] [--prefix p] --dry-run)
   (cd $HARNESS && bun new.ts <folder> --stack <stack> [--name n] [--prefix p])
   ```

   It makes the folder and `git init -b main` (no remote), writes the stack's
   skeleton (one test, a check that passes on it, the stack's `.gitignore`),
   runs the stack's setup (`bun install` for ts), then `init.ts` with the
   stack's check, light. A file already there is kept, never overwritten.
4. **Write** the project's own files, following `project-claude.md`:
   - `CLAUDE.md`, above `<!-- harness:start -->`: identity, language, the
     project's rules, the universal ones worded for it and the blocks its pitch
     brings;
   - `README.md`: what it is, the commands, the folder map;
   - `docs/decisions.md`: the rulings, the first ones being what the pitch and
     the answers settled;
   - the « Punaise board » section of `CLAUDE.md`, when the project has a
     workspace (`project-claude.md` has it);
   - `.gitignore` lines the rules name (a source folder that never enters the
     repository).
   For ts, `bun run format` (Markdown is in `.prettierignore`: prose keeps its
   wrap).
5. **Look**: `(cd $HARNESS && bun doctor.ts <folder>)` says nothing is
   wrong. No reviewer round for this commit: the skeleton is the harness's,
   tested there, and the rest is prose; read CLAUDE.md once more against
   `project-claude.md` instead.
6. **Prove the gates once**, with nothing committed: the installed commit-msg
   hook refuses an AI co-author line (a person's passes), and `bun
   harness/hooks.ts status` shows the hooks:

   ```bash
   mkdir -p .cache && printf 'test\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > .cache/msg
   "$(git config core.hooksPath)/commit-msg" .cache/msg   # exits 1, refused
   ```
7. **Check and commit**, chained: `bun harness/q.ts check -- <the check> &&
   git add -A && git commit -m "chore: start <name>"` (q stamps the tree the
   commit holds; lowercase, no co-author line, no « generated with »).
8. **Offer GitHub, never do it unasked**: one question, « Keep it local for
   now (Recommended) » first, then « Create the private repository and push
   main ». Only on that answer: `gh repo create <name> --private --source .
   --remote origin`, then `git push -u origin main` (by name). The pre-push
   hook wants the stamp from step 7. With a Punaise workspace, ask the user to
   name the new repository in its settings on the web (no tool does): Punaise's
   `pickup` finds a session's workspace by it.
9. **Fill the board**, when the project has a workspace: « The Punaise
   board », from its third point.
10. **Become the project's dispatch**, without being asked, when the project
   is the session's own folder: the session that set it up knows its pitch and
   its rulings, so it leads everything after: it opens and briefs the
   children, answers them, works from the board, and is the one session the
   user talks to. Follow the `child`
   skill's « `/child` alone: the dispatch »: say in a line that this session
   is the dispatch now, and from then on every new task the user asks here is
   opened as a child. The project's CLAUDE.md carries the same rule (« The
   dispatch does no task itself », in the Harness section of a light project),
   so it holds after a compaction, when this skill's text is long gone. The
   child skill's model rule
   holds: a dispatch off Sonnet says so in the same line and asks the user to
   switch. When the project went
   to `~/code/<name>`, this session's folder is not the project's, so its
   children would open in the wrong place: say instead that the project's
   dispatch is the first session the user opens in `~/code/<name>`, and that
   `/child` there makes it one.

### The Punaise board

Punaise is the owner's corkboard for projects built with agents: a card holds a
task's whole brief, and a session picks it up through MCP with no chat. Its
tools let the dispatch run the project's work: it plans (milestones, cards
with acceptance criteria, dependencies, labels, columns), sees what is ready,
and each child claims its card, ticks the criteria with evidence and posts a
handoff the next session starts from. Their names end in `list_workspaces`,
`create_card`, `next_card` and so on, under a server whose name holds
`punaise`; they may be deferred, so look with ToolSearch (`punaise`) before
saying they aren't there. What each one does and which grant it needs is in its
own description: read that, not a list here, because the server moves faster
than this file.

1. **No tools**: say in one line that the project can have a board once Punaise
   is connected (<https://punaise.jellycat.fr/docs/setup>), and go on without.
   Tools that ask for a sign-in: the user signs in through `/mcp`.
2. **Find the workspace**: `list_workspaces`, the one whose `repository` is the
   project's or whose name is. None: no tool creates a workspace or a grant,
   both are the user's on the web. Ask it in step 2's call: « It's there: I
   created the workspace <Name> and gave this client access (Recommended) »,
   « Go on without a board ». The question says what to do first: create the
   workspace on punaise.jellycat.fr, name its GitHub repository if it has one
   already (else step 8 comes back to it), then in Connections, Change access,
   tick it with every action, Create and Manage the board included (both are
   off by default). Then `list_workspaces` again.
3. **The columns**: a new workspace has Backlog, In progress, Review and Done
   (or their French names). Add Ready after Backlog (`create_column`) and mark
   it (`update_column`, `ready: true`), so what is next is a column and not a
   guess, and mark the last one done (`done: true`): neither is marked at
   first. A workspace that already has cards keeps its columns' names and
   order, but still wants one marked ready and one done: with no done column a
   finished card goes on blocking those that wait on it, and nothing refuses a
   card whose criteria are unmet.
4. **The plan**: the pitch's milestones in order, each named by what it ends
   in; a few labels by area, plus « owner decides ». Then the cards of the
   first milestone alone, since later ones change: one card per child, a brief
   that stands without this chat, two to six acceptance criteria a session can
   show evidence for, its milestone, its dependencies. A card that can't start
   without a ruling carries « owner decides » and names the question. Nothing
   the pitch doesn't hold: an idea of yours is a question, not a card. Cards
   that can start go in Ready, the rest in Backlog.
5. **Show it** in a few lines (the milestones, the first cards) with the
   board's link. That is the plan the dispatch works from: the user changes it
   on the web or in words here.

A call refused for a grant: name the grant and the fix (Connections, Change
access) once, do the rest, never a way round it.

**The stack contract**, for a stack that has no folder yet: a folder
`templates/stacks/<stack>/` in the harness repository with `stack.json`
(`about`, `check`, `setup`), every file ending in `.tmpl` (inert in the
harness: no test or tool there reads it), `_` for a leading dot, `{{NAME}}`,
`{{PREFIX}}`, `{{PREFIX_UPPER}}` and `{{TOOLS}}` filled in paths and text, one
test, and a check that passes on the bare skeleton (`new.test.ts` holds every
stack to it). Add it there and commit it, rather than hand-writing a skeleton
into one project.

## What it does not do

No GitHub repository and no push unless the user says so (the pitch's step 8),
no CI, no secrets. No model choice (that is the project's
`.claude/settings.json`). `init.ts` alone doesn't write the project's
`CLAUDE.md` map: the block it adds points to it for the project's own rules;
the pitch mode has the session write it.

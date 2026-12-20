# harness-view

Piece D of the harness (`../docs/design.md`; the family's account is `addon-kit/docs/harness.md`): a live pane
and one status line showing the harness at work. A Claude Code mod (function
hooks), no router, nothing sent anywhere.

## Projects

The pane reads one or more projects (2 November 2026): the family folder
and standalone repositories with their own harness, today
`~/code/warcraft-puzzles`. `bin/snapshot.ts` resolves the folders (`resolveRoots`),
the family first, whatever the order named:

1. `--root <dir>` (repeat it), else
2. `HARNESS_ROOTS`, colon-separated, else
3. `~/.config/wow-addons/harness-roots`, one folder a line (`#` comments, `~`), else
4. **discovery** (2 November 2026): the family (`WOW_ADDONS_ROOT` or
   `~/code/wow-addons`) and every folder next to it (its parent's children,
   `~/code`) that holds a `harness.toml`, by name (hidden folders and folders
   without the file ignored). A new project needs nothing but its
   `harness.toml`, no bootstrap and no list to edit. A `WOW_ADDONS_ROOT` is
   the family alone.

Any of 1 to 3, or a `WOW_ADDONS_ROOT`, overrides discovery whole.

A **family** root (it has `addon-kit/q.ts`) is a folder of repositories: its
tools are `addon-kit/`, its board `board/`, its log
`.cache/harness/events.log`. Any other root is **one repository**, the root
itself (a row named as the folder), its tools, board and log where its
`harness.toml` says (`[tools] dir`, default `harness`; `[state] dir`, `board`,
`cache`, default `.harness`, `.harness/board`, `.harness/cache/events.log`).
Its q.ts and board.ts must export the readers the pane needs, else the rows
fall back to HEAD alone and the plain card parser. The repository names are
the pane's keys: two projects never share one.

Every row of the snapshot (repository, card, event, session, gate, lock,
slip) carries its `project`; `projects` lists them (name, folder) when there
are several, and `usage.byProject` and `helperDayBy` split the day's tokens
and the helpers' runs the same way (a transcript row belongs to the project
whose folder its `cwd` is under, a worktree included; `usage.models` stays the
whole machine's, transcripts outside every project included).

**A pane is its session's project** (2 November 2026; it merged every project
until then). `ownProject` in `hooks/scope.ts` takes it from the session's own
row in the snapshot (the registry's `cwd` against each root, as every row is
placed), else from the session's root against the projects' folders, and
`scopeSnapshot` keeps that project's rows alone (repositories, cards, events,
sessions, gates, locks, slips, today's tokens, the helpers' days), once per
draw on the snapshot already read: no second read, no second poll, and the
atoms hold the whole snapshot, so a draw only follows a real change. The title
is `HARNESS · PUZZLES`, the Sessions box says `live in puzzles`, and nothing
of another project is mixed in. With one project nothing is scoped. The
family's own parts (the kit, the addons) are the family's repositories and
appear in its pane only.

**Other projects** have a block of their own under the Sessions box
(`OTHER PROJECTS`, drawn only with another project where something goes
on): per project with a live session or something waiting on you, its live
sessions, how many wait on you, how many cards wait on you (test, review,
a push's go), and its **dispatcher** with a **Go** button (blank without
one). A project with nothing live and nothing waiting is no row (20
December 2026). The status line
keeps the sessions waiting on you across every project (nothing else says
so), the rest of it is this project's.

**The dispatcher** (`dispatcherOf`, from the live sessions alone, no schema)
is the session a project's tasks are opened from: for this session, the root
of its own opener chain (a child goes to the session that opened it); else a
session nobody opened that used the `child` skill (one the user typed `/child`
in first), else the one nobody opened with the most live children; none when
no session opened another and none used the skill (`no live dispatcher`). Go
does what Open does, hands the desktop the session's own link
(`/usr/bin/open claude://claude.ai/epitaxy/<id>`). The mod API has no call
to focus or open another session (checked 2 November 2026 in the types: no
session, focus or link noun reaches past the mod's own sites), so the link
through macOS is the way, the one the Open buttons use. A dispatcher that is a terminal session has no window
to bring up (`a terminal session`), a background one (`claude --bg`) shows the
command to join it (`claude attach <name>`, the name in quotes when it has spaces), this session's own says `this
session`. The Sessions box shows the dispatcher of this project in its own row
under its header, when it isn't this session.

Which sessions show the pane is decided by the mod without a snapshot and
without bun: the session folder is under the family, or under a folder next
to it holding a `harness.toml` (one `/bin/test -f`; a worktree,
`<project>/.claude/worktrees/…`, is under its project, so it counts as it).
Under an explicit list (which overrides discovery) the decision is the list the
last snapshot kept. A sibling git worktree (a `.git` file) is not a project. A session outside every project starts no
process of consequence (a `test` and a `cat`, never a bun) and never a bun.

`~/.cache/harness-view/roots.json` stays as a **cache**, not the truth: each
read writes the resolved folders there (`snapshot.ts --roots` prints them
too) with each project's board, log and tools folder, which the mod reads with `cat` for the
pane. It carries the explicit list's decision, and when it lacks a project
found beside the family the mod runs `snapshot.ts --roots`, which writes it
again. Deleting it loses nothing. A root added during the day makes that
day's transcripts read again (the cache is keyed by the roots).

## What it shows

The flow diagram of the mock-up the user shared (an "opusplan" dashboard in
a video, 20 October 2026), drawn in text with this family's numbers. Boxes
in each model's colour (Opus lavender, Sonnet orange, Haiku blue, the gates
green), connectors and arrows between
them, bars of block characters with a checkered rest, statuses ok green,
waiting amber, failed red. The mock-up's "JEV router" is not ours: its place
holds the gates, the part of the harness that runs in code.

- **Header** (no box, a rule under it, 25 October 2026): the harness's
  name, when the numbers last changed and Refresh, then the plan's rate
  limits as meters (green, amber from 80%, red from 95%), each with its
  reset, once they are read (no `limits: …` line before); past 80% the title
  names the fullest window (`· seven day at
  86%`). They stack where they don't fit side by side (a bar of 8 at
  least), and under 64 columns, named `5h` and `7d`. Then the **cost line**
  (20 December 2026): `cost $4,181 est. at list price, since 12 Oct · today
  $20.10`, the project's total over every transcript of its folder ("The
  cost" below), absent until `bin/cost.ts` first ran. The
  settings' model, mode, context window, ask rules and subagent model were
  rows of a box until 25 October 2026: the settings are one file away.
- **Main session** (its model's colour), laid out as the other
  boxes: `PLANNING` or `BUILDING` and the model of its last call, the
  session's title after it (cut first), its state on the right in plain
  words (`idle`, `working`, `reviewer running`, no brackets); the context as a meter to the box's
  edge; the effort, and the cost on the right (the state on a line of its
  own under 64 columns). The phase is the
  transcript's permission mode, the last one its transcript records
  (`bin/snapshot.ts`): a `permission-mode` row (written again most turns),
  or the `permissionMode` field of a main-loop user record, whichever comes
  last; a mode naming `plan` is planning, anything else building. A
  `claude -p --permission-mode plan` probe (25 October 2026) wrote no row,
  only `"permissionMode":"plan"` on its user record, hence both.
  Interactive plan mode (Shift+Tab, opusplan) has not been caught in a
  transcript yet: it is read from the same row and field, the one
  inference left. Under the settings' `opusplan` a session planning on
  another model than Opus says `WANT OPUS` in red (`stance` in
  `hooks/format.ts`). Building on Opus is not flagged, the plain model is
  there to read: the settings can't tell a code session meant for Sonnet
  from a prose one meant for Opus (`--model opus` never reaches them).
  Until 25 October 2026 the phase sat in the header and the box was
  narrower than the rest.
- **Gates**: what waits to be pushed (the repositories with commits their
  upstream lacks, or no remote has on a branch never pushed, `to push 6`): how many of them are stamped (`fresh`,
  pre-push lets them through) and reviewed (`current`, a verdict on HEAD
  whose reviewer read all the push sends: its packet's base already on the
  upstream and its tip not yet, the commits after the tip its findings'
  fixes),
  amber while one isn't; with nothing to push the box is its title and
  `nothing to push`, no meters. Its title is `GATES` alone, a spinner after it
  only while a q.ts run goes on (the `q · hooks · review [ - ]` it carried went
  on 20 December 2026). At work only while a
  q.ts run goes on, in any session, the run named under the meters (`q
  check · yonder`, `+1` for more). A check waiting its turn in the machine's
  queue (`[checks] queue = true`, queue.ts) is said under it, dim, `waiting ·
  q check · hundo +1` (the next to run first), and never lights the box: only
  what runs does. The snapshot's `queued` reads the queue's `waiting/<ms>-<pid>.json`
  tickets, read only (queue.ts sweeps the dead ones, the pane never writes),
  those whose process lives and started no later than the ticket; the folder is
  `HARNESS_QUEUE` (`off`: none), else `~/.cache/harness/queue`, and it is read only
  while a project's `[checks] queue` is on. A ticket belongs to the project whose
  folder holds its `where` (a worktree under it too), else to the one that has
  a repository of its name.
- **A light project** (`[project] profile = "light"`, 20 December 2026) has in
  the gates' place one box a repository: its name and `HEAD 7d6eb4e`, the
  check stamp on the right (`checkMark`: `✓ 6m`, `· 2d old`, `✗ 3m exit 1`,
  `no check`; a spinner and the run while q.ts runs there), and under it
  `4 to push` or `nothing to push` (`no remote`), then `3 files uncommitted`
  or `no uncommitted edits` (`git status --porcelain`, read for a light
  project alone). No board, locks or repositories' box, no review or card
  column, no empty box standing for them; its status line counts a stamped
  push as ready (there is no review gate). The snapshot's `light` lists those
  projects, `isLightPane` in `hooks/scope.ts` says whether the pane draws one.
- **Helpers**, fanned out from the gates (up to four from 100 columns,
  three from 66): running ones first, then the family's that worked today,
  the busiest first (by runs, then the latest), the Opus ones (the
  reviewer, the architect) among them; a helper that never ran today isn't
  drawn. Each with its model and state (`opus 5.5 · idle`), runs and tokens (or its live context
  and calls). A running Opus helper says the moment it was called at
  beside its name (`reviewer · before a push`: `momentOf` in
  `hooks/format.ts`, the reviewer's the push, the architect's read from
  its brief). A run is summed as it ends: its result for a helper in the
  foreground, the notice of its end (`<task-notification>`: status,
  tokens, time) for one in the background, which every helper is now (its
  result only says `async_launched`; until 25 October 2026 those were
  never summed and the fan-out stayed empty). Not summed: a helper
  resumed after its first notice (SendMessage: the call is closed by then,
  and the end's event is once a call) and a run that ended before the day
  began (a call open at midnight stays open, its end counts in the new day, when the day before was read). With none running or
  worked, and nothing handing back, the diagram ends at the gates.
  The planner, a tall Opus box of today's calls by moment, went on 25
  October 2026: two of its four moments were nearly always 0, and its one
  live part, an Opus helper at work, is what the fan-out draws.
- **Back to lead** (one row): the last helper's handback, tokens and time;
  "handing back" while a helper of this session has just finished and the
  shared numbers don't have its figures yet. Drawn only while a handback
  comes in (`HANDBACK_MS`), with the merge and its line: at rest it was an
  empty box (20 December 2026).
- **Repositories** (a full project's): each family repository's newest check stamp
  (`.git/harness/check-<tree>`, read through `addon-kit/q.ts`) and review.
  `✓ 12m`: HEAD's tree is stamped, so a push of HEAD passes pre-push.
  `✓ 12m +edits`: the same, with edits made after the check. `◐ 12m commit`:
  the working directory as it is was checked but not committed yet.
  `· 2d old`: the last check was on something else. `✗ 3m exit 1`: the
  last check run (q.ts's `.cache/logs/check.log`, a link to the newest run's
  log of its own) failed after the newest stamp. The review is HEAD's verdict, else the newest, as
  `addon-kit/review.ts` records it in `.git/harness/review-<sha>`, else the
  newest packet in `.cache/review/`, said in one word (`reviewWord`, 20
  December 2026; the verdict's sentence, cut mid-word, is the log's to say):
  `reviewed` (green), `4 findings` (amber, the count read from the verdict),
  `older review` (on another commit), and where something
  waits to be pushed, `partial` (its packet's range starts after the
  upstream, or ended with an earlier push: the push sends commits its
  reviewer didn't read) or `no packet` (no range recorded with it); `packet
  only`, `no review`. A dot before a
  name says who holds it (`addon-kit/board.ts`'s lock): `●` cyan while a
  running card names it (a session is at work there), `○` amber while
  only cards stopped mid-task do (blocked, or waiting on the user: their
  commits go out with its next push); the header counts the held ones. In a
  project whose board is a list, not a lock (`[hooks] lock = false`, the
  snapshot's `unlocked`), a running card holds nothing: the dot stays (a
  session is at work there) and the header says `● 1 running`, never `held`.
  A repository's linked worktrees (the project's own `trees.ts`, through the
  snapshot's `trees` on the row: its branch, the commits no remote has by
  content, the files uncommitted) are a row each under it, `↳ side ↑2 ±3`,
  only for one with work in it. A quiet repository (stamped with no edits since,
  nothing to push, not held, no failed check, no worktree with work) isn't a
  row: "12 more stamped, nothing to push". Without `trees.ts` (older tools)
  the rows show the main checkout alone.
- **Sessions** (this project's, `SESSIONS · 2 live`): one row a live session, waiting on you first, then busy,
  then idle: its status (a spinner while busy, amber while it waits on
  you, with what for: "permission prompt"), its title (`(dispatcher)` after
  the project's dispatcher's, which has no row of its own above the list
  any more), its main loop's
  last model with `plan` or `build` before it (the mode its transcript
  last recorded) and its helpers running, its newest open card's status (else its newest done one, dim;
  the column only where some session has a card, blank for one with none,
  never in a light project),
  how long since its status changed, and **Open** for a desktop session:
  the press hands the desktop app the session's own link
  (`/usr/bin/open claude://claude.ai/epitaxy/<its desktop id>`; the
  pane's links follow `https:` alone on the desktop, a button's press
  runs anything). This session's row says "this", a terminal one
  "terminal" (no window to bring up from here), a background one (`claude
  --bg`, addon-kit's `session.ts`; the registry's `kind: "bg"`) "bg":
  `claude attach` joins it by its name. Read from Claude Code's
  registry of live sessions, `~/.claude/sessions/<pid>.json` (what its
  agent list and ListAgents read: an internal format, read only, so the
  box says when it can't read it): each file a session's id, folder,
  title, status and desktop id, its fields checked before use, kept if
  its folder is the family's and its process lives (`/bin/ps` in the C
  locale, one call: the start it prints is the one the registry wrote,
  `procStart` in UTC, to two seconds, so a pid reused since is left out).
  A session that used skills today has a second line under its row, a dim label and the names in violet:
  `skills child (typed), wow-releasing ×2` (see "Skills" below).
  Its model, skills and helpers come from its transcript, whatever the day (the day's cache starts from the one before, 26 October 2026, so a session past midnight keeps them): an Agent call is
  open until its result (a background one: until the notice of its end,
  a user row or, mid-turn, a `queued_command` attachment), a helper's
  own calls aside, six hours at most. The Board says "session gone" on a
  running card whose session (an id, as `board.ts` writes it; an older
  card's name matches nothing) isn't live: it still holds its
  repositories until the user moves it. The status line counts the
  other sessions waiting on you.
  Under a session's row sit the sessions it opened (26 October 2026), each
  indented behind `└`: from `addon-kit/session.ts`'s records
  (`.cache/harness/opened/<short id>.json`: the short id starts the child's
  session id, the record names its opener), else the desktop's own file of
  the session (`~/Library/Application Support/Claude/claude-code-sessions/
  <account>/<org>/<local id>.json`, an internal format, read only, its
  `spawnedFrom.sessionId` kept in `~/.cache/harness-view/spawned.json`). A
  child whose opener isn't live stands alone.
- **Locks** (26 October 2026): who works where, by the board's own lock. Drawn
  only when it says what the repositories' dots don't (20 December 2026): a
  session waiting behind another's card, a holder whose session is gone, a
  write off the lock; never in a light project or one that keeps a list. The
  snapshot's `locks` (`readLocks` in `bin/snapshot.ts`) are `board.ts`'s
  `holders`, not a copy of its rules: per repository the session whose
  running card came first (cyan, `(session gone)` when it isn't live: it
  still holds), the other sessions' running cards after it (`then …`, red:
  told to wait), and the cards stopped mid-task there (`stopped …`, amber:
  blocked, or waiting on the user). A session's own later cards hold with it
  and are not queued. One row per held repository; a repository only stopped
  cards name is the Repositories' `○` alone. Without `board.ts` there is no
  `locks` and no box: the Repositories' dots remain. A project that keeps a
  list (`[hooks] lock = false`) has no lock rows and no off-the-lock marks.
  **Off the lock** (red
  `⚠`): the snapshot's `slips`, a session that wrote lately (20 minutes) in
  a repository where `board.ts`'s `mayWrite` refuses it, its words kept: no
  running card of its own names it, or another session's came to hold it
  first. A write is an Edit, Write or NotebookEdit call in the transcripts
  under a family repository (a helper's rows carry its session's id, so a
  builder sent into a held repository is its session's slip). Not a dirty
  tree: that can't say who wrote it.
- **Today's tokens** are no box any more (20 December 2026): the day's
  dollars are the cost line's, the tokens by model family the status line's.
  The snapshot still counts them from every transcript under
  `~/.claude/projects/**/*.jsonl` (each assistant message once, by its id,
  local day), on its own, not through `usage.ts` (25 October 2026), which
  answers what a card or a commit cost from one session's transcripts.
- **Board**: the cards in `~/code/wow-addons/board/*.md` (and each other project's board), written by
  `addon-kit/board.ts` and read with its own parser (`boardRows`, 20
  December 2026): running cards first, then blocked ones, then the newest
  four waiting or ready to push, the rest one line (`+ 9 more waiting on
  you, 37d to 44d old`); done cards are a count in the header (`3 done
  today`), no rows. No box on a light project or an empty board. Each card's repositories (`wow-data+yonder`), its status
  in its colour (waiting on you amber, running cyan, blocked red, done
  green); a blocked card says the repositories it waits for (those of its
  own another session's running card holds; that card is on the board
  too), or "free now" once nothing holds them (in a project with no lock,
  only the card it was told to wait on, `blocked --on`). The header counts what waits on you,
  what runs and what is blocked.
- **Log** (`LOG ●`, the beat says it is live): the last 6 events of today, or of the last 12 hours until midday (just after midnight it isn't blank), newest first: the time, the
  source in its colour (a helper as `opus:reviewer`), the repository and
  what happened, a figure on the right in its status's colour (stamped,
  failed, spawn, 86k tok, allowed).
  - `check` (or a q.ts run of another name): the verdict line and the
    stamp, written by `addon-kit/q.ts`;
  - `hook`: a git hook refusing a commit or a push (`githooks/_event`);
  - `review`: a verdict recorded by `review.ts`;
  - `board`: a card added or moved to another status (`board.ts`);
  - `skill`: a skill used, in violet: `child loaded` (the session called the
    `Skill` tool) or `wow-releasing typed` (the user typed `/wow-releasing`),
    so a skill that was meant to run can be seen running (see "Skills");
  - `helper`: a helper starting and finishing, in its model's colour, with
    its model, tokens and time (the Agent call and its result in the
    transcripts of sessions in the family folder);
  - `ask`: a push or release prompt the user answered, allowed or refused
    (a Bash result whose `permissionDecision` came from the user).

  The tools append to `~/code/wow-addons/.cache/harness/events.log`
  (`addon-kit/events.ts`; `HARNESS_EVENTS` names another file, `off`
  none); the transcripts' events are read with the usage, incrementally.
  Beside the log, `running/<pid>.json` is a q.ts run going on (written
  as it starts, removed before its verdict is logged): the snapshot's
  `gates`, those whose process lives and started no later than the run.

  Each project's switches are read from its `harness.toml` through the
  project's own `config.ts` (`switchesOf`, 20 December 2026: its `readToml`,
  the `include` followed, then `parseConfig` with the root given, never
  found, so its `HARNESS_ROOT` doesn't matter): `[project] profile` (a light
  project is in `light`), `[hooks] lock` (false is in `unlocked`; a light
  profile implies it), `[checks] queue`. A tools folder without that
  `config.ts`, or a file it refuses, is the defaults: full, the lock on, no
  queue.

### The cost

`bin/cost.ts` (20 December 2026) sums each project's estimated cost: every
transcript folder under `~/.claude/projects` named after the project's
folder or one under it, kept when its transcripts' `cwd` is under the
project and under no deeper project (`transcriptFolders`), each session's
transcript and its helpers' (`<session>/subagents/*.jsonl`). The replies are
read and priced by the project's own `usage.ts` (`turns`, `units`: list
prices by model family), and each counts once across the whole project by
its message id and request id (`sumReplies`): a forked child's transcript
carries its opener's replies, and they count once. The figure is a floor (a
transcript deleted before cost.ts first read it is gone) and an estimate (a
subscription isn't billed by the token).

Read once: `~/.cache/harness-view/spend/<the project's folder, named as
Claude Code names it>/` keeps one file a
transcript (its size, how far it was read, each reply's hashed key, dollars
and time), and a later run reads only the lines a file gained (a line not
yet ended waits; a shorter file is read again whole). A transcript Claude
Code deletes keeps its replies there, so a total never drops; one still on
the disk counts only while it is the project's (a project added under it
takes its transcripts away, their entries leaving the parent's cache, rather
than both counting them). A transcript
that can't be read keeps what it had, and the run goes on. A cold run
over the machine's five projects took 11.6 s, a warm one 0.4 s. It writes
`~/.cache/harness-view/cost.json` (`{ at, day, projects: [{ project, usd,
today, since, replies }] }`); the snapshot attaches it as `cost` and starts
cost.ts, detached, once the file is a minute old (`COST_MS`;
`HARNESS_COST=off` never, nor while `cost.lock` is held). cost.ts holds
`cost.lock` while it runs, its pid in it (taken over after ten minutes, and
let go only by the run whose pid it holds), so many sessions' reads start one
run. The snapshot's git reads take no optional lock (`GIT_OPTIONAL_LOCKS=0`):
a light project's `git status` every read never holds `.git/index.lock`
against a session's commit. Nothing is
written into a project, and nothing leaves the machine.

### Skills

To be sure a skill is actually used, not only installed. Two traces in a
transcript, both read with the usage: a `Skill` tool call (`input.skill`:
the session loaded it itself, `by: session`), and a user row holding
`<command-name>/name</command-name>` (the user typed it, `by: user`). Each
is one `skill` line in the log and one entry in its session's list (once a
name and starter, with a count). A typed command counts only when `name` is
a folder holding a `SKILL.md` in `~/.claude/skills/` or the family folder's
`.claude/skills/`, so `/model` or `/harness` stay out.

What it can't see: a skill whose `SKILL.md` was read with Read or cat
(the instructions were seen, nothing was loaded: no trace, no line); a
plugin's skill typed as `/plugin:skill` (not in those folders: loaded by the
session it shows, typed it doesn't); a skill the instructions were followed
from memory without loading; a skill a helper loaded (its rows are a
sidechain): a log line, but not on its session's list, which says what the
session itself used. And a line says a skill was loaded, never that
its steps were followed.

Every box of the diagram is the pane's width, one column at every width
(the mock-up's three columns, then two, until 25 October 2026); the width
decides only the header's limits (side by side from 64), the helpers'
count and the repositories' two columns from 96 (Today stood beside the
Board from 80 until 20 December 2026). Every column truncates rather than wraps.
Boxes side by side stand two columns apart, stacked ones a row apart,
except where a line of the diagram joins them.

**Motion.** Spinners, figures, a new line's blink and the live beat are
`hooks/motion.tsx`, a `Client` surface module drawn on the drawing thread
(about twelve frames a second, an instance drawn again only when it looks
different). On the desktop, the bars and the diagram's lines are vector
(`hooks/vector.ts`, an `Svg` the page draws as an image, SMIL for the
motion: Chromium runs it in an image, where the engine's `SvgProps` promises
it only in an `isInteractive` frame, seen with headless Chrome at several
moments of `--virtual-time-budget`); in the terminal they are characters
the motion module lights, in the editor and the phone characters standing
still (no `Client` there, and only the desktop's renderer was read). The
pane itself redraws only when a number moved. It moves when work does:

- a pulse runs down the diagram's lines while the main session's turn runs
  (session → gates), on out along the fan-out to the running helpers'
  boxes alone while one runs (the lines to the idle ones stay dark), and
  back from a helper's box to the lead once it is done, for six seconds
  (`HANDBACK_MS`: a helper of this session seen running, then not, and a
  `$.clock.after` that turns it off); never back before one is done, back
  and out at once when one is done and others still run. A dot on the
  desktop, the line's heavy strokes in the terminal. Only the lines that are on make up the
  pulse's cycle. On the desktop each line's pulse starts at the wall
  clock's phase of its cycle, so a redraw doesn't make it jump;
- a box at work wears a running border: the main session's while its turn
  runs, the gates' while a q.ts run goes on (the turn's pulse comes down
  to them all the same, but a turn or a helper isn't theirs),
  a helper's while it runs, the
  lead's while a handback comes in.
  On the desktop every box's border is four vector edges (rounded strips
  top and bottom cut to the box's width, sides the row stretches to its
  height, standing still at rest; at work they
  breathe brighter and fainter while a comet laps them, top, right, bottom,
  left, on the wall clock's phase. One frame at rest and at work, so a box
  keeps its size as work starts (measured: `HARNESS_PAINT_IDLE=1` paints
  the pane at rest beside the busy one); in the terminal the box keeps
  the terminal's own border, dimmed at work, and its top and bottom edges
  are laid over it (`edgeText`, on a plain Box at top 0 and bottom 0), a
  comet on each, a bold heavy head and a heavy tail of four: the top's
  left to right, the bottom's right to left, so the pair turns the box
  round, a cell a frame, then a pause as long as the sides. The motion
  module draws them: the pane doesn't redraw for them (it did every 450 ms
  for the beat that blinked the whole border before, 21 October 2026);
- the spinners (braille) turn while what they stand for works: the gates
  while a q.ts run goes on, the session in a turn, a helper while it runs;
- bars and figures (the context, the gates' meters, the helpers'
  shares) roll to a new value in half a
  second, and up from nothing as the pane opens;
- a new log line blinks its mark for six seconds;
- the live beat in the log's header pulses always, and the header counts
  the seconds since the numbers last changed.

Idle, everything else stands still. The editor and the phone draw no
`Client`: the same parts stand still there.

**Calm** (2 November 2026, on by default). The motion above cost a machine
with several panes open its CPU (`ideas/audit/pane-cpu.md`: about a hundred
Client redraws a second and 17 endless SMIL images per busy pane, times the
panes open). On the terminal and for `still`, calm draws none of it and removes no information: a working
spinner is a fixed glyph, a line at work stands lit in its colour, a box at
work has a bolder border, a figure shows its value at once, a new log line
shows its settled mark; the only part that moves is the `changed 4s ago`
count, once a second. A pane that isn't shown draws calm too, and its session
read waits five seconds (the status line's helper count can lag by as much). In calm a box at work has a bold border, in the terminal's stepped calm too; a line at work stands in its colour (stepped: its pulse runs over it); the terminal's calm steps (below). The motion comes back with `off` in
`~/.config/wow-addons/harness-calm` (read when the pane opens and every half
minute while it is shown) or `HARNESS_CALM=off` in the environment, which
outranks the file. `still` in the same
place (or `HARNESS_CALM=still`) is calm with no stepped motion at all.

**Stepped motion** (2 November 2026, the terminal's calm). Calm alone left the
terminal pane looking dead (a fixed glyph for every spinner, comets and
pulses gone). In the terminal, shown, calm keeps the working parts moving on
a slow beat (`STEP_MS` 500 ms, `hooks/motion.tsx`; a part looks at the clock twice a beat and draws when the beat moved; a working box is highlighted by a bold border, no comet laps it, a timer a box, and no border is dashed since 2 November 2026): spinners turn a notch, the
diagram's pulses run (one cell a beat along every line, so the
chain's lines stay in step on a shared cycle), and the live dot beats (its
own 400 ms wake, about two redraws a 1.2 s beat, also when idle). Bars, figures and blinks stay still.
Cost: a busy pane (the spinners and pulse lines at work, 13 timers on 2 November) redraws about 25 times a second, looking at the clock twice that (motion fully on:
about 280; the pane-cpu run counts them as `timerTicksPerSec`, `SURFACE=terminal`),
an idle pane's two parts (the count, the beat) about 3.5. A part re-arms its
timer when its pace changes. The desktop's calm is lively (below); only `still` or a hidden pane keeps it still.

**Lively calm** (3 November 2026, the desktop's calm). Calm alone left the
desktop pane dead while the terminal stepped. On the desktop, shown, calm now
keeps the working parts moving cheaply (`isLively`, `hooks/register.tsx`):
spinners on the same 500 ms step (Client, `step: true`) and the live beat on its 400 ms wake, bars
slide, figures roll and a new log line blinks (one-shots: their timers stop
when they settle), and the lines run a light SMIL, pulse dots on the
lines at work, while a box at work wears a static highlight (a tinted fill, a fifth of
its colour over the page's dark, and a bold edge, `tint` in `register.tsx`; the
comet and the breath cost the most and are gone from the desktop: 3 November
2026). Measured with `CALM=1 bin/pane-cpu.sh busy`
(desktop): 0.6 Client redraws a second (100-127 before calm), 31 timer ticks a
second (125), 16 `<animate>` elements in 5 endless images, the lines' dots alone (63 in 17 before calm);
idle: 3.5 ticks, no endless animation. The renderer's own CPU for the SMIL is
not countable from here: the user's check on the desktop. A pane not shown, or
`still` in the setting, draws the old calm (nothing moves but the seconds).

What the pane can't draw: no pixels (bars and meters are block
characters, an eighth of a cell at best), no charts or trends, no
background of its own (the mock-up's navy is the app's background here),
connectors only as text between boxes in the terminal, no smooth motion
there (a frame is a cell's change, twelve a second). The desktop's paint of borders,
colours and the `Client` regions is the desktop page's
own and was checked in tests only: the terminal's was seen (a `claude
--plugin-dir` session, and the whole pane painted with Ink, the motion's
regions mid-pulse included), the desktop app can't be captured from here. A prompt shows in the log once answered. Helpers, prompts and
their day totals are today's only (the tokens, the helpers' runs: the rows and the log are not).

The status line under the prompt (`$.ui.status`) says what claude-hud does
not: this session's phase and model first (`planning opus 5.5`, `building
sonnet 5.5`, `(want opus)` after a wrong one), then cards waiting, agents running, the repositories with something to
push that are ready (stamped and reviewed, stamped alone in a light project, `ready to push 0/6`; nothing
when none waits), today's tokens by model family. One line, beside claude-hud, which is left
untouched. `/harness` opens the pane again once closed.

The mod stays silent in a session whose project root is outside
`~/code/wow-addons` (or `WOW_ADDONS_ROOT`) and every other project above, and reads nothing in a run
that draws nowhere (`claude -p`) until a surface attaches. The root is read
again when a surface attaches and at each prompt, not only at the start:
the desktop starts a session in a spare folder of its own
(`~/.claude/spares/`) and moves it to the folder picked afterwards, with no
new start, so `/harness` and the pane come with the first prompt there.

## The push pane (25 November 2026)

When Claude Code is about to ask about a `git push`, a pane named **Push** opens
beside the prompt: per push its repository and remote (as last fetched), per ref
the range, the commits (eight, then `+ N more`), what a force would drop, and the
three gates as pre-push will judge them (check, review, trailers, each with why it
fails), or that none will run (`--no-verify`, `git -c`). It only shows: the answer is the prompt's, and the pre-push hook decides.
A push the rules let through gets none. The design and what was probed are in
`../docs/design.md`, "The push pane".

- `register.tsx` holds the hooks: `tool.check` on Bash (the verdict beneath first;
  on an ask for a command that names a push, `showPush` runs the project's
  `outgoing.ts` through `$.process.run`, sets the line under the dialog with
  `$.ui.notice`, opens the pane without the keys, toasts the line when the pane
  isn't placed, and returns the verdict unchanged, after 3 s at most whatever is
  left: the prompt waits for it), `tool.call` on Bash (closes it
  once its call resolves) and the Pane's `ui.render`. Every `$` call is spelled
  out in this module: the host refused a `$` passed through `deps.where($)` and the
  whole pane failed to load.
- `push.ts` is pure: the report's types, `summary` (the line), `paneRows`,
  `drawPush`, built with the table's element calls (no JSX: the global `h` is the
  entry module's alone).
- `pushWhere` finds the bun and the tools folder: the family's `addon-kit`, else
  the project's in `roots.json` (which carries `tools` now), else
  `<project>/harness`; none outside the projects the pane reads.
- `push.test.tsx` tests the pure parts. The hold and the drawing were seen in a
  live terminal session; the 2.1.295 kit raises no `tool.check` from a test's
  `$.tool.call` and routes no plugin Pane's render to a test hook.

## When the pane vanishes (5 November 2026)

The user's report: the pane keeps disappearing, on a day of one dispatcher
opening and archiving about thirty children. What was checked, and what it
showed:

- **The app pauses idle sessions, and a paused session has no mod.** The
  desktop's `CliGovernor` (`~/Library/Logs/Claude/main.log`) stops the Claude
  Code process of an idle session under memory pressure or at its process cap
  (`[CliGovernor] pressure evicting local_… (idle 105s)`, then `[CCD] Pausing
  session local_… (governor_evict)`; the app's own code, `pauseSession`,
  kills the process, and `Starting local session` is the respawn on the next
  message). The mod lives in that process, the pane's roster is the process's,
  so a paused session shows no pane until it wakes. 117 such pauses in the
  log, 50 of them on 5 November (5, 17, 22, 2, 21 on the days from 31 October; "memory
  pressure (warning)" 204 times, the process tree at 4 to 6.6 GB). This is
  the app, not the mod: the mod cannot keep a process the app has stopped.
  Nothing in the mod can be set against it; the app has no setting for the
  governor that was found (not verified: a setting may exist in a build that
  exposes it). Fewer open idle sessions, or archiving the finished ones, is
  what keeps the pressure under its line.
- **Closes the mod never hears of.** `ui.close` with origin `unload` (a
  drawing that threw or whose tree the engine refused, a plugin unloaded)
  runs no hook of the mod's own (the types: "gone before the hooks hear of
  it"), and the engine's transcript line for it goes to the debug log alone
  outside a hot-reloaded folder. The pane is just gone. Since then:
  a throw while drawing draws its reason in the pane
  instead (`The harness pane could not draw: …`); and `refreshShown`, at
  every tick, opens the pane again when the engine's roster
  (`$.ui.panes()`) no longer lists it and the person did not close it by hand
  (`ui.close`, origin `person`, stays closed until `/harness`), at most three
  times in ten minutes.
- **Not the cause**, checked: the pane's drawing is within the engine's limits
  (the real snapshot and one grown forty times, every width 48 to 160: the
  largest `Svg` source 40,650 characters of the 131,072 allowed, whole tree
  130 to 150 KB, every mount drew without an error: whether the test engine judges a tree as the real one does is not verified); a session folder outside
  the family starts nothing; `roots.json` and `spawned.json` are rewritten
  without touching the pane.
- **The trace**: `~/.cache/harness-view/pane.log` (one line per start, attach,
  close and reopening, each with the engine's `isPlaced`/`reason`; kept to its
  last 200 lines past 100 KB). The next time a pane vanishes, a line there says
  whether it was closed (by whom), reopened, or never placed. No line at the
  hour of the vanishing is itself the answer: the process was stopped.

## Where it loads from

`~/.claude/skills/harness-view` is a link to this folder, `harness/pane`
(the user's pick, 20 October 2026; moved from the root's `.claude/mods/` into
addon-kit in E, for commits and checks, then into the harness repository on
1 November 2026, history kept: the user was not comfortable with the harness's
core living in the family's kit; addon-kit's last commits of it are f9419b2 and
24f4470): Claude Code adopts a plugin from the
user's skills folder, never from a project's `.claude/skills`. Edits here
reach each new session. A fresh machine links it again:

```bash
ln -sfn ~/code/wow-addons/harness/pane ~/.claude/skills/harness-view
```

## How it works

`bin/snapshot.ts` (Bun) reads the shared numbers and the events and prints one JSON object.
The mod runs it through `$.process.run` every 2 seconds while the pane is
shown (`$.ui.panes()`: open and in front), every 30 seconds otherwise for
the status line; a snapshot under 2 seconds old is shared by every open
session through `~/.cache/harness-view/snapshot.json`. Each second it stats
the event log, the runs' folder beside it and the board's folder: a line
there (a check, a review, a card, a hook's refusal, a run starting or
ending) reads every number anew at once (`--fresh`, the
repositories' rows too: a stamp or a verdict rewritten in place moves no
mark), so it shows within a second of its tool writing it. Refresh does the
same. A read that changed nothing but its own time draws nothing again; the
ages (12m, 3h) are drawn again every half minute while the pane is shown.
The session's own facts come from `$` every second, at each model call and
at the turn's start and end.

Most of a read's time is the repositories (git, the stamps: 0.85 s for
eleven). Their rows are kept in `~/.cache/harness-view/repos.json` and read
again only when one moved (HEAD, its log, the index, the upstream's log
on a push or a fetch, `.git/harness`, q's log, a packet) or after 20
seconds, for edits in a working tree: a read with nothing moved takes
0.04 s. Transcripts are read incrementally:
offsets, seen ids, the Bash calls waiting for an answer and the day's
events in `~/.cache/harness-view/usage-<day>.json` (a cache of an older
version is read again whole). A new day's cache starts from the newest older one of this version (its file offsets, events, sessions' skills and open helpers, pending calls and ids known), and keeps the figures of the day alone (tokens, helpers' day) fresh; events are read from an hour before the day starts, once by their ids. events.log's times are UTC and read as instants: "today" is the local day.

## Checks

All three run in the harness's `bun run check` (`bun test` there leaves out
`hooks/`, whose tests need Claude Code's own runtime; the two plugin checks
go through `bin/plugin-check.sh`, which skips them where `claude` isn't on
PATH, as on CI, so CI never validates the manifest):

```bash
bun test bin/
```

```bash
claude plugin test .
```

```bash
claude plugin validate .
```

## Seeing the paint

The tests hold the tree to each surface's elements, never the paint. Four
ways to look before calling a visual change done (the desktop app itself
can't be captured from a session):

- The terminal in motion: `zsh bin/terminal-paint.sh [from to step]` runs a
  claude session with this mod (`--plugin-dir`) in a pty in the family
  folder, `/harness`, one prompt that needs no tool (a turn runs, a few
  cents), rebuilds its screen frame by frame with pyte (a venv in `.cache/`;
  pyte drops faint, kept here) and screenshots the pane's columns at each
  moment with headless Chrome: `.cache/paint/terminal.png`, and every frame
  as text in `terminal.txt` to measure columns and steps (`22 22.8 0.08`:
  each 80 ms frame). The file tree's pane is turned off for that session.
  It is a real session: run from a terminal, its turn lands in
  `~/.claude/projects` and in the day's figures (from inside a session it
  saves no transcript), and it shows in the Sessions box while it runs. It
  caught the beat's blink, which a still can't.

- The desktop's paint: `zsh bin/desktop-paint.sh` mounts the pane on the
  desktop surface (this machine's last snapshot, mid-turn, a helper
  running), turns the trees into HTML by the desktop renderer's own rules
  (`bin/desktop-paint.ts`) and screenshots 110, 80 and 48 columns with
  headless Chrome into `.cache/paint/` (`HARNESS_PAINT_IDLE=1` at rest,
  `HARNESS_PAINT_AGENT=reviewer` with an Opus helper at work). Its design tokens (padding, radius,
  fonts) are guesses; the layout is the page's. Look at it after any change
  to the drawing: the desktop was broken where the terminal was fine.
- Claude Code's own terminal renderer: from `~/code/wow-addons`, run
  `claude --no-chrome --plugin-dir <this folder> /harness` in a terminal
  tab and read the screen. It is text only, the inline pane shows its top,
  and it reloads on edits. It caught what the next way can't: a Box placed
  at `top={-1}` inside a bordered Box isn't drawn.
- The whole pane in colour: print `await ui.drawn()` from a throwaway
  `*.test.tsx` that mounts the Pane with a real snapshot, paint the tree
  with upstream Ink in a scratch folder, and screenshot it with headless
  Chrome. Upstream Ink ignores `top`/`left`.

Fixed columns are `flexShrink={0}` with widths from `fit()`: `flexShrink`
on them breaks alignment as soon as a row's last text is long. A fragment
holds no array or `null` in this API: wrap a `.map` in a column Box.

**The desktop's paint** (its renderer read from the page's cached bundle,
20 October 2026). Box is a flex `div`, Text a `span`:

- widths are `ch` of the page's proportional font; vertical margins, padding
  and gaps are half a line each (a `Client`'s inside: a whole line); a
  bordered Box adds the design system's padding;
- a Text with `wrap="truncate-end"` is an ellipsed inline-block, any other a
  wrapping span, even inside a cut one: the pane's `Text` cuts by default,
  and styled runs are texts side by side (`runs()`), never nested (a run
  inside a text sits off the baseline);
- a shrinking Box needs `minWidth={0}`, or its text won't let it shrink;
- a centred column takes its widest line's width, uncut: a centred box's
  lines sit on a `width="100%"` layer, and `<>` won't do, the engine makes
  a fragment a column Box of its own;
- block characters are wider than a cell (bars overflow): bars and lines
  are `Svg` there, an image the page cuts to its cell;
- every surface's element table names every element (the missing ones draw
  nothing): `Client` and `Svg` are chosen by `e.surface`.

# harness

A small harness for working with Claude Code sessions on a project, extracted
from the WoW addons family's (25 files of bun/TypeScript and git hooks, no
dependencies). Two profiles: **light**, what `init.ts` sets up unless told
otherwise, for a project where one Claude session writes at a time (the check
stamp, the trailers and the no-kill gates; the reviewer a habit written in
CLAUDE.md), and **full**, for one where several write at once (everything
below). What it gives a project:

- **a task board** (`board.ts`, full profile): one Markdown card per task, and the board is
  the lock: a Claude session's commit is refused unless its running card names
  the repository and nobody else's card came to hold it first (a project whose
  every child works in a git worktree of its own sets `[hooks] lock = false`
  and `[session] worktrees = true`: the board is then a list, and the tools
  read the worktree they are asked about)
- **a quiet runner** (`q.ts`): one verdict line, the log in a file of its own for
  each run (the verdict ends with its path), the tree
  stamped when the check passes, and, with `[checks] queue = true`, one
  `check` at a time on the machine (`queue.ts`), each stopped past a time limit
  (`[checks] queue_limit`, 30 minutes by default); **git hooks**: no AI trailers, no push of an
  unchecked or unreviewed tree
- **a review packet and a verdict** (`packet.ts`, `review.ts`, full profile): the reviewer
  reads the packet, the verdict attests the tree, before the commit
- **a gate on killing** (`nokill.ts`): a hook in the reviewer's and
  architect's frontmatter refuses a command that kills, signals or stops a
  process, so a helper can't take down a server other sessions share; and one
  in the project's `.claude/settings.json` (`--session`) refuses the same in a
  session's own Bash, but for its command's own children (`kill $!`, `kill %1`)
- **what a push sends** (`outgoing.ts`): the commits each ref sends and how
  pre-push will judge them, as JSON for the push pane or one line (`--text`)
  for an opener's push question
- **status, each, usage, events, session**: every repository at a glance (its
  linked worktrees too, and what each carries), one command in each, the cost
  of a card, the event log, sessions opened by sessions (the opener leads
  and the user decides there, never in a child; `[session] decisions = "child"`
  for the other way)

Design and the reasoning: `docs/design.md`. Config: `harness.toml`.

**On trial: the harness as a plugin** (`plugin/`, `docs/plugin.md`): the git gates, one
check command and the session rules installed once in Claude Code, with nothing copied into a
project but a `harness.toml` that says `version = 2`.
`/plugin install harness --marketplace jellycat-io/harness`.

## Adopt it

From this repository, against a project folder (a git repository, or a folder
of them):

```bash
bun init.ts ~/code/my-project --dry-run     # what it would write
bun init.ts ~/code/my-project               # writes harness.toml (light), vendors the tools into harness/, installs hooks,
                                            # merges the permission asks, adds the reviewer helper and a CLAUDE.md section
bun init.ts ~/code/my-project --profile full   # the board, its lock and the review gate too
```

A new project from nothing: `bun new.ts ~/code/my-game --stack ts|c` makes the
repository (`main`, no remote), lays a skeleton with one test and a passing
check (`templates/stacks/`), then runs `init.ts` with that check. The
`harness-init` skill drives it from a pitch and writes the project's CLAUDE.md,
README and `docs/decisions.md` (`skills/harness-init/project-claude.md`), then, with
[Punaise](https://punaise.jellycat.fr) connected, plans its first milestone on a board
the dispatch and its children work from.

A project whose own safeguards stand in for a permission ask leaves it out
with `[asks] skip = ["Bash(gh repo delete *)", …]` in `harness.toml` (exact strings
of `templates/settings-asks.json`). The template asks only before what cannot be
undone or gets past the hooks: a push, a merge and a release wait for the owner's
yes in the conversation, and trip no ask of the template (`docs/design.md`).

Nothing is committed: read the diff. The copies are stamped with this
repository's commit; `bun harness-sync.ts <project>` brings them up to date,
`--check` fails on a hand edit, `bun doctor.ts <project>` lists what is wrong.

## Develop it

`bun test` (or `bun run check`). The tools run on their own
(`bun board.ts list`) or through `bun harness.ts <tool>`. Edit a tool here,
commit, then sync the projects: a copy in a project is never edited.
`testing.ts` and the `*.test.ts` files stay here and are not vendored.

As a Claude Code skill: link `skills/harness-init` into `~/.claude/skills/`
(`ln -s "$PWD/skills/harness-init" ~/.claude/skills/harness-init`) and ask
for the harness in a project; it follows the steps above and checks them.
The `child` skill (`/child <task>` opens a task in a session of its own and
sees it through, `/child` alone makes the session the dispatch) is linked the
same way (`ln -s "$PWD/skills/child" ~/.claude/skills/child`); it finds the
project's tools folder through `bun config.ts show` (`toolsDir`) and sends a
project without a harness to `harness-init`.

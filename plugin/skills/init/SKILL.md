---
name: init
description: Put the harness plugin (version 2) into a project, or move a project from the vendored harness to it. Use only when the user asks for the harness plugin, or for harness version 2, in a project.
---

# The harness plugin in a project

A project opts in with a `harness.toml`. Nothing else is installed in it.

1. **Look.** The project's top folder, its check (the one command that says the
   work is good: `package.json`'s `check`, a `scripts/check.sh`, `make check`),
   its CI, and whether it runs the vendored harness (a `harness.toml` with
   `[tools]`, a folder of tools such as `harness/`). A project with no check
   gets one first: format, lint, types, tests, whatever its stack has, behind
   one command that passes today.
2. **Write `harness.toml`**, whole:

   ```toml
   version = 2
   check = "bun run check"
   ```

   Add `owner = "Name <email>"`, the owner as `git log` names them (ask when it
   doesn't): a cloud session commits as Claude otherwise, which is refused.
   Add `hooks = ".husky"` (or `.githooks`) when the project has git hooks of its
   own in a committed folder: they then run in a fresh clone, a cloud thread's
   included, before any install. Name the folder with the hooks written by hand,
   not `.husky/_`, and take out of them the old lines that read
   `_/husky.sh`, which only an install writes. Add `trailers = false` only if the owner wants AI credits.
3. **Ignore** `.cache/` and `.claude/worktrees/` in `.gitignore` (an untracked
   worktree counts as a file no commit takes, so no check would hold).
4. **CI**: when the project has a GitHub repository or will have one, and no
   workflow runs its check on a pull request, copy [ci.yml](ci.yml) to
   `.github/workflows/ci.yml` and fill its setup and check. One job. A slow
   check (end to end, Lighthouse) is a workflow run by hand before a merge.
   Copy [pr-text.yml](pr-text.yml) beside it, unless `trailers = false`: it
   takes Claude's credit out of a pull request's text, which a cloud session
   cannot do itself.
5. **`CLAUDE.md`**: what is particular to the project, and nothing the plugin
   already says at the start of each session, but for this line near its top (a
   cloud thread may get the rules only with its first command, and a session
   without the plugin has nothing else to tell it so):

   > Before anything else, run `harness status` and read the harness rules that
   > come with the session. If the command is missing or says OFF, say so first.
6. **Prove it** in a new session (the gates start with a session): `harness
   status`, then `harness check`, then a commit whose message ends with
   `Co-Authored-By: Claude <noreply@anthropic.com>`, which is refused.
7. **Commit** once: `chore: the harness plugin`. A push is the owner's go.
8. **Hand over the lead.** This session has neither the gates nor the rules: they
   start with a session. Tell the owner, in a line, that the project's dispatch is
   the next session they open in its folder, with `/harness:child` alone. In a
   Claude Project the coordinator leads already.

## Moving from the vendored harness

Only when no other session works in the project, its tree is clean, and every
open card of its board is closed or moved to Punaise. In the same commit:

- Replace `harness.toml` (step 2). Read the old one first: say what it set
  that has no place here (the lock, the queue, asks left out), and stop for the
  owner when the project relies on one of them.
- Remove the vendored tools folder, `.claude/agents/reviewer.md` and
  `architect.md` when they are the template's (a rule the project added goes to
  its `CLAUDE.md`), the hook running `nokill.ts` in `.claude/settings.json`,
  and the block between `<!-- harness:start -->` and `<!-- harness:end -->` in
  `CLAUDE.md`. Its permission asks stay.
- Grep the project for the old folder's name: scripts, docs and workflows that
  call its tools.

Then, outside the commit, the repository's own git config: read
`git config --local harness.chain`. When set, it is the hooks folder the
project had before (husky's): put it back with `git config --local
core.hooksPath <it>`, else `git config --local --unset core.hooksPath`. Unset
`harness.chain` and `harness.check`.

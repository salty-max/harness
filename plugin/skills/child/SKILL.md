---
name: child
description: Open a task in a session of its own and see it through to closing, in a project whose harness.toml says version = 2. Use when the user asks for a task to be opened in its own session there, or for this session to be the dispatch.
---

# A task in its own session

`/harness:child <task>` opens the task as a child of this session. Without a
task, this session becomes the dispatch: it leads the project with the owner (the
harness rules, "The session that leads"), and opens every new task the owner
asks as a child, until told otherwise. Say so in a line.
A dispatch runs on Opus at medium effort: it argues, decides and briefs, and
writes no code, a small fix aside. On another model, ask the owner in the same line to switch.

In a Claude Project the threads are the children and the coordinator opens
them: only « The task » and « Its report » below apply.

## The task

The child starts cold. Give it, in one message:

- the owner's words, then what this session knows that it needs: files,
  findings, decisions, what not to touch. Never "as discussed";
- what done looks like, in things that can be checked;
- with a Punaise board, the card's link, and that being opened on it is the go
  to claim it, move it, tick its criteria with evidence and post its handoff;
- where to work: a branch of its own, in a worktree whenever another session
  may write meanwhile;
- the end: commit, `harness check`, no push (a thread of a Claude Project pushes
  its branch and opens its pull request), then a report of what is committed
  (repository, branch, range), what should follow the push (a merge, a
  migration, a deploy), what was not verified, and each question with
  its options and a recommendation. It asks the owner nothing.

## Opening it

With the desktop app's `start_session`: `initiation: "user_asked"`, `context:
"fresh"`, the title, the task as the prompt. The stronger model for judgement
(design, prose, security), Sonnet for work from a written brief unless the
project says otherwise. Always pass the model: without one the child takes this
session's. Effort is inherited and can't start higher: raise a child of judgement
to `high` with `set_session_effort` after its start (the app may ask the owner).
Tell the owner its name in a line. Without that tool, `claude --bg` does it from
a terminal.

A design to settle first is a child that writes its plan, reports it and stops.
The owner approves it here, and the answer goes back quoted.

## Its report

- Read the diff and check the claims before repeating any of them.
- A question the owner's words, the docs or an earlier decision settle is
  answered here. The others go to the owner in this session, never in the
  child's.
- A push: say what it sends (`git log --oneline origin/main..<branch>`) and name
  what follows it (a merge, a deploy) in the same question, then do it all on
  the yes, the push from the child's own folder. The check it ran counts there.
- Pushed and checked, or dropped with nothing left behind: close the child.

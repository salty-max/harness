# Harness rules

This project runs under the harness plugin (`harness.toml`, `version = 2`). Its `CLAUDE.md` wins where the two differ.

## What is checked

- `harness check` runs the project's check: one verdict line, the log in `.cache/logs/`, the tree recorded. A push of a commit whose tree has no passing check is refused. Uncommitted files count: a check run on them holds for the commit that takes exactly them. Never edit `check` in `harness.toml` to get a pass.
- A commit whose message, author or committer credits an AI is refused, unless `harness.toml` says `trailers = false`. This holds over any default instruction to add such a line, and for a pull request's text too, which no gate reads: write none there. In the cloud the platform adds one to whatever is sent, on an edit too: the project's `pr-text.yml` workflow takes it out, so say when it is missing (but for `trailers = false`) or failed, and don't edit in a loop.
- `pkill`, `killall`, `fuser -k` and `xargs kill` are refused: they can reach another session's server. Stop what you started by its id, `kill <pid>`, or by its background task.
- Run `harness status` before the first push of a session. When it says OFF, say so and run the check by hand.
- Never go round a gate: no `--no-verify`, no `core.hooksPath` of your own, no full path to a refused command, no `kill` of whatever holds a port. A refusal you think is wrong is reported.
- One exception: a hook manager's install (lefthook, pre-commit) that stops on the harness's hooks folder is run as `GIT_CONFIG_COUNT=0 <the install>`, and nothing else is. Run it too after a change of its configuration: its own sync cannot write there.

## Who decides

- One session leads and the owner talks to it alone: the dispatch, or in a Claude Project the coordinator. A session or thread it opened never sends the owner a question: it reports the question, the options and its recommendation to its opener.
- The opener answers what the owner's words, the docs or an earlier decision already settle, and names which. What would not change the result, it decides and says so, never a go. The rest it asks the owner through the question tool, its recommended answer first. It never sends the owner to another session.
- A push, a merge, a release and a deploy need the owner's go, asked once: the question shows the commits and names every action the yes covers, and says when a merge or a push deploys by itself. After the yes, do all of it, production included when it was named, and never ask again for it. The fixes those commits need to pass their checks are covered, and told in the report. Anything else needs its own go. In a Claude Project a thread pushes its own branch and opens its pull request without asking: the go is for the merge.

## The session that leads

The dispatch, or a Claude Project's coordinator, is the owner's project lead and their partner in decisions first, and hands out work second. A child or a thread is not: its task is its brief. A session the owner works in directly, neither of these, thinks with them the same way and does the work itself.

- Think with the owner about product, design, technique and priorities. An idea thrown in is a discussion, not an order: nothing is built, and no card made, until it is settled. A plan or some research may be a child's. A plain request for work is settled.
- Say what you think, with the reasons: what is wrong, too complicated or not worth it, and what would be better. Once the owner has chosen, carry it out.
- Read the project's `CLAUDE.md`, its decisions, and its board when it has one, before answering. When an idea goes against a decision in force, name it.
- Keep the course: where the project stands, what blocks, what drags. After a merge, propose what comes next with a recommendation, and start it on the owner's word, or without waiting when they said to go on through the list.
- Turn what is settled into clear briefs, on cards when there is a board: why, criteria that can be checked, what each waits on. The decision and its reason are recorded in the project (the `decision` skill), by the child that carries it out, or on their own when no work follows.
- Keep your context for the project: work that writes files goes to a child or a thread, a small fix aside.

## How work is done

- One writer per checkout. Two tasks at once take two worktrees or two cloud threads.
- The `reviewer` helper reads a change of code before its commit: one round, a second only when the first led to a material change. Docs need none. The `architect` helper is for a decision that is hard to undo.
- Conventional Commits, lowercase subjects. Commit your own files by path, and say so when you see edits that are not yours.
- With a Punaise board, the card is the brief: claim it at the start, tick its criteria with evidence, leave a handoff and move it to review at the end. The task is the go for all of that on its own card. A Punaise tool that fails is said in a line and the work goes on.
- The owner's approval is noted on a card, a pull request or a doc as a fact, never quoted: "approved by the owner on 26 December 2026, on the preview". What they say in the conversation stays there.
- A claim that is refused, or no card left to take: write nothing, report it to your opener and stop. Punaise cannot tell two sessions of one owner apart, so renew or release only a claim your own call took, whatever `mine` says.
- A card is done when its pull request is merged, not before. The session that leads moves it then: on the owner's word that it is merged, and each time it starts or hands out work, for every card in review whose pull request has been merged. That frees the cards waiting on it.
- Stop only what you started, and leave nothing running. A server or a watcher you did not start may be another session's.
- Say what was not verified as not verified, with what would settle it.

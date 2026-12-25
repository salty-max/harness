---
name: decision
description: Record a settled choice, in a project whose harness.toml says version = 2, so that the docs describe the present and the reason is kept. Use there when the owner settles a question of product, design or architecture, when a choice reverses an earlier one, or when a doc reads like a history.
---

# A decision

Two places, never mixed: the docs say what is, the decisions file says what was
ruled and why. git keeps the history.

1. **Is it settled?** Only the owner's own words settle it. Quote them back in
   a line when they leave room. An open question goes to the doc's short
   "Still open" list instead.
2. **The docs.** Find every place that says otherwise (grep the terms, the
   README and `CLAUDE.md` too) and rewrite it to the new state: present tense,
   for someone who never saw the discussion. No date, no "we decided", no "now"
   or "no longer", no rejected option, no "supersedes".
3. **`docs/decisions.md`**, the rulings in force, by topic. One entry: the
   ruling in a sentence, the reason in one or two, and what would reopen it when
   that is known. A ruling that replaces another takes its place. When the file
   is missing, create it with this entry.
4. **The code.** What contradicts the ruling is fixed now or becomes a card.
   Never leave it unsaid.
5. **Commit** the docs and the decision together: `docs: <the ruling>`.

A choice that is easy to undo and that nobody will ask about is no decision:
the code says it.

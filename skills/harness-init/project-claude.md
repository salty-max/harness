# A project's CLAUDE.md, from its pitch

The part of CLAUDE.md above `<!-- harness:start -->` is the project's own: who it
is and the rules that hold in it. The Harness block below it is rendered by
`init.ts` and says how sessions work (checks, commits, the reviewer, children,
questions, pushes): never repeat it above.

The models are the owner's working files: `~/code/2d6-dungeon-crawler/CLAUDE.md`
(the best of them), `~/code/wow-addons/CLAUDE.md` and an addon's
(`~/code/wow-addons/second-wind/CLAUDE.md`). Read one before writing: the voice is
theirs.

## How it reads

- Plain senior prose: a rule, then its reason in the same sentence or the next
  (« so », « because », a colon). A rule with no reason is a rule nobody can
  apply to the case it didn't foresee.
- Specific to this project: its names, folders, prefixes, platforms, the source
  it builds on, the thing that sizes it. A sentence that would fit any project
  is cut, unless it is one of the rules below, worded for this one.
- Nothing that doesn't apply yet: no section for a server the project hasn't
  got, no « TBD », no blank to fill. A rule arrives with the thing it governs.
- Short: 30 to 70 lines above the block. Dense beats complete: the README maps
  the files, `docs/decisions.md` keeps the rulings, git keeps the history.
- No tagline, no enthusiasm, no « we », no emoji. The rules list has no bold
  run-ins: a rule's first words carry it.
- A slogan from the pitch or a design document (« Software pixels, GPU
  glass », « C knows no rule ») is restated as a plain sentence: what the code
  does and why. The owner reads a slogan as generated prose.

## Its shape

1. **Title and identity** (one paragraph): what it is in one sentence, for whom,
   the one thing that sizes it (the game that drives an engine, the book a game
   adapts, the console size), private or public and why, where the map is
   (`README.md`) and where the rulings are (`docs/decisions.md`).
2. **Language** (one or two sentences): everything technical in English (code,
   comments, test names, messages, keys, enum values, file names, docs). Then
   what the pitch says of the text a user reads: its language, its register,
   where it comes from (a source's words, the project's own voice).
3. **Project rules**: a flat list, most binding first. The universal rules
   below, worded for the project, among the ones its pitch brings.

## The rules every project carries (worded for it)

- **Decisions are the owner's.** Where the brief, the source or the design is
  silent or unclear, a session decides nothing of consequence on its own: it
  reports what it found and the options, the owner rules, and the ruling goes
  into `docs/decisions.md` with its date and its reason. Why: a guess written
  into code reads as a decision later.
- **Tests are filed by subject**, never by task: a new test goes into the file
  of the rule, module or screen it pins, a new file only for a subject that has
  none, named after it. No task, review or session number in a file name, a
  title or a comment. Shared set-up lives in one fixture file, not a second copy.
  A test never changes what it imports: it builds its own copy.
- **Comments are technical documentation, not a log**: what the code does when
  the code doesn't say it, and why it must be so (the invariant, the unit, the
  edge case, the order that matters), in the present tense. Never a task
  number, a date, who asked, what the code used to do. A file header is one to
  three lines. Git holds the history, `docs/decisions.md` the rulings.
- **One part per job**: two places doing one thing become one shared part, never
  a copy. No feature before something needs it (name what needs it, from the
  pitch: the driving game, the first screen).
- **Evidence first**: a claim nobody has checked is marked « not verified », with
  the probe that would settle it. Tuning and performance claims come from
  numbers (a bench, a measure) that the change cites.
- **A session stops what it starts**: a server, watcher or long run goes in a
  background task or a preview, never a launcher that outlives the session;
  before its report, nothing it started still runs.
- **The remote**: `origin`, the private GitHub repository `<owner>/<name>` once
  it exists (the owner from `gh api user --jq .login`, written out: no
  placeholder in the file); no push without the owner's go; `main` and tags pushed by name,
  never `--all` or `--mirror`.

## The rules the pitch brings

Take each block whose condition the pitch meets; word it with the project's
names; leave the rest out.

- **Built on someone else's work** (a book, a game, a brand, a licensed
  setting): the project is private, and nothing is published or distributed
  without the rights holder's agreement. The source files live in one folder,
  gitignored (add it to `.gitignore` in the same commit), and nothing rendered
  or extracted from them (page images, the source's art) ever enters the
  repository. The owner's own assets are tracked; nothing is generated from the
  source's art. Where the product shows text, it never cites the source to the
  user except in its credits. Data taken from the source keeps a reference to
  where it came from, and a source is never silently corrected.
- **A game**: its assets (who made each file, its licence, its credit line;
  formats and sizes the engine expects; generated art says what generated it),
  determinism if it has dice or replays (a seeded RNG whose state saves), and
  the one screen size or console it is drawn for.
- **An engine or a library**: what is mechanism and what is content (the engine
  knows no game's rules), its public prefix, the platforms it must run on, and
  its performance budgets, measured by a bench whose results are recorded.
- **C or C++**: the standard (C17), warnings as errors on every compiler it
  ships with, the build (CMake presets, Ninja), dependencies vendored as source
  in `third_party/` each with its licence file (no package manager, no network
  at build time), the format (`clang-format`, checked), and any licence the
  release targets refuse (LGPL, GPL).
- **TypeScript on bun**: no `npx`, `dlx`, `bunx` (nor `bun x`), only
  `node_modules/.bin`; bun's release-age guard (`bunfig.toml`,
  `minimumReleaseAge`) stays on; exact versions.
- **A server or a deployed site**: where it runs, what a deploy is (always the
  owner's go), the data it keeps and where, secrets never in the repository.
- **Data transcribed or generated**: the data's shape (verbatim fields kept
  beside structured ones), its sources cited on each record, the check that
  catches a transcription error.
- **Text a user reads**: its voice, who speaks, the register, the punctuation
  rules, in a `docs/` file of its own once it is more than three lines.

- **A Punaise workspace**: a section of its own after the rules, « Punaise
  board », short, saying:
  - the workspace's name, that the work is tracked there through the `punaise`
    MCP tools, and that a session never creates a workspace or a grant. A
    Punaise tool that fails is reported and the work goes on;
  - one card per child, its brief whole and its acceptance criteria checkable;
    a new task is a card first. The dispatch writes the cards, their milestones
    and their dependencies, and starts the first ready one;
  - the child claims its card (720 minutes), moves it to In progress, and at
    the end ticks each criterion it met with evidence, posts the handoff and
    moves it to Review. It asks nobody before these: opening it on the card is
    the go;
  - the dispatch moves a card to Done once its work is pushed and every
    criterion has its evidence, never past an unmet one without the owner's
    word;
  - what only the owner can tick for this project (a play test, a live run on
    their machine), and « owner decides » for a card that waits on a ruling,
    taken off once it is given. The dispatch asks for both; the owner never has
    to look for them.

## The two files beside it

- `README.md`: what the project is (two sentences), how to build and check it
  (the commands), and a table mapping each folder to what it holds. Updated
  when a folder comes or goes.
- `docs/decisions.md`: the rulings, newest last, each a heading with its date
  and a short title, then what was decided, why, and what it rules out. The
  first entries are the choices the pitch and the setup questions settled (the
  stack, the name, private or public).

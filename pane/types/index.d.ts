/**
 * A repository's last passing check (B's `.git/harness/check-<tree>`):
 * `isFresh` when HEAD's tree is stamped (a push of HEAD passes pre-push),
 * `isWorkFresh` when the working directory as it is now is.
 */
export type CheckStamp = { tree: string; at: number; isFresh: boolean; isWorkFresh: boolean }

/** A repository's last review: a verdict recorded (HEAD's own first), or only the packet. */
export type ReviewMark = {
  sha: string
  at: number
  verdict: string | null
  isCurrent: boolean
  /** HEAD's verdict: the base of the range its reviewer read; null when none was recorded (no packet, or before review.ts kept it). */
  base?: string | null
  /** HEAD's verdict reached all a push sends: its base is already on the upstream (or every remote). */
  covers?: boolean
}

export type RepoRow = {
  name: string
  /** The project it belongs to (the pane shows several: the family and standalone repositories); absent in an older snapshot. */
  project?: string
  head: string
  check: CheckStamp | null
  /** The last check run when it failed after the newest stamp (`.cache/logs/check.log`, q.ts's link to the newest run's own log). */
  failed: { at: number; exit: number } | null
  review: ReviewMark | null
  /** The commits a push would send (`@{u}..HEAD`, else those no remote has); null with no remote; absent in an older snapshot. */
  ahead?: number | null
  /** The files a commit would still take (`git status`), read for a light project's box alone; null when git can't say. */
  dirty?: number | null
  /** Its linked worktrees (a project whose children each work in one), each with its own uncommitted files and commits no remote has by patch (-1: no remote); absent when it has none, or without the project's trees.ts. */
  trees?: TreeRow[]
}

/** One linked worktree of a repository: where it is, its branch (none when detached) and what it carries. */
export type TreeRow = { path: string; branch?: string; head?: string; dirty: number; ahead: number }

/**
 * One line of the panel's log: a tool's line in the harness's events.log
 * (addon-kit/events.ts), or a helper or an answered prompt from today's
 * transcripts. `tone` empty: the panel reads it from the words.
 */
export type HarnessEvent = {
  id?: string
  /** The project it belongs to (the pane shows several: the family and standalone repositories); absent in an older snapshot. */
  project?: string
  at: number
  source: string
  tone: 'ok' | 'wait' | 'fail' | 'info' | ''
  repo: string
  text: string
  /** A helper's model, its tokens and how long it ran, when known. */
  model?: string
  tokens?: number
  ms?: number
}

/** One card of the task board (`board/<id>.md`). */
export type BoardCard = {
  id: string
  /** The project it belongs to (the pane shows several: the family and standalone repositories); absent in an older snapshot. */
  project?: string
  repo: string
  title: string
  status: string
  session: string
  updated: string
  summary: string
  /** Every repository the task writes (its repo alone when the card names none); held while running or blocked. */
  repos?: string[]
  /** A blocked card's: the card it waits on. */
  waits?: string
  /** A running card's place in each repository's queue (board.ts); absent when read by the fallback parser. */
  since?: Record<string, string>
  /** Its front matter unreadable: it holds nothing. */
  broken?: boolean
}

/** A card named in a repository's lock: whose session runs it, as the Sessions box names it. */
export type LockCard = { id: string; title: string; status: string; session: string; /** The live session's name, else the id's start. */ who: string; /** Its session is not live (a running card still holds). */ gone: boolean }

/**
 * Who works in one repository by the board's lock (board.ts's `holders`): the
 * session whose running card came first, the other sessions' running cards
 * after it (`later`: told to wait), and the cards stopped mid-task there
 * (`stopped`: blocked, or waiting on the user, their commits go out with its next push).
 */
export type RepoLock = { project?: string; repo: string; holder: LockCard | null; later: LockCard[]; stopped: LockCard[] }

/** A session that wrote in a repository its cards don't hold: board.ts's `mayWrite` said why. */
export type Slip = { project?: string; session: string; who: string; repo: string; at: number; why: string }

/** Today's tokens of one model, every transcript on this machine. */
export type ModelDay = {
  model: string
  calls: number
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
}

/** A helper the family defines (`.claude/agents/<name>.md`). */
export type HelperDef = { name: string; model: string | null; description: string }

/** A helper's runs today, from the transcripts. */
export type HelperDay = { runs: number; tokens: number; ms: number; lastAt: number; model: string | null }


/**
 * A session running in the family folder, as Claude Code's own registry of
 * live sessions says (`~/.claude/sessions/<pid>.json`, what its agent list
 * and ListAgents read; an internal format), its process alive, with its
 * model and helpers from today's transcripts.
 */
export type LiveSession = {
  /** The project it belongs to (the pane shows several: the family and standalone repositories); absent in an older snapshot. */
  project?: string
  /** Its session id: the transcript's, and the board cards' `session`. */
  id: string
  pid: number
  /** Its title (the desktop's, or a derived name). */
  name: string
  /** `busy`, `idle` or `waiting` (on the user: `waitingFor`), as the registry says. */
  status: string
  waitingFor: string | null
  /** When its status last changed. */
  since: number
  /** Where it runs: `claude-desktop`, `cli`, ... */
  entrypoint: string
  /** A background session (`claude --bg`, addon-kit's session.ts): `claude attach` joins it. */
  background?: boolean
  /** The desktop app's link to it (`claude://claude.ai/epitaxy/<id>`), a desktop session's alone. */
  link: string | null
  /** Its main loop's last model today. */
  model: string | null
  /** Its permission mode as the transcript last recorded it: `plan` is planning, anything else building. */
  mode: string | null
  /** Its helpers running: started, no result yet (a background one: no notice of its end yet). */
  helpers: { type: string; at: number }[]
  /** The desktop's id for it (`local_…`), a desktop session's alone. */
  host?: string | null
  /** The session that opened it (its id), when it is live: a child shows under it. */
  parent?: string | null
  /** The skills it used today, oldest first: `by` says whether the session loaded it (a `Skill` call) or the user typed it (`/name`), `at` the last time, `count` how often. */
  skills: { name: string; by: 'user' | 'session'; at: number; count: number }[]
}

/** A q.ts run going on now (addon-kit's events.ts, `running/<pid>.json`): the gates at work. */
export type GateRun = { project?: string; pid: number; name: string; repo: string; at: number }

/** A check waiting its turn in the machine's queue (queue.ts, `waiting/<ms>-<pid>.json`): `where` is the folder it runs in, `at` when it took its place. */
export type QueuedRun = { project?: string; pid: number; name: string; repo: string; where: string; at: number }

/** What `bin/snapshot.ts` prints: the numbers every session shares. */
export type Snapshot = {
  at: number
  repos: RepoRow[]
  board: BoardCard[]
  /** `models` is every transcript on the machine; `byProject` the same for each project's own folders (a worktree included). */
  usage: { day: string; models: ModelDay[]; byProject?: Record<string, ModelDay[]>; files: number }
  /** Today's events, newest first. */
  events: HarnessEvent[]
  /** The family's helpers, and each helper's runs today by its type. */
  helpers: HelperDef[]
  helperDay: Record<string, HelperDay>
  /** The same for each project alone. */
  helperDayBy?: Record<string, Record<string, HelperDay>>
  /** The live sessions in the family folder; absent when the registry can't be read (or an older snapshot). */
  sessions?: LiveSession[]
  /** The q.ts runs going on, the oldest first; absent in an older snapshot. */
  gates?: GateRun[]
  /** The checks waiting in the machine's queue, in their turn (the first runs next); absent in an older snapshot, or when no project queues. */
  queued?: QueuedRun[]
  /** The projects whose board is a list, not a lock (`[hooks] lock = false`); absent when every project locks, or in an older snapshot. */
  unlocked?: string[]
  /** Who works in each repository some card names (board.ts's lock); absent without board.ts or in an older snapshot. */
  locks?: RepoLock[]
  /** Sessions that wrote in a repository their cards don't hold, lately; absent like `locks`. */
  slips?: Slip[]
  /** The projects whose `[project] profile` is light (one session writing at a time: no board, no lock, no review gate); absent when none is. */
  light?: string[]
  /** Each project's estimated cost, as cost.ts last summed it; absent before its first run. */
  cost?: ProjectCost[]
  /** The projects read, the family first; absent with one (or in an older snapshot). */
  projects?: { name: string; dir?: string; isFamily: boolean }[]
}

/** A project's estimated cost in dollars at list price: every reply of its transcripts once (its message and request ids), since the oldest one read. */
export type ProjectCost = {
  project: string
  usd: number
  /** The local day's part of it. */
  today: number
  /** The oldest reply counted (ms); null with none. */
  since: number | null
  /** The replies counted. */
  replies: number
}

/** cost.ts's output, `~/.cache/harness-view/cost.json`. */
export type CostFile = { at: number; day: string; projects: ProjectCost[] }

/** The session the panel is drawn in. */
export type SessionFacts = {
  /** This session's id: its row among the live sessions. */
  id: string | null
  model: string
  lastModel: string | null
  contextTokens: number | null
  window: number
  percent: number | null
  costUsd: number | null
  /** The plan's limits as the engine reports them (`five_hour`, `seven_day`, ...). */
  rateLimits: { kind: string; percentUsed: number; resetsAt: number | null }[]
  /** The settings the panel's Config box shows. */
  settings: { model: string | null; mode: string | null; effort: string | null; asks: number; subagentModel: string | null }
}

/** A subagent's model calls, counted as they stream. */
export type AgentSteps = {
  model: string
  steps: number
  context: number
  output: number
}

/** A subagent as the engine lists it, with its counted calls. */
export type AgentRow = {
  id: string
  type: string
  description: string
  status: string
  steps: AgentSteps | null
}

/** A helper of this session that just stopped running: its handback, which flows back to the lead a few seconds. */
export type Handback = { at: number; type: string }

/** The main session's turn: running from its start to its end (or abort). */
export type TurnState = { isRunning: boolean; at: number | null }

declare module 'claude-code' {
  interface PluginState {
    'harness-view': {
      snapshot: Snapshot | null
      snapshotError: string | null
      session: SessionFacts | null
      agents: AgentRow[]
      steps: Record<string, AgentSteps>
      tick: number
      turn: TurnState
      handback: Handback | null
      calm: boolean
      still: boolean
    }
  }
}

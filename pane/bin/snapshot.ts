#!/usr/bin/env bun
// The harness view's shared numbers, as one JSON object on stdout: each
// repository's check stamp and review, the task board, today's tokens by
// model from every Claude Code transcript on this machine, and today's
// events (the harness's events.log, helpers and answered prompts from the
// transcripts), and the q.ts runs going on (the gates at work). The panel
// runs it on a timer; nothing here writes outside its own cache.
//
//   bun snapshot.ts [--root <family folder>] [--projects <dir>]
//                   [--cache <dir>] [--day YYYY-MM-DD] [--fresh]
//
// Every open session runs it: a snapshot younger than two seconds is printed
// again from the cache instead of read anew. The repositories' rows (git, the
// stamps: most of a read's time) are read again only when one of them moved
// or 20 seconds went by. --fresh reads every number anew, the rows too.

import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { isLocked } from './cost'

import type { BoardCard, CostFile, GateRun, HarnessEvent, HelperDay, HelperDef, LiveSession, LockCard, ModelDay, QueuedRun, RepoLock, RepoRow, Slip, Snapshot, TreeRow } from '../types'

const CHUNK = 16 * 1024 * 1024

export function localDay(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function dayBounds(day: string): [number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [new Date(y, m - 1, d).getTime(), new Date(y, m - 1, d + 1).getTime()]
}

// --- repositories ---------------------------------------------------------

function git(dir: string, args: string[]): string | null {
  // (GIT_OPTIONAL_LOCKS=0: a status read refreshes no index, so it never holds .git/index.lock against a session's commit)
  const run = Bun.spawnSync(['git', '-C', dir, ...args], { stderr: 'ignore', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })
  return run.exitCode === 0 ? run.stdout.toString().trim() : null
}

function newest(dir: string, prefix: string): { name: string; at: number } | null {
  if (!existsSync(dir)) return null
  let best: { name: string; at: number } | null = null
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(prefix)) continue
    const at = statSync(join(dir, name)).mtimeMs
    if (best === null || at > best.at) best = { name, at }
  }
  return best
}

/** A file's last `bytes`, a line cut at the start left out. */
function tailText(path: string, bytes: number): string {
  const size = statSync(path).size
  const start = Math.max(0, size - bytes)
  const buffer = Buffer.alloc(size - start)
  const fd = openSync(path, 'r')
  try {
    readSync(fd, buffer, 0, buffer.length, start)
  } finally {
    closeSync(fd)
  }
  const text = buffer.toString('utf8')
  return start === 0 ? text : text.slice(text.indexOf('\n') + 1)
}

/** The last check run when it failed after `after`: q.ts's log ends `[exit N, 41s]`. */
export function failedCheck(dir: string, after: number): RepoRow['failed'] {
  const log = join(dir, '.cache', 'logs', 'check.log')
  if (!existsSync(log)) return null
  const at = statSync(log).mtimeMs
  if (at <= after) return null
  const exit = Number(/\[exit (\d+),[^\]]*\]\s*$/.exec(tailText(log, 256))?.[1] ?? 0)
  return exit === 0 ? null : { at, exit }
}

// The tree of no files: a packet's base when its range starts at the first commit.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/** The range the reviewer read, as review.ts recorded it (none before it did). */
function reviewRange(path: string): { base: string; tip: string | null } | null {
  const text = readFileSync(path, 'utf8')
  const base = /^base:\s*([0-9a-f]{40})\s*$/m.exec(text)?.[1]
  return base ? { base, tip: /^tip:\s*([0-9a-f]{40})\s*$/m.exec(text)?.[1] ?? null } : null
}

function firstLine(path: string): string | null {
  const line = readFileSync(path, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .find(Boolean)
  return line ? line.replace(/^verdict:\s*/i, '').slice(0, 80) : null
}

/** The stamps as addon-kit's q.ts writes and reads them (B), when it is there. */
export type StampKit = {
  headTree: (dir: string) => string | undefined
  workTree: (dir: string) => string | undefined
  stampOf: (dir: string, tree: string | undefined) => { tree: string; at: string } | undefined
  lastStamp: (dir: string) => { tree: string; at: string } | undefined
}

/** The project's own trees.ts (the harness copy beside q.ts), when it is there: a repository's linked worktrees and what each carries. */
export type TreeKit = {
  worktreesOf: (dir: string) => { path: string; head?: string; branch?: string }[]
  treeState: (t: { path: string; head?: string; branch?: string }) => { path: string; head?: string; branch?: string; dirty: number; ahead: number }
}

/** A repository's linked worktrees as the rows carry them; none when git or the kit can't say. */
function readTrees(dir: string, kit: TreeKit): TreeRow[] {
  try {
    return kit.worktreesOf(dir).map(t => {
      const s = kit.treeState(t)
      return { path: s.path, ...(s.branch ? { branch: s.branch } : {}), dirty: s.dirty, ahead: s.ahead }
    })
  } catch {
    return []
  }
}

/** The files `git status` lists (untracked ones included): what a commit would still take. Null when git can't say. */
export function dirtyCount(dir: string): number | null {
  const out = git(dir, ['status', '--porcelain'])
  return out === null ? null : out.split('\n').filter(Boolean).length
}

export function readRepo(dir: string, kit?: StampKit, withDirty = false): RepoRow | null {
  const ids = git(dir, ['rev-parse', 'HEAD', 'HEAD^{tree}'])
  if (ids === null) return null
  const [head, tree] = ids.split('\n')
  const harness = join(dir, '.git', 'harness')

  // Fresh: HEAD's tree is stamped, so a push of HEAD passes pre-push. The
  // working directory as it is now is told apart (edits made after the check,
  // or a checked state not committed yet). Without the kit, HEAD alone.
  let check: RepoRow['check'] = null
  if (kit) {
    const last = kit.lastStamp(dir)
    const head = kit.stampOf(dir, kit.headTree(dir))
    if (last) {
      // A fresh check's age is HEAD's stamp's, not a later working-tree check's.
      const shown = head ?? last
      check = {
        tree: shown.tree,
        at: Date.parse(shown.at),
        isFresh: head !== undefined,
        isWorkFresh: kit.stampOf(dir, kit.workTree(dir)) !== undefined,
      }
    }
  } else {
    const stamp = newest(harness, 'check-')
    if (stamp) {
      const isFresh = existsSync(join(harness, `check-${tree}`))
      check = { tree: stamp.name.slice('check-'.length), at: stamp.at, isFresh, isWorkFresh: isFresh }
    }
  }

  // What a push would send: the commits its upstream doesn't have yet; a branch
  // with none yet (never pushed, or detached), those no remote has; no remote, none.
  const upstreamAhead = git(dir, ['rev-list', '--count', '@{u}..HEAD'])
  const sent = upstreamAhead !== null ? ['@{u}'] : git(dir, ['remote']) ? ['--remotes'] : null
  const ahead = upstreamAhead ?? (sent ? git(dir, ['rev-list', '--count', 'HEAD', '--not', ...sent]) : null)

  // The verdict of HEAD's tree (recorded before the commit; an old one by HEAD's sha), else the newest (an older one); a packet alone says one was asked.
  const own = [`review-tree-${tree}`, `review-${head}`].find(n => existsSync(join(harness, n)))
  const verdict = own ? { name: own, at: statSync(join(harness, own)).mtimeMs } : newest(harness, 'review-')
  const packet = newest(join(dir, '.cache', 'review'), '')
  let review: RepoRow['review'] = null
  if (verdict) {
    const isCurrent = own !== undefined
    const sha = isCurrent ? head : (/^head:\s*([0-9a-f]{40})/m.exec(readFileSync(join(harness, verdict.name), 'utf8'))?.[1] ?? '')
    const read = isCurrent ? reviewRange(join(harness, verdict.name)) : null
    // It reached all a push sends when its packet's base is already there.
    // (a commit this clone doesn't know counts for nothing: no count)
    const unsent = (sha: string) => (sent ? git(dir, ['rev-list', '--count', sha, '--not', ...sent]) : null)
    // (an old verdict by HEAD's sha also wants its tip unpushed: a packet of an earlier push read none of this one)
    const tipUnsent = read?.tip ? unsent(read.tip) : null
    const tipFine = own?.startsWith('review-tree-') || (tipUnsent !== null && tipUnsent !== '0')
    const covers = read !== null && (read.base === EMPTY_TREE || unsent(read.base) === '0') && !!tipFine
    review = { sha, at: verdict.at, verdict: firstLine(join(harness, verdict.name)), isCurrent, base: read?.base ?? null, covers }
  } else if (packet) {
    const sha = packet.name.replace(/\.md$/, '')
    review = { sha, at: packet.at, verdict: null, isCurrent: head.startsWith(sha) || sha.startsWith(head) }
  }

  const row: RepoRow = { name: basename(dir), head: head.slice(0, 7), check, failed: failedCheck(dir, check?.at ?? 0), review, ahead: ahead === null ? null : Number(ahead) }
  // (a light project's box says how many files are uncommitted: one git call more, so only where it is drawn)
  if (withDirty) row.dirty = dirtyCount(dir)
  return row
}

/** The repositories of a root: a folder of them (the family), else the root itself when it is one (a standalone project). */
const repoDirs = (root: string) =>
  existsSync(join(root, '.git', 'HEAD'))
    ? [root]
    : readdirSync(root, { withFileTypes: true })
        .filter(e => e.isDirectory() && existsSync(join(root, e.name, '.git', 'HEAD')))
        .map(e => join(root, e.name))

export function readRepos(root: string, kit?: StampKit, trees?: TreeKit, withDirty = false): RepoRow[] {
  return repoDirs(root)
    .map(dir => {
      const row = readRepo(dir, kit, withDirty)
      const own = row && trees ? readTrees(dir, trees) : []
      return row && own.length > 0 ? { ...row, trees: own } : row
    })
    .filter((r): r is RepoRow => r !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The branch's upstream's log as the family's branches have it, origin/<branch> (another upstream's row moves within REPOS_MS). */
function upstreamLog(dir: string): string | null {
  try {
    const branch = /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(dir, '.git', 'HEAD'), 'utf8'))?.[1]
    return branch ? `.git/logs/refs/remotes/origin/${branch}` : null
  } catch {
    return null
  }
}

/**
 * What moves when a repository's row would: a commit, a checkout or an add
 * (HEAD, its log, the index), a push or a fetch (the upstream's log), a stamp
 * or a verdict (`.git/harness`), a check run (q's log), a packet. A stat
 * each, where the row's own read runs git.
 */
export function repoMarks(root: string): string {
  const parts = ['.git/HEAD', '.git/logs/HEAD', '.git/index', '.git/harness', '.cache/logs/check.log', '.cache/review']
  const at = (path: string) => (existsSync(path) ? statSync(path).mtimeMs : 0)
  return repoDirs(root)
    .map(dir => {
      const upstream = upstreamLog(dir)
      // (a linked worktree's own HEAD, log and index: a commit or an add made in one moves its row)
      let trees: string[] = []
      try {
        trees = readdirSync(join(dir, '.git', 'worktrees')).sort()
      } catch {}
      const own = trees.map(t => ['HEAD', 'logs/HEAD', 'index'].map(f => at(join(dir, '.git', 'worktrees', t, f))).join('.')).join(';')
      return `${basename(dir)}:${[...parts, ...(upstream ? [upstream] : [])].map(p => at(join(dir, p))).join(',')}${own ? `;${own}` : ''}`
    })
    .join('|')
}

/** How long rows read from unmoved repositories stand: the working trees' edits move nothing above. */
const REPOS_MS = 20_000

/** The rows again when nothing of the repositories moved since their last read, else read anew. */
export function cachedRepos(root: string, cacheDir: string, kit: StampKit | undefined, isFresh: boolean, file = 'repos.json', trees?: TreeKit, withDirty = false): RepoRow[] {
  const path = join(cacheDir, file)
  const marks = repoMarks(root)
  if (!isFresh && existsSync(path)) {
    try {
      const was = JSON.parse(readFileSync(path, 'utf8')) as { marks: string; at: number; repos: RepoRow[] }
      if (was.marks === marks && Date.now() - was.at < REPOS_MS) return was.repos
    } catch {}
  }
  const repos = readRepos(root, kit, trees, withDirty)
  mkdirSync(cacheDir, { recursive: true })
  const tmp = `${path}.${process.pid}`
  writeFileSync(tmp, JSON.stringify({ marks, at: Date.now(), repos }))
  renameSync(tmp, path)
  return repos
}

// --- the task board -------------------------------------------------------

const ORDER = ['waiting-test', 'waiting-review', 'ready-to-push', 'blocked', 'running', 'done']

/** The cards as addon-kit's board.ts parses them (B), when it is there. */
export type CardKit = {
  parseCard: (id: string, text: string) => Omit<BoardCard, 'summary'> & { body: string }
  /** The lock's own rules (board.ts): who holds each repository, and whether a session may write one. */
  holders?: (list: unknown[], only?: string[]) => { repo: string; card: BoardCard; kind: 'held' | 'pending' }[]
  mayWrite?: (repo: string, list: unknown[], session: string) => string | undefined
}

/** The first line under `## Try`, else the body's first line before any section. */
export function summaryOf(body: string): string {
  const lines = body.split('\n').map(l => l.trim())
  const plain = (from: number) => {
    for (const line of lines.slice(from)) {
      if (/^##\s/.test(line)) return ''
      if (line.startsWith('#')) continue
      const text = line.replace(/^[>*\-\s]+/, '').trim()
      if (text) return text
    }
    return ''
  }
  const tryAt = lines.findIndex(l => /^##\s+try\b/i.test(l))
  return ((tryAt !== -1 && plain(tryAt + 1)) || plain(0)).slice(0, 160)
}

/** The fallback parser, for a family folder without board.ts. */
export function parseCard(id: string, text: string): BoardCard {
  const card: BoardCard = { id, repo: '', title: id, status: '', session: '', updated: '', summary: '' }
  let body = text
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (front) {
    body = text.slice(front[0].length)
    for (const line of front[1].split('\n')) {
      const m = /^(\w+):\s*(.*)$/.exec(line.trim())
      if (!m) continue
      let value = m[2]
      if (/^".*"$/.test(value)) {
        try {
          value = JSON.parse(value)
        } catch {}
      } else {
        value = value.replace(/^'(.*)'$/, '$1')
      }
      if (m[1] === 'repos') card.repos = [...new Set(value.split(',').map(r => r.trim()).filter(Boolean))]
      else if (m[1] === 'waits') card.waits = value
      else if (m[1] in card && m[1] !== 'id' && m[1] !== 'summary') {
        ;(card as Record<string, string>)[m[1]] = value
      }
    }
  }
  card.repos ??= /^[a-z0-9][\w.-]*$/i.test(card.repo) && card.repo !== 'every-repo' ? [card.repo] : []
  card.summary = summaryOf(body)
  return card
}

export function readBoard(dir: string, today: string, kit?: CardKit): BoardCard[] {
  if (!existsSync(dir)) return []
  const rank = (s: string) => (ORDER.includes(s) ? ORDER.indexOf(s) : ORDER.length - 1.5)
  const read = (id: string, text: string): BoardCard => {
    if (!kit) return parseCard(id, text)
    const { body, ...card } = kit.parseCard(id, text)
    return { ...card, summary: summaryOf(body) }
  }
  return readdirSync(dir)
    .filter(n => n.endsWith('.md') && !n.startsWith('.') && n.toLowerCase() !== 'readme.md')
    .map(n => read(n.replace(/\.md$/, ''), readFileSync(join(dir, n), 'utf8')))
    .filter(c => c.status !== 'done' || c.updated.startsWith(today))
    .sort((a, b) => rank(a.status) - rank(b.status) || b.updated.localeCompare(a.updated))
}

// --- today's usage --------------------------------------------------------

// (version 2 added the events, 3 left every Bash call out of the pending
// ones but pushes and releases, 4 added each helper's day: an older day
// cache is read again whole; 5 keeps every event id seen today, 6 the
// Opus helpers' calls by moment, 7 each session's model and open helpers, 8 and 9 the
// session's mode, 10 the skills each session used, 11 left the moments out again, 12 ends a
// background helper's run at the notice of its end, 13 carries the sessions' skills, open helpers, events and
// file offsets over midnight from the day before, 14 each session's last Edit or Write by repository, 16 usage and helpers' days by project)
const CACHE_VERSION = 16

type UsageCache = {
  version: number
  /** The roots it read under (see `rootsKey`); absent: the family alone. */
  roots?: string
  day: string
  files: Record<string, { offset: number }>
  seen: string[]
  models: Record<string, ModelDay>
  pending: Record<string, PendingCall>
  events: HarnessEvent[]
  helpers: Record<string, HelperDay>
  /** Today's tokens and the helpers' days of each project (the pane shows one project's). */
  byProject?: Record<string, Record<string, ModelDay>>
  helpersBy?: Record<string, Record<string, HelperDay>>
  sessions: SessionDay
  known: string[]
}

/** What the transcripts say of each session: its main loop's last model, its helpers started and not yet back (by the Agent call's id). */
export type SessionDay = { models: Record<string, string>; /** Its permission mode as the transcript last recorded it (`plan`: planning, anything else building). */ modes: Record<string, string>; open: Record<string, { session: string; type: string; at: number; repo?: string | null; model?: string; project?: string }>; /** The skills each session used today: loaded by the session (a `Skill` call) or typed by the user (`/name`), once each with the last time and a count. */ skills?: Record<string, SkillUse[]>; /** The last time each session (or a helper of it) wrote a file under each family folder: an Edit, Write or NotebookEdit. */ writes?: Record<string, Record<string, number>> }

/** One skill a session used: `by` says who started it. */
export type SkillUse = { name: string; by: 'user' | 'session'; at: number; count: number }

function listTranscripts(dir: string, since: number): { path: string; size: number }[] {
  const out: { path: string; size: number }[] = []
  if (!existsSync(dir)) return out
  for (const rel of new Bun.Glob('**/*.jsonl').scanSync({ cwd: dir, onlyFiles: true })) {
    const path = join(dir, rel)
    const st = statSync(path)
    if (st.mtimeMs >= since) out.push({ path, size: st.size })
  }
  return out
}

type Block = { type?: string; id?: unknown; name?: string; input?: Record<string, unknown>; tool_use_id?: unknown }

/** A transcript line, as much of it as the panel reads. */
type Row = {
  type?: string
  timestamp?: string
  cwd?: string
  sessionId?: string
  isSidechain?: boolean
  message?: { id?: string; model?: string; usage?: Record<string, number>; content?: unknown }
  uuid?: string
  toolUseResult?: unknown
  permissionDecision?: { decision?: string; source?: string }
}

/** Adds one transcript line to the day's sums; a repeated message counts once. */
export function countLine(line: string, from: number, to: number, seen: Set<string>, models: Record<string, ModelDay>, also?: Record<string, ModelDay>) {
  if (!line.includes('"type":"assistant"') || !line.includes('"usage"')) return
  try {
    countRow(JSON.parse(line), from, to, seen, models, also)
  } catch {}
}

/** `also` is the same count for the row's project alone. */
function countRow(row: Row, from: number, to: number, seen: Set<string>, models: Record<string, ModelDay>, also?: Record<string, ModelDay>) {
  const msg = row.message
  if (row.type !== 'assistant' || !msg?.usage || !msg.id || !msg.model || msg.model.startsWith('<')) return
  const at = Date.parse(row.timestamp ?? '')
  if (!(at >= from && at < to) || seen.has(msg.id)) return
  seen.add(msg.id)
  const u = msg.usage
  for (const sums of [models, also]) {
    if (!sums) continue
    const day = (sums[msg.model] ??= { model: msg.model, calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 })
    day.calls += 1
    day.input += u.input_tokens ?? 0
    day.cacheRead += u.cache_read_input_tokens ?? 0
    day.cacheWrite += u.cache_creation_input_tokens ?? 0
    day.output += u.output_tokens ?? 0
  }
}

/** The project a working directory belongs to (the folder's name, as the rows are tagged), else none. */
export function projectAt(state: Pick<EventState, 'root' | 'others'>, cwd: string | undefined): string | undefined {
  const dir = [state.root, ...(state.others ?? [])].find(d => cwd === d || !!cwd?.startsWith(`${d}/`))
  return dir === undefined ? undefined : basename(dir)
}

// --- today's events ---------------------------------------------------------

const TONES = ['ok', 'wait', 'fail', 'info']
const MAX_EVENTS = 40

/** One line of the harness's events.log (addon-kit/events.ts writes it), or null. */
export function parseEventLine(line: string): HarnessEvent | null {
  const [iso = '', source = '', tone = '', repo = '', ...text] = line.split('\t')
  const at = Date.parse(iso)
  if (Number.isNaN(at) || !source || text.length === 0) return null
  return { at, source, tone: (TONES.includes(tone) ? tone : '') as HarnessEvent['tone'], repo, text: text.join(' ') }
}

/** Where the session log starts: the day's start, or twelve hours back when that reaches further (just after midnight the log is not blank). */
export function logSince(day: string, now: number): number {
  return Math.min(dayBounds(day)[0], now - 12 * 3600_000)
}

/** The log's events since `from`, newest first, read from its end (its writer trims it past 256 KB). */
export function readEventLog(path: string, from: number, max = MAX_EVENTS): HarnessEvent[] {
  if (!existsSync(path)) return []
  return tailText(path, 64 * 1024)
    .split('\n')
    .map(parseEventLine)
    .filter((e): e is HarnessEvent => e !== null && e.at >= from)
    .reverse()
    .slice(0, max)
}

/** A push or release waiting for its result: a prompt the user answers is told by it. */
type PendingCall = { at: number; repo: string; command: string }

/** What the transcript scan keeps between lines: the family folder, the helpers' models, calls, events and each helper's day. */
export type EventState = {
  root: string
  /** The other projects' roots (standalone repositories): a line under one is read too, its repository the root's own name. */
  others?: string[]
  /** The first root is the family (a folder of repositories); false: a standalone repository, the repository named as its folder (default: the family). */
  isFamily?: boolean
  /** The project the row being read belongs to: set by eventRow, tagged on each event. */
  project?: string
  models: Record<string, string>
  pending: Record<string, PendingCall>
  events: HarnessEvent[]
  helpers: Record<string, HelperDay>
  /** The same by project, and the day's tokens by project. */
  helpersBy?: Record<string, Record<string, HelperDay>>
  byProject?: Record<string, Record<string, ModelDay>>
  /** Each session's model and open helpers. */
  sessions: SessionDay
  /** Every event id seen today: the events keep only the last 40, a reread line must not come back as new. */
  known: Set<string>
  /** The skills installed (a folder in `skills/`): a typed `/name` counts as a skill only when it is one of these, a built-in command or a mod's isn't. */
  skillNames?: Set<string>
  /** Where the day starts: the helpers' day sums and the tokens count from here, the rows and events read from `from`, a little before it (default: from). */
  dayFrom?: number
}

// The part of a command a push or release prompt is about (the root's ask rules).
const ASKED =
  /\bgit\b[^;&|]*?\spush\b[^;&|]*|[\w./-]*release\.sh\b[^;&|]*|\bgh\b[^;&|]*?\b(?:release|pr merge|workflow run)\b[^;&|]*|\bvercel\b[^;&|]*|\bstore\.ts\b[^;&|]*--apply[^;&|]*/

/** A command as the log says it: the push or release in it, else its start. */
export function askedPart(command: string): string {
  const part = (ASKED.exec(command)?.[0] ?? command).replace(/\s+/g, ' ').replace(/\s*\d*>.*$/, '').trim()
  return part.length > 60 ? `${part.slice(0, 59)}…` : part
}

/** The family repository a line is about: a path in its command first, else its working directory. */
export function repoOf(root: string, cwd: string | undefined, command = ''): string {
  const named = command.split(`${root}/`)[1]?.split(/[/\s"';&|]/)[0]
  if (named) return named
  const relative = /\bgit\s+-C\s+["']?([\w.-]+)["']?(?:\s|$)/.exec(command)?.[1]
  if (relative && cwd === root) return relative
  return cwd?.startsWith(`${root}/`) ? (cwd.slice(root.length + 1).split('/')[0] ?? '') : ''
}

/** Notes a skill used by a session: once a name and starter, the last time and how often. */
function noteSkill(state: EventState, session: string | undefined, name: string, by: SkillUse['by'], at: number) {
  if (!session) return
  const list = ((state.sessions.skills ??= {})[session] ??= [])
  const used = list.find(u => u.name === name && u.by === by)
  if (used) {
    used.at = Math.max(used.at, at)
    used.count += 1
  } else list.push({ name, by, at, count: 1 })
}

/** Adds an event once a day, by its id; false when it was seen already. */
function addEvent(state: EventState, event: HarnessEvent): boolean {
  if (event.id === undefined || state.known.has(event.id)) return false
  state.known.add(event.id)
  state.events.push(state.project ? { ...event, project: state.project } : event)
  return true
}

/**
 * A helper's run ended: its event once (by its call's id), and its day summed (the events keep only the
 * last 40). From its result for one in the foreground, from the notice of its end for one in the background.
 */
function helperEnded(state: EventState, id: string, at: number, repo: string | null, type: string, status: string, model: string | undefined, tokens: number | undefined, ms: number | undefined) {
  const isDone = status === 'completed'
  const isNew = addEvent(state, {
    id: `${id}:end`,
    at,
    source: 'helper',
    tone: isDone ? 'ok' : 'fail',
    repo,
    text: `${type} ${isDone ? 'done' : status}`,
    ...(model ? { model } : {}),
    ...(typeof tokens === 'number' ? { tokens } : {}),
    ...(typeof ms === 'number' ? { ms } : {}),
  })
  if (!isNew || at < (state.dayFrom ?? 0)) return
  const day = (state.helpers[type] ??= { runs: 0, tokens: 0, ms: 0, lastAt: 0, model: null })
  day.runs += 1
  day.tokens += tokens ?? 0
  day.ms += ms ?? 0
  day.lastAt = Math.max(day.lastAt, at)
  day.model = model ?? day.model
  if (state.project && state.helpersBy) {
    const mine = ((state.helpersBy[state.project] ??= {})[type] ??= { runs: 0, tokens: 0, ms: 0, lastAt: 0, model: null })
    mine.runs += 1
    mine.tokens += tokens ?? 0
    mine.ms += ms ?? 0
    mine.lastAt = Math.max(mine.lastAt, at)
    mine.model = model ?? mine.model
  }
}

const WRITE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

/**
 * Finds the events in one transcript line of a family session: a helper
 * started (the Agent call) or finished (its result: model, tokens, time),
 * and a push or release whose prompt the user answered (`permissionDecision`
 * from the user, or a rejection; an interrupt reads as one too).
 */
export function eventRow(row: Row, from: number, to: number, state: EventState) {
  const at = Date.parse(row.timestamp ?? '')
  const cwd = row.cwd
  const under = (dir: string, path: string | undefined) => path === dir || !!path?.startsWith(`${dir}/`)
  const dir = [state.root, ...(state.others ?? [])].find(d => under(d, cwd))
  if (!(at >= from && at < to) || dir === undefined) return
  // A standalone project is one repository, named as its folder; the family's are the folders in it.
  state.project = basename(dir)
  const isFolder = dir === state.root && state.isFamily !== false
  const repoIn = (command = '') => (isFolder ? repoOf(dir, cwd, command) : basename(dir))
  const content = row.message?.content
  // A skill the user typed: a user row whose text is the command (`/name`), a skill when it is one installed.
  if (row.type === 'user' && typeof content === 'string' && content.includes('<command-name>')) {
    const typed = /<command-name>\/?([\w:.-]+)<\/command-name>/.exec(content)?.[1]
    if (typed && state.skillNames?.has(typed) && row.uuid && addEvent(state, { id: `${row.uuid}:skill`, at, source: 'skill', tone: 'ok', repo: repoIn(), text: `${typed} typed` })) {
      noteSkill(state, row.sessionId, typed, 'user', at)
    }
    return
  }
  const blocks = (Array.isArray(content) ? content : []) as Block[]
  for (const block of blocks) {
    if (row.type === 'assistant' && block?.type === 'tool_use' && typeof block.id === 'string') {
      const input = block.input ?? {}
      if (block.name === 'Skill' && typeof input.skill === 'string') {
        // The session loaded a skill itself.
        if (addEvent(state, { id: `${block.id}:skill`, at, source: 'skill', tone: 'ok', repo: repoIn(), text: `${input.skill} loaded` })) { if (!row.isSidechain) noteSkill(state, row.sessionId, input.skill, 'session', at) }
      } else if (block.name === 'Agent' || block.name === 'Task') {
        const type = String(input.subagent_type ?? 'general-purpose')
        const model = typeof input.model === 'string' ? input.model : state.models[type]
        const brief = typeof input.description === 'string' ? input.description : ''
        addEvent(state, {
          id: `${block.id}:start`,
          at,
          source: 'helper',
          tone: 'info',
          repo: repoIn(),
          text: `${type} started${brief ? `: ${brief}` : ''}`,
          ...(model ? { model } : {}),
        })
        // Open until its result comes back (a background one: until the notice of its end).
        if (row.sessionId && !row.isSidechain) state.sessions.open[block.id] = { session: row.sessionId, type, at, repo: repoIn(), project: state.project, ...(model ? { model } : {}) }
      } else if (WRITE_TOOLS.has(String(block.name))) {
        // A file written under a family folder: the session's (a helper's rows carry its parent's id) last write there.
        const path = input.file_path ?? input.notebook_path
        const home = typeof path === 'string' ? [state.root, ...(state.others ?? [])].find(d => path.startsWith(`${d}/`)) : undefined
        const rest = home ? (path as string).slice(home.length + 1) : ''
        const repo = home === undefined ? '' : home === state.root && state.isFamily !== false ? (rest.split('/')[0] ?? '') : basename(home)
        if (row.sessionId && repo && (rest.includes('/') || !(home === state.root && state.isFamily !== false)) && !/(^|\/)(\.cache|\.harness|node_modules|\.git)\//.test(rest)) {
          const writes = ((state.sessions.writes ??= {})[row.sessionId] ??= {})
          writes[repo] = Math.max(writes[repo] ?? 0, at)
        }
      } else if (block.name === 'Bash' && typeof input.command === 'string' && ASKED.test(input.command)) {
        state.pending[block.id] = { at, repo: repoIn(input.command), command: askedPart(input.command) }
      }
    } else if (row.type === 'user' && block?.type === 'tool_result' && typeof block.tool_use_id === 'string') {
      const id = block.tool_use_id
      const result = row.toolUseResult
      // An Agent call's result: back, unless it only launched a background helper.
      const launched = (row.toolUseResult as { status?: string } | null)?.status === 'async_launched'
      if (!launched) delete state.sessions.open[id]
      const call = state.pending[id]
      if (call) {
        delete state.pending[id]
        const decision = row.permissionDecision
        const isRefused = result === 'User rejected tool use' || (decision?.decision === 'reject' && !!decision.source?.startsWith('user'))
        if (isRefused || decision?.source?.startsWith('user')) {
          addEvent(state, { id: `${id}:ask`, at, source: 'ask', tone: isRefused ? 'fail' : 'ok', repo: call.repo, text: `${call.command} ${isRefused ? 'refused' : 'allowed'}` })
        }
      } else if (result !== null && typeof result === 'object' && 'agentType' in result) {
        const r = result as { agentType?: string; status?: string; resolvedModel?: string; totalTokens?: number; totalDurationMs?: number }
        if (r.status === 'async_launched') continue
        helperEnded(state, id, at, repoIn(), r.agentType ?? 'helper', r.status ?? 'stopped', r.resolvedModel, r.totalTokens, r.totalDurationMs)
      }
    }
  }
}

// A line worth parsing for an event: an Agent or Bash call, or a result that is a helper's or a prompt's answer
// (an Agent result names its agentType, a prompt's answer its user source or the rejection).
const isEventLine = (line: string) =>
  /"name":"(?:Agent|Task|Bash|Skill|Edit|MultiEdit|Write|NotebookEdit)"/.test(line) ||
  (line.includes('<command-name>') && line.includes('"type":"user"')) ||
  (line.includes('"tool_use_id"') && (line.includes('"agentType"') || line.includes('"source":"user') || line.includes('User rejected tool use')))

const RESULT_ID = /"tool_use_id":"([^"]+)"/g

/**
 * One transcript line into the day's sums and events, parsed once. A result
 * no prompt answered (a rule let the push through) clears its call unparsed.
 */
export function scanLine(line: string, from: number, to: number, seen: Set<string>, models: Record<string, ModelDay>, state: EventState) {
  // A background helper's end: the notice its session gets, naming the Agent call, wherever it lands (a user
  // row, or a queued_command attachment when it comes mid-turn): read off the line, unparsed.
  // Its run ends there too (every helper runs in the background now: its result only says it was launched):
  // the notice's status, tokens and time, the call's type, repository and model kept as it was opened.
  if (line.includes('<task-notification>')) {
    const at = Date.parse(/"timestamp":"([^"]+)"/.exec(line)?.[1] ?? '')
    for (const notice of line.split('<task-notification>').slice(1).map(n => n.split('</task-notification>')[0] ?? '')) {
      const id = /<tool-use-id>([\w-]+)<\/tool-use-id>/.exec(notice)?.[1]
      if (!id) continue
      const call = state.sessions.open[id]
      delete state.sessions.open[id]
      if (!call || !(at >= from && at < to)) continue
      const figure = (tag: string) => {
        const n = Number(new RegExp(`<${tag}>(\\d+)</${tag}>`).exec(notice)?.[1])
        return Number.isNaN(n) ? undefined : n
      }
      const status = /<status>(\w+)<\/status>/.exec(notice)?.[1] ?? 'stopped'
      // (the notice's own line was not read as an event row: the call knows its project)
      state.project = call.project
      helperEnded(state, id, at, call.repo ?? null, call.type, status, call.model, figure('subagent_tokens'), figure('duration_ms'))
    }
  }
  // The mode a session is in, the last one the transcript records (read off the line, unparsed): a
  // `permission-mode` row in an interactive session (written again most turns), and the field on a main-loop
  // user record (all a `-p` run writes: no row). A helper's own records are a sidechain.
  const isModeRow = line.startsWith('{"type":"permission-mode"')
  if (isModeRow || (line.includes('"permissionMode":"') && line.includes('"type":"user"') && !line.includes('"isSidechain":true'))) {
    const mode = /"permissionMode":"([\w-]+)"/.exec(line)?.[1]
    const id = /"sessionId":"([\w-]+)"/.exec(line)?.[1]
    if (mode && id) state.sessions.modes[id] = mode
    if (isModeRow) return
  }
  const isUsage = line.includes('"type":"assistant"') && line.includes('"usage"')
  const isEvent = isEventLine(line)
  if (!isEvent && line.includes('"tool_result"')) {
    for (const [, id] of line.matchAll(RESULT_ID)) {
      if (!id) continue
      delete state.pending[id]
      // A helper's result read no further (an interrupt, say): back all the same, unless only launched (its
      // model resolved then, kept for the notice of its end).
      const call = state.sessions.open[id]
      if (call && !line.includes('async_launched')) delete state.sessions.open[id]
      else if (call) call.model = /"resolvedModel":"([\w.-]+)"/.exec(line)?.[1] ?? call.model
    }
  }
  if (!isUsage && !isEvent) return
  let row: Row
  try {
    row = JSON.parse(line)
  } catch {
    return
  }
  if (isUsage) {
    const project = projectAt(state, row.cwd)
    countRow(row, state.dayFrom ?? from, to, seen, models, project && state.byProject ? (state.byProject[project] ??= {}) : undefined)
  }
  // A session's main loop's last model (a helper's rows are a sidechain).
  if (isUsage && row.sessionId && !row.isSidechain && row.message?.model && !row.message.model.startsWith('<')) state.sessions.models[row.sessionId] = row.message.model
  if (isEvent) eventRow(row, from, to, state)
}

/** The helpers the family defines (`.claude/agents/<name>.md`): name, model (`inherit` as none), the description's first sentence. */
export function agentDefs(dirs: string[]): HelperDef[] {
  const defs = new Map<string, HelperDef>()
  for (const dir of dirs) {
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir).filter(n => n.endsWith('.md'))) {
      const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, file), 'utf8'))?.[1] ?? ''
      const field = (key: string) => new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, 'm').exec(front)?.[1]
      const name = field('name') ?? file.slice(0, -3)
      const model = field('model') ?? null
      const description = (field('description') ?? '').replace(/\\"/g, '"').split(/(?<=[.:])\s/)[0] ?? ''
      if (!defs.has(name)) defs.set(name, { name, model: model === 'inherit' ? null : model, description })
    }
  }
  return [...defs.values()]
}

/** Each helper's model by its name, for the events. */
/** The skills installed: a folder of the skills directories holding a SKILL.md (a link to one counts). */
export function skillNames(dirs: string[]): Set<string> {
  const names = new Set<string>()
  for (const dir of dirs) {
    try {
      for (const n of readdirSync(dir)) if (existsSync(join(dir, n, 'SKILL.md'))) names.add(n)
    } catch {}
  }
  return names
}

export const agentModels = (defs: HelperDef[]): Record<string, string> =>
  Object.fromEntries(defs.filter(d => d.model).map(d => [d.name, d.model as string]))

/** Reads whole lines from `offset`; returns where the next read starts. */
async function readFrom(path: string, offset: number, size: number, onLine: (line: string) => void): Promise<number> {
  const file = Bun.file(path)
  const decoder = new TextDecoder()
  let start = offset
  while (start < size) {
    const end = Math.min(size, start + CHUNK)
    const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer())
    const cut = bytes.lastIndexOf(0x0a)
    if (cut === -1) {
      // One line longer than a chunk: read it whole or not at all.
      if (end === size) break
      const line = await readLine(file, start, size)
      if (line === null) break
      onLine(line.text)
      start = line.next
      continue
    }
    for (const line of decoder.decode(bytes.subarray(0, cut)).split('\n')) onLine(line)
    start += cut + 1
  }
  // A line still being written is read again next time, from its start.
  return start
}

async function readLine(file: ReturnType<typeof Bun.file>, start: number, size: number) {
  let end = start
  while (end < size) {
    const bytes = new Uint8Array(await file.slice(end, Math.min(size, end + CHUNK)).arrayBuffer())
    const cut = bytes.indexOf(0x0a)
    if (cut !== -1) {
      const text = await file.slice(start, end + cut).text()
      return { text, next: end + cut + 1 }
    }
    end += bytes.length
  }
  return null
}

const EDGE_MS = 3600_000
const KNOWN_MAX = 2000

/**
 * A new day's cache starts from the newest older one of this version (within the week kept): what a live
 * session did stays (its skills, open helpers and model, the events, the files read so far), only the
 * day's figures start again (tokens, ids seen, the helpers' day).
 */
function carriedOver(projects: string, cacheDir: string, day: string, fresh: UsageCache): { cache: UsageCache; since?: number } {
  let best: UsageCache | null = null
  try {
    for (const name of readdirSync(cacheDir)) {
      const older = /^usage-(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1]
      if (!older || older >= day || (best && older <= best.day)) continue
      try {
        const saved = JSON.parse(readFileSync(join(cacheDir, name), 'utf8')) as UsageCache
        if (saved.version === CACHE_VERSION && saved.day === older) best = saved
      } catch {}
    }
  } catch {}
  if (!best) return { cache: fresh }
  // Skills of sessions untouched for a week go, the ids known are capped (oldest first).
  const stale = dayBounds(day)[0] - 7 * 86_400_000
  const skills = Object.fromEntries(Object.entries(best.sessions.skills ?? {}).filter(([, uses]) => uses.some(u => u.at >= stale)))
  // Only what is still around goes on: the files touched this week and their sessions' model and mode, the calls
  // not older than a helper may stay open (a session killed mid-call leaves none behind).
  const kept = listTranscripts(projects, stale)
  const files = Object.fromEntries(kept.filter(f => best.files[f.path]).map(f => [f.path, best.files[f.path] as { offset: number }]))
  const ids = new Set(kept.map(f => basename(f.path, '.jsonl')))
  const only = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([id]) => ids.has(id)))
  const now = dayBounds(day)[0]
  const open = Object.fromEntries(Object.entries(best.sessions.open).filter(([, h]) => now - h.at < OPEN_MAX_MS))
  // The lines after the carried offsets are read from the day it was cut: a pane idle since the evening still finds them.
  return {
    since: dayBounds(best.day)[0],
    cache: {
    ...fresh,
    files,
    pending: Object.fromEntries(Object.entries(best.pending).filter(([, c]) => now - c.at < OPEN_MAX_MS)),
    events: best.events,
    sessions: { models: only(best.sessions.models), modes: only(best.sessions.modes), open, skills, writes: only(best.sessions.writes ?? {}) },
    known: best.known.slice(-KNOWN_MAX),
    },
  }
}

const bySize = (a: ModelDay, b: ModelDay) => b.input + b.cacheRead + b.cacheWrite + b.output - (a.input + a.cacheRead + a.cacheWrite + a.output)

/** Today's tokens by model and today's helper and prompt events, read on from where the last read stopped. */
export async function readTranscripts(
  projects: string,
  cacheDir: string,
  day: string,
  root: string,
  helpers: Record<string, string> = {},
  skillNames?: Set<string>,
  others: string[] = [],
  isFamily = true,
): Promise<{ usage: Snapshot['usage']; events: HarnessEvent[]; helperDay: Record<string, HelperDay>; helperDayBy: Record<string, Record<string, HelperDay>>; sessions: SessionDay }> {
  const [dayFrom, to] = dayBounds(day)
  // The rows and events read a little before the day starts: a line written across midnight is read once, by its id.
  let from = dayFrom - EDGE_MS
  // (a root added today: what was read before never looked under it, so the day is read again)
  const rootsKey = [isFamily ? '' : 'standalone', ...others].join('|')
  const cachePath = join(cacheDir, `usage-${day}.json`)
  let cache: UsageCache = { version: CACHE_VERSION, day, files: {}, seen: [], models: {}, pending: {}, events: [], helpers: {}, byProject: {}, helpersBy: {}, sessions: { models: {}, modes: {}, open: {}, skills: {} }, known: [] }
  try {
    const saved = JSON.parse(readFileSync(cachePath, 'utf8')) as UsageCache
    if (saved.day === day && saved.version === CACHE_VERSION && (saved.roots ?? '') === rootsKey) cache = saved
    else throw new Error('not today')
  } catch {
    const carried = carriedOver(projects, cacheDir, day, cache)
    cache = carried.cache
    if (carried.since !== undefined) from = Math.min(from, carried.since)
  }

  const seen = new Set(cache.seen)
  cache.byProject ??= {}
  cache.helpersBy ??= {}
  const state: EventState = { root, models: helpers, pending: cache.pending, events: cache.events, helpers: cache.helpers, helpersBy: cache.helpersBy, byProject: cache.byProject, sessions: cache.sessions, known: new Set(cache.known), skillNames, dayFrom, others, isFamily }
  const files = listTranscripts(projects, from)
  for (const { path, size } of files) {
    const known = cache.files[path]?.offset ?? 0
    // A file that shrank was rewritten: read it whole, the seen ids keep the sums right.
    const offset = known > size ? 0 : known
    if (offset === size) continue
    const next = await readFrom(path, offset, size, line => scanLine(line, from, to, seen, cache.models, state))
    cache.files[path] = { offset: next }
  }

  // A read of a day just over (its day picked before midnight, the work after it) must not move the offsets over the new day's lines: the
  // cache stays as it was and the next day's reads them (the events by their ids).
  const byProject = () => Object.fromEntries(Object.entries(cache.byProject ?? {}).map(([name, m]) => [name, Object.values(m).sort(bySize)]))
  if (Date.now() >= to && Date.now() - to < 60_000) return { usage: { day, models: Object.values(cache.models), byProject: byProject(), files: files.length }, events: state.events, helperDay: cache.helpers, helperDayBy: cache.helpersBy ?? {}, sessions: cache.sessions }

  cache.seen = [...seen]
  cache.events = state.events.sort((a, b) => b.at - a.at).slice(0, MAX_EVENTS)
  cache.known = [...state.known]
  cache.roots = rootsKey
  mkdirSync(cacheDir, { recursive: true })
  // A week of days is plenty: older day caches go.
  for (const name of readdirSync(cacheDir)) {
    const old = /^usage-(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1]
    if (old && dayBounds(old)[0] < from - 7 * 86_400_000) rmSync(join(cacheDir, name), { force: true })
  }
  const tmp = `${cachePath}.${process.pid}`
  writeFileSync(tmp, JSON.stringify(cache))
  renameSync(tmp, cachePath)

  const models = Object.values(cache.models).sort(bySize)
  return { usage: { day, models, byProject: byProject(), files: files.length }, events: cache.events, helperDay: cache.helpers, helperDayBy: cache.helpersBy ?? {}, sessions: cache.sessions }
}

// --- the live sessions --------------------------------------------------------

/** One file of Claude Code's registry of live sessions, as much of it as the panel reads. */
type Registered = {
  pid?: number
  sessionId?: string
  cwd?: string
  startedAt?: number
  /** The process's start, as ps's lstart spells it, in UTC. */
  procStart?: string
  name?: string
  status?: string
  waitingFor?: string
  statusUpdatedAt?: number
  updatedAt?: number
  entrypoint?: string
  hostSessionId?: string
  /** `bg` for a background session (`claude --bg`), `interactive` otherwise. */
  kind?: string
}

/** Each pid's process start (`ps`'s lstart, local time, in the C locale), one call for all; a pid gone has none; null when ps can't run. */
export function startsOf(pids: number[]): Map<number, number> | null {
  const out = new Map<number, number>()
  if (pids.length === 0) return out
  let ran: ReturnType<typeof Bun.spawnSync>
  try {
    ran = Bun.spawnSync(['/bin/ps', '-o', 'pid=,lstart=', '-p', pids.join(',')], { env: { ...process.env, LC_ALL: 'C' } })
  } catch {
    return null
  }
  for (const line of ran.stdout.toString().split('\n')) {
    const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(line)
    const at = m ? Date.parse(m[2] ?? '') : Number.NaN
    if (m && !Number.isNaN(at)) out.set(Number(m[1]), at)
  }
  return out
}

// A helper open longer than this was never seen back (a session killed mid-call): left out.
const OPEN_MAX_MS = 6 * 3600_000

/**
 * The sessions running in the family folder, from Claude Code's registry
 * (`<config>/sessions/<pid>.json`): those whose process is alive and
 * started no later than the session (a pid reused since started after),
 * waiting on the user first, then busy, then idle. The registry is Claude
 * Code's internal format: undefined when it can't be read at all.
 */
export function readSessions(dir: string, root: string, day: SessionDay, now = Date.now(), starts: (pids: number[]) => Map<number, number> | null = startsOf): LiveSession[] | undefined {
  let names: string[]
  try {
    names = readdirSync(dir).filter(n => /^\d+\.json$/.test(n))
  } catch {
    return undefined
  }
  const found: Registered[] = []
  for (const name of names) {
    try {
      const r = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Registered
      // An internal format: what it holds checked before it is used (a bad pid would sink ps's whole list).
      const isText = (v: unknown) => v === undefined || typeof v === 'string'
      const isSound =
        Number.isInteger(r.pid) && (r.pid as number) > 0 && typeof r.sessionId === 'string' && /^[\w-]+$/.test(r.sessionId) && typeof r.cwd === 'string' &&
        [r.name, r.status, r.waitingFor, r.entrypoint, r.hostSessionId, r.procStart].every(isText)
      if (isSound && (r.cwd === root || (r.cwd as string).startsWith(`${root}/`))) found.push(r)
    } catch {}
  }
  const alive = starts(found.map(r => r.pid as number))
  if (!alive) return undefined
  const rank = (s: string) => (s === 'waiting' ? 0 : s === 'busy' ? 1 : 2)
  return found
    .filter(r => {
      const at = alive.get(r.pid as number)
      if (at === undefined) return false
      // The same process: its start as the registry wrote it (UTC) is ps's (a pid reused since started later);
      // with none, a start no later than a minute after the session's.
      const wrote = r.procStart ? Date.parse(`${r.procStart} UTC`) : Number.NaN
      if (!Number.isNaN(wrote)) return Math.abs(at - wrote) <= 2_000
      return !r.startedAt || at <= r.startedAt + 60_000
    })
    .map((r): LiveSession => {
      const id = r.sessionId as string
      const helpers = Object.values(day.open)
        .filter(h => h.session === id && now - h.at < OPEN_MAX_MS)
        .map(({ type, at }) => ({ type, at }))
        .sort((a, b) => a.at - b.at)
      return {
        id,
        pid: r.pid as number,
        name: r.name || basename(r.cwd as string),
        status: r.status || 'idle',
        waitingFor: r.status === 'waiting' ? (r.waitingFor ?? null) : null,
        since: r.statusUpdatedAt ?? r.updatedAt ?? r.startedAt ?? now,
        entrypoint: r.entrypoint ?? '',
        // (not in the soundness check: a kind of another shape only means not a background one)
        background: r.kind === 'bg',
        host: r.entrypoint === 'claude-desktop' && r.hostSessionId && /^[\w-]+$/.test(r.hostSessionId) ? r.hostSessionId : null,
        link: r.entrypoint === 'claude-desktop' && r.hostSessionId && /^[\w-]+$/.test(r.hostSessionId) ? `claude://claude.ai/epitaxy/${r.hostSessionId}` : null,
        model: day.models[id] ?? null,
        mode: day.modes[id] ?? null,
        helpers,
        skills: [...(day.skills?.[id] ?? [])].sort((a, b) => a.at - b.at),
      }
    })
    .sort((a, b) => rank(a.status) - rank(b.status) || b.since - a.since)
}

// --- who works where ---------------------------------------------------------

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A write older than this is history, not a slip in progress. */
const SLIP_MS = 20 * 60_000

/**
 * Who works in each repository some card names, by the board's own lock
 * (board.ts's `holders`, the order cards came to hold it): the session whose
 * running card came first, the other sessions' running cards after it, and the
 * cards stopped mid-task there. A session's own later cards hold with it:
 * they are not queued. Undefined without board.ts (or cards its parser did
 * not read): the panel falls back to its marks.
 */
export function readLocks(board: BoardCard[], sessions: LiveSession[] | undefined, kit: CardKit | undefined): RepoLock[] | undefined {
  if (!kit?.holders || board.some(c => !c.since)) return undefined
  const card = (c: BoardCard): LockCard => {
    const live = sessions?.find(x => x.id === c.session)
    return { id: c.id, title: c.title, status: c.status, session: c.session, who: live?.name ?? (c.session ? c.session.slice(0, 8) : ''), gone: c.status === 'running' && !!sessions && SESSION_ID.test(c.session) && !live }
  }
  const out = new Map<string, RepoLock>()
  for (const h of kit.holders(board.map(c => ({ ...c, body: '' })))) {
    const lock = out.get(h.repo) ?? { repo: h.repo, holder: null, later: [], stopped: [] }
    out.set(h.repo, lock)
    const lc = card(h.card)
    if (h.kind === 'pending') lock.stopped.push(lc)
    else if (!lock.holder) lock.holder = lc
    // (another session's running card after the holder; its own cards hold with it)
    else if (!(lc.session && lc.session === lock.holder.session)) lock.later.push(lc)
  }
  return [...out.values()].sort((a, b) => Number(!a.holder) - Number(!b.holder) || a.repo.localeCompare(b.repo))
}

/**
 * The sessions that wrote lately where board.ts's `mayWrite` says they may
 * not: no running card of theirs names the repository, or another session's
 * came to hold it first. The writes are the transcripts' Edit, Write and
 * NotebookEdit calls (a helper's rows carry its parent's session id, so a
 * builder sent into a held repository is its session's slip).
 */
export function readSlips(writes: Record<string, Record<string, number>> | undefined, sessions: LiveSession[] | undefined, board: BoardCard[], repos: string[], kit: CardKit | undefined, now = Date.now()): Slip[] | undefined {
  if (!kit?.mayWrite || board.some(c => !c.since)) return undefined
  const list = board.map(c => ({ ...c, body: '' }))
  const out: Slip[] = []
  for (const x of sessions ?? []) {
    // A write is judged by the cards as they stood when it was made: one before the session's cards last moved (a
    // change committed, the card set ready-to-push or done) was its card's own, so only a later one can be off the lock.
    const moved = Math.max(0, ...board.filter(c => c.session === x.id).map(c => Date.parse(c.updated) || 0))
    for (const [repo, at] of Object.entries(writes?.[x.id] ?? {})) {
      if (now - at > SLIP_MS || at <= moved || !repos.includes(repo)) continue
      const why = kit.mayWrite(repo, list, x.id)
      if (why) out.push({ session: x.id, who: x.name, repo, at, why })
    }
  }
  return out.sort((a, b) => b.at - a.at)
}

/** A record `session.ts` kept of a child it opened (`.cache/harness/opened/<short id>.json`): the short id, the opener's session id. */
export type Opened = { id: string; opener: string | null }

export function readOpened(dir: string): Opened[] {
  const out: Opened[] = []
  try {
    for (const n of readdirSync(dir).filter(n => n.endsWith('.json'))) {
      try {
        const r = JSON.parse(readFileSync(join(dir, n), 'utf8')) as Partial<Opened>
        if (typeof r.id === 'string' && /^[0-9a-f]{6,}$/.test(r.id)) out.push({ id: r.id, opener: typeof r.opener === 'string' ? r.opener : null })
      } catch {}
    }
  } catch {}
  return out
}

/**
 * The desktop's parent of a desktop session: the file the app keeps of it
 * (`<base>/<account>/<org>/<local id>.json`, an internal format, read only)
 * says which session spawned it (`spawnedFrom.sessionId`, a local id). Kept
 * in `<cacheDir>/spawned.json`: what spawned a session does not change.
 */
export function desktopParent(base: string, cacheDir: string): (host: string) => string | undefined {
  const path = join(cacheDir, 'spawned.json')
  let known: Record<string, string> = {}
  try {
    known = JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>
  } catch {}
  return host => {
    if (!/^local_[\w-]+$/.test(host)) return undefined
    // (a parent is kept for good; none found is kept a minute: the app may not have written the file yet)
    const was = known[host]
    if (was && !was.startsWith('-')) return was
    if (was && Date.now() - Number(was.slice(1)) < 60_000) return undefined
    let parent = ''
    try {
      for (const rel of new Bun.Glob(`*/*/${host}.json`).scanSync({ cwd: base, onlyFiles: true })) {
        const from = (JSON.parse(readFileSync(join(base, rel), 'utf8')) as { spawnedFrom?: { sessionId?: unknown } }).spawnedFrom?.sessionId
        if (typeof from === 'string' && /^local_[\w-]+$/.test(from)) parent = from
        break
      }
    } catch {}
    known[host] = parent || `-${Date.now()}`
    try {
      mkdirSync(cacheDir, { recursive: true })
      const tmp = `${path}.${process.pid}`
      writeFileSync(tmp, JSON.stringify(known))
      renameSync(tmp, path)
    } catch {}
    return parent || undefined
  }
}

/**
 * Each live session's opener, when that is live too: session.ts's record of
 * a child (the short id it printed starts the child's session id, the
 * record names the opener's), else the desktop's `spawnedFrom` (a local id,
 * the live session with that host id). Never itself.
 */
export function parentsOf(live: Pick<LiveSession, 'id' | 'host'>[], opened: Opened[], spawnedBy: (host: string) => string | undefined): Map<string, string> {
  const out = new Map<string, string>()
  for (const x of live) {
    const rec = opened.find(r => x.id.startsWith(r.id))
    const byHost = !rec && x.host ? spawnedBy(x.host) : undefined
    const parent = rec?.opener ?? (byHost ? live.find(p => p.host === byHost)?.id : undefined)
    if (parent && parent !== x.id && live.some(p => p.id === parent)) out.set(x.id, parent)
  }
  return out
}

// --- the gates at work -----------------------------------------------------

/**
 * The q.ts runs going on (addon-kit's events.ts writes `<dir>/<pid>.json` as
 * one starts and removes it before its verdict is logged): those whose
 * process lives and started no later than the run wrote its file (a pid
 * reused since started after; ps's start, cut to the second, is never later
 * than the real one), the oldest first. A run killed before
 * its end leaves its file: left out here, swept by the next run.
 */
export function readGates(dir: string, starts: (pids: number[]) => Map<number, number> | null = startsOf): GateRun[] {
  let names: string[]
  try {
    names = readdirSync(dir).filter(n => /^\d+\.json$/.test(n))
  } catch {
    return []
  }
  const found: GateRun[] = []
  for (const name of names) {
    try {
      const r = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Partial<GateRun>
      if (Number.isInteger(r.pid) && `${r.pid}.json` === name && typeof r.name === 'string' && typeof r.repo === 'string' && Number.isFinite(r.at))
        found.push({ pid: r.pid as number, name: r.name, repo: r.repo, at: r.at as number })
    } catch {}
  }
  const alive = found.length > 0 ? starts(found.map(r => r.pid)) : null
  if (!alive) return []
  return found.filter(r => (alive.get(r.pid) ?? Number.POSITIVE_INFINITY) <= r.at).sort((a, b) => a.at - b.at)
}

/**
 * The machine's check queue (queue.ts, `<dir>/waiting/<ms>-<pid>.json`): the
 * checks waiting their turn, the next to run first. Read-only (queue.ts sweeps
 * dead tickets, the pane never writes): a ticket whose process is gone, or
 * started after the ticket was written (a pid reused), is left out. `dir` is
 * undefined when the queue is off (`HARNESS_QUEUE=off`).
 */
export function readQueued(dir: string | undefined, starts: (pids: number[]) => Map<number, number> | null = startsOf): QueuedRun[] {
  if (!dir) return []
  let names: string[]
  try {
    names = readdirSync(join(dir, 'waiting'))
      .filter(n => /^\d{13}-\d+\.json$/.test(n))
      .sort()
  } catch {
    return []
  }
  const found: QueuedRun[] = []
  for (const name of names) {
    try {
      const r = JSON.parse(readFileSync(join(dir, 'waiting', name), 'utf8')) as Partial<QueuedRun>
      if (Number.isInteger(r.pid) && typeof r.name === 'string' && typeof r.repo === 'string' && typeof r.where === 'string' && Number.isFinite(r.at))
        found.push({ pid: r.pid as number, name: r.name, repo: r.repo, where: r.where, at: r.at as number })
    } catch {}
  }
  const alive = found.length > 0 ? starts(found.map(r => r.pid)) : null
  if (!alive) return []
  // (ps's start is cut to the second, never later than the real one: a second's slack is the queue's own)
  return found.filter(r => (alive.get(r.pid) ?? Number.POSITIVE_INFINITY) <= r.at + 1000).sort((a, b) => a.at - b.at)
}

/** The queue's folder as queue.ts finds it: HARNESS_QUEUE (`off`: none), else the user's cache; undefined when it is off. */
export function queueDirOf(env: Record<string, string | undefined>, home: string): string | undefined {
  if (env.HARNESS_QUEUE === 'off') return undefined
  return env.HARNESS_QUEUE || join(env.XDG_CACHE_HOME || join(home, '.cache'), 'harness', 'queue')
}

// --- the command ----------------------------------------------------------

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

// --- the projects --------------------------------------------------------

/** One project the pane shows: the family (a folder of repositories, addon-kit beside them) or a standalone repository with its own harness. */
export type ProjectRoot = {
  /** The folder's name: how the pane tags the project. */
  name: string
  dir: string
  /** The family: a folder of repositories with addon-kit's tools; else a repository that is the root itself. */
  isFamily: boolean
  /** The tools (q.ts, board.ts), the board and the events log, where this project keeps them. */
  tools: string
  board: string
  events: string
  /** `[hooks] lock` (true unless the file says false, or a light profile leaves it unset): whether the board is a lock; false, a list. */
  lock: boolean
  /** `[checks] queue` (false unless the file says true): whether its checks wait their turn on the machine. */
  queue: boolean
  /** `[project] profile`: light, one session writing at a time (no board, no lock, no review gate); full otherwise. */
  profile: 'full' | 'light'
}

/** The parts of a project's own config.ts the pane reads (the harness's copy in its tools folder): the parser, never a second one here. */
type ConfigKit = {
  readToml: (file: string, root: string) => Record<string, unknown>
  parseConfig: (root: string, raw: Record<string, unknown>) => { profile?: string; hooks: { lock: boolean }; checks?: { queue?: boolean } }
}

/** What a project runs, as its own config.ts reads its harness.toml. */
export type Switches = { lock: boolean; queue: boolean; profile: 'full' | 'light' }

/**
 * A root's `[project] profile`, `[hooks] lock` and `[checks] queue`, read by the project's own config.ts (`readToml`, its
 * include followed, then `parseConfig`: a light profile turns the lock off unless the file sets it). The root is given,
 * never found (config.ts's HARNESS_ROOT may name another project). No config.ts with the parser, or a file it refuses
 * (a typo, a missing include), and the defaults stand: the full profile, the lock on, no queue. An older copy without
 * profiles reads as full.
 */
export function switchesOf(dir: string, tools: string): Switches {
  const defaults: Switches = { lock: true, queue: false, profile: 'full' }
  const file = join(dir, 'harness.toml')
  if (!existsSync(file)) return defaults
  try {
    // (synchronous: projectOf is, and Bun's require loads a TypeScript module)
    const kit = require(join(tools, 'config.ts')) as Partial<ConfigKit>
    if (typeof kit.readToml !== 'function' || typeof kit.parseConfig !== 'function') return defaults
    const conf = kit.parseConfig(dir, kit.readToml(file, dir))
    return { lock: conf.hooks.lock !== false, queue: conf.checks?.queue === true, profile: conf.profile === 'light' ? 'light' : 'full' }
  } catch {
    return defaults
  }
}

/** The strings of a harness.toml's tables, `[section] key = "value"` (all the roots need of it). */
export function tomlStrings(text: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  let section = ''
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const head = /^\[([\w.-]+)\]$/.exec(line)
    if (head) section = head[1]
    else if (!line.startsWith('#')) {
      const kv = /^([\w-]+)\s*=\s*"([^"]*)"/.exec(line)
      if (kv) (out[section] ??= {})[kv[1]] = kv[2]
    }
  }
  return out
}

/** A root's tools, board and events where its kind keeps them (harness.toml's [tools] and [state] for a standalone repository). */
export function projectOf(dir: string): ProjectRoot {
  const name = basename(dir)
  if (existsSync(join(dir, 'addon-kit', 'q.ts'))) return { name, dir, isFamily: true, tools: join(dir, 'addon-kit'), board: join(dir, 'board'), events: join(dir, '.cache', 'harness', 'events.log'), ...switchesOf(dir, join(dir, 'addon-kit')) }
  let toml: Record<string, Record<string, string>> = {}
  try {
    toml = tomlStrings(readFileSync(join(dir, 'harness.toml'), 'utf8'))
  } catch {}
  const state = toml.state ?? {}
  const stateDir = state.dir ?? '.harness'
  const tools = join(dir, toml.tools?.dir ?? 'harness')
  return {
    name,
    dir,
    isFamily: false,
    tools,
    board: join(dir, state.board ?? join(stateDir, 'board')),
    events: join(dir, state.cache ? join(state.cache, 'events.log') : join(stateDir, 'cache', 'events.log')),
    ...switchesOf(dir, tools),
  }
}

/** The projects beside the family: every folder next to it (its parent's children) holding a `harness.toml`, by name. */
export function discoverRoots(family: string): string[] {
  const parent = dirname(family)
  let names: string[] = []
  try {
    names = readdirSync(parent)
  } catch {}
  return names
    .filter(n => !n.startsWith('.') && join(parent, n) !== family && existsSync(join(parent, n, 'harness.toml')) && !statSync(join(parent, n, '.git'), { throwIfNoEntry: false })?.isFile())
    .sort()
    .map(n => join(parent, n))
}

const expand = (path: string, home: string) => (path === '~' ? home : path.startsWith('~/') ? join(home, path.slice(2)) : path)

/**
 * The folders the pane reads, the family first. In order of what names them:
 * `--root` (each repeat one), `HARNESS_ROOTS` (a colon-separated list), the
 * config file (one folder a line, `#` comments, `~` for home), else the
 * family (`WOW_ADDONS_ROOT` or ~/code/wow-addons) and, when nothing named the
 * family, every folder beside it holding a `harness.toml` (`discoverRoots`).
 */
export function resolveRoots(flags: string[], env: Record<string, string | undefined>, home: string, configFile: string): ProjectRoot[] {
  const clean = (list: string[]) => [...new Set(list.map(x => x.trim()).filter(Boolean).map(x => resolve(expand(x, home))))]
  let dirs = clean(flags)
  if (dirs.length === 0) dirs = clean((env.HARNESS_ROOTS ?? '').split(':'))
  if (dirs.length === 0 && existsSync(configFile)) dirs = clean(readFileSync(configFile, 'utf8').split('\n').map(l => l.replace(/#.*/, '')))
  if (dirs.length === 0) {
    dirs = clean([env.WOW_ADDONS_ROOT || join(home, 'code', 'wow-addons')])
    if (!env.WOW_ADDONS_ROOT && dirs[0]) dirs.push(...discoverRoots(dirs[0]))
  }
  // (the family leads, whatever the order named)
  return dirs.map(projectOf).sort((a, b) => Number(b.isFamily) - Number(a.isFamily))
}

/** Every `--name value` of the command line. */
const argAll = (name: string) => process.argv.flatMap((a, i) => (a === `--${name}` && process.argv[i + 1] ? [process.argv[i + 1]] : []))

/** A project's rows, each tagged with its project (the names of a project's repositories belong to it). */
async function readProject(
  p: ProjectRoot,
  o: { day: string; cacheDir: string; isFresh: boolean; isFirst: boolean; sessionsDir: string; transcripts: Awaited<ReturnType<typeof readTranscripts>>; eventsFile: string | null; since: number},
) {
  let stamps: StampKit | undefined
  let cards: CardKit | undefined
  try {
    const kit = (await import(join(p.tools, 'q.ts'))) as Partial<StampKit>
    // (a tools folder without the readers is none: the rows fall back to HEAD alone)
    if (typeof kit.lastStamp === 'function' && typeof kit.stampOf === 'function') stamps = kit as StampKit
  } catch {}
  try {
    const kit = (await import(join(p.tools, 'board.ts'))) as Partial<CardKit>
    if (typeof kit.parseCard === 'function') cards = kit as CardKit
  } catch {}
  let trees: TreeKit | undefined
  try {
    const kit = (await import(join(p.tools, 'trees.ts'))) as Partial<TreeKit>
    // (older tools have no trees.ts: the rows show the main checkout alone)
    if (typeof kit.worktreesOf === 'function' && typeof kit.treeState === 'function') trees = kit as TreeKit
  } catch {}
  const tag = <T extends object>(x: T): T & { project: string } => ({ ...x, project: p.name })
  const repos = (existsSync(p.dir) ? cachedRepos(p.dir, o.cacheDir, stamps, o.isFresh, o.isFirst ? 'repos.json' : `repos-${p.name}.json`, trees, p.profile === 'light') : []).map(tag)
  const board = readBoard(p.board, o.day, cards).map(tag)
  const sessions = readSessions(o.sessionsDir, p.dir, o.transcripts.sessions)?.map(tag)
  const log = o.eventsFile ? readEventLog(o.eventsFile, o.since).map(tag) : []
  const gates = o.eventsFile ? readGates(join(dirname(o.eventsFile), 'running')).map(tag) : []
  return { repos, board, sessions, log, gates, cards, opened: join(dirname(p.events), 'opened') }
}

// --- the projects' cost -----------------------------------------------------

/** How old cost.ts's figures may get before a read starts it again: it reads only what the transcripts gained since. */
export const COST_MS = 60_000

/** cost.ts's last figures, or none (never run yet, a broken file). */
export function readCost(path: string): CostFile | null {
  try {
    const c = JSON.parse(readFileSync(path, 'utf8')) as CostFile
    return typeof c.at === 'number' && Array.isArray(c.projects) ? c : null
  } catch {
    return null
  }
}

/** cost.ts in the background when its figures are older than COST_MS, detached: the read never waits on it (a cold one takes seconds). It keeps its own lock, so two reads start one run. */
function startCost(cacheDir: string, at: number) {
  if (Date.now() - at < COST_MS || isLocked(join(cacheDir, 'cost.lock'))) return
  try {
    const child = spawn(process.execPath, [join(import.meta.dir, 'cost.ts'), '--cache', cacheDir], { detached: true, stdio: 'ignore', env: process.env })
    child.unref()
  } catch {}
}

// The pane reads every two seconds while shown: what one session read is the others' for as long.
const SHARED_MS = 2_000

if (import.meta.main) {
  const home = homedir()
  const flagged = argAll('root')
  const roots = resolveRoots(flagged, process.env, home, join(home, '.config', 'wow-addons', 'harness-roots'))
  const listed = JSON.stringify({ roots: roots.map(r => ({ name: r.name, dir: r.dir, isFamily: r.isFamily, board: r.board, events: r.events, tools: r.tools })) })
  const rootsFile = join(arg('cache') ?? join(home, '.cache', 'harness-view'), 'roots.json')
  // (kept beside the snapshot: the mod reads it with cat, and starts no bun in a session outside the projects)
  try {
    mkdirSync(dirname(rootsFile), { recursive: true })
    if (!existsSync(rootsFile) || readFileSync(rootsFile, 'utf8') !== listed) writeFileSync(rootsFile, listed)
  } catch {}
  if (process.argv.includes('--roots')) {
    process.stdout.write(listed)
    process.exit(0)
  }
  const root = roots[0].dir
  const projects = arg('projects') ?? join(process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'), 'projects')
  const cacheDir = arg('cache') ?? join(home, '.cache', 'harness-view')
  const day = arg('day') ?? localDay(Date.now())
  const shared = join(cacheDir, 'snapshot.json')

  const isFresh = process.argv.includes('--fresh')
  if (!isFresh && existsSync(shared) && Date.now() - statSync(shared).mtimeMs < SHARED_MS) {
    process.stdout.write(readFileSync(shared, 'utf8'))
  } else {
    const claudeDir = process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude')
    const helpers = agentDefs([...roots.map(r => join(r.dir, '.claude', 'agents')), join(home, '.claude', 'agents')])
    const transcripts = await readTranscripts(
      projects,
      cacheDir,
      day,
      root,
      agentModels(helpers),
      skillNames([...roots.map(r => join(r.dir, '.claude', 'skills')), join(claudeDir, 'skills')]),
      roots.slice(1).map(r => r.dir),
      roots[0].isFamily,
    )
    const since = logSince(day, Date.now())
    const out = await Promise.all(
      roots.map((p, i) =>
        readProject(p, {
          day,
          cacheDir,
          isFresh,
          isFirst: i === 0,
          sessionsDir: join(claudeDir, 'sessions'),
          transcripts,
          // (HARNESS_EVENTS names the family's file, or none for every project)
          eventsFile: process.env.HARNESS_EVENTS === 'off' ? null : i === 0 && process.env.HARNESS_EVENTS ? process.env.HARNESS_EVENTS : p.events,
          since,
        }),
      ),
    )
    const sessions = out.some(o => o.sessions) ? out.flatMap(o => o.sessions ?? []) : undefined
    const board = out.flatMap(o => o.board)
    const snapshot: Snapshot = {
      at: Date.now(),
      repos: out.flatMap(o => o.repos),
      board,
      usage: transcripts.usage,
      events: [...out.flatMap(o => o.log), ...transcripts.events.filter(e => e.at >= since)].sort((a, b) => b.at - a.at).slice(0, MAX_EVENTS),
      helpers,
      helperDay: transcripts.helperDay,
      helperDayBy: transcripts.helperDayBy,
      sessions,
      gates: out.flatMap(o => o.gates),
    }
    if (roots.length > 1 || !roots[0].isFamily) snapshot.projects = roots.map(r => ({ name: r.name, dir: r.dir, isFamily: r.isFamily }))
    if (snapshot.sessions) {
      const opened = out.flatMap(o => readOpened(o.opened))
      const parents = parentsOf(snapshot.sessions, opened, desktopParent(arg('desktop') ?? join(home, 'Library', 'Application Support', 'Claude', 'claude-code-sessions'), cacheDir))
      snapshot.sessions = snapshot.sessions.map(x => ({ ...x, parent: parents.get(x.id) ?? null }))
    }
    // (each project's lock is its own board's)
    const locks: RepoLock[] = []
    const slips: Slip[] = []
    let isLocked = true
    let isSlipped = true
    roots.forEach((p, i) => {
      const mine = out[i]
      // (a project whose board is a list holds nothing: no lock rows, no off-the-lock slips; the pane says so)
      if (!p.lock) return
      // (every live session: one started in another project may hold a card here)
      const l = readLocks(mine.board, snapshot.sessions, mine.cards)
      if (l) locks.push(...l.map(x => ({ ...x, project: p.name })))
      else isLocked = false
      const repoNames = mine.repos.map(r => r.name)
      const sl = readSlips(transcripts.sessions.writes, snapshot.sessions, mine.board, repoNames, mine.cards)
      if (sl) slips.push(...sl.map(x => ({ ...x, project: p.name })))
      else isSlipped = false
    })
    snapshot.locks = isLocked ? locks : undefined
    snapshot.slips = isSlipped ? slips : undefined
    const unlocked = roots.filter(r => !r.lock).map(r => r.name)
    if (unlocked.length > 0) snapshot.unlocked = unlocked
    const light = roots.filter(r => r.profile === 'light').map(r => r.name)
    if (light.length > 0) snapshot.light = light
    // (each project's estimated cost: cost.ts's figures, read as they stand; a read past their age starts it again, in the background)
    const cost = readCost(join(cacheDir, 'cost.json'))
    if (cost) snapshot.cost = cost.projects
    if (process.env.HARNESS_COST !== 'off') startCost(cacheDir, cost?.at ?? 0)
    // (the queue is the machine's, one folder for every project: read only while some project queues its checks)
    if (roots.some(r => r.queue)) {
      snapshot.queued = readQueued(queueDirOf(process.env, home)).map(q => {
        const owner = roots.find(r => q.where === r.dir || q.where.startsWith(`${r.dir}/`)) ?? roots.find((r, i) => out[i].repos.some(x => x.name === q.repo))
        return owner ? { ...q, project: owner.name } : q
      })
    }
    const text = JSON.stringify(snapshot)
    const tmp = `${shared}.${process.pid}`
    writeFileSync(tmp, text)
    renameSync(tmp, shared)
    process.stdout.write(text)
  }
}

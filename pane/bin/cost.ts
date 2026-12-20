#!/usr/bin/env bun
// Each project's estimated cost, in dollars at list price: every Claude Code
// transcript whose folder is the project's (its worktrees', its children's,
// its helpers' under `subagents/`), each reply counted once across them all
// (its message id and request id: a forked child's transcript carries a copy
// of its opener's replies), priced by the project's own usage.ts (`turns`,
// `units`). Written to `<cache>/cost.json`; the snapshot attaches it and starts
// this again in the background once it is a minute old.
//
//   bun cost.ts [--cache <dir>] [--projects <dir>] [--day YYYY-MM-DD]
//
// Read once: each transcript's replies are kept in `<cache>/spend/<project>/`,
// one file a transcript (its size, how far it was read, each reply's key,
// dollars and time), and only what a transcript gained since is read again.
// A transcript Claude Code has since deleted keeps its replies there, so a
// total never drops. Nothing leaves the machine.

import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { CostFile, ProjectCost } from '../types'

/** One reply: its key (a hash of `<message id>|<request id>`, null when it has neither: counted every time), its dollars, its time (ms). */
export type Reply = [key: string | null, usd: number, at: number]

/** What was read of one transcript. */
export type FileEntry = { v: 1; file: string; size: number; offset: number; replies: Reply[] }

/** The parts of a project's usage.ts this reads: its reply parser (one entry a message, its key `<id>|<request id>`) and its prices. */
export type UsageKit = {
  turns: (lines: Iterable<string>, seen: Set<string>) => { id: string; ts: string; model: string; tally: unknown }[]
  units: (tally: never, model: string) => number
}

const ENTRY_VERSION = 1
// A transcript is read in slices this big: a cold read of a long one never holds it whole.
const SLICE = 16 * 1024 * 1024
// A run older than this lost its lock (a crash): the next one takes over.
const LOCK_MS = 10 * 60_000

/**
 * How Claude Code names a folder's transcripts' folder: every character but a letter or a digit a `-` (`/` and `.`
 * are what this machine's folders show; a space or a `_` taken the same way is a guess no folder here can check).
 */
export const encodeDir = (dir: string) => dir.replace(/[^a-zA-Z0-9]/g, '-')

/** A reply's key as kept: a hash, so a cold read of every project stays a few megabytes. */
export const replyKey = (id: string): string | null => (id === '|' ? null : Bun.hash(id).toString(36))

/** The first `cwd` the newest transcripts of a folder say (their first 256 KB), or none. */
export function cwdOf(folder: string): string | undefined {
  let names: string[] = []
  try {
    names = readdirSync(folder).filter(n => n.endsWith('.jsonl'))
  } catch {
    return undefined
  }
  const mtime = (n: string) => {
    try {
      return statSync(join(folder, n)).mtimeMs
    } catch {
      return -1
    }
  }
  const newest = names
    .map(n => ({ n, at: mtime(n) }))
    .filter(f => f.at >= 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, 3)
  for (const { n } of newest) {
    let fd: number | undefined
    try {
      fd = openSync(join(folder, n), 'r')
      const buf = Buffer.alloc(256 * 1024)
      const got = readSync(fd, buf, 0, buf.length, 0)
      const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(buf.subarray(0, got).toString('utf8'))
      if (m) return JSON.parse(m[1]) as string
    } catch {
    } finally {
      if (fd !== undefined) closeSync(fd)
    }
  }
  return undefined
}

const isUnder = (dir: string, path: string) => path === dir || path.startsWith(`${dir}/`)

/**
 * A project's transcript folders: those named after its folder or a folder under it (`<name>` or `<name>-…`), kept
 * when the `cwd` their transcripts say is under it and under no deeper project of `roots` (so `~/code/punaise-old`
 * isn't punaise's). A folder whose transcripts say no `cwd` is kept by its name.
 */
export function transcriptFolders(projectsDir: string, root: string, roots: string[]): string[] {
  const name = encodeDir(root)
  let all: string[] = []
  try {
    all = readdirSync(projectsDir)
  } catch {
    return []
  }
  const deeper = roots.filter(r => r !== root && isUnder(root, r))
  return all
    .filter(d => d === name || d.startsWith(`${name}-`))
    .map(d => join(projectsDir, d))
    .filter(folder => {
      const cwd = cwdOf(folder)
      if (cwd === undefined) return true
      return isUnder(root, cwd) && !deeper.some(r => isUnder(r, cwd))
    })
    .sort()
}

/** A folder's transcripts: each session's own and its helpers' (`<session>/subagents/*.jsonl`). */
export function transcriptFiles(folder: string): string[] {
  const out: string[] = []
  let names: string[] = []
  try {
    names = readdirSync(folder)
  } catch {
    return out
  }
  for (const n of names.sort()) {
    if (n.endsWith('.jsonl')) out.push(join(folder, n))
    const sub = join(folder, n, 'subagents')
    if (!n.endsWith('.jsonl') && existsSync(sub)) for (const s of readdirSync(sub).sort()) if (s.endsWith('.jsonl')) out.push(join(sub, s))
  }
  return out
}

/**
 * A transcript's replies, from where the last read stopped: the whole file when it is new or shorter than that (it
 * was rewritten), else only the lines it gained. A line not yet ended waits for the next read. A reply already kept
 * is not kept twice (one message is several lines, each with its usage).
 */
export function readEntry(file: string, size: number, was: FileEntry | undefined, kit: UsageKit): FileEntry {
  const isGrown = was !== undefined && was.v === ENTRY_VERSION && size >= was.offset
  const entry: FileEntry = isGrown ? { ...was, replies: [...was.replies], size } : { v: ENTRY_VERSION, file, size, offset: 0, replies: [] }
  const kept = new Set(entry.replies.map(r => r[0]).filter((k): k is string => k !== null))
  if (size <= entry.offset) return entry
  const fd = openSync(file, 'r')
  try {
    let at = entry.offset
    let carry = Buffer.alloc(0)
    while (at < size) {
      const buf = Buffer.alloc(Math.min(SLICE, size - at))
      const got = readSync(fd, buf, 0, buf.length, at)
      if (got <= 0) break
      at += got
      const data = carry.length ? Buffer.concat([carry, buf.subarray(0, got)]) : buf.subarray(0, got)
      const end = data.lastIndexOf(10)
      if (end === -1) {
        carry = data
        continue
      }
      carry = data.subarray(end + 1)
      for (const t of kit.turns(data.subarray(0, end).toString('utf8').split('\n'), new Set())) {
        const key = replyKey(t.id)
        if (key !== null && kept.has(key)) continue
        if (key !== null) kept.add(key)
        const usd = kit.units(t.tally as never, t.model)
        entry.replies.push([key, Math.round(usd * 1e6) / 1e6, Date.parse(t.ts)])
      }
    }
    // (read up to the last line ended: the rest is read with what follows it)
    entry.offset = at - carry.length
  } finally {
    closeSync(fd)
  }
  return entry
}

/** A project's total over its transcripts' replies, each key once (the first seen), with the part in [dayStart, dayEnd) and the oldest. */
export function sumReplies(entries: FileEntry[], dayStart: number, dayEnd: number): Omit<ProjectCost, 'project'> {
  const seen = new Set<string>()
  let usd = 0
  let today = 0
  let since: number | null = null
  let replies = 0
  for (const e of entries) {
    for (const [key, cost, at] of e.replies) {
      if (key !== null) {
        if (seen.has(key)) continue
        seen.add(key)
      }
      usd += cost
      replies++
      if (at >= dayStart && at < dayEnd) today += cost
      if (Number.isFinite(at) && (since === null || at < since)) since = at
    }
  }
  return { usd: Math.round(usd * 100) / 100, today: Math.round(today * 100) / 100, since, replies }
}

/** The local day's bounds, `YYYY-MM-DD`. */
export function dayBounds(day: string): [number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [new Date(y, m - 1, d).getTime(), new Date(y, m - 1, d + 1).getTime()]
}

const fileId = (file: string) => `${Bun.hash(file).toString(36)}.json`

/**
 * One project's cost, its kept replies brought up to date in `dir` (its own folder of the spend cache). A kept
 * transcript counts while it is still the project's or gone from the disk (a deleted one keeps its replies): one that
 * now belongs to a deeper project leaves this cache and counts there alone. A transcript that can't be read keeps
 * what it had.
 */
export function projectCost(name: string, root: string, roots: string[], projectsDir: string, dir: string, kit: UsageKit, day: string): ProjectCost {
  mkdirSync(dir, { recursive: true })
  const kept = new Map<string, FileEntry>()
  for (const n of readdirSync(dir)) {
    if (!n.endsWith('.json')) continue
    try {
      kept.set(n, JSON.parse(readFileSync(join(dir, n), 'utf8')) as FileEntry)
    } catch {}
  }
  const current = new Set<string>()
  for (const folder of transcriptFolders(projectsDir, root, roots)) {
    for (const file of transcriptFiles(folder)) {
      current.add(file)
      const id = fileId(file)
      const was = kept.get(id)
      let size: number
      try {
        size = statSync(file).size
      } catch {
        continue
      }
      if (was && was.v === ENTRY_VERSION && was.file === file && was.size === size) continue
      try {
        const entry = readEntry(file, size, was?.file === file ? was : undefined, kit)
        const path = join(dir, id)
        writeFileSync(`${path}.${process.pid}`, JSON.stringify(entry))
        renameSync(`${path}.${process.pid}`, path)
        kept.set(id, entry)
      } catch {}
    }
  }
  // (a transcript on the disk that is no longer the project's, a deeper project's now, leaves its cache: kept, it
  // would count here again the day Claude Code deletes it)
  for (const [id, e] of kept) {
    if (current.has(e.file) || !existsSync(e.file)) continue
    kept.delete(id)
    rmSync(join(dir, id), { force: true })
  }
  const counted = [...kept.values()]
  const [from, to] = dayBounds(day)
  return { project: name, ...sumReplies(counted, from, to) }
}

/** The lock of a run, its pid in it: taken when free or stale, else none (another run is at it). */
export function takeLock(path: string, now = Date.now()): boolean {
  try {
    writeFileSync(path, String(process.pid), { flag: 'wx' })
    return true
  } catch {
    try {
      if (now - statSync(path).mtimeMs < LOCK_MS) return false
      writeFileSync(path, String(process.pid))
      // (two takers of a stale lock: the one whose pid stayed has it)
      return readFileSync(path, 'utf8') === String(process.pid)
    } catch {
      return false
    }
  }
}

/** The lock let go, only if it is still this run's: a run taken over as stale doesn't free its successor's. */
export function dropLock(path: string) {
  try {
    if (readFileSync(path, 'utf8') === String(process.pid)) rmSync(path, { force: true })
  } catch {}
}

/** Whether a run holds the lock now (not a stale one): a read starts no other while it does. */
export function isLocked(path: string, now = Date.now()): boolean {
  try {
    return now - statSync(path).mtimeMs < LOCK_MS
  } catch {
    return false
  }
}

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

const localDay = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

if (import.meta.main) {
  const home = homedir()
  const cacheDir = arg('cache') ?? join(home, '.cache', 'harness-view')
  const projectsDir = arg('projects') ?? join(process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'), 'projects')
  const day = arg('day') ?? localDay(Date.now())
  const lock = join(cacheDir, 'cost.lock')
  mkdirSync(cacheDir, { recursive: true })
  if (takeLock(lock)) {
    try {
      // (the projects as the snapshot resolved them: it writes roots.json at every read)
      const { roots } = JSON.parse(readFileSync(join(cacheDir, 'roots.json'), 'utf8')) as { roots: { name: string; dir: string; tools: string }[] }
      const dirs = roots.map(r => r.dir)
      const projects: ProjectCost[] = []
      for (const r of roots) {
        let kit: Partial<UsageKit>
        try {
          kit = (await import(join(r.tools, 'usage.ts'))) as Partial<UsageKit>
        } catch {
          continue
        }
        // (a tools folder without the parser and the prices has no figure: the pane says none)
        if (typeof kit.turns !== 'function' || typeof kit.units !== 'function') continue
        // (a project whose transcripts can't be read has no figure this time; the others still do)
        try {
          projects.push(projectCost(r.name, r.dir, dirs, projectsDir, join(cacheDir, 'spend', encodeDir(r.dir)), kit as UsageKit, day))
        } catch {}
      }
      const out: CostFile = { at: Date.now(), day, projects }
      const path = join(cacheDir, 'cost.json')
      writeFileSync(`${path}.${process.pid}`, JSON.stringify(out))
      renameSync(`${path}.${process.pid}`, path)
    } finally {
      dropLock(lock)
    }
  }
}

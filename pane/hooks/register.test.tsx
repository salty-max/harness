import type { RenderSurface } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import type { BoardCard, Snapshot } from '../types'
import { dollars, shortDate } from './format'
import {
  agentColor,
  bar,
  boardRows,
  branch,
  centre,
  checkMark,
  clockTime,
  eventFigure,
  skillsText,
  eventText,
  fit,
  groupSessions,
  holds,
  lockNames,
  marks,
  modelColor,
  modelName,
  PALETTE,
  resetIn,
  reviewWord,
  sourceColor,
  sourceLabel,
  statusLine,
  stance,
  tokens,
  toPush,
  toneColor,
  verdictTone,
  where,
} from './register'

const SNAPSHOT: Snapshot = {
  at: 1_760_940_000_000,
  repos: [
    { name: 'yonder', head: 'f4ab31a', check: { tree: 'abc', at: 1_760_939_000_000, isFresh: true, isWorkFresh: true }, failed: null, review: null, ahead: 2 },
    {
      name: 'wow-data',
      head: '6b545ad',
      check: null,
      failed: { at: 1_760_939_500_000, exit: 1 },
      review: { sha: '6b545ad', at: 1_760_930_000_000, verdict: 'no findings', isCurrent: true, base: 'a'.repeat(40), covers: true },
      ahead: 1,
    },
  ],
  board: [
    {
      id: 'harness-d',
      repo: 'addon-kit',
      title: 'The harness panel',
      status: 'waiting-test',
      session: 'harness D',
      updated: '2026-10-20T09:00:00+02:00',
      summary: 'Open the Harness pane and check the numbers.',
    },
  ],
  usage: {
    day: '2026-10-20',
    models: [
      { model: 'claude-opus-5-5', calls: 329, input: 654, cacheRead: 107_000_000, cacheWrite: 1_700_000, output: 353_000 },
      { model: 'claude-haiku-4-5-20251001', calls: 31, input: 0, cacheRead: 0, cacheWrite: 600_000, output: 57_000 },
      { model: 'claude-haiku-5-5', calls: 2, input: 0, cacheRead: 70_000, cacheWrite: 7_000, output: 600 },
    ],
    files: 27,
  },
  events: [
    { at: 1_760_939_900_000, source: 'check', tone: 'fail', repo: 'wow-data', text: 'check: FAILED (exit 1, 3.2s) · .cache/logs/check.log' },
    {
      id: 't1:end',
      at: 1_760_939_800_000,
      source: 'helper',
      tone: 'ok',
      repo: 'yonder',
      text: 'reviewer done',
      model: 'claude-opus-5-5',
      tokens: 106_689,
      ms: 503_770,
    },
    { at: 1_760_939_700_000, source: 'board', tone: 'wait', repo: 'addon-kit', text: 'The harness panel running → waiting-test' },
    { at: 1_760_939_600_000, source: 'review', tone: '', repo: 'yonder', text: 'f4ab31a no findings' },
  ],
  helpers: [
    { name: 'reviewer', model: 'opus', description: 'Reviews one change.' },
    { name: 'architect', model: 'opus', description: 'A second opinion.' },
    { name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' },
    { name: 'prose-reader', model: 'sonnet', description: 'Reads text cold.' },
  ],
  helperDay: {
    reviewer: { runs: 2, tokens: 190_000, ms: 900_000, lastAt: 1_760_939_800_000, model: 'claude-opus-5-5' },
    Explore: { runs: 1, tokens: 40_000, ms: 60_000, lastAt: 1_760_939_000_000, model: 'claude-haiku-5-5' },
  },
}

const PANE = {
  component: 'Pane',
  requestId: 'harness',
  props: { title: 'Harness', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

describe('numbers', () => {
  test('tokens and model names read short', async () => {
    expect(tokens(950)).toBe('950')
    expect(tokens(4_200)).toBe('4.2k')
    expect(tokens(107_000_000)).toBe('107M')
    expect(modelName('claude-opus-5-5')).toBe('opus 5.5')
    expect(modelName('claude-haiku-4-5-20251001')).toBe('haiku 4.5')
  })

  test('the status line is one line and says what claude-hud does not', async () => {
    const line = statusLine(SNAPSHOT, 2)
    expect(line.includes('\n')).toBe(false)
    expect(line).toBe('harness · board 1 waiting · 2 agents · ready to push 0/2 · today opus 109M haiku 735k')
    // Nothing to push: nothing said of the gates.
    expect(statusLine({ ...SNAPSHOT, repos: SNAPSHOT.repos.map(r => ({ ...r, ahead: 0 })) }, 0)).toBe('harness · board 1 waiting · today opus 109M haiku 735k')
    expect(statusLine(null, 0)).toBe('harness: reading')
  })

  test('a clean verdict is green, findings amber', async () => {
    expect(verdictTone('no findings')).toBe('ok')
    expect(verdictTone('0 findings')).toBe('ok')
    expect(verdictTone('clean')).toBe('ok')
    expect(verdictTone('clean (7 findings fixed in f73192e)')).toBe('ok')
    expect(verdictTone('f4ab31a no findings')).toBe('ok')
    expect(verdictTone('f4ab31a 2 findings')).toBe('wait')
    expect(verdictTone('2 findings')).toBe('wait')
    expect(verdictTone('6 findings on 5c2476b, fixed in 1d0646a')).toBe('wait')
    expect(verdictTone('3 findings, otherwise ok')).toBe('wait')
    expect(verdictTone('not clean')).toBe('wait')
    expect(verdictTone('looked')).toBe('plain')
    expect(verdictTone(null)).toBe('none')
  })

  test('bars fill in eighths of a cell, a sliver for anything above zero', async () => {
    expect(bar(50, 100, 8)).toEqual({ filled: '████', empty: '░░░░' })
    expect(bar(3, 16, 4)).toEqual({ filled: '▊', empty: '░░░' })
    expect(bar(1, 1_000_000, 4)).toEqual({ filled: '▏', empty: '░░░' })
    expect(bar(0, 100, 3)).toEqual({ filled: '', empty: '░░░' })
    expect(bar(200, 100, 3)).toEqual({ filled: '███', empty: '' })
    expect(bar(5, 0, 2)).toEqual({ filled: '', empty: '░░' })
    // The mock-up's checkered rest.
    expect(bar(50, 100, 4, '▒')).toEqual({ filled: '██', empty: '▒▒' })
  })

  test("the diagram's lines: centred words, marks, the fan-out and the merge", async () => {
    expect(centre('ab', 6)).toBe('  ab  ')
    expect(centre('abcdef', 4)).toBe('abcd')
    expect(marks(7, [1, 5], '▼')).toBe(' ▼   ▼ ')
    expect(branch(11, 5, [1, 5, 9])).toBe(' ┌───┼───┐ ')
    expect(branch(11, 5, [1, 5, 9], true)).toBe(' └───┼───┘ ')
    expect(branch(9, 4, [1, 7])).toBe(' ┌──┴──┐ ')
    expect(branch(9, 4, [1, 7], true)).toBe(' └──┬──┘ ')
    expect(branch(5, 2, [2])).toBe('  │  ')
    // The line's own end over a box, and past the last box.
    expect(branch(9, 7, [1, 7])).toBe(' ┌─────┤ ')
    expect(branch(9, 7, [1, 7], true)).toBe(' └─────┤ ')
    expect(branch(9, 8, [1, 6])).toBe(' ┌────┬─┘')
  })

  test('columns as asked when they fit, narrower in step when they do not', async () => {
    expect(fit([2, 12, 11, 10], 68)).toEqual([2, 12, 11, 10])
    expect(fit([2, 16, 11, 10], 28)).toEqual([1, 8, 5, 5])
    expect(fit([6, 7, 12], 30, 12)).toEqual([4, 5, 8])
    expect(fit([10, 15], 4)).toEqual([1, 1])
  })

  test('each model its colour, each status its own', async () => {
    expect(modelColor('claude-opus-5-5')).toBe(PALETTE.opus)
    expect(modelColor('opus')).toBe(PALETTE.opus)
    expect(modelColor('claude-sonnet-5-5')).toBe(PALETTE.sonnet)
    expect(modelColor('claude-haiku-4-5-20251001')).toBe(PALETTE.haiku)
    expect(modelColor(undefined)).toBe('inactive')
    expect([toneColor('ok'), toneColor('wait'), toneColor('fail'), toneColor('info')]).toEqual([PALETTE.ok, PALETTE.wait, PALETTE.fail, 'text'])
    expect(toneColor('', 'f4ab31a no findings')).toBe(PALETTE.ok)
    expect(toneColor('', 'f4ab31a 2 findings')).toBe(PALETTE.wait)
    expect([agentColor('running'), agentColor('completed'), agentColor('failed'), agentColor('killed')]).toEqual([PALETTE.wait, PALETTE.ok, PALETTE.fail, PALETTE.fail])
    expect(sourceColor({ source: 'helper', model: 'claude-haiku-5-5' })).toBe(PALETTE.haiku)
    // The gates (any q.ts run, the hooks) are the mock-up's green.
    expect(sourceColor({ source: 'test' })).toBe(PALETTE.gate)
    expect(sourceColor({ source: 'hook' })).toBe(PALETTE.gate)
  })

  test("a log line says a helper's model, tokens and time", async () => {
    expect(eventText({ at: 0, source: 'helper', tone: 'ok', repo: '', text: 'reviewer done', model: 'claude-opus-5-5', tokens: 106_689, ms: 503_770 })).toBe(
      'reviewer done · opus 5.5 · 107k tok · 8m 24s',
    )
    // A start says its model in its colour only: no time yet.
    expect(eventText({ at: 0, source: 'helper', tone: 'info', repo: '', text: 'reviewer started: Review', model: 'opus' })).toBe('reviewer started: Review')
    expect(clockTime(new Date(2026, 9, 20, 9, 5, 7).getTime())).toBe('09:05:07')
    // The source as the mock-up says a helper's, the figure on the right.
    expect(sourceLabel({ source: 'helper', text: 'reviewer done', model: 'claude-opus-5-5' })).toBe('opus:reviewer')
    expect(sourceLabel({ source: 'check', text: 'check: ok' })).toBe('check')
    expect(eventFigure({ at: 0, source: 'helper', tone: 'info', repo: '', text: 'reviewer started: Review' })).toBe('spawn')
    expect(eventFigure({ at: 0, source: 'helper', tone: 'ok', repo: '', text: 'reviewer done', tokens: 106_689 })).toBe('107k tok')
    expect(eventFigure({ at: 0, source: 'skill', tone: 'ok', repo: '', text: 'child loaded' })).toBe('loaded')
    expect(eventFigure({ at: 0, source: 'skill', tone: 'ok', repo: '', text: 'child typed' })).toBe('typed')
    expect(skillsText([{ name: 'child', by: 'user', at: 0, count: 1 }, { name: 'wow-releasing', by: 'session', at: 0, count: 2 }])).toBe('child (typed), wow-releasing ×2')
    expect(eventFigure({ at: 0, source: 'check', tone: 'ok', repo: '', text: 'check: ok (3s) · stamped abc1234' })).toBe('stamped')
    expect(eventFigure({ at: 0, source: 'check', tone: 'fail', repo: '', text: 'check: FAILED (exit 1, 3s)' })).toBe('failed')
    expect(eventFigure({ at: 0, source: 'review', tone: '', repo: '', text: 'abc1234 clean' })).toBe('clean')
    expect(eventFigure({ at: 0, source: 'board', tone: 'wait', repo: '', text: 'Panel running → waiting-test' })).toBe('waiting-test')
    expect(eventFigure({ at: 0, source: 'ask', tone: 'ok', repo: '', text: 'git push allowed' })).toBe('allowed')
  })

  test("a limit's reset reads in days past a day", async () => {
    expect(resetIn(12 * 60_000)).toBe('12m')
    expect(resetIn((2 * 60 + 10) * 60_000)).toBe('2h 10m')
    expect(resetIn((3 * 24 * 60 + 2 * 60 + 5) * 60_000)).toBe('3d 2h')
    expect(resetIn(-5)).toBe('0m')
  })

  test('a check says whether a push of HEAD passes and what changed since', async () => {
    const at = 1_000_000
    const now = at + 12 * 60_000
    expect(checkMark(null, now)).toEqual({ text: 'no stamp', color: 'inactive' })
    expect(checkMark({ tree: 't', at, isFresh: true, isWorkFresh: true }, now, { at: at + 60_000, exit: 1 })).toEqual({ text: '✗ 11m exit 1', color: PALETTE.fail })
    expect(checkMark({ tree: 't', at, isFresh: true, isWorkFresh: true }, now)).toEqual({ text: '✓ 12m', color: PALETTE.ok })
    expect(checkMark({ tree: 't', at, isFresh: true, isWorkFresh: false }, now)).toEqual({ text: '✓ 12m +edits', color: PALETTE.ok })
    expect(checkMark({ tree: 't', at, isFresh: false, isWorkFresh: true }, now)).toEqual({ text: '◐ 12m commit', color: PALETTE.wait })
    expect(checkMark({ tree: 't', at, isFresh: false, isWorkFresh: false }, now)).toEqual({ text: '· 12m old', color: 'inactive' })
  })
})

test('the pane draws the board and the checks on every surface, nothing for what has nothing to say', async ($, on) => {
  const runs: string[][] = []
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify(SNAPSHOT), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const statuses: (string | undefined)[] = []
  on('ui.status', ($, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  on('session.surfaces', () => ({ value: ['desktop'] }))

  for (const surface of ['terminal', 'desktop'] as const) {
    // Wide, medium and narrow: one column of boxes, the header's limits stacked when narrow.
    for (const bodyColumns of [110, 80, 48]) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp, isThere = true) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, isThere])
      await has(bodyColumns >= 64 ? 'WOW-ADDONS HARNESS' : 'HARNESS')
      // This session's phase and model, its box's title: building here (no plan mode recorded), on Opus.
      await has('BUILDING')
      // The gates' title alone at rest (no spinner, no list of what they are), and no way back to the lead
      // without a handback coming in; no Today box (its figure is the cost line's) and no `limits: …` before they're read.
      await has(/^GATES$/)
      await has(/^back to /, false)
      await has('TODAY', false)
      await has(/^limits/, false)
      // No planner: the Opus helpers fan out with the others, the busiest today first.
      await has('second opinions', false)
      await has('reviewer')
      await has('Explore')
      // A helper's box: its model and state in plain words, its day's runs; no brackets, no dot.
      await has('opus 5.5 · idle')
      await has('2 runs · 190k tok')
      await has(/\[ IDLE \]/, false)
      await has('The harness panel')
      await has(/^1 waiting on you$/)
      await has('1/2 pushable')
      // A verdict is one word in the repositories' box: its sentence is the log's.
      await has('reviewed')
      await has('no findings 6b545ad', false)
      await has(/✗ \d+\w exit 1/)
      // The log, newest first: the repository, then what happened, its figure on the right.
      const log = await ui.findAll({ type: 'Text', text: /check: FAILED|reviewer done|running → waiting-test|f4ab31a no findings/ })
      expect([at, log.map(t => t.text)]).toEqual([
        at,
        [
          'wow-data check: FAILED (exit 1, 3.2s) · .cache/logs/check.log',
          'yonder reviewer done · opus 5.5 · 107k tok · 8m 24s',
          'addon-kit The harness panel running → waiting-test',
          'yonder f4ab31a no findings',
        ],
      ])
      await has('opus:reviewer')
      // No box is dashed any more (2 November 2026): a dash was a cost for nothing a bold border at work doesn't say.
      expect(JSON.stringify(await ui.drawn())).not.toMatch(/"borderStyle":"dashed"|stroke-dasharray/)
      await ui.unmount()
    }
  }
  expect(runs[0]?.[0]).toBe('bun')
  expect(runs[0]?.slice(2)).toEqual(['--fresh'])
  expect(statuses.at(-1)).toBe('harness · board 1 waiting · ready to push 0/2 · today opus 109M haiku 735k')
})

test('planning or building, on which model: opusplan wants Opus planning, a wrong one is said', () => {
  expect(stance('claude-opus-5-5', 'plan', 'opusplan')).toEqual({ phase: 'planning', wrong: null })
  expect(stance('claude-sonnet-5-5', 'auto', 'opusplan')).toEqual({ phase: 'building', wrong: null })
  expect(stance('claude-sonnet-5-5', 'plan', 'opusplan')).toEqual({ phase: 'planning', wrong: 'opus' })
  // Building on Opus is said plainly, never flagged: a prose session on `--model opus` looks the same.
  expect(stance('claude-opus-5-5', 'auto', 'opusplan')).toEqual({ phase: 'building', wrong: null })
  expect(stance('claude-opus-5-5', null, 'opus')).toEqual({ phase: 'building', wrong: null })
  const snap = { ...SNAPSHOT, sessions: [{ id: 'me', pid: 1, name: 'x', status: 'busy', waitingFor: null, since: 0, entrypoint: 'cli', link: null, model: 'claude-opus-5-5', mode: 'plan', helpers: [] }] } as Snapshot
  expect(statusLine(snap, 0, 'me', { model: 'claude-opus-5-5', setting: 'opusplan' })).toStartWith('harness · planning opus 5.5 · ')
  expect(statusLine(snap, 0, 'me', { model: 'claude-sonnet-5-5', setting: 'opusplan' })).toStartWith('harness · planning sonnet 5.5 (want opus) · ')
})

test("the plan's limits are the header's meters, each with its reset, the fullest past 80% in the title", async ($, on) => {
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  const now = SNAPSHOT.at + 3000
  const clock = mock.clock(on, { now })
  const snap: Snapshot = SNAPSHOT
  on('session.root', () => ({ value: '/Users/someone/code/wow-addons' }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [{ id: 'harness', title: 'Harness', isShown: true, isFocused: false, isPlaced: true }] }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: [] }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.usage', () => ({
    value: {
      context: { tokens: 403_000, window: 1_000_000, percent: 40 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 28 },
        { kind: 'seven_day', percentUsed: 86, resetsAt: new Date(now + (2 * 60 + 10) * 60_000).toISOString() },
      ],
    },
  }))
  on('settings.read', () => ({ value: { model: 'opus' } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/wow-addons', surface: 'desktop', isInteractive: true })
  await clock.advance(1100)

  for (const surface of ['terminal', 'desktop'] as const) {
    for (const bodyColumns of [110, 80, 48]) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp, isThere = true) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, isThere])
      // Each window a meter, its colour by how full, short names when narrow; the worst past 80% in the title.
      const isShort = bodyColumns < 64
      await has(isShort ? '5h' : 'five hour')
      await has('28%')
      await has(isShort ? '7d' : 'seven day')
      await has('86%')
      await has(isShort ? ' · 7d at 86%' : ' · seven day at 86%')
      // Its reset beside each one that says it.
      await has(/^ · 2h (9|10)m$/)
      await has('LIMITS', false)
      await ui.unmount()
    }
  }
})

const card = (id: string, repo: string, status: string, extra: Partial<Snapshot['board'][number]> = {}) => ({
  id,
  repo,
  title: id,
  status,
  session: '',
  updated: '2026-10-20T21:00:00+02:00',
  summary: '',
  ...extra,
})

test('the board says who holds each repository: running cards hold, blocked and waiting ones are pending', async () => {
  const board = [
    card('riddles', 'yonder', 'running'),
    card('trainers', 'wow-data', 'blocked', { repos: ['wow-data', 'mealbook', 'yonder'], waits: 'riddles' }),
    card('german', 'lorekeepers-codex', 'waiting-test'),
    card('older', 'yonder', 'ready-to-push'),
    card('cleanup', 'every repo', 'done', { repos: [] }),
  ]
  expect([...holds(board)].sort()).toEqual([
    ['lorekeepers-codex', 'pending'],
    ['mealbook', 'pending'],
    ['wow-data', 'pending'],
    ['yonder', 'held'],
  ])
  expect(where(board[1]!)).toBe('wow-data +2')
  expect(where({ ...board[1]!, repos: ['wow-data', 'yonder'] })).toBe('wow-data+yonder')
  expect(where(board[0]!)).toBe('yonder')
})

test("the pane's board shows a blocked card's blocker, free once it is done; the repositories their holders", async ($, on) => {
  const snap: Snapshot = {
    ...SNAPSHOT,
    board: [
      card('riddles', 'wow-data', 'running', { title: 'Three Westfall riddles', repos: ['wow-data', 'yonder'] }),
      card('trainers', 'mealbook', 'blocked', { title: 'New-land trainers', repos: ['mealbook', 'yonder'], waits: 'riddles' }),
      card('german', 'lorekeepers-codex', 'blocked', { title: 'German pages', waits: 'gone' }),
      card('tested', 'keyring', 'waiting-test', { title: 'Keyring fix' }),
      card('after', 'keyring', 'blocked', { title: 'After the fix', waits: 'tested' }),
    ],
  }
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const bodyColumns of [110, 48]) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, true])
      await has('wow-data+yonder')
      // The repository they share, not the holder's own.
      await has(' · on yonder')
      // Free once the holder is gone, or stopped (waiting on the user).
      expect([at, (await ui.findAll({ type: 'Text', text: ' · free now' })).length]).toEqual([at, 2])
      await has(' · 3 blocked')
      // yonder and wow-data held by the running card (the fixture's repositories), the count in the header.
      await has('● 2 held · ')
      await ui.unmount()
    }
  }
  expect(statusLine(snap, 0)).toContain('3 blocked')
})

test("the sessions: each live one's status, model, card and an Open that hands the desktop its link; a running card whose session is gone", async ($, on) => {
  const session = (id: string, extra: Partial<NonNullable<Snapshot['sessions']>[number]>) => ({
    id,
    pid: 1,
    name: id,
    status: 'idle',
    waitingFor: null,
    since: SNAPSHOT.at - 3_600_000,
    entrypoint: 'claude-desktop',
    link: `claude://claude.ai/epitaxy/local_${id}`,
    model: 'claude-opus-5-5',
    helpers: [],
    ...extra,
  })
  const snap: Snapshot = {
    ...SNAPSHOT,
    sessions: [
      session('downloads', { name: 'Addon downloads', status: 'waiting', waitingFor: 'permission prompt' }),
      session('self', { name: 'This one', status: 'busy', helpers: [{ type: 'reviewer', at: SNAPSHOT.at }] }),
      session('term', { name: 'In a terminal', entrypoint: 'cli', link: null, model: 'claude-sonnet-5-5' }),
      session('bg', { name: 'In the background', entrypoint: 'cli', link: null, background: true, model: 'claude-sonnet-5-5' }),
    ],
    board: [
      { ...SNAPSHOT.board[0]!, session: 'self', status: 'running', title: 'The panel' },
      { ...SNAPSHOT.board[0]!, id: 'orphan', session: '00000000-0000-4000-8000-000000000001', status: 'running', title: 'Left running' },
      // An older card's session as a name: matches no session, and is never said gone.
      { ...SNAPSHOT.board[0]!, id: 'named', session: "Harness E: every repository's pass", status: 'running', title: 'Named' },
    ],
  }
  const opened: string[][] = []
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  const clock = mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', ($, e) => {
    if (e.argv[0] === '/usr/bin/open') {
      opened.push([...e.argv])
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.root', () => ({ value: '/Users/someone/code/wow-addons' }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.id', () => ({ value: 'self' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.usage', () => ({ value: { context: { tokens: 1000, window: 1_000_000, percent: 0 }, rateLimits: [] } }))
  on('settings.read', () => ({ value: {} }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/wow-addons', surface: 'desktop', isInteractive: true })
  await clock.advance(1100)
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const bodyColumns of [110, 48]) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp, isThere = true) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, isThere])
      await has(/^SESSIONS · 4/)
      await has('1 waiting on you')
      await has(' waiting')
      await has('Addon downloads')
      // This session's row: no Open, it says so; a terminal one can't be opened from here, a background one is attached.
      await has('this')
      await has('terminal')
      await has('bg')
      if (bodyColumns >= 96) {
        await has('permission prompt')
        await has('opus 5.5 · reviewer')
        await has('sonnet 5.5')
        await has('running')
      }
      // The board: a running card whose session isn't live is said gone, the live one's isn't.
      expect([at, (await ui.findAll({ type: 'Text', text: ' · session gone' })).length]).toEqual([at, 1])
      // Open: the desktop app gets the session's own link, through macOS.
      opened.length = 0
      await ui.press({ key: 'open-downloads' })
      expect([at, opened]).toEqual([at, [['/usr/bin/open', 'claude://claude.ai/epitaxy/local_downloads']]])
      await ui.unmount()
    }
  }
  expect(statusLine(snap, 0, 'self')).toStartWith('harness · 1 session waiting · ')
  // Its own prompt isn't another's: this session waiting says nothing of itself.
  expect(statusLine({ ...snap, sessions: [session('self', { status: 'waiting' })] }, 0, 'self')).not.toContain('session waiting')
})

test('children stand under the session that opened them, an orphan or a cycle stands alone', () => {
  const x = (id: string, parent: string | null = null) => ({ id, parent, name: id }) as never
  const live = [x('kid1', 'mother'), x('other'), x('mother'), x('kid2', 'mother'), x('grandkid', 'kid1'), x('orphan', 'gone'), x('a', 'b'), x('b', 'a')]
  expect(groupSessions(live).map(g => `${g.depth}${(g.session as { id: string }).id}`)).toEqual(['0other', '0mother', '1kid1', '2grandkid', '1kid2', '0orphan', '0a', '1b'])
  expect(lockNames([{ who: 'esMX', id: 'a' }, { who: '', id: 'card-b' }, { who: 'esMX', id: 'c' }] as never)).toBe('esMX, card-b')
})

test("the locks: who holds a repository and who waits, a session off the lock, the sessions' children", async ($, on) => {
  const session = (id: string, extra: Partial<NonNullable<Snapshot['sessions']>[number]>) => ({
    id,
    pid: 1,
    name: id,
    status: 'idle',
    waitingFor: null,
    since: SNAPSHOT.at - 3_600_000,
    entrypoint: 'cli',
    link: null,
    model: 'claude-opus-5-5',
    helpers: [],
    ...extra,
  })
  const lc = (id: string, who: string, status: string, extra = {}) => ({ id, title: id, status, session: id, who, gone: false, ...extra })
  const snap: Snapshot = {
    ...SNAPSHOT,
    sessions: [session('mother', { name: 'The mother' }), session('kid', { name: 'The child session', parent: 'mother' })],
    locks: [
      { repo: 'addon-kit', holder: lc('esmx', 'esMX names', 'running', { gone: true }), later: [lc('view', 'Harness view', 'running')], stopped: [lc('skills', 'Four skills', 'blocked')] },
      { repo: 'goodwill', holder: null, later: [], stopped: [lc('gw', 'Goodwill', 'ready-to-push')] },
    ],
    slips: [{ session: 'kid', who: 'The child session', repo: 'yonder', at: SNAPSHOT.at - 120_000, why: 'no running card of this session names yonder' }],
  }
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const bodyColumns of [110, 48]) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, true])
      await has(/^LOCKS/)
      await has('esMX names')
      await has(' · then Harness view')
      await has(' · stopped Four skills')
      await has(' (session gone)')
      await has('1 held')
      await has('⚠ 1 off the lock')
      // The repository only a stopped card names is the repositories' ○ to say, not a line here.
      expect([at, (await ui.find({ text: /stopped cards only/ })) === undefined]).toEqual([at, true])
      await has('└ The child session')
      await ui.unmount()
    }
  }
})

test('the gates count what waits to be pushed alone: stamped, reviewed, both', async () => {
  const row = (name: string, ahead: number | null | undefined, isFresh: boolean, isCurrent: boolean | null, covers = true) => ({
    name,
    head: 'f4ab31a',
    check: { tree: 't', at: 0, isFresh, isWorkFresh: isFresh },
    failed: null,
    review: isCurrent === null ? null : { sha: 'f4ab31a', at: 0, verdict: 'no findings', isCurrent, base: 'a'.repeat(40), covers },
    ahead,
  })
  const push = toPush([
    row('ready', 1, true, true),
    row('unreviewed', 3, true, false),
    row('unchecked', 1, false, true),
    // Nothing to push, no upstream, an older snapshot's row: asked nothing, whatever their stamps.
    row('pushed', 0, false, false),
    row('local', null, false, null),
    row('older', undefined, false, null),
  ])
  expect([push.repos.map(r => r.name), push.fresh, push.reviewed, push.ready]).toEqual([['ready', 'unreviewed', 'unchecked'], 2, 2, 1])
  // A packet alone is no review; nor is HEAD's verdict on a range short of what the push sends, or one with no range recorded.
  expect(toPush([{ ...row('packet', 1, true, true), review: { sha: 'f4ab31a', at: 0, verdict: null, isCurrent: true } }]).reviewed).toBe(0)
  expect(toPush([row('partial', 3, true, true, false)]).reviewed).toBe(0)
  expect(toPush([{ ...row('older format', 1, true, true), review: { sha: 'f4ab31a', at: 0, verdict: 'clean', isCurrent: true } }]).reviewed).toBe(0)
})

describe('the decluttered pane, in numbers', () => {
  test('a review in one word, the findings counted', () => {
    const r = (verdict: string | null, extra: object = {}, ahead = 0) => ({ ahead, review: { sha: 's', at: 0, verdict, isCurrent: true, base: 'b', covers: true, ...extra } })
    expect(reviewWord({ review: null }).text).toBe('no review')
    expect(reviewWord(r(null)).text).toBe('packet only')
    expect(reviewWord(r('no findings')).text).toBe('reviewed')
    expect(reviewWord(r('one reviewer round: 4 findings fixed')).text).toBe('4 findings')
    expect(reviewWord(r('reviewer: 1 finding')).text).toBe('1 finding')
    expect(reviewWord(r('no findings', { isCurrent: false })).text).toBe('older review')
    expect(reviewWord(r('no findings', { covers: false }, 2)).text).toBe('partial')
    expect(reviewWord(r('no findings', { covers: false, base: null }, 2)).text).toBe('no packet')
    // (nothing to push: what the review read doesn't matter)
    expect(reviewWord(r('no findings', { covers: false }, 0)).text).toBe('reviewed')
  })

  test('the board: running first, the newest four waiting, the rest folded, done ones a count', () => {
    const card = (id: string, status: string, updated: string): BoardCard => ({ id, repo: 'r', title: id, status, session: id, updated, summary: '' })
    const waits = Array.from({ length: 7 }, (_, i) => card(`w${i}`, i % 2 ? 'waiting-test' : 'ready-to-push', `2026-11-0${i + 1}T00:00:00Z`))
    const rows = boardRows([...waits, card('done1', 'done', '2026-12-20T00:00:00Z'), card('run', 'running', '2026-12-20T00:00:00Z'), card('stuck', 'blocked', '2026-12-19T00:00:00Z')])
    expect(rows.shown.map(c => c.id)).toEqual(['run', 'stuck', 'w6', 'w5', 'w4', 'w3'])
    expect(rows.folded.map(c => c.id)).toEqual(['w2', 'w1', 'w0'])
    expect(rows.done).toBe(1)
  })

  test('the cost reads in dollars, cents under a hundred; its start as a short date', () => {
    expect([dollars(43.234), dollars(4178.07), dollars(0)]).toEqual(['$43.23', '$4,178', '$0.00'])
    const now = new Date(2026, 11, 20).getTime()
    expect([shortDate(new Date(2026, 9, 12).getTime(), now), shortDate(new Date(2025, 0, 3).getTime(), now)]).toEqual(['12 Oct', '3 Jan 2025'])
  })

  test('a light project has no review gate: a stamped push is ready', () => {
    const repos = SNAPSHOT.repos.map(r => ({ ...r, review: null }))
    expect([toPush(repos).ready, toPush(repos, true).ready]).toEqual([0, 1])
  })
})

test("the repositories' box says a review in one word: reviewed, or why it doesn't count (partial, no packet)", async ($, on) => {
  const review = (extra: object) => ({ sha: 'f4ab31a', at: SNAPSHOT.at, verdict: 'clean (2 findings fixed in a long verdict that runs past the cell)', isCurrent: true, ...extra })
  const repo = (name: string, ahead: number, extra: object) => ({ ...SNAPSHOT.repos[0]!, name, ahead, review: review(extra) })
  const snap: Snapshot = {
    ...SNAPSHOT,
    repos: [
      repo('ready', 1, { base: 'a'.repeat(40), covers: true }),
      repo('halfway', 2, { base: 'a'.repeat(40), covers: false }),
      repo('unpacked', 1, { base: null, covers: false }),
      repo('stale', 0, { isCurrent: false }),
      // Nothing to push: what its review read doesn't matter.
      repo('pushed', 0, { base: null, covers: false }),
    ],
  }
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
  await ui.press({ key: 'refresh' })
  // One word a row: the ready one reviewed, the partial and the unpacked ones why not; the verdict's sentence is the log's, never here.
  const words = await ui.findAll({ type: 'Text', text: /^(reviewed|partial|no packet|older review)$/ })
  expect(words.map(t => t.text).sort()).toEqual(['no packet', 'partial', 'reviewed'])
  expect(await ui.find({ text: /long verdict that runs past the cell/ })).toBeUndefined()
  // The two stamped ones with nothing to push are a count, not rows.
  expect(await ui.find({ text: '2 more stamped, nothing to push' })).toBeDefined()
  await ui.unmount()
})

test("the repositories' box: a worktree with work is a row under its repository, a lock-off project says running, not held", async ($, on) => {
  const repo = (extra: object) => ({ ...SNAPSHOT.repos[0]!, name: 'hundo', project: 'hundo', check: { tree: 't', at: SNAPSHOT.at, isFresh: true, isWorkFresh: true }, ahead: 0, ...extra })
  const card = (id: string, status: string, extra: object = {}) => ({ id, project: 'hundo', repo: 'hundo', title: id, status, session: id, updated: '2026-10-20T09:00:00+02:00', summary: '', ...extra })
  const base: Snapshot = { ...SNAPSHOT, repos: [repo({})], board: [card('a-run', 'running'), card('b-wait', 'blocked', { waits: 'a-run' })] }
  let snap: Snapshot = base
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  const look = async (shown: Snapshot, test: (has: (text: string | RegExp, isThere?: boolean) => Promise<void>) => Promise<void>) => {
    snap = shown
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
      await ui.press({ key: 'refresh' })
      const has = async (text: string | RegExp, isThere = true) => expect([surface, text, (await ui.find({ text })) !== undefined]).toEqual([surface, text, isThere])
      await test(has)
      await ui.unmount()
    }
  }
  // a lock: a running card holds, the blocked one names what holds its repository
  await look(base, async has => {
    await has('● 1 held · ')
    await has(' · on hundo')
    await has('1 more stamped, nothing to push', false)
  })
  // a list: the same card is a session at work, nothing is held, the blocked card names the card it waits on
  await look({ ...base, unlocked: ['hundo'] }, async has => {
    await has('● 1 running · ')
    await has('● 1 held · ', false)
    await has(' · on a-run')
    await has(' · on hundo', false)
    // (the Locks box isn't drawn: a list holds nothing, so it has nothing to say)
    await has('the lock is off ([hooks] lock = false): the board is a list', false)
    await has(/^LOCKS/, false)
    await has('nothing held', false)
  })
  // a worktree with work: its row, with what no remote has and what is uncommitted, and the repository is not quiet; a clean one is no row
  const quietRepo = repo({})
  await look({ ...base, board: [], repos: [{ ...quietRepo, trees: [{ path: '/w/side', branch: 'side', dirty: 3, ahead: 2 }, { path: '/w/tidy', branch: 'tidy-branch', dirty: 0, ahead: 0 }] }] }, async has => {
    await has('side')
    await has(' ↑2 ±3')
    await has('tidy-branch', false)
    await has('1 more stamped, nothing to push', false)
  })
  await look({ ...base, board: [], repos: [{ ...quietRepo, trees: [{ path: '/w/tidy', branch: 'tidy-branch', dirty: 0, ahead: 0 }] }] }, async has => {
    await has('1 more stamped, nothing to push')
    await has('tidy-branch', false)
  })
})

test('the gates say a check waits its turn in the queue, and stay unlit for it', async ($, on) => {
  const snap: Snapshot = { ...SNAPSHOT, queued: [{ pid: 7, name: 'check', repo: 'hundo', where: '/p/hundo', at: SNAPSHOT.at - 5_000 }, { pid: 8, name: 'check', repo: 'yonder', where: '/f/yonder', at: SNAPSHOT.at - 1_000 }] }
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
    await ui.press({ key: 'refresh' })
    expect([surface, await ui.find({ text: 'waiting · ' }) !== undefined]).toEqual([surface, true])
    expect([surface, await ui.find({ text: 'q check' }) !== undefined]).toEqual([surface, true])
    expect([surface, await ui.find({ text: ' · hundo' }) !== undefined]).toEqual([surface, true])
    expect([surface, await ui.find({ text: ' +1' }) !== undefined]).toEqual([surface, true])
    await ui.unmount()
  }
})

test("the gates' meters and the status bar: what waits to be pushed, or nothing to push", async ($, on) => {
  let snap: Snapshot = SNAPSHOT
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const isWaiting of [true, false]) {
      snap = isWaiting ? SNAPSHOT : { ...SNAPSHOT, repos: SNAPSHOT.repos.map(r => ({ ...r, ahead: 0 })) }
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${isWaiting ? 'waiting' : 'nothing'}`
      const has = async (text: string | RegExp, isThere = true) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, isThere])
      // yonder stamped, not reviewed; wow-data reviewed, not stamped: both amber, neither ready.
      await has(/^to push $/, isWaiting)
      await has('1/2 fresh', isWaiting)
      await has('1/2 current', isWaiting)
      await has('nothing to push', !isWaiting)
      // Nothing to push: the meters are gone, one line says so.
      await has(/^checks$/, isWaiting)
      // The repositories' box still has them all.
      await has('1/2 pushable')
      await ui.unmount()
    }
  }
})

test('the gates are at work only while a q.ts run goes on, not for a helper or the turn alone', async ($, on) => {
  let snap: Snapshot = SNAPSHOT
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  const clock = mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.root', () => ({ value: '/Users/someone/code/wow-addons' }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.usage', () => ({ value: { context: { tokens: 1000, window: 1_000_000, percent: 0 }, rateLimits: [] } }))
  on('settings.read', () => ({ value: {} }))
  on('ui.panes', () => ({ value: [{ id: 'harness', title: 'Harness', isShown: true, isFocused: false, isPlaced: true }] }))
  // A helper at work: the pulse runs out to it through the gates, which stay still.
  on('agent.list', () => ({ value: [{ id: 'a1', type: 'reviewer', description: 'Review the push', status: 'running' }] }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/wow-addons', surface: 'desktop', isInteractive: true })
  await clock.advance(1100)
  const runsNow = [
    { pid: 41, name: 'check', repo: 'yonder', at: SNAPSHOT.at - 20_000 },
    { pid: 42, name: 'package', repo: 'palaver', at: SNAPSHOT.at - 5_000 },
  ]
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const gates of [[], runsNow]) {
      snap = { ...SNAPSHOT, gates }
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${gates.length} runs`
      const isOn = gates.length > 0
      // (the spinner is there only while a run goes on: at rest the title stands alone)
      const spin = await ui.find({ key: 'gates-state-spin' })
      expect([at, (spin?.props.props as { on?: boolean } | undefined)?.on ?? false]).toEqual([at, isOn])
      // The running border: the terminal's comets on its edges, the desktop's edges told they run.
      if (surface === 'terminal') expect([at, (await ui.find({ key: 'gates-top' })) !== undefined]).toEqual([at, isOn])
      // The run named where the stamp's note stands, the others counted.
      expect([at, (await ui.find({ text: 'q check' })) !== undefined, (await ui.find({ text: ' +1' })) !== undefined]).toEqual([at, isOn, isOn])
      // The running reviewer's box says the moment it was called at.
      expect([at, (await ui.find({ text: ' · before a push' })) !== undefined]).toEqual([at, true])
      await ui.unmount()
    }
  }
})

test('a failing snapshot says why in the pane', async ($, on) => {
  on('process.run', () => ({
    value: { exitCode: 1, stdout: '', stderr: 'boom: no projects', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  expect(await ui.find({ text: /Snapshot failed: boom: no projects/ })).toBeDefined()
  await ui.unmount()
})

for (const [where, project, isShown] of [
  ['in the family folder', '/Users/someone/code/wow-addons/yonder', true],
  ['anywhere else', '/Users/someone/code/other', false],
] as const) {
  test(`the pane opens ${where}: ${isShown}`, async ($, on) => {
    mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
    mock.clock(on)
    const opened: string[] = []
    on('session.root', () => ({ value: project }))
    on('ui.open', ($, e) => {
      opened.push(e.id)
      return { value: { isPlaced: true } }
    })
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: project, surface: 'desktop', isInteractive: true })
    expect(opened).toEqual(isShown ? ['harness'] : [])
  })
}

test('the pane opens in another project the snapshot reads, and nowhere else', async ($, on) => {
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  const runs: string[][] = []
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify({ roots: [{ dir: '/Users/someone/code/wow-addons' }, { dir: '/Users/someone/code/warcraft-puzzles' }] }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const opened: string[] = []
  on('session.root', () => ({ value: '/Users/someone/code/warcraft-puzzles/web' }))
  on('ui.open', ($, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/warcraft-puzzles/web', surface: 'desktop', isInteractive: true })
  expect(opened).toEqual(['harness'])
  expect(runs[0]).toEqual(['/bin/test', '-f', '/Users/someone/code/warcraft-puzzles/harness.toml'])
})

// Discovery: a folder beside the family holding a harness.toml is a project, no snapshot needed first.
for (const [where, project, env, withToml, isShown] of [
  ['a project beside the family', '/Users/someone/code/newcomer', {}, ['newcomer'], true],
  ['a worktree of such a project', '/Users/someone/code/newcomer/.claude/worktrees/w1/web', {}, ['newcomer'], true],
  ['a folder beside the family without a harness.toml', '/Users/someone/code/plain/x', {}, ['newcomer'], false],
  ['a project beside the family, the projects named by HARNESS_ROOTS', '/Users/someone/code/newcomer', { HARNESS_ROOTS: '/Users/someone/code/wow-addons' }, ['newcomer'], false],
] as const) {
  test(`the pane opens by discovery in ${where}: ${isShown}`, async ($, on) => {
    mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off', ...env })
    mock.clock(on)
    on('process.run', ($, e) => {
      const [cmd, flag, path] = e.argv
      const ok = cmd === '/bin/test' && flag === '-f' && withToml.some(n => path === `/Users/someone/code/${n}/harness.toml`)
      // (no kept list, no home config: only the test of the file answers)
      return { value: { exitCode: ok ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const opened: string[] = []
    on('session.root', () => ({ value: project }))
    on('ui.open', ($, e) => {
      opened.push(e.id)
      return { value: { isPlaced: true } }
    })
    on('ui.status', () => ({ value: undefined }))
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: project, surface: 'desktop', isInteractive: true })
    expect(opened).toEqual(isShown ? ['harness'] : [])
  })
}

test('a session outside every project starts no bun, and none at all far from it', async ($, on) => {
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  const runs: string[][] = []
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.root', () => ({ value: '/Users/someone/elsewhere/app' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/elsewhere/app', surface: 'desktop', isInteractive: true })
  expect(runs.filter(r => r[0] !== '/bin/cat')).toEqual([])
})

for (const [moment, move] of [
  ['the next prompt', ($: Parameters<Parameters<typeof test>[1]>[0]) => $.prompt.submit({ text: 'hi' })],
  ['the desktop attaching', ($: Parameters<Parameters<typeof test>[1]>[0]) => $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })],
] as const) {
  test(`a session moved out of the desktop's spare folder opens the pane at ${moment}`, async ($, on) => {
    mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
    mock.clock(on)
    let project = '/Users/someone/.claude/spares/spare-abc'
    const opened: string[] = []
    const commands: string[] = []
    on('session.root', () => ({ value: project }))
    on('session.surfaces', () => ({ value: ['desktop'] }))
    on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(SNAPSHOT), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.open', ($, e) => {
      opened.push(e.id)
      return { value: { isPlaced: true } }
    })
    on('command.register', ($, e) => {
      commands.push(e.name)
      return { value: { command: e.name } }
    })
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    on('session.attach', ($, e) => ({ clientId: e.clientId }))
    on('prompt.submit', ($, e) => ({ text: e.text }))
    await $.session.start({ cwd: project, surface: 'desktop', isInteractive: true })
    expect([opened, commands]).toEqual([[], []])

    project = '/Users/someone/code/wow-addons'
    await move($)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect([opened, commands]).toEqual([['harness'], ['harness']])
    // Read again with nothing moved, the gate stays as it is.
    await move($)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect([opened, commands]).toEqual([['harness'], ['harness']])
  })
}

test('a headless run reads nothing, /harness opens the pane and reads anew', async ($, on) => {
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on)
  let surfaces: RenderSurface[] = []
  const runs: string[][] = []
  const opened: string[] = []
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.root', () => ({ value: '/Users/someone/code/wow-addons' }))
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify(SNAPSHOT), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', ($, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/wow-addons', surface: null, isInteractive: false })
  expect(runs).toEqual([])

  surfaces = ['desktop']
  const answer = await $.command.run({
    command: 'harness',
    args: '',
    origin: { kind: 'sdk' },
    presentation: { isFullscreen: false, columns: 120 },
  })
  expect(answer.text).toBe('Harness panel opened.')
  expect(opened).toEqual(['harness', 'harness'])
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  expect(runs.some(argv => argv.includes('--fresh'))).toBe(true)
  await ui.unmount()
})

test("a pane is its project's: its rows alone, the other projects in a block with their dispatcher and a Go", async ($, on) => {
  const session = (id: string, project: string, extra: Partial<NonNullable<Snapshot['sessions']>[number]>) => ({
    project,
    id,
    pid: 1,
    name: id,
    status: 'idle',
    waitingFor: null,
    since: SNAPSHOT.at - 3_600_000,
    entrypoint: 'claude-desktop',
    link: `claude://claude.ai/epitaxy/local_${id}`,
    model: 'claude-opus-5-5',
    helpers: [],
    skills: [],
    ...extra,
  })
  const model = (m: string, calls: number) => ({ model: m, calls, input: 1000, cacheRead: 0, cacheWrite: 0, output: 1000 })
  const snap = {
    ...SNAPSHOT,
    repos: [{ ...SNAPSHOT.repos[0]!, project: 'family' }, { name: 'puzzles', head: 'aaaaaaa', check: null, failed: null, review: null, ahead: 0, project: 'puzzles' }],
    board: [
      { ...SNAPSHOT.board[0]!, id: 'fam-card', title: 'Family card', project: 'family' },
      { ...SNAPSHOT.board[0]!, id: 'puz-card', title: 'Puzzle card', project: 'puzzles', status: 'waiting-review' },
    ],
    events: [],
    usage: { day: SNAPSHOT.usage.day, models: [model('claude-opus-5-5', 9)], byProject: { family: [model('claude-opus-5-5', 5)], puzzles: [model('claude-sonnet-5-5', 4)] }, files: 2 },
    sessions: [
      session('self', 'puzzles', { name: 'Puzzle work', parent: 'dispatch' }),
      session('dispatch', 'puzzles', { name: 'Puzzle dispatch' }),
      session('famdisp', 'family', { name: 'Batch release planning', skills: [{ name: 'child', by: 'user', at: SNAPSHOT.at, count: 1 }] }),
      session('famkid', 'family', { name: 'Kid', parent: 'famdisp', status: 'waiting', waitingFor: 'permission prompt' }),
      session('famterm', 'family', { name: 'Terminal one', entrypoint: 'cli', link: null }),
    ],
    projects: [{ name: 'family', dir: '/Users/someone/code/wow-addons', isFamily: true }, { name: 'puzzles', dir: '/Users/someone/code/warcraft-puzzles', isFamily: false }, { name: 'quietude', dir: '/Users/someone/code/quietude', isFamily: false }],
  } as unknown as Snapshot
  const opened: string[][] = []
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  const clock = mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', ($, e) => {
    if (e.argv[0] === '/usr/bin/open') {
      opened.push([...e.argv])
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.root', () => ({ value: '/Users/someone/code/warcraft-puzzles' }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.id', () => ({ value: 'self' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.usage', () => ({ value: { context: { tokens: 1000, window: 1_000_000, percent: 0 }, rateLimits: [] } }))
  on('settings.read', () => ({ value: {} }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/Users/someone/code/warcraft-puzzles', surface: 'desktop', isInteractive: true })
  await clock.advance(1100)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
    await ui.press({ key: 'refresh' })
    const has = async (text: string | RegExp, isThere = true) => expect([surface, text, (await ui.find({ text })) !== undefined]).toEqual([surface, text, isThere])
    await has('HARNESS · PUZZLES')
    await has(/^SESSIONS · 2 live$/)
    // This project's own: its card, its dispatcher (this session's opener), nothing of the family's.
    await has('Puzzle card')
    await has('Family card', false)
    await has('Puzzle dispatch · claude', false)
    // The other project, in its block: sessions, who waits, its dispatcher and a Go to it.
    await has('OTHER PROJECTS')
    // (a project with nothing live and nothing waiting isn't listed: no `0 live · no live dispatcher` row)
    await has('quietude', false)
    await has('no live dispatcher', false)
    await has(/3 live/)
    await has(/1 waiting on you/)
    await has('Batch release planning')
    opened.length = 0
    await ui.press({ key: 'other-family-go' })
    expect([surface, opened]).toEqual([surface, [['/usr/bin/open', 'claude://claude.ai/epitaxy/local_famdisp']]])
    // This project's dispatcher is its own row, said so, with its Open (no row of its own above the list).
    await has(' (dispatcher)')
    await has(/^dispatcher$/, false)
    opened.length = 0
    await ui.press({ key: 'open-dispatch' })
    expect([surface, opened]).toEqual([surface, [['/usr/bin/open', 'claude://claude.ai/epitaxy/local_dispatch']]])
    await ui.unmount()
  }
})

test("a light project's pane: its repository in the gates' place, no board, lock, review or card, and its cost", async ($, on) => {
  const root = '/Users/someone/code/punaise'
  const repo = { name: 'punaise', project: 'punaise', head: '7d6eb4e', check: { tree: 't', at: SNAPSHOT.at - 600_000, isFresh: true, isWorkFresh: true }, failed: null, review: null, ahead: 4, dirty: 3 }
  const session = (id: string, extra: object = {}) => ({ project: 'punaise', id, pid: 1, name: `Session ${id}`, status: 'idle', waitingFor: null, since: SNAPSHOT.at - 60_000, entrypoint: 'claude-desktop', link: `claude://claude.ai/epitaxy/local_${id}`, model: 'claude-opus-5-5', helpers: [], skills: [], ...extra })
  let snap = {
    ...SNAPSHOT,
    repos: [repo],
    board: [],
    events: [],
    sessions: [session('s1')],
    light: ['punaise'],
    cost: [{ project: 'punaise', usd: 45.22, today: 12.5, since: new Date(2026, 11, 20, 15).getTime(), replies: 600 }],
    projects: [{ name: 'punaise', dir: root, isFamily: false }],
  } as unknown as Snapshot
  let statusText = ''
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', ($, e) => {
    statusText = e.text ?? ''
    return { value: undefined }
  })
  on('session.root', () => ({ value: root }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const bodyColumns of [110, 48]) {
      snap = { ...snap, repos: [repo] }
      const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns } })
      await ui.press({ key: 'refresh' })
      const at = `${surface} ${bodyColumns}`
      const has = async (text: string | RegExp, isThere = true) => expect([at, text, (await ui.find({ text })) !== undefined]).toEqual([at, text, isThere])
      // The repository where the gates were: HEAD, its stamp, what a push sends, what a commit would still take.
      await has('PUNAISE')
      await has(' · HEAD 7d6eb4e')
      await has(/^✓ \d+m$/)
      await has('4 to push')
      await has('3 files uncommitted')
      // None of what a light project doesn't have, and no empty box standing for it.
      for (const gone of [/^GATES/, /^BOARD/, /^REPOSITORIES/, /^LOCKS/, 'no card', 'no review', 'nothing held', /^TODAY/, /current$/]) await has(gone, false)
      await has(/^SESSIONS · 1 live$/)
      // The project's cost, one line under the title: an estimate at list price, since its first reply, and today's part.
      await has('$45.22')
      await has(' est. at list price, since 20 Dec')
      await has(' · today $12.50')
      await ui.unmount()
    }
  }
  // Clean and pushed: said plainly; no remote: said so.
  snap = { ...snap, repos: [{ ...repo, ahead: 0, dirty: 0 }] }
  let ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
  await ui.press({ key: 'refresh' })
  expect([await ui.find({ text: 'nothing to push' }) !== undefined, await ui.find({ text: 'no uncommitted edits' }) !== undefined]).toEqual([true, true])
  await ui.unmount()
  snap = { ...snap, repos: [{ ...repo, ahead: null, check: null }] }
  ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
  await ui.press({ key: 'refresh' })
  expect([await ui.find({ text: 'no remote' }) !== undefined, await ui.find({ text: 'no check' }) !== undefined]).toEqual([true, true])
  await ui.unmount()
  // The status line: a stamped push is ready, no review asked.
  snap = { ...snap, repos: [repo] }
  ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
  await ui.press({ key: 'refresh' })
  expect(statusText).toContain('ready to push 1/1')
  await ui.unmount()
})

test('a full pane: its cost line, the board folded past four waiting cards, done ones a count', async ($, on) => {
  const card = (id: string, status: string, updated: string) => ({ id, repo: 'yonder', title: `Card ${id}`, status, session: id, updated, summary: '' })
  const waits = Array.from({ length: 6 }, (_, i) => card(`w${i}`, 'waiting-test', new Date(SNAPSHOT.at - (i + 30) * 86_400_000).toISOString()))
  const snap = {
    ...SNAPSHOT,
    board: [...waits, card('d1', 'done', new Date(SNAPSHOT.at).toISOString()), card('d2', 'done', new Date(SNAPSHOT.at).toISOString())],
    cost: [{ project: 'wow-addons', usd: 4178.07, today: 16.95, since: new Date(2026, 9, 12).getTime(), replies: 45_000 }],
  } as unknown as Snapshot
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: 'off' })
  mock.clock(on, { now: SNAPSHOT.at })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(snap), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'harness-view', surface, ...PANE, props: { ...PANE.props, bodyColumns: 110 } })
    await ui.press({ key: 'refresh' })
    const has = async (text: string | RegExp, isThere = true) => expect([surface, text, (await ui.find({ text })) !== undefined]).toEqual([surface, text, isThere])
    await has('$4,178')
    await has(' est. at list price, since 12 Oct')
    await has(' · today $16.95')
    // Four waiting cards, the two oldest in one line; the done ones a count, no rows.
    for (const id of ['w0', 'w1', 'w2', 'w3']) await has(`Card ${id}`)
    await has('Card w4', false)
    await has('+ 2 more waiting on you, 34d to 35d old')
    await has(' · 2 done today')
    await has('Card d1', false)
    await ui.unmount()
  }
})

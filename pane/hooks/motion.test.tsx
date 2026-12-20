import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import type { HarnessEvent, Snapshot } from '../types'
import { FRESH_MS, tokens } from './format'
import Motion, { FRAME_MS, lit, periodOf, STEP_MS } from './motion'
import { edgeText, isCalmSetting, isStillSetting, PALETTE, pulsePath, tint } from './register'
import { barSvg, edgeSvg, lap, lineSvg } from './vector'

const AT = 1_760_940_000_000
const FAMILY = '/Users/someone/code/wow-addons'

const snap = (events: HarnessEvent[] = []): Snapshot => ({
  at: AT,
  repos: [{ name: 'yonder', head: 'f4ab31a', check: { tree: 'abc', at: AT - 60_000, isFresh: true, isWorkFresh: true }, failed: null, review: null }],
  board: [],
  usage: { day: '2026-10-20', models: [{ model: 'claude-opus-5-5', calls: 3, input: 0, cacheRead: 2_000_000, cacheWrite: 0, output: 500_000 }], files: 1 },
  events,
  helpers: [{ name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' }],
  helperDay: {},
})

// Each helper has worked today: an idle one that never ran isn't drawn.
const WORKED = Object.fromEntries(['data-scout', 'prose-reader', 'Explore'].map(name => [name, { runs: 1, tokens: 1000, ms: 1000, lastAt: AT - 600_000, model: 'sonnet' }]))

const PANE = {
  component: 'Pane',
  requestId: 'harness',
  props: { title: 'Harness', isFocused: false, bodyColumns: 110, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

/** The engine beneath the mod: a family session on the desktop, the pane shown unless told otherwise. */
type Agent = { id: string; type: string; description: string; status: string }
function world(on: On, opts: { calm?: string; snapshot?: () => Snapshot; isShown?: boolean | (() => boolean); events?: () => number; surface?: 'desktop' | 'terminal'; agents?: () => Agent[]; roster?: () => boolean; opens?: string[] } = {}) {
  const runs: string[][] = []
  // The pane's own trace (a `sh` appending to pane.log), kept apart from the snapshot reads.
  const trace: string[] = []
  mock.env(on, { HOME: '/Users/someone', HARNESS_CALM: opts.calm ?? 'off' })
  const clock = mock.clock(on, { now: AT })
  on('session.root', () => ({ value: FAMILY }))
  on('session.surfaces', () => ({ value: [opts.surface ?? 'desktop'] }))
  on('process.run', ($, e) => {
    if (e.argv[0] === '/bin/sh' && e.argv[2]?.includes('pane.log')) {
      trace.push(e.argv[5] ?? '')
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify((opts.snapshot ?? snap)()), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => {
    opts.opens?.push('open')
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: (opts.roster?.() ?? true) === false ? [] : [{ id: 'harness', title: 'Harness', isShown: typeof opts.isShown === 'function' ? opts.isShown() : (opts.isShown ?? true), isFocused: false, isPlaced: true }] }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: opts.agents?.() ?? [] }))
  on('fs.stat', () => ({ value: { kind: 'file', size: opts.events?.() ?? 1, mtimeMs: opts.events?.() ?? 1, isLink: false } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return { runs, clock, trace }
}

describe('the pulse', () => {
  test('a row of marks lights at once, a fan-out from the stem out, a merge back in', async () => {
    expect(pulsePath('  │  ', 2, 'down')).toEqual([[2]])
    expect(pulsePath(' ┌─┼─┐ ', 3, 'out', 1)).toEqual([[3], [2, 4], [1, 5]])
    expect(pulsePath(' └─┬─┘ ', 3, 'in', 1)).toEqual([[1, 5], [2, 4], [3]])
    // Three cells a step by default: a wide fan-out crosses in a few frames.
    expect(pulsePath('┌─────┼─────┐', 6, 'out')).toEqual([[4, 5, 6, 7, 8], [1, 2, 3, 9, 10, 11], [0, 12]])
    expect(pulsePath('     ', 2, 'down')).toEqual([])
  })

  test("a line lights at its own steps of the drawing's cycle, its trail one step behind", async () => {
    const p = { kind: 'flow', text: '│', path: [[0]], start: 2, cycle: 10, on: true, color: 'x' } as const
    expect(lit(p, 2).head.has(0)).toBe(true)
    expect(lit(p, 3).trail.has(0)).toBe(true)
    expect(lit(p, 3).head.size).toBe(0)
    expect(lit(p, 5).head.size + lit(p, 5).trail.size).toBe(0)
    // The next round.
    expect(lit(p, 12).head.has(0)).toBe(true)
    expect(lit({ ...p, on: false }, 2).head.size).toBe(0)
  })

  test('a comet: the head, its tail behind it, gone once the tail is past the end', async () => {
    const p = { kind: 'flow', text: '─────', path: [[0], [1], [2], [3], [4]], start: 0, cycle: 12, on: true, color: 'x', tail: 3 } as const
    expect([...lit(p, 3).head]).toEqual([3])
    expect([...lit(p, 3).trail].sort()).toEqual([0, 1, 2])
    expect([...lit(p, 1).trail]).toEqual([0])
    // Past the last cell its tail runs out, then nothing.
    expect(lit(p, 6).head.size).toBe(0)
    expect([...lit(p, 6).trail].sort()).toEqual([3, 4])
    expect(lit(p, 8).head.size + lit(p, 8).trail.size).toBe(0)
  })

  test("a box's edges as the terminal draws them", async () => {
    expect(edgeText(6, 'top')).toBe('┌────┐')
    expect(edgeText(6, 'bottom')).toBe('└────┘')
    expect(edgeText(1, 'top')).toBe('')
  })
})

test('the lines pulse while the turn runs and stand still once it ends (the terminal: characters)', async ($, on) => {
  let gates: NonNullable<Snapshot['gates']> = []
  world(on, { snapshot: () => ({ ...snap(), gates }) })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
  await ui.press({ key: 'refresh' })
  // Lit within a round of the cycle: the heavy stroke, bold.
  const lights = async (key: string) => {
    for (let i = 0; i < 40; i++) {
      // A line not drawn (no helper to lead to) lights nothing.
      const drawn = await ui.drawn({ in: key }).catch(() => null)
      if (drawn && JSON.stringify(drawn).includes('"bold":true')) return true
      await ui.advance(FRAME_MS)
    }
    return false
  }
  expect(await lights('to-gates-1')).toBe(false)
  await $.turn.start({ text: 'hi', turnId: 't1' })
  expect(await lights('to-gates-1')).toBe(true)
  // The gates' line on to the helpers is theirs: dark with none running.
  expect(await lights('to-fan')).toBe(false)
  // The gates themselves stand still: nothing runs through q, so their title has no spinner at all.
  expect(await ui.drawn({ in: 'gates-state-spin' }).catch(() => null)).toBeNull()
  // The helpers' part waits for a helper.
  expect(await lights('fan-out')).toBe(false)
  await $.turn.complete({ answer: 'ok', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await lights('to-gates-1')).toBe(false)
  // A q.ts run, in this session or another: the gates turn, the turn's lines stay dark.
  gates = [{ pid: 41, name: 'check', repo: 'yonder', at: AT - 5_000 }]
  await ui.press({ key: 'refresh' })
  expect(JSON.stringify(await ui.drawn({ in: 'gates-state-spin' }))).toMatch(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/)
  expect(await lights('to-gates-1')).toBe(false)
  gates = []
  await ui.press({ key: 'refresh' })
  expect(await ui.drawn({ in: 'gates-state-spin' }).catch(() => null)).toBeNull()
  await ui.unmount()
})

test('on the desktop the lines and bars are vector, the pulse a SMIL animation while the turn runs', async ($, on) => {
  // (a commit to push, so the gates draw their meters)
  world(on, { snapshot: () => ({ ...snap(), repos: snap().repos.map(r => ({ ...r, ahead: 1 })) }) })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  // The Svg under the Box keyed `key`.
  const svgOf = async (key: string): Promise<string> => {
    const find = (n: unknown): unknown => {
      if (!n || typeof n !== 'object') return undefined
      if (Array.isArray(n)) return n.map(find).find(Boolean)
      const node = n as { type?: string; props?: { key?: string; source?: string }; children?: unknown[] }
      if (node.props?.key === key) return (node.children ?? []).find(c => (c as { type?: string }).type === 'Svg')
      return find(node.children)
    }
    return ((find(await ui.drawn()) as { props?: { source?: string } } | undefined)?.props?.source) ?? ''
  }
  expect(await svgOf('to-gates-1')).toContain('<line')
  expect(await svgOf('to-gates-1')).not.toContain('repeatCount')
  // A gate's bar slides up as the pane opens.
  expect(await svgOf('checks-bar')).toContain('attributeName="width"')
  await $.turn.start({ text: 'hi', turnId: 't1' })
  expect(await svgOf('to-gates-1')).toContain('repeatCount="indefinite"')
  expect(await svgOf('fan-out')).not.toContain('repeatCount')
  await $.turn.complete({ answer: 'ok', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await svgOf('to-gates-1')).not.toContain('repeatCount')
  await ui.unmount()
})

// The Svg under the Box keyed `key` in a drawing (the desktop's vector lines and edges).
const svgIn = (tree: unknown, key: string): string => {
  const find = (n: unknown): unknown => {
    if (!n || typeof n !== 'object') return undefined
    if (Array.isArray(n)) return n.map(find).find(Boolean)
    const node = n as { type?: string; props?: { key?: string; source?: string }; children?: unknown[] }
    if (node.props?.key === key) return (node.children ?? []).find(c => (c as { type?: string }).type === 'Svg')
    return find(node.children)
  }
  return (find(tree) as { props?: { source?: string } } | undefined)?.props?.source ?? ''
}

test('with nothing running every line and arrowhead is neutral and still, and at work they take their colours', async ($, on) => {
  let agents: Agent[] = []
  const helpers = [
    { name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' },
    { name: 'prose-reader', model: 'sonnet', description: 'Reads text cold.' },
    { name: 'Explore', model: 'haiku', description: 'Searches.' },
  ]
  const { clock } = world(on, { snapshot: () => ({ ...snap(), helpers, helperDay: WORKED }), agents: () => agents })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  const keys = ['to-gates-1', 'to-gates-2', 'to-fan', 'fan-out', 'arrows']
  const models = [PALETTE.opus, PALETTE.sonnet, PALETTE.haiku, PALETTE.gate]
  // The way back to the lead is drawn only while a handback comes in.
  for (const key of ['merge', 'to-back']) expect(svgIn(await ui.drawn(), key), key).toBe('')
  for (const key of keys) {
    const source = svgIn(await ui.drawn(), key)
    expect(source, key).toContain('<')
    expect(source, key).not.toContain('<animate')
    for (const colour of models) expect(source, `${key} ${colour}`).not.toContain(colour)
  }
  agents = [{ id: 'a1', type: 'data-scout', description: 'A question', status: 'running' }]
  await ui.press({ key: 'refresh' })
  await clock.advance(1100)
  const arrows = svgIn(await ui.drawn(), 'arrows')
  expect(arrows).toContain('<animate')
  // (the arrowhead itself, not only the pulse dot, wears the colour at work)
  expect(arrows).toContain(`Z" fill="${PALETTE.haiku}"`)
  await ui.unmount()
})

test('the pulse goes out to the running helpers alone, back to the lead once one is done, then stands still', async ($, on) => {
  let agents: Agent[] = [{ id: 'a1', type: 'data-scout', description: 'A question about the data', status: 'running' }]
  let gates: NonNullable<Snapshot['gates']> = []
  const helpers = [
    { name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' },
    { name: 'prose-reader', model: 'sonnet', description: 'Reads text cold.' },
    { name: 'Explore', model: 'haiku', description: 'Searches.' },
  ]
  const { clock } = world(on, { snapshot: () => ({ ...snap(), helpers, gates, helperDay: WORKED }), agents: () => agents })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  await clock.advance(1100)
  const svg = async (key: string) => svgIn(await ui.drawn(), key)
  // Out: three boxes drawn, the pulse to the running one alone (one dot each on the fan-out and the arrows).
  const dots = (source: string) => (source.match(/<ellipse[^>]*opacity="0"/g) ?? []).length
  expect([dots(await svg('fan-out')), dots(await svg('arrows'))]).toEqual([1, 1])
  // Nothing back to the lead while it runs; the gates still, a helper isn't theirs.
  expect(await svg('merge')).not.toContain('repeatCount')
  expect(await svg('to-back')).not.toContain('repeatCount')
  expect(await svg('gates')).not.toContain('repeatCount')
  // A q.ts run: the gates at work, their edge breathing.
  gates = [{ pid: 41, name: 'check', repo: 'yonder', at: AT - 5_000 }]
  await ui.press({ key: 'refresh' })
  expect(await svg('gates')).toContain('repeatCount="indefinite"')
  gates = []
  await ui.press({ key: 'refresh' })
  // Done: the way back lights up from its box, the way out goes dark.
  agents = [{ ...agents[0]!, status: 'completed' }]
  await clock.advance(1100)
  expect([dots(await svg('merge')), (await svg('to-back')).includes('repeatCount')]).toEqual([1, true])
  expect(await svg('fan-out')).not.toContain('repeatCount')
  expect(JSON.stringify(await ui.drawn())).toContain('rx: data-scout · handing back [ ')
  // A few seconds on, it stands still again.
  await clock.advance(6_500)
  expect(await svg('merge')).not.toContain('repeatCount')
  expect(await svg('gates')).not.toContain('repeatCount')
  await ui.unmount()
})

test('in the terminal too: the cells lit out are the running box\'s way alone, the way back lit by a handback alone', async ($, on) => {
  let agents: Agent[] = [{ id: 'a1', type: 'data-scout', description: 'A question about the data', status: 'running' }]
  const helpers = [
    { name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' },
    { name: 'prose-reader', model: 'sonnet', description: 'Reads text cold.' },
    { name: 'Explore', model: 'haiku', description: 'Searches.' },
  ]
  const { clock } = world(on, { snapshot: () => ({ ...snap(), helpers, helperDay: WORKED }), agents: () => agents, surface: 'terminal' })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
  await ui.press({ key: 'refresh' })
  await clock.advance(1100)
  // A flow line's motion props, as the hooks module hands them to motion.tsx.
  const flowOf = async (key: string) => {
    const find = (n: unknown): unknown => {
      if (!n || typeof n !== 'object') return undefined
      if (Array.isArray(n)) return n.map(find).find(Boolean)
      const node = n as { type?: string; props?: { key?: string; props?: unknown }; children?: unknown[] }
      if (node.type === 'Client' && node.props?.key === key) return node.props.props
      return find(node.children)
    }
    return find(await ui.drawn()) as { text: string; path: number[][]; on: boolean }
  }
  const arrows = await flowOf('arrows')
  const boxes = [...arrows.text].flatMap((ch, x) => (ch === '▼' ? [x] : []))
  const fan = await flowOf('fan-out')
  const stem = fan.text.indexOf('┴') === -1 ? fan.text.indexOf('┼') : fan.text.indexOf('┴')
  // Three boxes; the pulse down to the first (data-scout, running) alone, out along its side of the stem alone.
  expect(boxes).toHaveLength(3)
  expect([arrows.on, arrows.path.flat()]).toEqual([true, [boxes[0]]])
  expect(fan.on && fan.path.flat().every(x => x >= boxes[0]! && x <= stem)).toBe(true)
  // (the way back isn't drawn at all until a handback comes in)
  expect([await flowOf('merge'), await flowOf('to-back')]).toEqual([undefined, undefined])
  // Done: back from its box, nothing out; six seconds on, nothing at all.
  agents = [{ ...agents[0]!, status: 'completed' }]
  await clock.advance(1100)
  const merge = await flowOf('merge')
  expect([merge.on, merge.path.flat().every(x => x >= boxes[0]! && x <= stem), (await flowOf('to-back')).on, (await flowOf('fan-out')).on]).toEqual([true, true, true, false])
  await clock.advance(6_500)
  expect([await flowOf('merge'), await flowOf('to-back')]).toEqual([undefined, undefined])
  await ui.unmount()
})

test('figures and bars roll up to their value as they first show', async ($, on) => {
  const { clock } = world(on)
  on('session.usage', () => ({ value: { context: { tokens: 403_000, window: 1_000_000, percent: 40 }, rateLimits: [] } }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('settings.read', () => ({ value: {} }))
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  await clock.advance(1100)
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  const shown = async (key: string) => (await ui.find({ in: key, type: 'Text' }))?.text
  const context = 403_000
  expect(await shown('context-tokens')).not.toBe(tokens(context))
  await ui.advance(FRAME_MS * 8)
  expect(await shown('context-tokens')).toBe(tokens(context))
  await ui.unmount()
})

test('a new log line blinks its mark, then settles', async ($, on) => {
  const events: HarnessEvent[] = [
    { at: AT - 1_000, source: 'check', tone: 'ok', repo: 'yonder', text: 'check: ok (3s) · stamped abc1234' },
    { at: AT - 600_000, source: 'board', tone: 'wait', repo: 'yonder', text: 'Riddles running → waiting-test' },
  ]
  // Each read its own time, as a real one: the pane draws again with the line's later age.
  let reads = 0
  const { clock } = world(on, { snapshot: () => ({ ...snap(events), at: AT + reads++ }) })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  const mark = async (key: string) => JSON.stringify(await ui.drawn({ in: key }))
  const fresh = `fresh-${AT - 1_000}-check-yonder`
  expect(await mark(fresh)).toContain('●')
  // An old line has settled already.
  expect(await mark(`fresh-${AT - 600_000}-board-yonder`)).not.toContain('●')
  // Three seconds on the pane draws again, the line now 4 seconds old: still a second of blinking left.
  await clock.advance(3_000)
  await ui.advance(3_000)
  await ui.press({ key: 'refresh' })
  await ui.advance(FRAME_MS * 6)
  expect(await mark(fresh)).toContain('●')
  // Six seconds after the line was written, it has settled.
  await ui.advance(2_000)
  expect(await mark(fresh)).toContain('›')
  await ui.unmount()
})

test('a line in the event log reads anew within a second while the pane is shown', async ($, on) => {
  let size = 10
  const { runs, clock } = world(on, { events: () => size })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  await clock.advance(1_000)
  const before = runs.length
  size = 20
  await clock.advance(1_000)
  expect(runs.slice(before).some(argv => argv.includes('--fresh'))).toBe(true)
})

for (const [where, isShown, most] of [
  ['shown', true, 99],
  ['closed or behind another tab', false, 2],
] as const) {
  test(`the pane ${where}: ${isShown ? 'the live pace' : 'the slow pace'}`, async ($, on) => {
    const { runs, clock } = world(on, { isShown })
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    await clock.advance(10_000)
    expect(isShown ? runs.length >= 5 : runs.length <= most).toBe(true)
  })
}

test('a pane missing from the roster is opened again, three times in ten minutes at most, and says so in its trace', async ($, on) => {
  const opens: string[] = []
  const { clock, trace } = world(on, { roster: () => false, opens })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  expect(opens.length).toBe(1)
  await clock.advance(60_000)
  expect(opens.length).toBe(4)
  expect(trace.filter(l => /pane gone \(not in the roster\), opened again: placed/.test(l)).length).toBe(3)
  await clock.advance(10 * 60_000)
  expect(opens.length).toBeGreaterThan(4)
})

test('a pane in the roster is left alone', async ($, on) => {
  const opens: string[] = []
  const { clock } = world(on, { opens })
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  await clock.advance(60_000)
  expect(opens.length).toBe(1)
})

test('a drawing that throws shows its reason in the pane and leaves a line in the trace', async ($, on) => {
  const { trace } = world(on, { snapshot: () => ({ ...snap(), events: [null] }) as unknown as Snapshot })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  expect(await ui.find({ text: /The harness pane could not draw/ })).toBeDefined()
  await ui.unmount()
  const again = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await again.unmount()
  // Drawn again and failing again: one line, not one a redraw.
  expect(trace.filter(l => l.includes('drawing threw')).length).toBe(1)
})

describe('the vector parts', () => {
  test('a bar fills its share and slides from its last value', async () => {
    expect(barSvg(0.5, 0.5, '#74e49c')).toContain('<rect width="500" height="10" fill="#74e49c">')
    expect(barSvg(0.5, 0.5, '#74e49c')).not.toContain('<animate')
    expect(barSvg(0.75, 0.25, '#74e49c')).toContain('from="250" to="750"')
    // Named colours are the page's variables: a fixed grey in an image.
    expect(barSvg(1, 1, 'inactive')).toContain('fill="#7d7c78"')
  })

  test("a line draws each character's strokes, a cell a column of the image", async () => {
    const down = lineSvg({ text: '  │  ', how: 'down', at: 2, color: '#fff', base: 'inactive', on: false, from: 0, to: 100, cycleMs: 1000, phaseMs: 0 })
    expect(down).toContain('viewBox="0 0 50 20"')
    expect(down).toContain('x1="25" y1="0" x2="25" y2="10"')
    expect(down).not.toContain('<animate')
    const out = lineSvg({ text: '┌─┼─┐', how: 'out', at: 2, color: '#fff', base: 'inactive', on: true, from: 200, to: 400, cycleMs: 1000, phaseMs: 250 })
    // Two dots out from the stem, each to its end, on the wall clock's phase.
    expect(out.match(/<ellipse/g)?.length).toBe(2)
    expect(out).toContain('values="25;25;5;5"')
    expect(out).toContain('values="25;25;45;45"')
    expect(out).toContain('begin="-250ms"')
    expect(out).toContain('keyTimes="0;0.2;0.4;1"')
  })
})

test("the desktop's layout traps: a centred box's lines on a full-width layer, rows of runs that can shrink", async ($, on) => {
  world(on, { snapshot: () => ({ ...snap(), helpers: [{ name: 'prose-reader', model: 'sonnet', description: 'Reads player-facing text in one language cold and flags rule breaks.' }], helperDay: WORKED }) })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  const find = (n: unknown, test: (n: Node) => boolean): Node | undefined => {
    if (!n || typeof n !== 'object') return undefined
    if (Array.isArray(n)) return n.map(c => find(c, test)).find(Boolean)
    return test(n as Node) ? (n as Node) : find((n as Node).children, test)
  }
  const tree = await ui.drawn()
  const box = find(tree, n => n.props?.key === 'helper-prose-reader')
  const layer = find(box, n => n.props?.alignItems === 'center' && n.props?.width === '100%')
  // The page sizes a centred column to its widest line: the layer has the box's width, its lines are its own children.
  expect(layer?.props).toMatchObject({ alignItems: 'center', width: '100%' })
  expect((layer?.children?.[0] as Node | undefined)?.type).toBe('Text')
  expect(box?.props?.alignItems).toBeUndefined()
  // Every text is cut, never wrapped.
  expect(find(tree, n => n.type === 'Text' && n.props?.wrap !== 'truncate-end' && n.props?.wrap !== 'wrap')).toBeUndefined()
  expect(find(tree, n => n.props?.key === 'card-title' || n.props?.key === 'title')?.props?.minWidth).toBe(0)
  await ui.unmount()
})

describe('a running box', () => {
  test("a lap runs top, right, bottom, left, each side its share of the box's size", async () => {
    const l = lap({ cells: 50, lines: 4, color: '#fff', nowMs: 0 })
    expect(l.top[0]).toBe(0)
    expect(Math.abs(l.left[1] - 1) < 1e-9).toBe(true)
    expect(l.right[0]).toBe(l.top[1])
    // A wide box: its top takes most of the lap.
    expect(l.top[1] - l.top[0]).toBeGreaterThan(l.right[1] - l.right[0])
    const top = edgeSvg('top', { cells: 50, lines: 4, color: '#b4b0e8', nowMs: 2500, isRunning: true })
    expect(top).toContain('<path d="M1 8A7 7 0 0 1 8 1')
    expect(top).toContain(`begin="-${2500 % l.ms}ms"`)
    expect(top).toContain('attributeName="stroke-opacity"')
    // At rest the same edge stands still.
    const still = edgeSvg('top', { cells: 50, lines: 4, color: '#b4b0e8', nowMs: 2500, isRunning: false })
    expect(still).not.toContain('<animate')
    expect(still).not.toContain('stroke-dasharray')
    // A side's comet is no longer than half the side; its own height a pixel, the row's taken.
    const side = edgeSvg('left', { cells: 50, lines: 2, color: '#b4b0e8', nowMs: 0, isRunning: true })
    expect(side).toContain('height="45"')
    expect(side).toContain('width="2" height="1"')
  })
})

test('on the desktop a box has one vector frame at rest and at work, the comet only at work', async ($, on) => {
  world(on)
  await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  const boxOf = async (key: string): Promise<Node | undefined> => {
    const find = (n: unknown): Node | undefined => {
      if (!n || typeof n !== 'object') return undefined
      if (Array.isArray(n)) return n.map(find).find(Boolean)
      return (n as Node).props?.key === key ? (n as Node) : find((n as Node).children)
    }
    return find(await ui.drawn())
  }
  // The top edge: the same frame either way, so the box keeps its size.
  const topOf = async () => {
    const box = await boxOf('session')
    expect(box?.props?.borderStyle).toBeUndefined()
    const top = box?.children?.[0] as { type?: string; props?: { source?: string } } | undefined
    expect(top?.type).toBe('Svg')
    return top?.props?.source ?? ''
  }
  expect(await topOf()).not.toContain('stroke-dasharray')
  expect(await topOf()).not.toContain('repeatCount')
  await $.turn.start({ text: 'hi', turnId: 't1' })
  expect(await topOf()).toContain('repeatCount="indefinite"')
  await $.turn.complete({ answer: 'ok', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await topOf()).not.toContain('repeatCount')
  await ui.unmount()
})

test("in the terminal a box at work wears a comet on its top and bottom edges, the pane not redrawn for it", async ($, on) => {
  const { clock } = world(on, { surface: 'terminal' })
  await $.session.start({ cwd: FAMILY, surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
  await ui.press({ key: 'refresh' })
  type Node = { type?: string; props?: Record<string, any>; children?: unknown[] }
  const find = (n: unknown, f: (node: Node) => boolean): Node | undefined => {
    if (!n || typeof n !== 'object') return undefined
    if (Array.isArray(n)) return n.map(c => find(c, f)).find(Boolean)
    const node = n as Node
    return f(node) ? node : find(node.children, f)
  }
  const edge = async (side: string) => find(await ui.drawn(), n => n.type === 'Client' && n.props?.key === `session-${side}`)?.props?.props
  // (the bordered Box: the wrapper's own at work, the box itself at rest)
  const border = async () => {
    const tree = await ui.drawn()
    return find(tree, n => n.props?.key === 'session-frame') ?? find(tree, n => n.props?.key === 'session')
  }
  // At rest: the terminal's own border, in full colour, no comet.
  expect(await edge('top')).toBeUndefined()
  expect((await border())?.props?.borderDimColor).toBeUndefined()
  await $.turn.start({ text: 'hi', turnId: 't1' })
  const top = await edge('top')
  const bottom = await edge('bottom')
  // The box's edges, a comet each: the top's left to right, the bottom's right to left.
  expect(top.kind).toBe('flow')
  expect(top.on).toBe(true)
  expect(top.text).toBe(`┌${'─'.repeat(top.text.length - 2)}┐`)
  expect(top.path[0]).toEqual([0])
  expect(bottom.path[0]).toEqual([top.text.length - 1])
  expect(top.cycle).toBe(bottom.cycle)
  expect(top.tail).toBeGreaterThan(1)
  // Laid over the border, which dims beneath them.
  expect((await border())?.props?.key).toBe('session-frame')
  expect((await border())?.props?.borderDimColor).toBe(true)
  // The motion module moves them: the pane's tree is the same a beat later.
  const before = JSON.stringify(await ui.drawn())
  await clock.advance(900)
  expect(JSON.stringify(await ui.drawn())).toBe(before)
  await $.turn.complete({ answer: 'ok', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await edge('top')).toBeUndefined()
  expect((await border())?.props?.borderDimColor).toBeUndefined()
  await ui.unmount()
})

// Every Client and Svg in a drawing.
const partsOf = (tree: unknown) => {
  const clients: { key: string; kind: string }[] = []
  const svgs: string[] = []
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    const node = n as { type?: string; props?: { key?: string; source?: string; props?: { kind?: string } }; children?: unknown }
    if (node.type === 'Client') clients.push({ key: node.props?.key ?? '', kind: node.props?.props?.kind ?? '' })
    if (node.type === 'Svg') svgs.push(node.props?.source ?? '')
    walk(node.children)
  }
  walk(tree)
  return { clients, svgs }
}

describe('calm', () => {
  test('the setting: on unless the file says off', () => {
    expect(isCalmSetting(null)).toBe(true)
    expect(isCalmSetting('')).toBe(true)
    expect(isCalmSetting('on\n')).toBe(true)
    expect(isCalmSetting('still\n')).toBe(true)
    expect(isStillSetting('still\n')).toBe(true)
    expect(isStillSetting('on')).toBe(false)
    expect(isStillSetting(null)).toBe(false)
    for (const off of ['off', 'off\n', ' 0 ', 'false', 'No']) expect(isCalmSetting(off)).toBe(false)
  })

  test('each kind wakes at the pace it needs', () => {
    expect(periodOf({ kind: 'live', color: 'x' })).toBe(400)
    expect(periodOf({ kind: 'ago', at: 0 })).toBe(1000)
    expect(periodOf({ kind: 'spin', on: true })).toBe(FRAME_MS)
    expect(periodOf({ kind: 'flow', text: '', path: [], start: 0, cycle: 1, on: true, color: 'x' })).toBe(FRAME_MS)
  })

  test('a box at work on the lively desktop is a tinted fill and a bold edge, no animation', () => {
    expect(tint('#e8915c')).toBe('#463529')
    expect(tint('text')).toBe('#1e1e1c')
    const edge = { cells: 40, lines: 6, color: 'green', nowMs: 1234, isRunning: true, isCalm: true }
    expect(edgeSvg('top', edge)).not.toContain('<animate')
    expect(edgeSvg('left', edge)).toContain('stroke-width="2.2"')
    expect(barSvg(0.5, 0, 'green')).toContain('attributeName="width"')
  })

  test('the vector parts of a calm drawing carry no animation, a box at work stands bolder', () => {
    const edge = { cells: 40, lines: 6, color: 'green', nowMs: 1234, isRunning: true }
    expect(edgeSvg('top', edge)).toContain('repeatCount')
    const still = edgeSvg('top', { ...edge, isCalm: true })
    expect(still).not.toContain('<animate')
    expect(still).toContain('stroke-width="2.2"')
    const line = { text: ' │ ', how: 'down' as const, at: 1, color: 'green', base: 'inactive', on: true, from: 0, to: 100, cycleMs: 1000, phaseMs: 0 }
    expect(lineSvg(line)).toContain('repeatCount')
    const lit = lineSvg({ ...line, isCalm: true })
    expect(lit).not.toContain('<animate')
    expect(lit).toContain('stroke="green"')
  })

  test('the desktop pane at work is lively: spinners and the beat step, the line pulses run, a figure rolls, a running box is still', async ($, on) => {
    // (a commit to push: its count is a rolling figure)
    world(on, { calm: 'on', snapshot: () => ({ ...snap(), repos: snap().repos.map(r => ({ ...r, ahead: 1 })) }) })
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    const { clients, svgs } = partsOf(await ui.drawn())
    const tree = JSON.stringify(await ui.drawn())
    expect(clients.some(c => c.kind === 'spin')).toBe(true)
    expect(clients.some(c => c.kind === 'live')).toBe(true)
    expect(tree.match(/"kind":"spin"[^}]*?"step":true/g)?.length).toBe(clients.filter(c => c.kind === 'spin').length)
    expect(svgs.some(x => x.includes('repeatCount'))).toBe(true)
    expect(tree).toContain('"backgroundColor":"#')
    // (only the lines' dots are endless: no box edge carries a comet or a breath)
    expect(svgs.some(x => x.includes('values=".3;.9;.3"') || (x.includes('linearGradient') && x.includes('repeatCount')))).toBe(false)
    expect(clients.some(c => c.kind === 'count')).toBe(true)
    await ui.unmount()
  })

  test('with calm off the running box keeps its comet and takes no tint', async ($, on) => {
    world(on)
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(JSON.stringify(await ui.drawn())).not.toContain('"backgroundColor"')
    await ui.unmount()
  })

  test('still in the setting stops the desktop too: nothing moves but the count of seconds', async ($, on) => {
    world(on, { calm: 'still' })
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    const { clients, svgs } = partsOf(await ui.drawn())
    expect(clients.filter(c => c.kind === 'ago').length).toBe(1)
    expect(clients.filter(c => c.kind !== 'ago')).toEqual([])
    expect(svgs.filter(s => s.includes('<animate') && !s.includes('attributeName="width"'))).toEqual([])
    await ui.unmount()
  })

  test('in the terminal a calm pane at work steps: spinners, comets and pulses on a beat, nothing else', async ($, on) => {
    world(on, { calm: 'on', surface: 'terminal' })
    await $.session.start({ cwd: FAMILY, surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    const tree = JSON.stringify(await ui.drawn())
    // The box at work is highlighted by its bold border: no comet laps (a timer a box), no dashes.
    expect(tree).toContain('"borderStyle":"bold"')
    expect(tree).not.toContain('"borderDimColor":true')
    const { clients } = partsOf(await ui.drawn())
    expect(new Set(clients.map(c => c.kind))).toEqual(new Set(['ago', 'flow', 'spin', 'live']))
    // Every moving part is stepped but the seconds and the beat: a bar, a figure, a blink stay still.
    expect(tree.match(/"kind":"(spin|flow)"[^}]*?"step":true/g)?.length).toBe(clients.filter(c => c.kind === 'spin' || c.kind === 'flow').length)
    // The diagram's lines (one chain, one cycle) step one cell a beat, so the pulse stays in step along them; no box edge is a flow.
    expect(tree).not.toContain('"key":"session-top"')
    await ui.unmount()
  })

  test('in the terminal every line at rest is neutral: no flow carries a colour of its own', async ($, on) => {
    const helpers = [{ name: 'data-scout', model: 'sonnet', description: 'Answers a data question.' }]
    world(on, { calm: 'on', surface: 'terminal', snapshot: () => ({ ...snap(), helpers, helperDay: WORKED }) })
    await $.session.start({ cwd: FAMILY, surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
    await ui.press({ key: 'refresh' })
    const tree = JSON.stringify(await ui.drawn())
    const flows = tree.match(/\{[^{}]*"kind":"flow"[^{}]*\}/g) ?? []
    expect(flows.length).toBeGreaterThan(0)
    for (const f of flows) {
      expect(f).toContain('"on":false')
      expect(f).toContain('"base":"inactive"')
    }
    await ui.unmount()
  })

  test('still in the setting stops the stepped motion too: a bold border, a line in its colour', async ($, on) => {
    world(on, { calm: 'still', surface: 'terminal' })
    await $.session.start({ cwd: FAMILY, surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'terminal', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(JSON.stringify(await ui.drawn())).toContain('"borderStyle":"bold"')
    expect(partsOf(await ui.drawn()).clients.filter(c => c.kind !== 'ago')).toEqual([])
    await ui.unmount()
  })

  test('a stepped part looks at the clock twice a beat, so a timer at any phase misses none', () => {
    expect(periodOf({ kind: 'spin', on: true, step: true })).toBe(STEP_MS / 2)
    expect(periodOf({ kind: 'flow', text: '', path: [], start: 0, cycle: 1, on: true, color: 'x', step: true })).toBe(STEP_MS / 2)
    expect(STEP_MS).toBeGreaterThanOrEqual(400)
  })

  test('a stepped part is armed again when its pace changes, and draws once a beat however often it wakes', () => {
    const timers: { ms: number; fn: () => void; isCancelled: boolean }[] = []
    let sets = 0
    const surface = {
      elements: { Text: (props: object) => ({ type: 'Text', props }), Box: (props: object) => ({ type: 'Box', props }) },
      every: (ms: number, fn: () => void) => {
        const t = { ms, fn, isCancelled: false }
        timers.push(t)
        return () => {
          t.isCancelled = true
        }
      },
      setState: () => {
        sets++
      },
    }
    const spin = (step: boolean) => ({ kind: 'spin' as const, on: true, step })
    Motion(spin(false), surface as never)
    expect(timers.map(t => t.ms)).toEqual([FRAME_MS])
    // Calm turned on while the pane is shown: the same part, a new pace.
    Motion(spin(true), surface as never)
    expect(timers[0]?.isCancelled).toBe(true)
    expect(timers.at(-1)?.ms).toBe(STEP_MS / 2)
    // Woken twice within a beat, it draws at most once (the beat may turn between the two).
    sets = 0
    timers.at(-1)?.fn()
    timers.at(-1)?.fn()
    expect(sets).toBeLessThanOrEqual(1)
  })

  test('a pane not shown draws no motion even with calm off, and moves again once shown', async ($, on) => {
    let isShown = false
    const { clock } = world(on, { isShown: () => isShown })
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
    await ui.press({ key: 'refresh' })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    await clock.advance(2100)
    const hidden = partsOf(await ui.drawn())
    expect(hidden.clients).toEqual([])
    expect(hidden.svgs.filter(s => s.includes('repeatCount'))).toEqual([])
    isShown = true
    await clock.advance(2100)
    const shown = partsOf(await ui.drawn())
    expect(shown.clients.length).toBeGreaterThan(0)
    expect(shown.svgs.some(s => s.includes('repeatCount'))).toBe(true)
    await ui.unmount()
  })

  test('a read that changed nothing draws nothing again', async ($, on) => {
    const { clock, runs } = world(on)
    await $.session.start({ cwd: FAMILY, surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ plugin: 'harness-view', surface: 'desktop', ...PANE })
    await ui.press({ key: 'refresh' })
    await ui.advance(FRAME_MS * 10)
    const before = JSON.stringify(await ui.drawn())
    const reads = runs.length
    await clock.advance(6_000)
    expect(runs.length).toBeGreaterThan(reads)
    expect(JSON.stringify(await ui.drawn())).toBe(before)
    await ui.unmount()
  })
})

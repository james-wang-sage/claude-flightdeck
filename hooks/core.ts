// Pure data: defaults, reducers, formatting and layout math. Nothing here touches `$`, so every
// behaviour is testable directly (the test kit cannot raise a subagent's tool call or a
// permission check inside a call; these functions are what the hooks apply).
import type {
  AgentCard,
  Architect,
  Background,
  Cache,
  Bucket,
  Check,
  Gate,
  Layout,
  LogLine,
  Loop,
  Main,
  Moment,
  Receipt,
  Roster,
  Tally,
  ToolNote,
  Turn,
  Usage,
  View,
} from '../types'

export const SCHEMA_VERSION = 2

// ---------------------------------------------------------------- defaults

export const DEFAULT_MAIN: Main = { model: '', effort: '', mode: '', steps: 0, isRunning: false, speed: null, advisorModel: null }
export const DEFAULT_CACHE: Cache = {
  isKnown: false,
  expiresAt: null,
  ttl: null,
  recacheTokens: null,
  last: null,
  total: { read: 0, write: 0, fresh: 0 },
}
export const DEFAULT_USAGE: Usage = {
  pct: null,
  tokens: null,
  window: 0,
  compactWindow: null,
  compactFor: 0,
  compactMisses: 0,
  compactSeen: {},
  costUsd: null,
  limits: [],
  compactions: 0,
  lastCompactAt: null,
  isCompactEstimate: false,
  isCompactHooked: false,
  hasFill: false,
}
export const DEFAULT_ARCHITECT: Architect = { consults: [], ids: [], seen: [], lastAdvice: '' }
const ZERO: Tally = { rule: 0, ask: 0, cleared: 0, deny: 0 }
export const DEFAULT_GATE: Gate = { recent: [], totals: { file: ZERO, shell: ZERO, other: ZERO } }
export const DEFAULT_TURN: Turn = { edits: 0, errorStreak: 0, errors: 0, isReviewing: false, startedAt: 0, costAtStart: null }
export const DEFAULT_VIEW: View = { expanded: null, gateOpen: null, layout: null }
export const DEFAULT_ROSTER: Roster = { architectTypes: [] }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A stored object merged over its defaults, so a value saved under an older shape still reads. */
export const normalize = <T extends object>(def: T, stored: unknown): T =>
  isObject(stored) ? ({ ...def, ...stored } as T) : def

/** A stored list, or empty when what is stored is not a list. */
export const listOf = <T>(stored: unknown): T[] => (Array.isArray(stored) ? (stored as T[]) : [])

export const normalizeGate = (stored: unknown): Gate => {
  const g = normalize(DEFAULT_GATE, stored)
  const totals = normalize(DEFAULT_GATE.totals, g.totals)
  return {
    recent: listOf<Check>(g.recent),
    totals: { file: normalize(ZERO, totals.file), shell: normalize(ZERO, totals.shell), other: normalize(ZERO, totals.other) },
  }
}

export const normalizeCard = (stored: unknown): AgentCard =>
  normalize<AgentCard>(
    {
      id: '',
      type: 'agent',
      model: '',
      description: '',
      status: 'running',
      spawnedAt: 0,
      endedAt: null,
      ctx: 0,
      out: 0,
      steps: 0,
      lastAt: 0,
      lastStop: null,
      tools: [],
      answer: '',
    },
    stored,
  )

/** Successive ordinary calls share one log line, counted by tool (an MCP tool by its last name): `Bash ×9 · Read ×2`. */
export const tallyTools = (tally: string, call: string): string => {
  const name = (call.split(' → ')[0] ?? call).split('__').pop() ?? call
  const counts = new Map<string, number>()
  for (const t of tally.matchAll(/(\S+) ×(\d+)/g)) counts.set(t[1] ?? '', Number(t[2]))
  counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts].map(([k, n]) => `${k} ×${n}`).join(' · ')
}

export const normalizeBackground = (stored: unknown): Background[] =>
  listOf<Record<string, unknown>>(stored)
    .filter(b => typeof b.id === 'string')
    .map(b => ({
      id: String(b.id),
      kind: b.kind === 'monitor' ? ('monitor' as const) : ('shell' as const),
      label: String(b.label ?? ''),
      owner: typeof b.owner === 'string' ? b.owner : null,
      startAt: typeof b.startAt === 'number' ? b.startAt : 0,
      deadline: typeof b.deadline === 'number' ? b.deadline : null,
      events: typeof b.events === 'number' ? b.events : 0,
      endAt: typeof b.endAt === 'number' ? b.endAt : null,
      end: typeof b.end === 'string' ? b.end : '',
    }))

/** A background task that ends with no notice we saw (a monitor past its deadline) leaves after this. */
export const BACKGROUND_GRACE_MS = 60_000
/** When a task ended: its notice's time, or a monitor's deadline plus the grace when no notice came; null while it runs. */
export const backgroundEndOf = (b: Background, now: number) =>
  b.endAt ?? (b.deadline !== null && now >= b.deadline + BACKGROUND_GRACE_MS ? b.deadline + BACKGROUND_GRACE_MS : null)
export const isBackgroundLive = (b: Background, now: number) => backgroundEndOf(b, now) === null

/**
 * The task notifications in a text: each one's task id and, when it says the task ended, its status.
 * A monitor's stream event comes in a notification too; one with a status that is not an end is an event.
 */
/** A short digest of a text (FNV-1a), to recognise it again without keeping it. */
export const digest = (s: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

/** Whether a text is only task notifications, as the engine sends them; a prompt quoting one is the person's. */
export const isOnlyNotices = (text: string) =>
  /^\s*<task-notification>/.test(text) && text.replace(/<task-notification>[\s\S]*?<\/task-notification>/g, '').trim() === ''

export const taskNotices = (text: string): { id: string; end: string | null; key: string }[] =>
  [...text.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)].flatMap(n => {
    const body = n[1] ?? ''
    const id = /<task-id>([^<]+)<\/task-id>/.exec(body)?.[1]?.trim()
    if (!id) return []
    const status = /<status>([^<]+)<\/status>/.exec(body)?.[1]?.trim() ?? ''
    const isEnd = /^(completed|success|failed|failure|killed|stopped|timeout|timed_out|error)$/.test(status)
    return [{ id, end: isEnd ? status : null, key: `${id}:${digest(body)}` }]
  })

export const normalizeLog = (stored: unknown): LogLine[] =>
  listOf<Record<string, unknown>>(stored).map(l => ({
    at: typeof l.at === 'number' ? l.at : 0,
    who: String(l.who ?? ''),
    text: String(l.text ?? ''),
    agentId: typeof l.agentId === 'string' ? l.agentId : null,
    kind: l.kind === 'error' || l.kind === 'consult' || l.kind === 'done' || l.kind === 'tool' ? l.kind : 'info',
  }))

// ---------------------------------------------------------------- config

export type Panel = 'main' | 'architect' | 'gate' | 'agents' | 'loops' | 'background' | 'receipt' | 'cache' | 'log'
const PANELS: readonly Panel[] = ['main', 'architect', 'gate', 'agents', 'loops', 'background', 'receipt', 'cache', 'log']

export type Config = {
  architect: RegExp
  architectLabel: string
  gateLabel: string
  panels: Panel[]
  motion: boolean
  moments: boolean
  matchDescriptions: boolean
  paneColumns: number
  layout: Layout
  palette: Palette
  openOnStart: boolean
  statusLine: boolean
}

const safeRegExp = (source: string, fallback: string) => {
  try {
    return new RegExp(source || fallback, 'i')
  } catch {
    return new RegExp(fallback, 'i')
  }
}

/** The plugin's `/config` values, read leniently: anything malformed falls back to the default. */
export const parseConfig = (o: Readonly<Record<string, unknown>>): Config => {
  const str = (k: string, d: string) => (typeof o[k] === 'string' && o[k] !== '' ? (o[k] as string) : d)
  const bool = (k: string, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d)
  const panels = str('panels', PANELS.join(','))
    .split(',')
    .map(s => s.trim())
    .filter((p): p is Panel => (PANELS as readonly string[]).includes(p))
  const layout = str('layout', 'auto')
  const cols = typeof o.paneColumns === 'number' && Number.isFinite(o.paneColumns) ? Math.round(o.paneColumns) : 66
  return {
    architect: safeRegExp(str('architectPattern', ''), 'Advisor'),
    architectLabel: str('architectLabel', 'Advisor'),
    gateLabel: str('gateLabel', 'Gate'),
    // The gate panel shows only when `gatePanel` turns it on, whatever `panels` lists.
    panels: (panels.length > 0 ? [...new Set(panels)] : [...PANELS]).filter(p => p !== 'gate' || bool('gatePanel', false)),
    motion: str('motion', 'while-active') !== 'off',
    moments: bool('moments', true),
    matchDescriptions: bool('matchDescriptions', true),
    // The body clamps its drawing at 40 columns, so a narrower dock would only clip it.
    paneColumns: Math.max(40, cols),
    layout: layout === 'compact' || layout === 'wide' || layout === 'mini' ? layout : 'auto',
    palette: (['theme', 'pastel', 'mono'] as const).find(x => x === str('palette', 'mono')) ?? 'mono',
    openOnStart: bool('openOnStart', true),
    statusLine: bool('statusLine', false),
  }
}

// ---------------------------------------------------------------- palette

export type Palette = 'theme' | 'pastel' | 'mono'
export type Colors = Record<'main' | 'agent' | 'gate' | 'cleared' | 'arch' | 'amber' | 'warn' | 'dim' | 'faint' | 'text', string>

/**
 * `theme` names the person's own theme colours (they follow light, dark and colour-blind themes);
 * `pastel` is fixed hex tuned for dark terminals; `mono` draws everything in the theme's grey,
 * your own lines in the session log near-white (`YOU_MONO`), its errors in the log's grey, marked ✗.
 */
/** Your lines in the session log under mono: near-white, a step below the theme's pure white text. */
export const YOU_MONO = '#f2f2f2'

/** The session log's other lines under mono: a step darker than the pane's grey, tool runs darker still. */
export const LOG_MONO = { main: '#7c7c7c', agent: '#7c7c7c', gate: '#7c7c7c', arch: '#7c7c7c', text: '#7c7c7c', dim: '#5e5e5e' }

export const PALETTES: Record<Palette, Colors> = {
  theme: {
    main: 'claude',
    agent: 'suggestion',
    gate: 'success',
    cleared: 'permission',
    arch: 'merged',
    amber: 'warning',
    warn: 'error',
    dim: 'inactive',
    faint: 'subtle',
    text: 'text',
  },
  mono: {
    main: 'inactive',
    agent: 'inactive',
    gate: 'inactive',
    cleared: 'inactive',
    arch: 'inactive',
    amber: 'inactive',
    warn: 'inactive',
    dim: 'inactive',
    faint: 'subtle',
    text: 'inactive',
  },
  pastel: {
    main: '#7dd3fc',
    agent: '#93c5fd',
    gate: '#86efac',
    cleared: '#5eead4',
    arch: '#c4b5fd',
    amber: '#fcd34d',
    warn: '#fca5a5',
    dim: '#6b7280',
    faint: '#3f4654',
    text: '#e5e7eb',
  },
}

/** SVG cannot name theme keys: mid-tone colours that read on light and dark backgrounds. */
export const SVG_COLORS = { running: '#3b82f6', done: '#16a34a', failed: '#dc2626', other: '#8b5cf6', label: '#6b7280' }

// ---------------------------------------------------------------- formatting

/** `claude-opus-5-5` → `Opus 5.5`; anything else is shown as given. */
/**
 * A model id as people say it, from any provider's spelling: `claude-opus-5-5[1m]` → `Opus 5.5 1M`,
 * `us.anthropic.claude-sonnet-4-5-20250929-v1:0` → `Sonnet 4.5`, `claude-3-5-haiku-20241022` →
 * `Haiku 3.5`. Anything else is shown as given, cut to 22 characters.
 */
export const prettyModel = (id: string) => {
  if (!id) return '—'
  const cap = (f: string) => f.charAt(0).toUpperCase() + f.slice(1)
  if (/^[a-z]+$/i.test(id)) return cap(id.toLowerCase()) // an alias: `fable` → `Fable`
  const big = /\[1m\]|-1m\b/i.test(id) ? ' 1M' : ''
  const now = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?![\d])/i.exec(id)
  if (now?.[1] && !/^\d/.test(now[1])) return `${cap(now[1].toLowerCase())} ${now[2]}${now[3] ? `.${now[3]}` : ''}${big}`
  const old = /claude-(\d+)(?:-(\d))?-([a-z]+)/i.exec(id)
  if (old?.[3]) return `${cap(old[3].toLowerCase())} ${old[1]}${old[2] ? `.${old[2]}` : ''}${big}`
  return shorten(id, 22)
}

/**
 * Text with its control bytes taken out (ESC, the 8-bit CSI and the rest of C0 and C1), so a tool's or an
 * agent's text can't move the cursor or restyle the pane. Tab and newline stay; a carriage return becomes a
 * newline, and a vertical tab or form feed a space.
 */
export const stripControl = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/[\v\f]/g, ' ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')

export const shorten = (s: string, n: number) => {
  const one = stripControl(s).replace(/\s+/g, ' ').trim()
  return n <= 0 ? '' : one.length > n ? `${one.slice(0, Math.max(0, n - 1)).trimEnd()}…` : one
}

export const kTokens = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)

export const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

/** A running clock as the live cards draw it: m:ss, or XhYY past an hour. */
export const fmtTimer = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

export const fmtClock = (ms: number) => (ms > 0 ? new Date(ms).toTimeString().slice(0, 8) : '--:--:--')

/** `1 error`, `2 errors`. */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const fmtUsd = (n: number) => (n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`)

/**
 * How soon a request began to answer: from when it was sent to its first piece of response; null when
 * none came. No output rate: the reported tokens include thinking, which may arrive unstreamed before
 * that first piece, so tokens over the visible stream read in the thousands per second.
 */
export const stepSpeed = (sentAt: number, firstAt: number | null) => (firstAt === null ? null : { ttftMs: Math.max(0, firstAt - sentAt) })

/** `ttft 0.8s`. */
export const fmtSpeed = (s: { ttftMs: number }) => `ttft ${(s.ttftMs / 1000).toFixed(1)}s`

/** The compaction window a context breakdown reports: its `rawMaxTokens` when auto-compaction is on and that is smaller than the model's `window`; else null. */
// It compacts at `autoCompactThreshold`, below `rawMaxTokens` by the reserve for the reply (367K of a 400K
// window): the threshold where an engine gives it, the window where it does not.
export const compactWindowOf = (
  b: { rawMaxTokens: number; isAutoCompactEnabled: boolean; autoCompactThreshold?: number } | null | undefined,
  window: number,
): number | null => {
  const at = b && b.isAutoCompactEnabled ? (b.autoCompactThreshold ?? b.rawMaxTokens) : 0
  return at > 0 && at < window ? at : null
}

/**
 * What the context gauge measures: the fill of the model's full window from the real `tokens` reading
 * (local patch: the compaction window is ignored, to match the status line). No gauge (null) without one.
 */
export const contextFill = (u: Pick<Usage, 'tokens' | 'window' | 'compactWindow'>): { pct: number | null; window: number } => {
  const window = u.window
  return { window, pct: u.tokens !== null && window > 0 ? (u.tokens * 100) / window : null }
}

/**
 * Where the context compacts: the threshold the host reports (else the model's window), or the point an
 * auto-compaction was seen to run at for this window when that is lower.
 */
export const compactPoint = (u: Pick<Usage, 'window' | 'compactWindow' | 'compactSeen'>): number => {
  const reported = u.compactWindow ?? u.window
  const seen = u.compactSeen?.[String(u.window)] ?? 0
  return seen > 0 && seen < reported ? seen : reported
}

/**
 * How near the context is to compacting: `warn` from 80% of the point it compacts at (compactPoint),
 * `alert` from 90%. 367K of a 1M window: 29% and 33%.
 */
export const ctxLevel = (u: Pick<Usage, 'tokens' | 'window' | 'compactWindow' | 'compactSeen'>): 'ok' | 'warn' | 'alert' => {
  const at = compactPoint(u)
  if (u.tokens === null || at <= 0) return 'ok'
  const f = u.tokens / at
  return f >= 0.9 ? 'alert' : f >= 0.8 ? 'warn' : 'ok'
}

/** Reads of the compaction window that may miss (no session bound yet) before a model window stops asking. */
export const COMPACT_TRIES = 3

/**
 * A measurement of model window `window`: whether it reads the compaction window (not read for this
 * window yet, fewer than COMPACT_TRIES misses), and the usage with that read claimed. A new window
 * starts its misses afresh.
 */
export const claimCompactRead = (u: Usage, window: number): { usage: Usage; isClaimed: boolean } => {
  const misses = u.window === window ? u.compactMisses : 0
  const isClaimed = window > 0 && u.compactFor !== window && misses < COMPACT_TRIES
  return { usage: { ...u, compactFor: isClaimed ? window : u.compactFor, compactMisses: misses }, isClaimed }
}

/**
 * The usage after a compaction-window read for model window `window`. Dropped when a newer claim took
 * its place (a model switch); a read that failed or came back with no breakdown is a miss, asked
 * again at the next measurement.
 */
export const afterCompactRead = (
  u: Usage,
  window: number,
  b: { rawMaxTokens: number; isAutoCompactEnabled: boolean; autoCompactThreshold?: number } | null | undefined,
): Usage =>
  u.compactFor !== window
    ? u
    : b
      ? { ...u, compactWindow: compactWindowOf(b, window), compactMisses: 0 }
      : { ...u, compactWindow: null, compactFor: 0, compactMisses: u.compactMisses + 1 }

/** A new main-loop model may compact in another window (`modelSettings`): read afresh at the next measurement. */
export const forgetCompactRead = (u: Usage): Usage => ({ ...u, compactWindow: null, compactFor: 0, compactMisses: 0 })

/**
 * A main-loop request about to go out, and whether `$.session.usage()` reports a fill for it. Claude Code
 * reports none until the first response after a new session, a /clear or a compaction. So no fill after a
 * response came back means the context was compacted (a /clear resets `hasFill` before this). It counts as an
 * estimate, and only until session.compact reaches Flightdeck, whose count is the real one.
 */
export const afterFillRead = (u: Usage, hasFill: boolean, now: number): { usage: Usage; isCompaction: boolean } => {
  if (hasFill) return { usage: u.hasFill ? u : { ...u, hasFill: true }, isCompaction: false }
  if (!u.hasFill) return { usage: u, isCompaction: false }
  if (u.isCompactHooked) return { usage: { ...u, hasFill: false }, isCompaction: false }
  return {
    usage: { ...u, hasFill: false, compactions: u.compactions + 1, lastCompactAt: now, isCompactEstimate: true },
    isCompaction: true,
  }
}

/** A main-loop response came back: the context has a fill until the next compaction. */
export const afterResponse = (u: Usage): Usage => (u.hasFill ? u : { ...u, hasFill: true })

/**
 * session.compact reached Flightdeck, so the guard isn't in the way and every compaction will reach it.
 * An estimate made before it was something else (a rewind to the first prompt reads the same): dropped.
 */
export const afterCompactHooked = (u: Usage): Usage =>
  u.isCompactHooked ? u : { ...u, isCompactHooked: true, ...(u.isCompactEstimate ? { compactions: 0, lastCompactAt: null, isCompactEstimate: false } : {}) }

/** An auto-compaction of the main loop ran at `tokensBefore` in the current window: the point it compacts at. */
export const afterCompactSeen = (u: Usage, tokensBefore: number | undefined): Usage =>
  u.window > 0 && tokensBefore !== undefined && tokensBefore > 0
    ? { ...u, compactSeen: { ...u.compactSeen, [String(u.window)]: tokensBefore } }
    : u

/** Compaction points kept in `$.store`, under what this session has seen itself; anything not a positive number is dropped. */
export const withStoredCompactSeen = (u: Usage, stored: unknown): Usage => {
  const kept: Record<string, number> = {}
  if (isObject(stored)) for (const [w, n] of Object.entries(stored)) if (typeof n === 'number' && n > 0) kept[w] = n
  return { ...u, compactSeen: { ...kept, ...u.compactSeen } }
}

/** The compaction count as the pane marks it: `⟲2`, or `⟲~2` when estimated; empty before the first. */
export const compactMark = (u: Pick<Usage, 'compactions' | 'isCompactEstimate'>) =>
  u.compactions > 0 ? `⟲${u.isCompactEstimate ? '~' : ''}${u.compactions}` : ''

/** A gauge of `width` cells: ▰ filled, ▱ empty. */
export const gauge = (pct: number, width: number) => {
  const full = Math.max(0, Math.min(width, Math.round((pct / 100) * width)))
  return { on: '▰'.repeat(full), off: '▱'.repeat(width - full) }
}

/** A rate-limit reading as the pane keeps it, its ISO reset time turned into ms since the epoch. */
export const limitOf = (r: { kind: string; percentUsed: number; resetsAt?: string }) => {
  const at = r.resetsAt ? Date.parse(r.resetsAt) : NaN
  return { kind: r.kind, pct: r.percentUsed, resetsAt: Number.isFinite(at) ? at : null }
}

/** A rate-limit window's length and its budget steps by its kind (a week in 7 days, 5 h in 5 hours); null when unknown. */
const limitSpanOf = (kind: string) =>
  kind.startsWith('seven_day') ? { span: 7 * 86_400_000, steps: 7 } : kind.startsWith('five_hour') ? { span: 5 * 3_600_000, steps: 5 } : null

/**
 * How a window's use stands against its budget so far, a step a day (1/7 of a week by the end of the
 * day it is in, so the first day allows 1/7): `alert` past it, `warn` from 90% of it. Without a reset
 * time or a known length: 80% and 90% used.
 */
export const limitLevel = (l: { kind: string; pct: number; resetsAt?: number | null }, now: number): 'ok' | 'warn' | 'alert' => {
  const w = limitSpanOf(l.kind)
  if (w === null || l.resetsAt === null || l.resetsAt === undefined) return l.pct >= 90 ? 'alert' : l.pct >= 80 ? 'warn' : 'ok'
  const step = w.span / w.steps
  const stepsIn = Math.min(w.steps, Math.max(1, Math.floor((w.span - (l.resetsAt - now)) / step) + 1))
  const budget = (100 * stepsIn) / w.steps
  return l.pct > budget ? 'alert' : l.pct >= 0.9 * budget ? 'warn' : 'ok'
}

/** Time left until a window resets, its two largest units: `25m`, `3h10m`, `4d2h`; empty when unknown or past. */
export const fmtResetIn = (resetsAt: number | null | undefined, now: number) => {
  if (resetsAt === null || resetsAt === undefined || resetsAt <= now) return ''
  const m = Math.max(1, Math.floor((resetsAt - now) / 60_000))
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  if (d > 0) return `${d}d${h}h`
  return h > 0 ? `${h}h${String(m % 60).padStart(2, '0')}m` : `${m}m`
}

/** A rate-limit window's short name: `five_hour` → `5h`, `seven_day_opus` → `wk. opus`. */
export const limitLabel = (kind: string) =>
  kind
    .replace(/five[_ -]?hours?/i, '5h')
    .replace(/seven[_ -]?days?/i, 'wk.')
    .replace(/[_-]+/g, ' ')
    .trim()

// ---------------------------------------------------------------- redaction

// Each pattern runs in time linear in its input: redact sees whole commands, prompts and answers before
// they are cut, inside hooks a tool call waits on. A pattern that can start at many points of one run of
// characters and scan to the run's end each time (`\b` before a class that holds `-` or `.`) is quadratic.
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '•••'],
  // `Authorization: Basic x`, and JSON's `"authorization": "Basic x"`.
  [/(authorization["']?\s*[:=]\s*["']?)(bearer\s+|basic\s+)?[^\s"']+/gi, '$1$2•••'],
  [/\b(bearer)\s+[A-Za-z0-9._~+/-]{8,}=*/gi, '$1 •••'],
  [/\b(sk|pk|rk|ghp|gho|ghs|ghu|ghr|github_pat|xox[abprs])[-_][A-Za-z0-9_-]{8,}/g, '•••'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '•••'],
  [/\bAIza[0-9A-Za-z_-]{35}/g, '•••'],
  // A JWT: three base64url parts, the first a JSON header. Not `\b`: that would start at each `eyJ` after a `-`.
  [/(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]+/g, '•••'],
  [/\bATATT[A-Za-z0-9_=-]{10,}/g, '•••'],
  // The quote a key may end on is JSON's: {"password":"x"}. An unquoted value runs to whitespace, commas and all.
  [/((?:api[_-]?key|access[_-]?token|token|secret|password|passwd|pwd)["']?\s*[=:]\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\S+)/gi, '$1•••'],
  [/(--(?:token|password|api-key|secret)[= ])("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\S+)/gi, '$1•••'],
  [/(\b[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)=)\S+/g, '$1•••'],
  // The password of a URL's user, any scheme, `/` and all (an AWS secret key has them). It ends before the
  // next `://`, so a try started at one `://` never scans past another.
  [/(:\/\/[^\s/:@]+:)(?:(?!:\/\/)[^\s@])+@/g, '$1•••@'],
]

/** What the gate drill-down may store: credentials masked before anything is written to state. */
export const redact = (s: string) => SECRETS.reduce((t, [re, to]) => t.replace(re, to), s)

// ---------------------------------------------------------------- tools and gate

const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'NotebookEdit', 'Glob', 'Grep'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])
export const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit'])

export const bucketOf = (tool: string): Bucket =>
  FILE_TOOLS.has(tool) ? 'file' : SHELL_TOOLS.has(tool) ? 'shell' : 'other'

/** One line saying what a call was about: its command, path or pattern; redacted. */
export const describeInput = (tool: string, input: unknown) => {
  const i = isObject(input) ? input : {}
  const path = typeof i.file_path === 'string' ? i.file_path.split(/[\\/]/).slice(-2).join('/') : ''
  const what =
    typeof i.command === 'string'
      ? i.command
      : path || (typeof i.pattern === 'string' ? i.pattern : typeof i.url === 'string' ? i.url : typeof i.description === 'string' ? i.description : '')
  return redact(what ? `${tool} → ${what}` : tool)
}

/** Keeps the last `max` checks, but never drops a pending ask: its settle must still find it. */
export const trimRecent = (list: Check[], max: number): Check[] => {
  let extra = list.length - max
  if (extra <= 0) return list
  const out: Check[] = []
  for (const c of list) {
    if (extra > 0 && c.verdict !== 'ask') {
      extra -= 1
      continue
    }
    out.push(c)
  }
  return out.slice(-max * 2)
}

export const recordCheck = (g: Gate, c: Check): Gate => {
  const t = g.totals[c.bucket]
  const kept = trimRecent([...g.recent, c], 80)
  // Past 160 pending asks the oldest go: their settle can no longer find them, so they leave the pending count.
  const dropped = kept.length === g.recent.length + 1 ? [] : [...g.recent, c].filter(x => x.verdict === 'ask' && !kept.includes(x))
  return {
    recent: kept,
    totals: dropped.reduce(
      (all, d) => ({ ...all, [d.bucket]: { ...all[d.bucket], ask: Math.max(0, all[d.bucket].ask - 1) } }),
      { ...g.totals, [c.bucket]: { ...t, [c.verdict]: t[c.verdict] + 1 } },
    ),
  }
}

/** An `ask` settled by the call that followed it: it ran (cleared) or was refused (deny). */
export const settleCheck = (g: Gate, id: string, didRun: boolean): Gate => {
  const c = g.recent.find(r => r.id === id && r.verdict === 'ask')
  if (!c) return g
  const verdict = didRun ? 'cleared' : 'deny'
  const t = g.totals[c.bucket]
  return {
    recent: g.recent.map(r => (r === c ? { ...r, verdict } : r)),
    totals: { ...g.totals, [c.bucket]: { ...t, ask: Math.max(0, t.ask - 1), [verdict]: t[verdict] + 1 } },
  }
}

export const gateSummary = (g: Gate) => {
  const all = (['file', 'shell', 'other'] as const).reduce(
    (s, k) => ({
      rule: s.rule + g.totals[k].rule,
      ask: s.ask + g.totals[k].ask,
      cleared: s.cleared + g.totals[k].cleared,
      deny: s.deny + g.totals[k].deny,
    }),
    { ...ZERO },
  )
  return { ...all, total: all.rule + all.ask + all.cleared + all.deny }
}

// ---------------------------------------------------------------- turn and architect

/**
 * The turn after one tool call. Errors count in the main loop only (a subagent's failure is its
 * own); edits count from every loop, so delegated work still reaches "before done".
 */
export const afterCall = (t: Turn, c: { inSubagent: boolean; hasFailed: boolean; isEdit: boolean }): Turn => ({
  ...t,
  errorStreak: c.inSubagent ? t.errorStreak : c.hasFailed ? t.errorStreak + 1 : 0,
  errors: t.errors + (!c.inSubagent && c.hasFailed ? 1 : 0),
  edits: t.edits + (c.isEdit ? 1 : 0),
})

/** Which of the architect's three moments a consult falls at: an inference over this turn so far. */
export const momentOf = (t: Pick<Turn, 'edits' | 'errorStreak'>): Moment =>
  t.errorStreak >= 2 ? 'error repeats' : t.edits === 0 ? 'before a plan' : 'before done'

export const startConsult = (a: Architect, c: { id: string; at: number; moment: Moment; via: string }): Architect =>
  a.consults.some(x => x.id === c.id) ? a : { ...a, consults: [...a.consults, { ...c, endAt: null }].slice(-40) }

/** Ends the open consult (the latest without an end), or the one named. */
export const endConsult = (a: Architect, at: number, advice: string | null, id?: string): Architect => {
  const open = [...a.consults].reverse().find(c => c.endAt === null && (id === undefined || c.id === id))
  return {
    ...a,
    consults: a.consults.map(c => (c === open ? { ...c, endAt: at } : c)),
    lastAdvice: advice ?? a.lastAdvice,
  }
}

export const isAdvising = (a: Architect) => a.consults.some(c => c.endAt === null)

/** A one-row timeline of consults across `width` cells: ◆ a consult, ━ while it ran. */
export const consultTimeline = (a: Architect, now: number, width: number) => {
  if (a.consults.length === 0 || width < 4) return '─'.repeat(Math.max(0, width))
  const first = a.consults[0]?.at ?? now
  const span = Math.max(1, now - first)
  const cells = Array.from({ length: width }, () => '─')
  for (const c of a.consults) {
    const from = Math.min(width - 1, Math.floor(((c.at - first) / span) * (width - 1)))
    const to = Math.min(width - 1, Math.floor((((c.endAt ?? now) - first) / span) * (width - 1)))
    for (let i = from + 1; i <= to; i += 1) cells[i] = '━'
    cells[from] = '◆'
  }
  return cells.join('')
}

export const receiptOf = (t: Turn, o: { durationMs: number; agentsSince: number; costNow: number | null; reason: string }): Receipt => ({
  durationMs: o.durationMs,
  agents: o.agentsSince,
  edits: t.edits,
  errors: t.errors,
  costDelta: o.costNow !== null && t.costAtStart !== null && o.costNow - t.costAtStart >= 0.005 ? o.costNow - t.costAtStart : null,
  reason: o.reason,
})

// ---------------------------------------------------------------- agents and loops

type StepUsage = { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number; output_tokens?: number } | null

/** A card after one of its model requests: its context is the latest step's whole input; output adds up. */
export const applyStep = (c: AgentCard, s: { model: string; usage: StepUsage; stopReason: string | null; at?: number }): AgentCard => {
  const u = s.usage ?? {}
  const ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
  return {
    ...c,
    model: c.model || s.model,
    steps: c.steps + 1,
    ctx: ctx > 0 ? ctx : c.ctx,
    out: c.out + (u.output_tokens ?? 0),
    lastAt: s.at ?? c.lastAt,
    lastStop: s.stopReason,
  }
}

export const noteTool = (c: AgentCard, n: ToolNote): AgentCard => ({ ...c, tools: [...c.tools, n].slice(-3) })

/** A surface module's fault key, `desktop:rail.tsx`, from `hooks/rail.tsx` or `hooks\rail.tsx` alike. */
export const faultKey = (surface: string, module: string) => `${surface}:${module.split(/[\\/]/).pop()}`

/** The first Claude Code release whose `Text` takes `mono`, the surface's monospaced face. */
export const MONO_SINCE = [2, 1, 299] as const

/**
 * Whether the engine a session runs on draws `Text`'s `mono`: its release (`base`, else `version`) is
 * 2.1.299 or later. False when there is no version or it is not spelled as one: the line is then drawn
 * without the face, which only a graphical surface would miss.
 */
export const knowsMono = (v: { version?: string; base?: string } | null | undefined): boolean => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v?.base ?? v?.version ?? '')
  if (!m) return false
  for (let i = 0; i < MONO_SINCE.length; i += 1) {
    const part = Number(m[i + 1])
    if (part !== MONO_SINCE[i]) return part > MONO_SINCE[i]!
  }
  return true
}

/** A card whose agent was resumed after it finished (SendMessage): running again, its clock from its first spawn. */
export const resumeCard = (c: AgentCard): AgentCard => ({ ...c, status: 'running', endedAt: null })

/**
 * Cards brought back with the conversation (a resume, a fork): an agent still running when the old process ended
 * did not outlive it, so its card ends `interrupted` at its last step (its spawn when it took none).
 */
export const endInterrupted = (cards: AgentCard[]): AgentCard[] =>
  cards.map(c => (c.status === 'running' ? { ...c, status: 'interrupted', endedAt: c.lastAt || c.spawnedAt } : c))

/** The agent cards as the engine brings them back from the transcript, which anyone can edit: read, then ended. */
export const restoredCards = (stored: unknown): AgentCard[] =>
  endInterrupted(listOf<unknown>(stored).map(normalizeCard).filter(c => c.id !== ''))

/**
 * A spawned card joins the list. An id already there is that agent resumed: its card runs again
 * where it stands, with its tallies and the new task and model, so no two cards share keys.
 */
export const addCard = (cards: AgentCard[], card: AgentCard): AgentCard[] =>
  cards.some(c => c.id === card.id)
    ? cards.map(c => (c.id === card.id ? resumeCard({ ...c, description: card.description || c.description, model: card.model || c.model }) : c))
    : [...cards, card].slice(-24)

export const stepLoop = (loops: Loop[], id: string, at: number): Loop[] => {
  const found = loops.find(l => l.id === id)
  const next = found
    ? loops.map(l => (l === found ? { ...l, steps: l.steps + 1, lastAt: at } : l))
    : [...loops, { id, steps: 1, firstAt: at, lastAt: at, isDone: false }]
  return next.slice(-60)
}

export const LOOP_ACTIVE_MS = 15_000
export const isLoopActive = (l: Loop, now: number) => !l.isDone && now - l.lastAt < LOOP_ACTIVE_MS

/** Swimlane geometry: each agent's bar on one shared axis from the first spawn to now. */
export const lanes = (cards: AgentCard[], now: number, width: number) => {
  const start = Math.min(...cards.map(c => c.spawnedAt).filter(n => n > 0), now)
  const span = Math.max(1, now - start)
  return cards.map(c => {
    const from = Math.floor(((Math.max(c.spawnedAt, start) - start) / span) * width)
    const to = Math.max(from + 1, Math.ceil((((c.endedAt ?? now) - start) / span) * width))
    return { id: c.id, before: Math.min(from, width), bar: Math.min(to, width) - Math.min(from, width), after: width - Math.min(to, width) }
  })
}

// ---------------------------------------------------------------- layout

// ---------------------------------------------------------------- prompt cache


/** A `promptCache` reading kept as reported; none leaves the cache as it was. */
export const cacheFromReading = (
  c: Cache,
  p: { expiresAt?: number; ttl: '5m' | '1h'; recacheTokens?: number } | undefined,
): Cache =>
  p
    ? {
        ...c,
        isKnown: true,
        expiresAt: p.expiresAt ?? null,
        ttl: p.ttl,
        recacheTokens: p.recacheTokens ?? null,
      }
    : c

/** One main-loop response's input added in: what it read from the cache, wrote to it, and sent uncached. */
export const cacheAfterStep = (
  c: Cache,
  u: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number },
): Cache => {
  const last = { read: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0, fresh: u.input_tokens ?? 0 }
  return { ...c, last, total: { read: c.total.read + last.read, write: c.total.write + last.write, fresh: c.total.fresh + last.fresh } }
}

/** The share of input read from the cache, as a whole percentage; null with no input. */
export const hitPct = (x: { read: number; write: number; fresh: number }) => {
  const all = x.read + x.write + x.fresh
  return all > 0 ? Math.round((x.read / all) * 100) : null
}


/** How many log lines fit: what the other panels leave, never fewer than 4 nor more than the 60 kept. */
export const logRows = (bodyRows: number, used: number) => Math.max(4, Math.min(60, bodyRows - used - 3))

/** The cells a string takes in a terminal: one per character. */
export const cellWidth = (s: string) => [...s].length

/**
 * How many pieces of a line fit in `room` cells, in order from the start: each piece is `lead` extra cells
 * then `width`, and pieces sit `gap` cells apart. The rest are left out.
 */
export const piecesThatFit = (pieces: readonly { width: number; lead?: number }[], room: number, gap: number) => {
  let used = 0
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i]!
    const next = used + (i > 0 ? gap : 0) + (p.lead ?? 0) + p.width
    if (next > room) return i
    used = next
  }
  return pieces.length
}

/**
 * How many marks (■ ✗ ● ○ ✓) a row of `cells` columns holds. A terminal draws each mark in one
 * cell; a graphical surface draws them wider (■ measured about 1.4 cells on the desktop app), so
 * there a row holds fewer and its newest marks still show.
 */
export const marksIn = (cells: number, isTerminal: boolean) => (isTerminal ? cells : Math.floor(cells / 1.5))

/** A card's title row: the task in the agent's own words, the type only when there is none. */
export const cardTitle = (c: AgentCard) => c.description || c.type

/**
 * What a turn's opening text was, for the log: the person's words, or for a turn the engine
 * opened with a tagged message (a subagent's hand-back, a task notification), that message's kind.
 */
export const promptLine = (text: string): { who: string; text: string } => {
  const tag = /^\s*<([a-z][\w-]*)/i.exec(text)?.[1]
  if (!tag) return { who: 'you', text: shorten(text, 70) }
  const inner = (name: string) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text)?.[1]?.trim()
  // A slash command you typed (`/retro`, `/reload-plugins`) arrives wrapped in tags: name it, it is yours.
  const command = inner('command-name')
  if (command) {
    const args = inner('command-args')
    return { who: 'you', text: shorten(`${command.startsWith('/') ? command : `/${command}`}${args ? ` ${args}` : ''}`, 70) }
  }
  // Anything else the engine injects says what it is in its summary, when it has one.
  const from = /\bfrom="([^"]+)"/.exec(text)?.[1]
  const summary = inner('summary')?.split('\n')[0]
  return { who: 'engine', text: shorten(`${tag.replace(/[-_]/g, ' ')}${from ? ` from ${from.slice(0, 8)}` : ''}${summary ? `: ${summary}` : ''}`, 70) }
}

/**
 * A subagent's hand-back message: who sent it and the first line of what it said. The report
 * follows a framing header in the message; without one, the first line after the opening tag.
 */
export const handbackOf = (text: string): { from: string; body: string } | null => {
  const from = /^\s*<agent-message\s+from="([^"]+)"/.exec(text)?.[1]
  if (!from) return null
  const afterHeader = text.split(/The report follows:\s*\n/)[1]
  const rest = afterHeader ?? text.replace(/^\s*<agent-message[^>]*>/, '')
  const body =
    rest
      .split('\n')
      .map(l => l.trim())
      .find(l => l && !l.startsWith('[') && !l.startsWith('<') && !l.startsWith('</')) ?? ''
  return body ? { from, body } : null
}

/** The advice line a pane shows for a report: its first real line, credentials masked, markdown markers stripped, cut to 160. */
export const adviceLine = (report: string) => {
  const first = redact(report).split('\n').map(l => l.trim()).find(l => l && !l.startsWith('[') && !l.startsWith('<')) ?? ''
  return shorten(first.replace(/\*\*|__/g, '').replace(/^[#>*\s-]+/, ''), 160)
}

export const elapsedOf = (c: AgentCard, now: number) => (c.endedAt ?? now) - c.spawnedAt

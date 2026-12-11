export type Moment = 'before a plan' | 'error repeats' | 'before done'

export type Bucket = 'file' | 'shell' | 'other'

/** rule: settings allowed it. ask: put to the decider, outcome pending. cleared: asked, then ran. deny: refused. */
export type Verdict = 'rule' | 'ask' | 'cleared' | 'deny'

export type Main = {
  model: string
  effort: string
  mode: string
  steps: number
  isRunning: boolean
  /** The main loop's last answered request: time to its first piece of response. Null until one is
   *  measured, absent in older state; a `tokPerS` kept by 0.5.0 and earlier is ignored. */
  speed?: { ttftMs: number } | null
  /** The `advisorModel` setting, read at session start and at each turn's end; null when none is set. */
  advisorModel?: string | null
}

/** The main conversation's prompt cache: `session.measure`'s `promptCache` and each main-loop response's usage. */
export type Cache = {
  /** Whether the engine has reported a prompt cache at all. */
  isKnown: boolean
  /** When the cache expires unless a request reads it first, ms since the epoch; null when nothing is cached. */
  expiresAt: number | null
  ttl: '5m' | '1h' | null
  /** The tokens the next request writes again if the cache is cold; null when unknown. */
  recacheTokens: number | null
  /** The last main-loop response's input: read from the cache, written to it, sent uncached. */
  last: { read: number; write: number; fresh: number } | null
  /** The same, summed over the session. */
  total: { read: number; write: number; fresh: number }
}

export type Usage = {
  pct: number | null
  tokens: number | null
  window: number
  /** The compaction window (`autoCompactWindow`, or the host's own) the host measures context against, when auto-compaction
   *  is on and the window is smaller than the model's; null when none is set or none could be read. */
  compactWindow: number | null
  /** The model window `compactWindow` was read for, so a model switch reads it again; 0 = not read yet. */
  compactFor: number
  /** Reads for this model window that came back with no breakdown or failed; it stops asking at 3. */
  compactMisses: number
  /** Where an auto-compaction was seen to run (its `tokensBefore`), by model window; kept across sessions in `$.store`.
   *  The host's reported threshold can sit far above it (2.1.339: 967K reported, compacting at 365K). */
  compactSeen: Record<string, number>
  costUsd: number | null
  /** `resetsAt`: when the window resets, in ms since the epoch; null when the API gave no time,
   *  absent in state saved before it was kept. */
  limits: { kind: string; pct: number; resetsAt?: number | null }[]
  compactions: number
  lastCompactAt: number | null
  /** `compactions` counts main-loop requests that found the context emptied (afterFillRead), not
   *  session.compact calls, which Claude Code's built-in guard keeps from user plugins. */
  isCompactEstimate: boolean
  /** session.compact has reached Flightdeck: from then on the count is that hook's alone. */
  isCompactHooked: boolean
  /** A main-loop response has come back since the context last started over (a new session, a /clear,
   *  a compaction), so `$.session.usage()` reports a fill until the next compaction. */
  hasFill: boolean
}

export type Consult = { id: string; at: number; endAt: number | null; moment: Moment; via: string }

export type Architect = { consults: Consult[]; ids: string[]; seen: string[]; lastAdvice: string }

export type Check = {
  id: string
  tool: string
  bucket: Bucket
  verdict: Verdict
  inSubagent: boolean
  detail: string
  at: number
}

export type Tally = { rule: number; ask: number; cleared: number; deny: number }

export type Gate = { recent: Check[]; totals: Record<Bucket, Tally> }

export type ToolNote = { tool: string; text: string; isError: boolean }

export type AgentCard = {
  id: string
  type: string
  model: string
  description: string
  status: string
  spawnedAt: number
  endedAt: number | null
  /** The agent's context now: input + cache read + cache write of its latest step. */
  ctx: number
  /** Output tokens summed over its steps. */
  out: number
  steps: number
  /** When its latest step ended, ms since the epoch; 0 before its first (and in state older than 0.6.2-jw.51). */
  lastAt: number
  lastStop: string | null
  tools: ToolNote[]
  answer: string
}

/** A model loop whose id matches no card: a workflow agent, a compaction or a memory fork. */
export type Loop = { id: string; steps: number; firstAt: number; lastAt: number; isDone: boolean }

export type LogLine = {
  at: number
  who: string
  text: string
  agentId: string | null
  /** tool: a call that ran and is neither an edit nor an error, drawn dim. */
  kind: 'info' | 'error' | 'consult' | 'done' | 'tool'
}

/** A shell command or monitor running in the background, from its start to its notification. */
export type Background = {
  id: string
  kind: 'shell' | 'monitor'
  label: string
  /** The agent that started it; null for the main loop. Stopping that agent ends it. */
  owner: string | null
  startAt: number
  /** A monitor's deadline; null for a shell or a persistent monitor. */
  deadline: number | null
  /** A monitor's events so far. */
  events: number
  /** When it ended, and how (`completed`, `stopped`, …); null and '' while it runs. Kept after it ends. */
  endAt: number | null
  end: string
}

export type Turn = {
  edits: number
  errorStreak: number
  errors: number
  isReviewing: boolean
  startedAt: number
  costAtStart: number | null
}

export type Receipt = {
  durationMs: number
  agents: number
  edits: number
  errors: number
  costDelta: number | null
  reason: string
}

export type Layout = 'auto' | 'compact' | 'wide' | 'mini'

export type View = { expanded: string | null; gateOpen: Bucket | null; layout: Layout | null }

export type Roster = { architectTypes: string[] }

declare module 'claude-code' {
  interface PluginState {
    'flightdeck': {
      meta: { schemaVersion: number }
      main: Main
      usage: Usage
      cache: Cache
      architect: Architect
      gate: Gate
      agents: AgentCard[]
      loops: Loop[]
      background: Background[]
      log: LogLine[]
      turn: Turn
      receipt: Receipt | null
      view: View
      roster: Roster
    }
  }
}

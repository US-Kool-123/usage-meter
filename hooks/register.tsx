import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register, SessionMeasureInput } from 'claude-code'

import type { Limit, Meter, Sample } from '../types'

const meter = atom({ plugin: 'usage-meter', key: 'meter' } as const, {
  limits: [],
  contextWindow: 200_000,
} as Meter)
const draftChars = atom({ plugin: 'usage-meter', key: 'draftChars' } as const, 0)
const samples = atom({ plugin: 'usage-meter', key: 'samples' } as const, [] as Sample[])
const isHidden = atom({ plugin: 'usage-meter', key: 'isHidden' } as const, false)

const LABELS: Record<string, string> = {
  five_hour: '5h',
  seven_day: 'Week',
  spend_limit: 'Spend',
}

const BAR = 12

function bar(percent: number): string {
  const filled = Math.max(0, Math.min(BAR, Math.round((percent / 100) * BAR)))
  return '█'.repeat(filled) + '░'.repeat(BAR - filled)
}

function color(percent: number): string {
  return percent >= 90 ? 'red' : percent >= 70 ? 'yellow' : 'green'
}

function untilReset(resetsAt: string | undefined, now: number): string {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt) - now
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return ` · resets ${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return ` · resets ${hours}h${String(minutes % 60).padStart(2, '0')}m`
  return ` · resets ${Math.round(hours / 24)}d`
}

function kTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n)
}

const fiveHour = (limits: Limit[]) => limits.find(l => l.kind === 'five_hour')

/**
 * Points of the 5-hour window the next prompt is likely to take: the recent
 * cost per 1k context tokens, applied to the context the next prompt re-sends
 * plus the draft. Falls back to the plain recent average.
 */
function estimate(list: Sample[], contextTokens: number, draftTokens: number): number | undefined {
  const recent = list.slice(-8)
  if (recent.length === 0) return undefined
  const points = recent.reduce((n, s) => n + s.points, 0)
  const tokens = recent.reduce((n, s) => n + s.contextTokens, 0)
  if (tokens <= 0 || contextTokens <= 0) return points / recent.length
  return (points / tokens) * (contextTokens + draftTokens)
}

function take($: Engine, e: Pick<SessionMeasureInput, 'context' | 'rateLimits'>) {
  return update($, meter, old => ({
    limits: e.rateLimits.length > 0 ? e.rateLimits.map(l => ({ ...l })) : old.limits,
    contextTokens: e.context.tokens ?? old.contextTokens,
    contextWindow: e.context.window,
  }))
}

export const register: Register = on => {
  let startPercent: number | undefined

  on('session.start', async ($, e, next) => {
    const usage = await $.session.usage()
    await take($, usage)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await take($, e)
    return next(e)
  })

  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    const chars = Math.round(box.text.length / 20) * 20
    if (chars !== (await read($, draftChars))) await update($, draftChars, () => chars)
    return box
  })

  on('prompt.change', async ($, e, next) => {
    await update($, draftChars, () => e.text.length)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    startPercent = fiveHour((await read($, meter)).limits)?.percentUsed
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const usage = await $.session.usage()
    await take($, usage)
    const after = fiveHour(usage.rateLimits)?.percentUsed
    if (startPercent !== undefined && after !== undefined && after >= startPercent) {
      const sample: Sample = { points: after - startPercent, contextTokens: usage.context.tokens ?? 0 }
      await update($, samples, list => [...list.slice(-19), sample])
    }
    startPercent = undefined
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, isHidden))) return next(e)

    const m = await read($, meter)
    const { Box, Button, Text } = $.ui.resolve(e)
    const now = await $.clock.now()

    const draftTokens = Math.ceil((await read($, draftChars)) / 4)
    const contextTokens = m.contextTokens ?? 0
    const est = estimate(await read($, samples), contextTokens, draftTokens)
    const five = fiveHour(m.limits)

    let estimateText: string
    if (m.limits.length === 0) {
      estimateText = 'Limits appear after the first reply (subscription plans only).'
    } else if (est === undefined) {
      estimateText = 'Next prompt: estimate after your first prompt here.'
    } else {
      const left = five ? Math.max(0, 100 - five.percentUsed) : undefined
      const prompts = left !== undefined && est > 0.05 ? ` · ~${Math.floor(left / est)} like it left` : ''
      estimateText = `Next prompt ≈ ${est < 0.1 ? '<0.1' : est.toFixed(1)}% of 5h${prompts}`
    }

    return (
      <Box flexDirection="column">
        {m.limits.map(l => (
          <Box key={l.kind}>
            <Text>{(LABELS[l.kind] ?? l.kind).padEnd(6)}</Text>
            <Text color={color(l.percentUsed)}>{bar(l.percentUsed)}</Text>
            <Text>
              {' '}
              {Math.round(l.percentUsed)}% used · {Math.max(0, Math.round(100 - l.percentUsed))}% left
            </Text>
            <Text dimColor>{untilReset(l.resetsAt, now)}</Text>
          </Box>
        ))}
        <Box>
          <Text dimColor>
            {estimateText} (context {kTokens(contextTokens)}/{kTokens(m.contextWindow)} + draft ~{kTokens(draftTokens)} tokens){' '}
          </Text>
          <Button key="hide" label="Hide" onPress={() => update($, isHidden, () => true)} />
        </Box>
      </Box>
    )
  })
}

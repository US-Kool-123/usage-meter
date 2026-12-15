import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usage-meter',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const usage = (five: number) => ({
  startedAt: 0,
  context: { tokens: 20_000, window: 200_000, percent: 10 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: five, resetsAt: '2099-01-01T00:00:00Z' },
    { kind: 'seven_day', percentUsed: 40 },
  ],
})

test('shows limits and learns the next prompt estimate', async ($, on) => {
  let five = 30
  on('session.usage', () => ({ value: usage(five) }))
  on('clock.now', () => ({ value: Date.parse('2098-12-31T22:00:00Z') }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.complete', (_, e) => ({ text: (e as { answer: string }).answer }) as never)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  let ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /30% used/ }))?.text).toContain('70% left')
  expect((await ui.find({ type: 'Text', text: /40% used/ }))?.text).toContain('60% left')
  expect((await ui.find({ type: 'Text', text: /after your first prompt/ })) !== undefined).toBe(true)
  await ui.unmount()

  await $.prompt.submit({ text: 'hello' } as never)
  five = 32
  await $.turn.complete({ answer: 'hi', reason: 'answer' } as never)

  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const est = await ui.find({ type: 'Text', text: /Next prompt/ })
  expect(est?.text).toContain('2.0% of 5h')
  expect(est?.text).toContain('~34 like it left')
  await ui.unmount()
})

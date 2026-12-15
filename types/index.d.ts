export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type Meter = {
  limits: Limit[]
  contextTokens?: number
  contextWindow: number
}

/** One finished turn: how many points of the 5-hour window it took, and its context size. */
export type Sample = { points: number; contextTokens: number }

declare module 'claude-code' {
  interface PluginState {
    'usage-meter': {
      meter: Meter
      draftChars: number
      samples: Sample[]
      isHidden: boolean
    }
  }
}

# usage-meter

Shows your Claude plan's usage limits in a row above the prompt: a bar for the 5-hour window and the weekly window, the percent used and left, and when each resets. Below the bars it estimates how much of the 5-hour window your next prompt will take, learned from what your recent prompts in this session actually cost, scaled by the context the next prompt re-sends plus what you have typed so far. The estimate is a guide, not a guarantee: tool-heavy turns cost more than chat turns.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-meter --marketplace US-Kool-123/usage-meter
```

Answer `y` to add the marketplace, then pick a scope. From a shell instead:

```
claude plugin install usage-meter --marketplace US-Kool-123/usage-meter
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `US-Kool-123/usage-meter`, then Add plugin.

# Log

## 2026-12-18

| Run    | Cost      | Sentences | Caught "Incredible as it may seem"? |
| ------ | --------- | --------- | ----------------------------------- |
| 1 (v1) | $0.002450 | 5         | Yes                                 |
| 2      |           |           |                                     |
| 3      |           |           |                                     |

### Run 1 (v1)

```sh
pnpm tsx scripts/explain-cli.ts incredible "Incredible as it may seem, she has no formal art training."
```

> **Incredible** here means "hard to believe" (literally _not credible_). The structure "Incredible as it may seem, ..." means "Although it's hard to believe, ...", and it introduces a surprising fact.
>
> This is a fairly formal, fixed pattern (adjective + _as it may seem_), but the word is much more common in everyday English to mean "amazing" or "wonderful," like _an incredible view_ or _an incredible meal_.
>
> **Memory tip:** Think _in-credible_ = "can't be believed." Try the pattern with other words too: _Strange as it may seem..._, _Surprising as it may sound..._

Cost: $0.002450

### Milestone 1: summary

| Prompt                | Cost per call | Caught the construction | Stayed within length |
| --------------------- | ------------- | ----------------------- | -------------------- |
| Baseline (no system)  | ~$0.006       | n/a                     | n/a (essay-length)   |
| v1 (3-sentence limit) | $0.0024       | 2/3                     | 0/3 (4-5 sentences)  |
| v2 (5-sentence limit) | $0.0024       | 3/3                     | 0/3 (6-7 sentences)  |

Takeaways:

- The system prompt cut cost by about 60% compared with the baseline.
- Content rules work. Numeric length limits don't: both versions ran 1-2 sentences over.
- Keeping v2.

## 2026-12-19

### Milestone 3: done

- The web UI shows the explanation card as it streams in.
- Each explained word is saved to the deck with its token counts and cost.

Problem: explaining the same word twice saves a duplicate row in the deck.

Next (M4): give Claude a `lookup_word` tool so it can check the deck before explaining a word again.

### Milestone 4: done

Milestone 4: agent loop works (lookup_word → tool_result → card with seenBefore).
Cost 3388 in / 414 out = $0.0109 vs $0.0044 (2.5×): history resent each turn + bulky tool result.
Next: trim tool result, then compare tool vs prefetch.

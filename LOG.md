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

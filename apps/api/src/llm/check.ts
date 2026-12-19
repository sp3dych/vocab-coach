import type { Explanation } from "@vocab-coach/shared";

// apps/api/src/llm/checks.ts
export function checkCard(card: Explanation, word: string): string[] {
  const warnings: string[] = [];

  if (!card.example.toLowerCase().includes(word.toLowerCase())) {
    warnings.push(`example does not contain "${word}"`);
  }

  return warnings;
}

import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from process.env

const model = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

const PRICES: Record<string, { input: number; output: number }> = {
    'claude-sonnet-5-5': { input: 2, output: 10 },
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
}

export function getCost(message: Anthropic.Message): number {
    const price = PRICES[message.model];
    if (!price) {
        throw new Error(`Unknown model: ${model}`);
    }

    const { input_tokens: inputTokens, output_tokens: outputTokens } = message.usage;

    return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

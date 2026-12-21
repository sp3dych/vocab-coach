import 'dotenv/config';

import { explanationStream } from '../apps/api/src/llm/explain';
import { getTurnsCost } from '../apps/api/src/llm/cost';
const [word, sentence] = process.argv.slice(2);

if (!word || !sentence) {
  console.error('Usage: ts-node scripts/explain-cli.ts <word> <sentence>');
  process.exit(1);
}

// const { card, response } = await explainWord(word, sentence);
// const message = getMessage(response);
// const cost = getCost(response);

// console.log(`Explanation for "${word}" in the context of "${sentence}":`);
// console.log(JSON.stringify(card, null, 2));
// console.log(`Full message from the model:`);
// console.log(message);
// console.log(`Cost: $${cost.toFixed(6)}`);
// console.log('Usage');
// console.log(response.usage);

const started = Date.now();
let firstPartialAt: number | null = null;

const toolCalls: string[] = [];

const { card, turns } = await explanationStream(word, sentence, {
  onPartial: (partial) => {
    firstPartialAt ??= Date.now();
    console.clear();
    console.dir(partial, { depth: null }); // watch the card grow
  },
  onTool: (tool, input) => toolCalls.push(`${tool}(${JSON.stringify(input)})`),
});

console.log('\nFinal card:', card);
console.log(`tool calls: ${toolCalls.join(', ') || 'none'}`);
console.log(`first partial: ${firstPartialAt! - started} ms, total: ${Date.now() - started} ms`);
console.log(`turns: ${turns.length}, cost: $${getTurnsCost(turns).toFixed(6)}`);

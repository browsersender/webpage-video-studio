#!/usr/bin/env node
/**
 * CLI for the SEO Universal Writer.
 *   node cli.mjs --type article --topic "roof repair dallas" --keywords "roof repair dallas" --words 900
 *   node cli.mjs --type social --topic "spring AC tune-up" --platforms twitter,linkedin
 * Flags: --type --topic --keywords --words --city --client --industry --url --platforms
 *        --pipeline (premium scope/write/audit/revise) --model gemini|openai|anthropic|ollama --json
 */
import { generate } from './index.mjs';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.topic) {
  console.error('Usage: node cli.mjs --type article --topic "..." [--keywords "..."] [--words 900] [--pipeline] [--model gemini]');
  process.exit(1);
}

const config = {
  ...(args.keywords ? { keywords: args.keywords } : {}),
  ...(args.words ? { wordCount: Number(args.words) } : {}),
  ...(args.city ? { city: args.city } : {}),
  ...(args.client ? { clientName: args.client } : {}),
  ...(args.industry ? { clientIndustry: args.industry } : {}),
  ...(args.url ? { targetUrl: args.url } : {}),
  ...(args.platforms ? { platforms: String(args.platforms).split(',') } : {}),
  ...(args.pipeline ? { pipeline: true } : {}),
};

try {
  const result = await generate({
    type: args.type || 'article',
    topic: args.topic,
    config,
    ...(args.model ? { model: args.model } : {}),
  });
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(result.content);
    console.error(`\n[model=${result.model} score=${result.score} saved=${result.trainingId || 'no'}]`);
  }
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exit(1);
}

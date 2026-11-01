#!/usr/bin/env node
/**
 * CLI for the SEO Universal Writer.
 *   node cli.mjs --type article --topic "roof repair dallas" --keywords "roof repair dallas" --words 900
 *   node cli.mjs --type social --topic "spring AC tune-up" --platforms twitter,linkedin
 *   node cli.mjs --type pbn --topic "..." --platform pbn --url https://client.com --anchor "roof repair dallas"
 * Flags: --type --topic --keywords --words --city --client --industry --url --platforms
 *        --platform (single target for typed content, e.g. gbp, pbn, quora, google-doc, pinterest)
 *        --anchor (link anchor text for --url) --persona --tone --brand-voice --cta
 *        --style "rule one; rule two" --source "text" | --source-file path
 *        --pipeline (premium scope/write/audit/revise) --model gemini|openai|anthropic|ollama --json
 */
import { readFileSync } from 'node:fs';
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

let sourceContent = typeof args.source === 'string' ? args.source : undefined;
if (args['source-file']) {
  try {
    sourceContent = readFileSync(String(args['source-file']), 'utf8');
  } catch (e) {
    console.error(`Error: cannot read --source-file: ${e.message}`);
    process.exit(1);
  }
}
const styleRules = typeof args.style === 'string'
  ? args.style.split(';').map(s => s.trim()).filter(Boolean)
  : [];

const config = {
  ...(args.keywords ? { keywords: args.keywords } : {}),
  ...(args.words ? { wordCount: Number(args.words) } : {}),
  ...(args.city ? { city: args.city } : {}),
  ...(args.client ? { clientName: args.client } : {}),
  ...(args.industry ? { clientIndustry: args.industry } : {}),
  ...(args.url ? { targetUrl: args.url } : {}),
  ...(typeof args.anchor === 'string' ? { linkAnchor: args.anchor } : {}),
  ...(typeof args.platform === 'string' ? { platform: args.platform } : {}),
  ...(args.platforms ? { platforms: String(args.platforms).split(',') } : {}),
  ...(typeof args.persona === 'string' ? { persona: args.persona } : {}),
  ...(typeof args.tone === 'string' ? { tone: args.tone } : {}),
  ...(typeof args['brand-voice'] === 'string' ? { brandVoice: args['brand-voice'] } : {}),
  ...(typeof args.cta === 'string' ? { cta: args.cta } : {}),
  ...(styleRules.length ? { styleRules } : {}),
  ...(sourceContent ? { sourceContent } : {}),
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

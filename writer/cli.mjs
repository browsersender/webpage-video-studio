#!/usr/bin/env node
/** CLI for generation and read-only content audits. */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import internalLinks from './lib/internal-links.cjs';
import { analyzeZones, auditContent, generate } from './index.mjs';
import { normalizeBrief } from './lib/content-audit.mjs';

const HELP = `SEO Universal Writer

Usage:
  node cli.mjs --type article --topic "..." [generation options]
  node cli.mjs --audit --type article --topic "..." --source-file page.md [audit options]
  node cli.mjs --zones --source-file page.md [--page-url https://example.com/page/] [--json]
  node cli.mjs link-plan <inventory.json> <built-site-dir> <report.json>
  node cli.mjs visibility --keyword "roof repair" --city "Dallas, TX" [--capture report.json] [--brand "Name"]
  node cli.mjs visibility --plan plan.json [--dry-run] [--save captures.json] | --from captures.json
  node cli.mjs local <dossier|draft|check|render|fetch|grep|proof> ...   (run "local help")

Modes:
  (default)             Generate content with generate().
  --audit               Audit supplied content with auditContent(); does not rewrite it.
  --zones               Inspect visible copy, opening and first links locally. No model call.
  --page-url <url>      Resolve links against this page's own address.
  link-plan             Plan internal links from a local site inventory and built HTML. No model calls.
  visibility            Report AI Overview mentions, citations and organic rank for one search or a
                        repeated batch across cities. See visibility --help.
  local                 Research neighborhood guides from public records with cited, hashed sources.
  --pipeline [true]     Explicitly enable scope/write/audit/revise/re-audit for typed content.
                        Omit it (or pass false) to avoid those extra model calls. Social rejects it.

Audit inputs:
  --brief-file <path>   Read a JSON audit brief into config.brief.
  --source <text>       Content to audit (required with --audit unless --source-file is used).
  --source-file <path>  Read generation source or required audit content from a file.

Generation and shared options:
  --type <type>         Content type; defaults to article.
  --topic <text>        Required topic or intent label for writing and auditing.
  --keywords <text>     Target keyword text.
  --words <number>      Requested word count.
  --city <text>         City or location.
  --client <text>       Client name.
  --industry <text>     Client industry.
  --url <url>           Target URL.
  --platform <name>     One typed-content platform (for example gbp or pbn).
  --platforms <list>    Comma-separated social platforms.
  --anchor <text>       Link anchor for --url.
  --persona <text>      Writer persona.
  --tone <text>         Tone instruction.
  --brand-voice <text>  Brand voice instruction.
  --cta <text>          Call to action.
  --style <rules>       Semicolon-separated style rules.
  --model <provider>    gemini | openai | anthropic | ollama.
  --json                Print the complete result as JSON.
  --help, -h            Show this help and exit successfully.

Examples:
  node cli.mjs --type article --topic "synthetic roof inspection" --brief-file docs/audit-brief.example.json
  node cli.mjs --audit --topic "synthetic roof inspection" --brief-file docs/audit-brief.example.json --source-file page.md
  node cli.mjs --audit --topic "synthetic roof inspection" --source "# Synthetic page" --json

Exit codes:
  0  Valid normalized result, including results with findings.
  1  Input or runtime failure that prevented a result.
  2  Audit returned REVIEW_REQUIRED; inspect the printed diagnostics.`;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') {
      out.help = true;
      continue;
    }
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

function isExplicitTrue(value) {
  return value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
}

function readUtf8Flag(args, flag) {
  const value = args[flag];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`--${flag} requires a file path`);
  }
  try {
    return readFileSync(value, 'utf8');
  } catch (error) {
    throw new Error(`cannot read --${flag}: ${error.message}`);
  }
}

function readBrief(args) {
  const text = readUtf8Flag(args, 'brief-file');
  if (text === undefined) return undefined;
  let brief;
  try {
    brief = JSON.parse(text);
  } catch (error) {
    throw new Error(`cannot parse --brief-file as JSON: ${error.message}`);
  }
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) {
    throw new Error('--brief-file must contain a JSON object');
  }
  return brief;
}

function compact(value, max = 220) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function labelOf(item, fallback) {
  if (typeof item === 'string') return compact(item);
  return compact(item?.heading || item?.title || item?.name || item?.sectionId || item?.id || fallback);
}

function renderCounts(counts, findings) {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) {
    return `findings=${findings.length}`;
  }
  const parts = Object.entries(counts).map(([key, value]) => {
    const rendered = value && typeof value === 'object' ? JSON.stringify(value) : String(value);
    return `${key}=${rendered}`;
  });
  return parts.length ? parts.join(', ') : `findings=${findings.length}`;
}

function renderZones(zones) {
  console.log(`Zone 1 (2×) · ${zones.zone1.characters} of ${zones.characters} characters\n${zones.zone1.text}`);
  console.log(`Body (1×) · ${zones.body.characters} characters · ${zones.sections.length} sections`);
  if (zones.underBuilt) console.log('Short commercial page. Check whether a useful answer is missing.');
  for (const link of zones.links) {
    console.log(`- ${link.target} · ${link.anchor || '(empty anchor)'} · ${link.placement} · ${link.mentions} link(s)${link.matchesRoot === false ? ' · expected ' + link.expected : ''}`);
  }
}

function renderAudit(result) {
  const audit = result?.audit || {};
  const findings = audit.zones?.reviewOrder.map(item => audit.findings.find(f => f.id === item.id)) ?? audit.findings ?? [];
  const sections = Array.isArray(audit.sections) ? audit.sections : [];
  const factRequests = Array.isArray(audit.factRequests) ? audit.factRequests : [];
  const warnings = Array.isArray(audit.validationWarnings) ? audit.validationWarnings : [];

  console.log(`Audit status: ${compact(audit.status || 'UNKNOWN')}`);
  console.log(`Counts: ${renderCounts(audit.counts, findings)}`);
  if (audit.zones) {
    const { zone1, body, weightedFindings, unmapped } = audit.zones;
    console.log(`Zone 1 (2×) · ${zone1.characters} characters. Body (1×) · ${body.characters}. Weighted findings · ${weightedFindings}. Unplaced · ${unmapped}.`);
  }

  console.log('\nSections:');
  if (!sections.length) console.log('- none reported');
  sections.forEach((section, index) => {
    const label = labelOf(section, `section-${index + 1}`);
    const status = typeof section === 'object'
      ? compact(section.status || section.verdict || section.disposition || section.summary || section.assessment)
      : '';
    console.log(`- ${label}${status ? ` — ${status}` : ''}`);
  });

  console.log('\nFindings:');
  if (!findings.length) console.log('- none');
  findings.forEach((finding, index) => {
    const severity = compact(finding?.severity || 'UNSPECIFIED');
    const section = compact(finding?.sectionId || 'page');
    const criterion = compact(finding?.criterion || finding?.id || `finding-${index + 1}`);
    console.log(`- [${severity}] ${section} / ${criterion}: ${compact(finding?.problem || 'No problem text supplied.')}`);
    if (finding?.excerpt) console.log(`  Excerpt: ${compact(finding.excerpt)}`);
    if (finding?.fix) console.log(`  Fix: ${compact(finding.fix)}`);
  });

  console.log('\nMissing facts:');
  if (!factRequests.length) console.log('- none');
  factRequests.forEach((request, index) => {
    const label = typeof request === 'object'
      ? compact(request.question || request.request || request.id || `fact-${index + 1}`)
      : labelOf(request, `fact-${index + 1}`);
    const detail = typeof request === 'object' ? compact(request.reason || request.problem || request.text) : '';
    console.log(`- ${label}${detail && detail !== label ? ` — ${detail}` : ''}`);
  });

  if (warnings.length) {
    console.log('\nValidation warnings:');
    warnings.forEach((warning) => console.log(`- ${compact(warning)}`));
  }
}

function buildConfig(args, brief) {
  const styleRules = typeof args.style === 'string'
    ? args.style.split(';').map((value) => value.trim()).filter(Boolean)
    : [];
  return {
    ...(args.keywords ? { keywords: args.keywords } : {}),
    ...(args.words ? { wordCount: Number(args.words) } : {}),
    ...(args.city ? { city: args.city } : {}),
    ...(args.client ? { clientName: args.client } : {}),
    ...(args.industry ? { clientIndustry: args.industry } : {}),
    ...(args.url ? { targetUrl: args.url } : {}),
    ...(typeof args['page-url'] === 'string' ? { pageUrl: args['page-url'] } : {}),
    ...(typeof args.anchor === 'string' ? { linkAnchor: args.anchor } : {}),
    ...(typeof args.platform === 'string' ? { platform: args.platform } : {}),
    ...(args.platforms ? { platforms: String(args.platforms).split(',') } : {}),
    ...(typeof args.persona === 'string' ? { persona: args.persona } : {}),
    ...(typeof args.tone === 'string' ? { tone: args.tone } : {}),
    ...(typeof args['brand-voice'] === 'string' ? { brandVoice: args['brand-voice'] } : {}),
    ...(typeof args.cta === 'string' ? { cta: args.cta } : {}),
    ...(styleRules.length ? { styleRules } : {}),
    ...(brief ? { brief } : {}),
    ...(isExplicitTrue(args.pipeline) ? { pipeline: true } : {}),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }
  const zonesMode = isExplicitTrue(args.zones);
  if (!zonesMode && (typeof args.topic !== 'string' || !args.topic.trim())) {
    throw new Error('missing required --topic (run with --help for usage)');
  }

  const topic = zonesMode ? '' : args.topic.trim();
  const type = args.type || 'article';
  const brief = readBrief(args);
  const sourceFileContent = readUtf8Flag(args, 'source-file');
  const sourceContent = sourceFileContent ?? (typeof args.source === 'string' ? args.source : undefined);
  const config = buildConfig(args, brief);
  const model = typeof args.model === 'string' ? args.model : undefined;
  const auditMode = isExplicitTrue(args.audit);
  if (zonesMode) {
    if (auditMode) throw new Error('Choose --zones for a local check or --audit for a model review.');
    if (!sourceContent?.trim() || sourceContent.length > 200000) throw new Error('--zones requires 1–200000 characters from --source or --source-file');
    const zones = analyzeZones(sourceContent, { brief: normalizeBrief(brief), pageUrl: config.pageUrl });
    return isExplicitTrue(args.json) ? console.log(JSON.stringify({ zones }, null, 2)) : renderZones(zones);
  }

  let result;
  if (auditMode) {
    if (!sourceContent || !sourceContent.trim()) {
      throw new Error('--audit requires non-empty content from --source or --source-file');
    }
    result = await auditContent({ type, topic, config, content: sourceContent, model });
  } else {
    result = await generate({
      type,
      topic,
      config: sourceContent ? { ...config, sourceContent } : config,
      ...(model ? { model } : {}),
    });
  }

  if (isExplicitTrue(args.json)) console.log(JSON.stringify(result, null, 2));
  else if (auditMode) renderAudit(result);
  else {
    console.log(result.content);
    console.error(`\n[model=${result.model} score=${result.score} saved=${result.trainingId || 'no'}]`);
  }

  if (auditMode && result?.audit?.status === 'REVIEW_REQUIRED') {
    console.error('Audit incomplete: REVIEW_REQUIRED; inspect the printed validationWarnings and factRequests');
    process.exitCode = 2;
  }
}

async function entry() {
  if (process.argv[2] === 'visibility') return (await import('./lib/visibility.mjs')).visibilityMain(process.argv.slice(3));
  if (process.argv[2] === 'local') return (await import('./local-cli.mjs')).localMain(process.argv.slice(3));
  if (process.argv[2] !== 'link-plan') return main();
  const [file, siteDir, output, extra] = process.argv.slice(3);
  if (!file || !siteDir || !output || extra) throw new Error('Usage: link-plan <inventory.json> <built-site-dir> <report.json>');
  const inventory = JSON.parse(readFileSync(file, 'utf8'));
  const root = realpathSync(siteDir);
  const readHtml = route => {
    const target = realpathSync(path.resolve(root, '.' + route + 'index.html'));
    const relative = path.relative(root, target);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Route leaves the site root: ${route}`);
    return readFileSync(target, 'utf8');
  };
  const plan = internalLinks.planInternalLinks(inventory, readHtml);
  writeFileSync(output, JSON.stringify({ policy: internalLinks.POLICY, pages: Object.fromEntries(plan) }) + '\n', { flag: 'wx' });
  console.log(`Planned internal links for ${plan.size} pages: ${output}`);
}

entry().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});

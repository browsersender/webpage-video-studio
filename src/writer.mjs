import path from 'node:path';
import { generate, auditContent, analyzeZones } from '../writer/index.mjs';
import { normalizeBrief, validateContent } from '../writer/lib/content-audit.mjs';
import { checkSiblingOverlap } from '../writer/lib/site-memory.mjs';
import { sourceFromZones, normalizePageUrl } from './intake.mjs';
import { hash, id, now } from './store.mjs';
import { DEFAULT_CODEX_MODEL } from './providers/codex.mjs';
import { modelForProvider, resolveRoleProvider } from './providers/text-router.mjs';

function text(value = '', label, limit = 1000) {
  if (typeof value !== 'string' || value.length > limit) throw new Error(`${label} must be text up to ${limit} characters.`);
  return value.trim();
}

function writerInput(input) {
  const topic = text(input.topic, 'Page title', 240);
  if (!topic) throw new Error('Enter a page title or topic.');
  const type = input.type ?? 'article';
  if (!['article', 'blog', 'technical', 'paa'].includes(type)) throw new Error('Choose a supported page format.');
  const config = input.config ?? {};
  if (typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid Writer settings.');
  const wordCount = config.wordCount ?? 800;
  if (!Number.isInteger(wordCount) || wordCount < 1 || wordCount > 8000) throw new Error('Choose a target between 1 and 8,000 words.');
  if ('pipeline' in config && typeof config.pipeline !== 'boolean') throw new Error('Use true or false for the editorial pipeline.');
  return {
    topic, type,
    config: {
      keywords: text(config.keywords, 'Keywords'),
      city: text(config.city, 'City', 200),
      sourceContent: text(config.sourceContent, 'Source notes', 60000),
      wordCount, pipeline: config.pipeline === true, brief: normalizeBrief(config.brief),
    },
  };
}

async function runWriter(action, request, writeText, { providerLabel = 'chatgpt', auditWriteText = null, surgicalRepair = false } = {}) {
  // The CLI can recover from a failed optional edit. The app must never start
  // a later provider call after a quota hold or an uncertain external attempt.
  let failure;
  const wrap = fn => async (_model, prompt, system) => {
    if (failure) throw failure;
    try { return await fn([system, prompt].filter(Boolean).join('\n\n')); }
    catch (error) { failure = error; throw error; }
  };
  const callModel = wrap(writeText);
  const auditCallModel = typeof auditWriteText === 'function' ? wrap(auditWriteText) : null;
  try {
    const run = action === 'generate' ? generate : auditContent;
    const result = await run(request, { callModel, auditCallModel, surgicalRepair, persist: false });
    if (failure) throw failure;
    if (result.content.length > 60000) throw new Error('The page exceeds the 60,000 character editor limit. Reduce the target length.');
    return { ...result, provider: providerLabel };
  } catch (error) { throw failure ?? error; }
}

export function createWriter({ store, queue, providers, settings, reserveLocal, jobForPage }) {
  return async (action, input) => {
    if (action !== 'generate' && (typeof input?.content !== 'string' || !input.content.trim() || input.content.length > 60000)) {
      throw new Error('Add page copy up to 60,000 characters.');
    }
    const url = normalizePageUrl(text(input?.url, 'Page URL', 2048));
    if (action === 'zones') {
      const brief = normalizeBrief(input.config?.brief);
      return { zones: analyzeZones(input.content, { brief, pageUrl: url }) };
    }
    if (!input || typeof input.brandId !== 'string') throw new Error('Choose a saved brand.');
    const brand = store.get('brands', input.brandId);
    if (!brand) throw new Error('Choose a saved brand.');
    const checkVersions = () => {
      if (input.brandRevision !== store.get('brands', brand.id).revision) {
        throw new Error('The brand changed. Refresh and review its details before continuing.');
      }
      if (input.pageId === undefined && input.revision === undefined) return null;
      const page = typeof input.pageId === 'string' && store.get('pages', input.pageId);
      if (!page || page.brandId !== brand.id || page.revision !== input.revision) {
        throw new Error('This page changed or belongs to another brand. Reopen it from Pages before saving.');
      }
      return page;
    };
    checkVersions();
    const draft = writerInput(input);
    if (action !== 'generate') draft.content = input.content;
    if (action === 'generate' || action === 'audit') {
      const config = settings();
      const writeProvider = resolveRoleProvider(config, action === 'audit' ? 'audit' : 'write');
      const auditProvider = resolveRoleProvider(config, 'audit');
      const model = writeProvider === 'codex' ? (config.codexModel || DEFAULT_CODEX_MODEL) : modelForProvider(writeProvider, config);
      const providerLabel = writeProvider === 'codex' ? 'chatgpt' : writeProvider;
      const request = {
        ...draft, clientId: brand.id, model,
        config: { ...draft.config, pageUrl: url, clientName: brand.name, cta: brand.cta },
      };
      await reserveLocal(1024 * 1024);
      checkVersions();
      const siblings = store.list('pages').filter(p => p.brandId === brand.id && p.id !== input.pageId);
      const result = await queue.withWriter(signal => runWriter(
        action,
        request,
        prompt => providers.writeText({
          prompt, signal, settings: config, outputDir: path.join(store.root, 'writer-attempts'),
          topic: draft.topic, action, role: action === 'audit' ? 'audit' : 'write',
        }),
        {
          providerLabel,
          surgicalRepair: config.surgicalRepair === true,
          auditWriteText: action === 'generate' && auditProvider !== writeProvider
            ? prompt => providers.writeText({
                prompt, signal, settings: config, outputDir: path.join(store.root, 'writer-attempts'),
                topic: draft.topic, action: 'audit', role: 'audit',
              })
            : null,
        },
      ));
      if (siblings.length) {
        result.siteMemory = checkSiblingOverlap(result.content, siblings, { pageUrl: url, excludePageId: input.pageId });
      }
      return result;
    }

    // Preserve markup for editing and link checks. Video receives only the
    // extracted source, the same way it does for a page imported from HTML.
    const zones = analyzeZones(draft.content, { brief: draft.config.brief, pageUrl: url });
    const source = sourceFromZones(zones, 'writer', url, draft.topic);
    // Only the extracted copy is shared. Raw markup and the brief
    // determine editorial revisions independently of video identity.
    const validation = validateContent(draft.content, draft.config.brief);
    const bytes = Buffer.byteLength(JSON.stringify({ ...source, writer: draft }));
    await reserveLocal(bytes * 3 + (action === 'video' ? Buffer.byteLength(JSON.stringify(brand)) : 0));
    // Recheck after asynchronous intake. No await between compare, save and pin.
    const previous = checkVersions();
    const duplicate = store.list('pages').find(p => p.brandId === brand.id && p.id !== previous?.id &&
      (source.url ? p.url === source.url : p.sourceHash === source.sourceHash));
    if (duplicate && (previous || hash(duplicate.writer ?? null) !== hash(draft))) {
      throw new Error('A page with this address or copy already exists. Open it in Pages to edit it.');
    }
    let page = previous || duplicate;
    if (!page || page.sourceHash !== source.sourceHash || hash(page.writer ?? null) !== hash(draft)) {
      page = store.version('pages', {
        ...source, id: previous?.id || id(), brandId: brand.id, writer: draft,
        revision: (previous?.revision || 0) + 1, updatedAt: now(),
      });
    }
    if (action === 'save') return { page, validation, zones };
    const job = jobForPage(page);
    // Returning to a saved page must not overwrite a reviewed script, retry
    // a failed or uncertain provider attempt, or start a second media job.
    const queued = job.status === 'draft' && !job.plan && !job.attempts;
    return { page, validation, zones, job: queued ? queue.enqueue(job, 'plan') : job, queued };
  };
}

import { PublicationError, credentialEnvName, mergeDestination } from './shared.mjs';
import { publishYouTube, reconcilePublication } from './youtube.mjs';
import { buildEmbed, publishSite, reconcileSite } from './sites.mjs';

function youtubeReadiness(brand, settings) {
  const job = { brand, brandId: brand?.id, destination: brand?.destination };
  const destination = mergeDestination(job);
  const issues = [];
  if (settings?.publication?.youtube?.apiBase || settings?.publication?.youtube?.uploadBase) issues.push('Remove persisted YouTube endpoint overrides; production origins are fixed and fixture endpoints are dependency-injected.');
  if (typeof destination.channelId !== 'string' || !destination.channelId.trim()) issues.push('Bind an explicit YouTube channel ID.');
  if (!['private', 'unlisted', 'public'].includes(destination.visibility)) issues.push('Choose private, unlisted, or public visibility.');
  let credentialEnv = null;
  try {
    credentialEnv = credentialEnvName({ job, settings, kind: 'youtube' });
    if (!process.env[credentialEnv]) issues.push('The configured YouTube credential environment variable is unavailable.');
  } catch (error) { issues.push(error.message); }
  return { ready: issues.length === 0, channelId: destination.channelId ?? null, visibility: destination.visibility ?? null, credentialEnv, issues };
}

function siteReadiness(brand, settings) {
  const site = brand?.destination?.site ?? brand?.site;
  if (!site?.type) return { ready: false, export: true, directApply: false, issues: ['Bind a site target for direct apply.'] };
  if (site.type === 'squarespace') return { ready: true, export: true, directApply: false, adapter: 'squarespace-export', issues: ['Squarespace public APIs do not support page-content edits.'] };
  if (site.type === 'wordpress' && (site.contentOwner ?? site.editor) === 'oxygen') return { ready: true, export: true, directApply: false, adapter: 'oxygen-export', issues: ['Oxygen-owned builder data has no qualified public content-write interface.'] };
  if (site.type === 'wordpress') {
    const issues = [];
    if (!(site.apiOrigin ?? site.baseUrl) || !site.pageId || !site.pageUrl) issues.push('WordPress direct apply requires apiOrigin, pageId, and pageUrl.');
    if ((site.contentOwner ?? site.editor) !== 'wordpress') issues.push('Qualify WordPress as the canonical page content owner.');
    if (!site.expectedSourceHash && !site.expectedContentHash) issues.push('Capture the expected WordPress raw-content hash.');
    if (!['Bearer', 'Basic'].includes(site.authScheme ?? 'Bearer')) issues.push('WordPress authScheme must be Bearer or Basic.');
    if (site.conditionalWrite?.ownerQualified !== true || site.conditionalWrite?.contract !== 'wvs-companion-v1' || site.conditionalWrite?.pluginVersion !== '1.0.0') {
      issues.push('Direct apply requires the owner-qualified Webpage Video Studio Companion v1.0.0 contract; core Pages REST remains export-only.');
    }
    try {
      const apiOrigin = new URL(site.apiOrigin ?? site.baseUrl).origin;
      const pageOrigin = new URL(site.pageUrl).origin;
      const ownerOrigin = new URL(site.ownerOrigin ?? pageOrigin).origin;
      if (apiOrigin !== pageOrigin || apiOrigin !== ownerOrigin) issues.push('WordPress API, page, and owner origins must match exactly.');
    } catch { issues.push('WordPress API, page, and owner origins must be absolute URLs.'); }
    let credentialEnv = null;
    try {
      credentialEnv = credentialEnvName({ job: { brand, brandId: brand?.id, destination: brand?.destination }, settings, kind: 'site' });
      if (!process.env[credentialEnv]) issues.push('The configured site credential environment variable is unavailable.');
    } catch (error) { issues.push(error.message); }
    return { ready: issues.length === 0, export: true, directApply: issues.length === 0, adapter: 'wordpress-companion-cas', credentialEnv, qualification: 'configuration-only; the authenticated companion route is requalified on action', issues };
  }
  if (site.type === 'static' && site.adapter === 'wildlife') {
    const fingerprint = site.expectedSourceFingerprint ?? {};
    const issues = [];
    if (!site.sourceRoot) issues.push('Wildlife direct apply requires its owner source root.');
    if (!(fingerprint.registrySha256 ?? site.expectedSourceHash)) issues.push('Capture the expected Wildlife registry hash.');
    if (!(fingerprint.generatorSha256 ?? site.expectedGeneratorHash)) issues.push('Capture the expected Wildlife generator hash.');
    if (site.buildScript && site.buildScript !== (site.generatorPath ?? 'generate-pages.js') && !site.expectedBuildScriptHash) issues.push('A custom Wildlife build script requires its pinned SHA-256 hash.');
    return { ready: issues.length === 0, export: true, directApply: issues.length === 0, adapter: 'wildlife-source', issues };
  }
  if (site.type === 'static') {
    const issues = [];
    if (!site.sourceRoot || !site.sourceFile) issues.push('Static direct apply requires sourceRoot and sourceFile.');
    if (!site.expectedSourceHash) issues.push('Capture the expected static source hash.');
    return { ready: issues.length === 0, export: true, directApply: issues.length === 0, adapter: 'static-html', issues };
  }
  return { ready: true, export: true, directApply: false, adapter: 'export-only', issues: [`No qualified direct adapter exists for site type ${site.type}.`] };
}

export async function publicationReadiness({ brand, settings = {} }) {
  if (!brand || typeof brand !== 'object') throw new PublicationError('INVALID_PUBLICATION_INPUT', 'Brand is required for publication readiness.');
  const youtube = youtubeReadiness(brand, settings);
  const site = siteReadiness(brand, settings);
  return {
    ready: youtube.ready,
    capabilities: { youtube, site, embedExport: true },
    issues: [...youtube.issues, ...site.issues.map(issue => `Site: ${issue}`)],
  };
}

export { buildEmbed, publishSite, publishYouTube, reconcilePublication, reconcileSite };
export { PublicationError } from './shared.mjs';
export { normalizePagePath, transformWildlifeGeneratorSource, transformWildlifeRegistrySource, wildlifeVideoRecord } from './wildlife.mjs';

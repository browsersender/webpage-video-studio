import {
  SCREEN_TITLES,
  assetUrl,
  buildImportPayload,
  escapeHtml,
  formatBytes,
  formatDate,
  formRoute,
  friendlyStage,
  humanMode,
  humanSourceType,
  initials,
  isActiveJob,
  isEnvironmentName,
  isUnknownOutcome,
  jobFilterCategory,
  matchesJobFilter,
  normalizeApiError,
  readinessCards,
  safeInteger,
  sceneOrigin,
  stagePresentation,
} from './ui-core.js';
import { bindWriter } from './writer.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const appState = {
  product: 'webpage-video-studio',
  version: '',
  brands: [],
  pages: [],
  jobs: [],
  settings: {},
  readiness: {},
  csrfToken: '',
};

const ui = {
  screen: 'brands',
  selectedBrandId: '',
  selectedPageIds: new Set(),
  selectedJobId: '',
  deliveryJobId: '',
  pageSearch: '',
  queueFilter: 'all',
  planDirty: false,
  settingsDirty: false,
  pollTimer: 0,
  embedByJob: new Map(),
  loaded: false,
};

function formControl(form, name) {
  return form?.elements.namedItem(name);
}

function setControlValue(form, name, value = '') {
  const control = formControl(form, name);
  if (control) control.value = value ?? '';
}

async function api(path, options = {}) {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers ?? {});
  let body = options.body;
  if (!['GET', 'HEAD'].includes(method)) {
    if (!appState.csrfToken) throw new Error('Refresh the app before making changes.');
    headers.set('X-Studio-Token', appState.csrfToken);
  }
  if (body !== undefined && !options.raw) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await fetch(path, { method, headers, body, signal: options.signal });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed (${response.status}).`);
    error.code = payload.code;
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function loadState({ quiet = false } = {}) {
  if (!quiet) setConnection('loading');
  try {
    const next = await api('/api/state');
    Object.assign(appState, next);
    ui.loaded = true;
    clearAlert();
    setConnection('connected');
    $('[data-last-synced]').textContent = `Checked ${new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date())}`;
    reconcileSelections();
    renderAll();
    schedulePoll();
  } catch (error) {
    setConnection('error');
    showAlert('Studio is not connected', `${normalizeApiError(error)} Check that the local server is running, then try Refresh.`);
    if (!ui.loaded) renderUnavailable();
    schedulePoll(7000);
  }
}

function reconcileSelections() {
  const brandIds = new Set(appState.brands.map(brand => brand.id));
  const pageIds = new Set(appState.pages.map(page => page.id));
  const jobIds = new Set(appState.jobs.map(job => job.id));
  if (ui.selectedBrandId && !brandIds.has(ui.selectedBrandId)) ui.selectedBrandId = '';
  ui.selectedPageIds = new Set([...ui.selectedPageIds].filter(id => pageIds.has(id)));
  if (ui.selectedJobId && !jobIds.has(ui.selectedJobId)) ui.selectedJobId = '';
  if (ui.deliveryJobId && !jobIds.has(ui.deliveryJobId)) ui.deliveryJobId = '';
  if (!ui.selectedJobId && appState.jobs.length) ui.selectedJobId = appState.jobs[0].id;
  if (!ui.deliveryJobId) ui.deliveryJobId = appState.jobs.find(job => job.package)?.id ?? '';
}

function schedulePoll(delay = 3000) {
  window.clearTimeout(ui.pollTimer);
  if (document.hidden) return;
  const hasActive = appState.jobs.some(isActiveJob);
  if (!hasActive && delay === 3000) return;
  ui.pollTimer = window.setTimeout(() => loadState({ quiet: true }), hasActive ? delay : 7000);
}

function setConnection(mode) {
  const label = $('[data-connection-label]');
  const dot = $('[data-connection-dot]');
  dot.classList.remove('is-ready', 'is-error');
  if (mode === 'connected') {
    label.textContent = 'Local studio connected';
    dot.classList.add('is-ready');
  } else if (mode === 'error') {
    label.textContent = 'Connection unavailable';
    dot.classList.add('is-error');
  } else label.textContent = 'Connecting';
}

function showAlert(title, message) {
  const alert = $('#app-alert');
  $('[data-alert-title]', alert).textContent = title;
  $('[data-alert-message]', alert).textContent = message;
  alert.hidden = false;
}

function clearAlert() {
  $('#app-alert').hidden = true;
}

function announce(message) {
  $('#live-status').textContent = '';
  window.setTimeout(() => { $('#live-status').textContent = message; }, 20);
}

function toast(message) {
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  $('#toast-region').append(node);
  window.setTimeout(() => node.remove(), 4200);
  announce(message);
}

function showFormMessage(name, message = '') {
  const target = $(`[data-form-message="${name}"]`);
  if (!target) return;
  target.textContent = message;
  target.hidden = !message;
}

function validateVisible(form, messageName) {
  if (form.checkValidity()) return true;
  const invalid = form.querySelector(':invalid');
  const fieldName = invalid?.closest('label')?.childNodes?.[0]?.textContent?.trim();
  const detail = invalid?.validationMessage || 'Complete the highlighted field.';
  showFormMessage(messageName, `${fieldName ? `${fieldName}: ` : ''}${detail}`);
  invalid?.focus();
  return false;
}

function renderUnavailable() {
  for (const id of ['brand-list', 'page-list', 'studio-content', 'queue-list', 'delivery-content', 'capability-grid']) {
    const target = $(`#${id}`);
    if (target) target.innerHTML = emptyMarkup('Waiting for the local studio', 'Use Refresh after the server is available.');
  }
}

function renderAll() {
  renderSummary();
  renderBrands();
  renderBrandOptions();
  renderPages();
  renderJobPickers();
  if (!ui.planDirty) renderStudio();
  renderQueue();
  renderDelivery();
  renderCapabilities();
  if (!ui.settingsDirty) hydrateSettingsForm();
}

function renderSummary() {
  const readyBrands = appState.brands.filter(brand => {
    const youtubeCredential = brand.youtubeCredentialEnv || brand.youtube?.credentialEnv || appState.settings.publication?.youtube?.credentialEnvByBrand?.[brand.id];
    const siteCredential = brand.siteCredentialEnv || brand.site?.credentialEnv || appState.settings.publication?.site?.credentialEnvByBrand?.[brand.id];
    return Boolean(brand.channelId && youtubeCredential) || siteApplyReadiness(brand.site, siteCredential).complete;
  }).length;
  $('[data-brand-count]').textContent = appState.brands.length;
  $('[data-ready-brand-count]').textContent = readyBrands;
  $('[data-page-count]').textContent = appState.pages.length;
  $('[data-readiness-summary]').textContent = readinessSummary();
  $('[data-footer-counts]').textContent = ['brand', 'page', 'job'].map(label => {
    const count = appState[label + 's'].length;
    return `${count} ${label}${count === 1 ? '' : 's'}`;
  }).join(' · ');
  const footerLead = $('.app-footer p');
  if (footerLead) footerLead.textContent = `${appState.product === 'webpage-video-studio' ? 'Webpage Video Studio' : appState.product}${appState.version ? ` v${appState.version}` : ''} · Standalone local workspace`;
}

function readinessSummary() {
  const cards = readinessCards(appState.readiness);
  const known = cards.filter(card => card.known);
  if (!known.length) return 'Readiness not reported';
  const ready = known.filter(card => card.ready).length;
  return ready === known.length ? 'All reported capabilities ready' : `${ready} of ${known.length} reported capabilities ready`;
}

function emptyMarkup(title, message, compact = false) {
  return `<div class="empty-state${compact ? ' compact' : ''}"><span class="empty-mark" aria-hidden="true"></span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p></div>`;
}

function initialsMarkup(brand) {
  const logo = assetUrl(brand.logoPath);
  const content = logo ? `<img src="${escapeHtml(logo)}" alt="">` : escapeHtml(initials(brand.name));
  return `<span class="brand-swatch">${content}</span>`;
}

function renderBrands() {
  $('[data-brand-list-count]').textContent = `${appState.brands.length} total`;
  const target = $('#brand-list');
  if (!appState.brands.length) {
    target.innerHTML = emptyMarkup('No brands yet', 'Add the first brand to keep visuals and destinations consistent.', true);
    return;
  }
  target.innerHTML = appState.brands.map(brand => `
    <button class="brand-card${ui.selectedBrandId === brand.id ? ' is-selected' : ''}" type="button" data-action="edit-brand" data-brand-id="${escapeHtml(brand.id)}">
      ${initialsMarkup(brand)}
      <span><strong>${escapeHtml(brand.name)}</strong><small>${escapeHtml(brand.website || 'Website not added')} · Revision ${escapeHtml(brand.revision || 1)}</small></span>
      <span class="card-chevron" aria-hidden="true">›</span>
    </button>`).join('');
  $$('.brand-swatch', target).forEach((swatch, index) => {
    const colors = appState.brands[index].colors;
    swatch.style.backgroundColor = colors?.primary || '';
    swatch.style.borderColor = colors?.accent || '';
  });
}

function renderBrandOptions() {
  for (const select of $$('[data-brand-options]')) {
    const prior = select.value;
    select.innerHTML = `<option value="">Choose a brand</option>${appState.brands.map(brand => `<option value="${escapeHtml(brand.id)}">${escapeHtml(brand.name)}</option>`).join('')}`;
    if (appState.brands.some(brand => brand.id === prior)) select.value = prior;
    else if (appState.brands.length === 1) select.value = appState.brands[0].id;
  }
  writer.refresh();
}

function resetBrandForm() {
  const form = $('#brand-form');
  form.reset();
  setControlValue(form, 'id');
  setControlValue(form, 'logoPath');
  $('[data-reference-status]').textContent = 'No reference photos saved.';
  setControlValue(form, 'primary', '#17313b');
  setControlValue(form, 'primaryText', '#17313B');
  setControlValue(form, 'accent', '#0f766e');
  setControlValue(form, 'accentText', '#0F766E');
  setControlValue(form, 'durationSeconds', '60');
  setControlValue(form, 'visibility', 'private');
  showSiteFields('');
  ui.selectedBrandId = '';
  $('[data-brand-form-kicker]').textContent = 'New profile';
  $('#brand-form-title').textContent = 'Brand details';
  $('[data-submit-label]').textContent = 'Save brand';
  showLogoPreview('');
  showFormMessage('brand');
  renderBrands();
}

function fillBrandForm(brand) {
  const form = $('#brand-form');
  ui.selectedBrandId = brand.id;
  setControlValue(form, 'id', brand.id);
  setControlValue(form, 'name', brand.name);
  setControlValue(form, 'website', brand.website);
  setControlValue(form, 'durationSeconds', brand.durationSeconds ?? 60);
  setControlValue(form, 'primary', brand.colors?.primary ?? '#17313b');
  setControlValue(form, 'primaryText', (brand.colors?.primary ?? '#17313b').toUpperCase());
  setControlValue(form, 'accent', brand.colors?.accent ?? '#0f766e');
  setControlValue(form, 'accentText', (brand.colors?.accent ?? '#0f766e').toUpperCase());
  setControlValue(form, 'cta', brand.cta);
  setControlValue(form, 'visualStyle', brand.visualStyle);
  setControlValue(form, 'logoPath', brand.logoPath);
  setControlValue(form, 'channelId', brand.channelId);
  setControlValue(form, 'visibility', brand.visibility ?? 'private');
  setControlValue(form, 'youtubeCredentialEnv', brand.youtubeCredentialEnv ?? brand.youtube?.credentialEnv);
  const siteType = brand.site?.adapter === 'wildlife' ? 'wildlife' : brand.site?.type;
  setControlValue(form, 'siteType', siteType);
  setControlValue(form, 'siteSourceRoot', brand.site?.type === 'static' && brand.site?.adapter !== 'wildlife' ? brand.site?.sourceRoot : '');
  setControlValue(form, 'siteSourceFile', brand.site?.sourceFile);
  setControlValue(form, 'siteExpectedSourceHash', brand.site?.type === 'static' && brand.site?.adapter !== 'wildlife' ? brand.site?.expectedSourceHash : '');
  setControlValue(form, 'wildlifeSourceRoot', brand.site?.adapter === 'wildlife' ? brand.site?.sourceRoot : '');
  setControlValue(form, 'wildlifePagePath', brand.site?.pagePath);
  setControlValue(form, 'wildlifeRegistrySha256', brand.site?.expectedSourceFingerprint?.registrySha256);
  setControlValue(form, 'wildlifeGeneratorSha256', brand.site?.expectedSourceFingerprint?.generatorSha256);
  setControlValue(form, 'wordpressContentOwner', brand.site?.contentOwner ?? 'wordpress');
  formControl(form, 'wordpressCompanionQualified').checked = brand.site?.conditionalWrite?.ownerQualified === true;
  setControlValue(form, 'wordpressAuthScheme', brand.site?.authScheme ?? 'Bearer');
  setControlValue(form, 'siteBaseUrl', brand.site?.type === 'wordpress' ? brand.site?.baseUrl : '');
  setControlValue(form, 'sitePageId', brand.site?.pageId);
  setControlValue(form, 'wordpressPageUrl', brand.site?.type === 'wordpress' ? brand.site?.pageUrl : '');
  setControlValue(form, 'wordpressExpectedSourceHash', brand.site?.type === 'wordpress' ? brand.site?.expectedSourceHash : '');
  setControlValue(form, 'squarespaceBaseUrl', brand.site?.type === 'squarespace' ? brand.site?.baseUrl : '');
  setControlValue(form, 'squarespacePageUrl', brand.site?.type === 'squarespace' ? brand.site?.pageUrl : '');
  setControlValue(form, 'siteCredentialEnv', brand.siteCredentialEnv ?? brand.site?.credentialEnv);
  showSiteFields(siteType);
  formControl(form, 'logo').value = '';
  formControl(form, 'referencePhotos').value = '';
  formControl(form, 'clearReferences').checked = false;
  $('[data-reference-status]').textContent = `${brand.referenceAssets?.length || 0} reference photos saved.`;
  $('[data-brand-form-kicker]').textContent = `Revision ${brand.revision ?? 1}`;
  $('#brand-form-title').textContent = brand.name;
  $('[data-submit-label]').textContent = 'Save new revision';
  showLogoPreview(assetUrl(brand.logoPath));
  showFormMessage('brand');
  renderBrands();
  $('#brand-form-title').focus?.();
}

function showLogoPreview(url, fileName = '') {
  const target = $('[data-logo-preview]');
  target.innerHTML = url ? `<img src="${escapeHtml(url)}" alt="Selected brand logo preview">` : '<span aria-hidden="true">Logo</span>';
  target.setAttribute('aria-label', url ? `Logo selected${fileName ? `: ${fileName}` : ''}` : 'No logo uploaded');
  $('[data-logo-status]').textContent = fileName ? `${fileName} will upload when you save.` : 'PNG or JPEG, up to 5 MiB. Uploads only when you choose Save.';
}

function showSiteFields(type) {
  $$('[data-site-fields]').forEach(group => { group.hidden = group.dataset.siteFields !== type; });
}

function optional(value) {
  const text = String(value ?? '').trim();
  return text || undefined;
}

function sitePayload(form, credentialEnv) {
  const type = formControl(form, 'siteType').value;
  if (!type) return { type: '' };
  if (type === 'static') return {
    type: 'static',
    sourceRoot: optional(formControl(form, 'siteSourceRoot').value),
    sourceFile: optional(formControl(form, 'siteSourceFile').value),
    expectedSourceHash: optional(formControl(form, 'siteExpectedSourceHash').value),
    ...(credentialEnv ? { credentialEnv } : {}),
  };
  if (type === 'wildlife') {
    const registrySha256 = optional(formControl(form, 'wildlifeRegistrySha256').value);
    const generatorSha256 = optional(formControl(form, 'wildlifeGeneratorSha256').value);
    return {
      type: 'static', adapter: 'wildlife',
      sourceRoot: optional(formControl(form, 'wildlifeSourceRoot').value),
      pagePath: optional(formControl(form, 'wildlifePagePath').value),
      ...((registrySha256 || generatorSha256) ? { expectedSourceFingerprint: { ...(registrySha256 ? { registrySha256 } : {}), ...(generatorSha256 ? { generatorSha256 } : {}) } } : {}),
      ...(credentialEnv ? { credentialEnv } : {}),
    };
  }
  if (type === 'wordpress') return {
    type: 'wordpress',
    contentOwner: formControl(form, 'wordpressContentOwner').value,
    authScheme: formControl(form, 'wordpressAuthScheme').value,
    baseUrl: optional(formControl(form, 'siteBaseUrl').value),
    pageId: optional(formControl(form, 'sitePageId').value),
    pageUrl: optional(formControl(form, 'wordpressPageUrl').value),
    expectedSourceHash: optional(formControl(form, 'wordpressExpectedSourceHash').value),
    ...(formControl(form,'wordpressCompanionQualified').checked ? {conditionalWrite:{ownerQualified:true,contract:'wvs-companion-v1',pluginVersion:'1.0.0'}} : {}),
    ...(credentialEnv ? { credentialEnv } : {}),
  };
  return {
    type: 'squarespace',
    baseUrl: optional(formControl(form, 'squarespaceBaseUrl').value),
    pageUrl: optional(formControl(form, 'squarespacePageUrl').value),
    ...(credentialEnv ? { credentialEnv } : {}),
  };
}

async function submitBrand(form, submitter) {
  showFormMessage('brand');
  if (!validateVisible(form, 'brand')) return;
  const youtubeCredentialEnv = formControl(form, 'youtubeCredentialEnv').value.trim();
  const siteCredentialEnv = formControl(form, 'siteCredentialEnv').value.trim();
  if (!isEnvironmentName(youtubeCredentialEnv) || !isEnvironmentName(siteCredentialEnv)) {
    showFormMessage('brand', 'Credential environment names may use letters, numbers, and underscores, and cannot begin with a number.');
    return;
  }
  const primary = formControl(form, 'primaryText').value.trim();
  const accent = formControl(form, 'accentText').value.trim();
  if (!/^#[0-9a-f]{6}$/i.test(primary) || !/^#[0-9a-f]{6}$/i.test(accent)) {
    showFormMessage('brand', 'Use six-digit hex values for both brand colors.');
    return;
  }

  setBusy(submitter, true, 'Saving…');
  try {
    let logoPath = formControl(form, 'logoPath').value;
    const logo = formControl(form, 'logo').files[0];
    if (logo) {
      if (!['image/png', 'image/jpeg'].includes(logo.type)) throw new Error('Choose a PNG or JPEG logo.');
      if (logo.size > 5 * 1024 * 1024) throw new Error('Logo images must be 5 MiB or smaller.');
      const uploaded = await api(`/api/assets?name=${encodeURIComponent(logo.name)}`, { method: 'POST', body: logo, raw: true, headers: { 'Content-Type': logo.type } });
      logoPath = uploaded.path;
    }
    const existing = appState.brands.find(brand => brand.id === formControl(form, 'id').value);
    let referenceAssets = formControl(form, 'clearReferences').checked ? [] : (existing?.referenceAssets || []);
    const referencePhotos = Array.from(formControl(form, 'referencePhotos').files);
    if(referencePhotos.length > 5) throw new Error('Choose at most five reference photos.');
    for(const photo of referencePhotos) if(!['image/png','image/jpeg'].includes(photo.type)||photo.size>5*1024*1024) throw new Error('Reference photos must be PNG/JPEG files up to 5 MiB.');
    if(referencePhotos.length){
      referenceAssets=[];
      for(const photo of referencePhotos){const uploaded=await api('/api/assets',{method:'POST',body:photo,raw:true,headers:{'Content-Type':photo.type}});referenceAssets.push({path:uploaded.path,sha256:uploaded.sha256,role:'visual-reference'});}
    }
    const payload = {
      name: formControl(form, 'name').value.trim(),
      website: formControl(form, 'website').value.trim(),
      colors: { primary: primary.toUpperCase(), accent: accent.toUpperCase() },
      logoPath: logoPath || undefined,
      referenceAssets,
      cta: formControl(form, 'cta').value.trim(),
      visualStyle: formControl(form, 'visualStyle').value.trim(),
      channelId: formControl(form, 'channelId').value.trim(),
      visibility: formControl(form, 'visibility').value,
      youtubeCredentialEnv,
      siteCredentialEnv,
      site: sitePayload(form, siteCredentialEnv),
      durationSeconds: safeInteger(formControl(form, 'durationSeconds').value, { name: 'Video length', min: 10, max: 300 }),
      ...(existing ? { revision: existing.revision } : {}),
    };
    const id = formControl(form, 'id').value;
    const saved = await api(id ? `/api/brands/${encodeURIComponent(id)}` : '/api/brands', { method: id ? 'PUT' : 'POST', body: payload });
    ui.selectedBrandId = saved.id;
    await loadState({ quiet: true });
    fillBrandForm(appState.brands.find(brand => brand.id === saved.id) ?? saved);
    toast(id ? 'Brand revision saved. Existing job snapshots were preserved.' : 'Brand saved.');
  } catch (error) {
    showFormMessage('brand', normalizeApiError(error));
  } finally {
    setBusy(submitter, false);
  }
}

function renderPages() {
  const target = $('#page-list');
  const query = ui.pageSearch.toLocaleLowerCase();
  const brands = new Map(appState.brands.map(brand => [brand.id, brand]));
  const pages = appState.pages.filter(page => {
    const brand = brands.get(page.brandId);
    return !query || [page.title, page.url, brand?.name, page.sourceType].some(value => String(value ?? '').toLocaleLowerCase().includes(query));
  });
  $('[data-page-filter-status]').textContent = `${pages.length} of ${appState.pages.length} pages shown.`;
  if (!appState.pages.length) {
    target.innerHTML = emptyMarkup('No saved pages', appState.brands.length ? 'Save your first page in Writer or import an existing one.' : 'Add a brand first, then write or import its pages.');
  } else if (!pages.length) {
    target.innerHTML = emptyMarkup('No matching pages', 'Try a different title, address, or brand name.', true);
  } else {
    target.innerHTML = pages.map(page => {
      const brand = brands.get(page.brandId);
      const selected = ui.selectedPageIds.has(page.id);
      return `<div class="page-row${selected ? ' is-selected' : ''}" data-page-row="${escapeHtml(page.id)}">
        <label class="page-checkbox"><span class="sr-only">Select ${escapeHtml(page.title || 'page')}</span><input type="checkbox" data-page-select="${escapeHtml(page.id)}" ${selected ? 'checked' : ''}></label>
        <div class="page-main"><strong>${escapeHtml(page.title || page.url || 'Untitled page')}</strong><div class="page-meta"><span>${escapeHtml(page.url || 'Pasted content')}</span><span>${escapeHtml(brand?.name || 'Unknown brand')}</span><span>Revision ${escapeHtml(page.revision || 1)}</span></div></div>
        <div class="page-tools">
          <span class="source-pill">${escapeHtml(humanSourceType(page.sourceType))}</span>
          <button type="button" class="button button-quiet button-small" data-action="edit-page" data-page-id="${escapeHtml(page.id)}">Open in Writer</button>
        </div>
      </div>`;
    }).join('');
  }
  const count = ui.selectedPageIds.size;
  $('[data-page-bulk-bar]').hidden = count === 0;
  $('[data-selected-page-count]').textContent = count;
}

async function submitPage(form, submitter) {
  showFormMessage('page');
  try {
    const values = Object.fromEntries(new FormData(form));
    const payload = buildImportPayload(values);
    setBusy(submitter, true, 'Importing…');
    const page = await api('/api/pages', { method: 'POST', body: payload });
    await loadState({ quiet: true });
    formControl(form, 'url').value = '';
    formControl(form, 'html').value = '';
    formControl(form, 'writer').value = '';
    toast(`“${page.title || 'Page'}” is in the source library.`);
  } catch (error) {
    showFormMessage('page', normalizeApiError(error));
  } finally {
    setBusy(submitter, false);
  }
}

async function createJobs(button) {
  if (!ui.selectedPageIds.size) return;
  setBusy(button, true, 'Creating…');
  try {
    const result = await api('/api/jobs', { method: 'POST', body: { pageIds: [...ui.selectedPageIds], mode: $('[data-batch-mode]').value } });
    ui.selectedPageIds.clear();
    ui.selectedJobId = result.jobs?.[0]?.id ?? '';
    await loadState({ quiet: true });
    navigate('studio');
    toast(`${result.jobs?.length ?? 0} studio ${result.jobs?.length === 1 ? 'job is' : 'jobs are'} ready for planning.`);
  } catch (error) {
    showAlert('Jobs were not created', normalizeApiError(error));
  } finally { setBusy(button, false); }
}

function renderJobPickers() {
  const jobOptions = appState.jobs.map(job => `<option value="${escapeHtml(job.id)}">${escapeHtml(job.page?.title || 'Untitled page')} · ${escapeHtml(stagePresentation(job).label)}</option>`).join('');
  const picker = $('[data-job-picker]');
  picker.innerHTML = `<option value="">Choose a job</option>${jobOptions}`;
  picker.value = ui.selectedJobId;
  const deliveryPicker = $('[data-delivery-job-picker]');
  deliveryPicker.innerHTML = `<option value="">Choose a job</option>${jobOptions}`;
  deliveryPicker.value = ui.deliveryJobId;
}

function sourceCardMarkup(job) {
  return `<aside class="panel source-card">
    <div class="panel-heading"><div><p class="kicker">Pinned source</p><h2>Creative snapshot</h2></div></div>
    <div class="source-summary">
      <dl>
        <dt>Page</dt><dd>${escapeHtml(job.page?.title || 'Untitled page')}</dd>
        <dt>Page revision</dt><dd>${escapeHtml(job.page?.revision || 1)}</dd>
        <dt>Brand</dt><dd>${escapeHtml(job.brand?.name || 'Unknown brand')}</dd>
        <dt>Brand revision</dt><dd>${escapeHtml(job.brand?.revision || 1)}</dd>
        <dt>Video style</dt><dd>${escapeHtml(humanMode(job.mode))}</dd>
        <dt>Created</dt><dd>${escapeHtml(formatDate(job.createdAt))}</dd>
      </dl>
      <div class="snapshot-note">This job keeps these creative inputs even if the page or brand changes later. Delivery destinations can be updated separately.</div>
      <details class="writer-details"><summary>Read source page</summary><p class="pinned-copy">${escapeHtml(job.page?.content)}</p></details>
    </div>
  </aside>`;
}

function renderStudio() {
  const target = $('#studio-content');
  const job = appState.jobs.find(item => item.id === ui.selectedJobId);
  if (!job) {
    target.innerHTML = emptyMarkup('No studio job selected', appState.pages.length ? 'Select pages in the Pages screen to create a job, or choose an existing job above.' : 'Import a page first, then create a studio job.');
    return;
  }
  const state = stagePresentation(job);
  let main;
  if (!job.plan && isActiveJob(job)) {
    main = `<section class="panel plan-card planning-state"><div class="spinner" aria-hidden="true"></div><h2>Building the source-linked plan</h2><p>${escapeHtml(job.progress || 'The job is queued. This screen will update while the app remains open.')}</p><button class="button button-danger button-small" type="button" data-action="cancel-job" data-job-id="${escapeHtml(job.id)}">Cancel</button></section>`;
  } else if (!job.plan) {
    main = `<section class="panel plan-card"><div class="job-hero"><div><p class="kicker">First draft</p><h2>Script and scenes</h2></div><span class="status-badge" data-tone="${state.tone}">${escapeHtml(state.label)}</span></div>
      ${job.error ? `<div class="queue-error" role="alert">${escapeHtml(job.error)}</div>` : ''}
      <div class="empty-state"><span class="empty-mark" aria-hidden="true"></span><h3>Create a plan from this page</h3><p>Planning prepares editable narration, visual direction, and exact source support. It does not generate media.</p><div class="form-actions"><button class="button button-primary" type="button" data-action="plan-job" data-job-id="${escapeHtml(job.id)}" ${isUnknownOutcome(job) ? 'disabled' : ''}>Create script &amp; scenes</button></div></div>
    </section>`;
  } else main = planEditorMarkup(job, state);
  target.innerHTML = `<div class="studio-workspace">${sourceCardMarkup(job)}${main}</div>`;
  if (state.unknown || isActiveJob(job)) {
    const form = $('#plan-form', target);
    if (form) $$('input, textarea, select, button', form).forEach(control => { control.disabled = true; });
  }
}

function scenePassages(page) {
  return (page.zoneMap?.sections || []).flatMap(section =>
    [section.quote, section.bodyQuote].filter(Boolean));
}

function passageChooser(page) {
  const quotes = scenePassages(page);
  if (!quotes.length) return '';
  return `<details class="scene-passages">
    <summary>Build a scene from a page passage · ${quotes.length}</summary>
    <p>Start with the exact words. Edit the narration and describe the visual before saving.</p>
    <div class="zone-rows">${quotes.map((quote, index) => `<div>
      <strong>${escapeHtml(sceneOrigin(page, quote))}</strong>
      <p>${escapeHtml(quote)}</p>
      <button class="button button-secondary button-small" type="button" data-action="add-scene" data-passage-index="${index}">Use passage</button>
    </div>`).join('')}</div>
  </details>`;
}

function planEditorMarkup(job, state) {
  const plan = job.plan;
  const narration = plan.scenes.map(scene => scene.narration).filter(Boolean).join(' ');
  return `<section class="panel plan-card">
    <div class="job-hero"><div><p class="kicker">Review copy</p><h2>${escapeHtml(plan.title || job.page?.title || 'Video plan')}</h2></div><span class="status-badge" data-tone="${state.tone}">${escapeHtml(state.label)}</span></div>
    ${job.error ? `<div class="queue-error" role="alert">${escapeHtml(job.error)}</div>` : ''}
    <form id="plan-form" class="plan-form" data-job-id="${escapeHtml(job.id)}" novalidate>
      <div class="form-grid two-columns">
        <label class="field field-span-2">Video title <span aria-hidden="true">*</span><input name="title" value="${escapeHtml(plan.title || '')}" maxlength="200" required></label>
        <div class="field"><span>Video style</span><div class="snapshot-note">${escapeHtml(humanMode(job.mode))}</div></div>
        <div class="field"><span>Full narration</span><div class="snapshot-note">${escapeHtml(narration || 'Narration is assembled from the scene cards below.')}</div></div>
      </div>
      ${passageChooser(job.page)}
      <div><div class="panel-heading"><div><p class="kicker">Sequence</p><h2>Scenes</h2></div><button class="button button-secondary button-small" type="button" data-action="add-scene">Add scene</button></div><div class="scene-list" data-scene-list>${plan.scenes.map((scene, index) => sceneCardMarkup(scene, index, job)).join('')}</div></div>
      <div class="form-message" data-plan-message role="alert" hidden></div>
      <div class="plan-actions">
        <button class="button button-primary" type="submit">Save review</button>
        <button class="button button-secondary" type="button" data-action="run-job" data-job-id="${escapeHtml(job.id)}" ${isActiveJob(job) || isUnknownOutcome(job) ? 'disabled' : ''}>${job.package ? 'Rebuild video' : 'Generate media &amp; render'}</button>
        ${isActiveJob(job) ? `<button class="button button-danger" type="button" data-action="cancel-job" data-job-id="${escapeHtml(job.id)}">Cancel run</button>` : ''}
        <span class="action-note">Saving never starts media or publishing.</span>
      </div>
    </form>
  </section>`;
}

function sceneCardMarkup(scene, index, job) {
  const jobMode = job.mode || 'mixed';
  const id = scene.id || `scene-${Date.now().toString(36)}-${index + 1}`;
  const forcedMode = jobMode === 'mixed' ? '' : jobMode;
  const mode = forcedMode || scene.mode || 'still-motion';
  return `<article class="scene-card" data-scene-card>
    <div class="scene-card-header"><div class="scene-number" aria-label="Scene ${index + 1}">${index + 1}</div><button class="text-button" type="button" data-action="remove-scene">Remove</button></div>
    <input type="hidden" name="sceneId" value="${escapeHtml(id)}">
    <div class="scene-grid">
      <label class="field wide">Narration <span aria-hidden="true">*</span><textarea name="sceneNarration" rows="3" required maxlength="1000">${escapeHtml(scene.narration || '')}</textarea></label>
      <label class="field wide">Visual direction <span aria-hidden="true">*</span><textarea name="visualPrompt" rows="3" required maxlength="3000" placeholder="Describe what viewers should see, without adding unsupported claims.">${escapeHtml(scene.visualPrompt || '')}</textarea></label>
      <label class="field wide source-anchor-field">Exact supporting words from the page <span aria-hidden="true">*</span><textarea name="sourceQuote" rows="2" required placeholder="Paste a short exact excerpt from the imported page.">${escapeHtml(scene.sourceQuote || '')}</textarea><span class="field-help" data-scene-origin>${escapeHtml(sceneOrigin(job.page, scene.sourceQuote))}</span></label>
      <label class="field">Scene style<select name="sceneMode" ${forcedMode ? 'disabled' : ''}><option value="still-motion" ${mode === 'still-motion' ? 'selected' : ''}>ChatGPT image with pan and zoom</option>${mode === 'moving-scene' ? '<option value="moving-scene" selected disabled>Moving footage (unavailable)</option>' : ''}</select></label>
      <label class="field">Length<span class="input-with-suffix"><input name="durationSeconds" type="number" min="1" max="120" step="1" value="${escapeHtml(scene.durationSeconds ?? 8)}" required><span>seconds</span></span></label>
    </div>
  </article>`;
}

function collectPlan(form, job) {
  if (job.mode !== 'still-motion') throw new Error('Generated moving footage is unavailable. Create a new job using ChatGPT images with pan and zoom.');
  const title = formControl(form, 'title').value.trim();
  if (!title) throw new Error('Add a video title.');
  const scenes = $$('[data-scene-card]', form).map(card => {
    const get = name => $('[name="' + name + '"]', card);
    const sourceQuote = get('sourceQuote').value.trim();
    if (!sourceQuote || !String(job.page?.content || '').includes(sourceQuote)) throw new Error('Every scene needs an exact supporting excerpt from the imported page.');
    const narration = get('sceneNarration').value.trim();
    if (!narration) throw new Error('Every scene needs narration.');
    const visualPrompt = get('visualPrompt').value.trim();
    if (!visualPrompt) throw new Error('Every scene needs visual direction.');
    return {
      id: get('sceneId').value,
      narration,
      visualPrompt,
      sourceQuote,
      mode: get('sceneMode').value,
      durationSeconds: safeInteger(get('durationSeconds').value, { name: 'Scene length', min: 1, max: 120 }),
    };
  });
  if (!scenes.length) throw new Error('Keep at least one scene.');
  if (scenes.some(scene => scene.mode !== 'still-motion')) throw new Error('Generated moving footage is unavailable.');
  return { title, narration: scenes.map(scene => scene.narration).join(' '), scenes, mode: job.mode };
}

async function savePlan(form, submitter) {
  const job = appState.jobs.find(item => item.id === form.dataset.jobId);
  const message = $('[data-plan-message]', form);
  message.hidden = true;
  try {
    const plan = collectPlan(form, job);
    setBusy(submitter, true, 'Saving…');
    await api(`/api/jobs/${encodeURIComponent(job.id)}/plan`, { method: 'PUT', body: { plan } });
    ui.planDirty = false;
    await loadState({ quiet: true });
    toast('Review saved. No media was started.');
  } catch (error) {
    message.textContent = normalizeApiError(error);
    message.hidden = false;
  } finally { setBusy(submitter, false); }
}

async function jobAction(jobId, action, button, body) {
  const labels = { plan: 'Planning…', run: 'Queueing…', publish: 'Queueing…', embed: 'Working…', cancel: 'Cancelling…', reconcile: 'Checking…' };
  setBusy(button, true, labels[action] || 'Working…');
  try {
    await api(`/api/jobs/${encodeURIComponent(jobId)}/${action}`, { method: 'POST', ...(body !== undefined ? { body } : {}) });
    ui.planDirty = false;
    await loadState({ quiet: true });
    const success = { plan: 'Script planning queued.', run: 'Video work queued.', publish: 'YouTube delivery queued.', embed: body?.apply ? 'Website placement queued.' : 'Embed code prepared.', cancel: 'Cancellation requested.', reconcile: 'Saved attempt checked. Review its current state before resuming.' }[action] || 'Action queued.';
    toast(success);
  } catch (error) {
    showAlert('The action did not start', normalizeApiError(error));
  } finally { setBusy(button, false); }
}

function renderQueue() {
  const counts = { all: appState.jobs.length, active: 0, attention: 0, complete: 0 };
  for (const job of appState.jobs) {
    const category = jobFilterCategory(job);
    if (category !== 'all') counts[category] += 1;
  }
  for (const [key, value] of Object.entries(counts)) $(`[data-filter-count="${key}"]`).textContent = value;
  const jobs = appState.jobs.filter(job => matchesJobFilter(job, ui.queueFilter));
  $('[data-queue-filter-status]').textContent = `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'} shown.`;
  const target = $('#queue-list');
  if (!appState.jobs.length) {
    target.innerHTML = emptyMarkup('Nothing in the queue', 'Create a studio job from one or more imported pages.');
    return;
  }
  if (!jobs.length) {
    target.innerHTML = emptyMarkup('No jobs in this view', 'Choose a different queue filter.', true);
    return;
  }
  target.innerHTML = jobs.map(queueCardMarkup).join('');
}

function queueCardMarkup(job) {
  const state = stagePresentation(job);
  const canCancel = isActiveJob(job) && job.status !== 'reconciling';
  const isPaused = job.status === 'paused';
  const canResume = !isActiveJob(job) && !state.unknown && (isPaused || !job.package);
  const action = job.plan ? 'run-job' : 'plan-job';
  const actionLabel = isPaused ? `Resume ${friendlyStage(job.stage)}` : job.status === 'draft' || job.status === 'planned' ? (job.plan ? 'Make video' : 'Plan script') : 'Resume';
  const currentIndex = state.index;
  return `<article class="queue-card">
    <div>
      <div class="queue-card-header"><h2>${escapeHtml(job.page?.title || 'Untitled page')}</h2><span class="status-badge" data-tone="${state.tone}">${escapeHtml(state.label)}</span><span class="mode-pill">${escapeHtml(humanMode(job.mode))}</span></div>
      <p class="queue-meta"><span>${escapeHtml(job.brand?.name || 'Unknown brand')}</span><span>${escapeHtml(friendlyStage(job.stage))}</span><span>Attempt ${escapeHtml(job.attempts ?? 0)}</span><span>Updated ${escapeHtml(formatDate(job.updatedAt))}</span></p>
      <div class="stage-track" aria-label="Production progress"><span class="stage-step ${currentIndex > 0 ? 'is-done' : 'is-current'}">Script</span><span class="stage-step ${currentIndex > 1 ? 'is-done' : currentIndex === 1 ? 'is-current' : ''}">Review</span><span class="stage-step ${currentIndex > 2 ? 'is-done' : currentIndex === 2 ? 'is-current' : ''}">Media</span><span class="stage-step ${currentIndex === 3 && (job.package || job.status === 'complete') ? 'is-done' : currentIndex === 3 ? 'is-current' : ''}">Package</span></div>
      ${job.progress ? `<p class="queue-meta"><span>${escapeHtml(job.progress)}</span></p>` : ''}
      ${job.error ? `<p class="queue-error" role="alert">${escapeHtml(job.error)}</p>` : ''}
      ${state.unknown ? '<p class="queue-error">This outcome must be reconciled from saved receipts before the app can safely retry it.</p>' : ''}
    </div>
    <div class="queue-actions">
      <button class="button button-quiet button-small" type="button" data-action="open-job" data-job-id="${escapeHtml(job.id)}">Open</button>
      ${canResume ? `<button class="button button-primary button-small" type="button" data-action="${isPaused ? 'resume-job' : action}" data-resume-action="${escapeHtml(job.action || (job.plan ? 'run' : 'plan'))}" data-job-id="${escapeHtml(job.id)}">${actionLabel}</button>` : ''}
      ${canCancel ? `<button class="button button-danger button-small" type="button" data-action="cancel-job" data-job-id="${escapeHtml(job.id)}">Cancel</button>` : ''}
      ${state.unknown ? `<button class="button button-secondary button-small" type="button" data-action="reconcile-job" data-job-id="${escapeHtml(job.id)}">Check saved attempt</button>` : ''}
    </div>
  </article>`;
}

function renderDelivery() {
  const target = $('#delivery-content');
  const job = appState.jobs.find(item => item.id === ui.deliveryJobId);
  if (!job) {
    target.innerHTML = emptyMarkup('No job selected', appState.jobs.length ? 'Choose a job above. Finished packages include preview, downloads, and separate delivery controls.' : 'Create and run a studio job first.');
    return;
  }
  if (!job.package) {
    const state = stagePresentation(job);
    target.innerHTML = `<div class="studio-workspace">${sourceCardMarkup(job)}<section class="panel delivery-card">${emptyMarkup('The package is not ready yet', `${state.label}. Open the job to review its next action.`, true)}<div class="form-actions"><button class="button button-secondary" type="button" data-action="open-job" data-job-id="${escapeHtml(job.id)}">Open job</button></div></section></div>`;
    return;
  }
  const currentBrand = appState.brands.find(brand => brand.id === job.brandId) ?? job.brand ?? {};
  const destination = job.destination ?? currentBrand;
  const destinationLabel = job.destination ? 'saved delivery snapshot' : 'latest saved brand settings';
  const youtubeCredential = destination.youtubeCredentialEnv || destination.youtube?.credentialEnv || appState.settings.publication?.youtube?.credentialEnvByBrand?.[job.brandId] || '';
  const siteCredential = destination.siteCredentialEnv || destination.site?.credentialEnv || appState.settings.publication?.site?.credentialEnvByBrand?.[job.brandId] || '';
  const siteReadiness = siteApplyReadiness(destination.site, siteCredential);
  const embed = ui.embedByJob.get(job.id);
  const published = job.publication;
  const siteReceipt = job.siteReceipt;
  const publicationDone = ['complete', 'completed', 'published', 'ready'].includes(String(published?.status ?? '').toLowerCase());
  const siteDone = ['complete', 'completed', 'published', 'applied', 'ready'].includes(String(siteReceipt?.status ?? '').toLowerCase()) || siteReceipt?.applied === true;
  const videoHref = `/api/jobs/${encodeURIComponent(job.id)}/files/video`;
  target.innerHTML = `<div class="delivery-layout"><div class="form-actions"><button class="button button-quiet" type="button" data-action="edit-destination" data-brand-id="${escapeHtml(currentBrand.id || '')}">Edit brand destinations</button><button class="button button-secondary" type="button" data-action="refresh-destination" data-job-id="${escapeHtml(job.id)}" ${isActiveJob(job)||isUnknownOutcome(job) ? 'disabled' : ''}>Use current brand destinations</button><span class="field-help">Existing uploads keep their channel. Applied or uncertain website attempts keep their target.</span></div>
    <section>
      <div class="video-frame"><video controls preload="metadata" src="${videoHref}"><track kind="captions" srclang="en" label="English captions" src="/api/jobs/${encodeURIComponent(job.id)}/files/captions.vtt"></video></div>
      <div class="download-grid">${downloadMarkup(job, 'video', 'MP4 video', '↓')}${downloadMarkup(job, 'thumbnail', 'Thumbnail', '▧')}${downloadMarkup(job, 'captions', 'Captions', 'CC')}${downloadMarkup(job, 'manifest', 'Package details', '{}')}</div>
      <section class="panel delivery-card"><div class="panel-heading"><div><p class="kicker">Verified package</p><h2>${escapeHtml(job.package.title || job.plan?.title || job.page?.title || 'Video package')}</h2></div><span class="status-badge" data-tone="success">Ready</span></div>
        <dl class="package-details"><dt>Duration</dt><dd>${escapeHtml(job.package.durationSeconds ? `${job.package.durationSeconds} seconds` : 'Verified by renderer')}</dd><dt>Completed</dt><dd>${escapeHtml(formatDate(job.updatedAt))}</dd><dt>Brand snapshot</dt><dd>${escapeHtml(job.brand?.name || '')} · revision ${escapeHtml(job.brand?.revision || 1)}</dd><dt>Package size</dt><dd>${escapeHtml(formatBytes(job.package.bytes))}</dd></dl>
      </section>
    </section>
    <div class="delivery-stack">
      <section class="panel delivery-card">
        <p class="kicker">YouTube</p><h2>Publish to the current destination</h2><p>Delivery uses the ${destinationLabel} for ${escapeHtml(currentBrand.name || 'this brand')}. It does not rebuild the video.</p>
        ${published ? publicationReceiptMarkup(published) : ''}
        <dl class="package-details"><dt>Channel ID</dt><dd>${escapeHtml(destination.channelId || destination.youtube?.channelId || 'Not set')}</dd><dt>Visibility</dt><dd>${escapeHtml(destination.visibility || destination.youtube?.visibility || 'Not set')}</dd><dt>Credential name</dt><dd>${escapeHtml(youtubeCredential || 'Not set')}</dd></dl>
        ${!youtubeCredential ? '<p class="queue-error">Add a YouTube credential environment name before publishing.</p>' : ''}
        <label class="confirm-box"><input type="checkbox" data-confirm-publish><span>I checked the channel and visibility above. Start or resume this upload.</span></label>
        <div class="form-actions"><button class="button button-primary" type="button" data-action="publish-job" data-job-id="${escapeHtml(job.id)}" ${!destination.channelId || !youtubeCredential || isUnknownOutcome(job) || publicationDone || isActiveJob(job) ? 'disabled' : ''}>${publicationDone ? 'Published' : published ? 'Resume delivery' : 'Publish to YouTube'}</button>${(!destination.channelId || !youtubeCredential) && !job.destination ? `<button class="button button-quiet" type="button" data-action="edit-destination" data-brand-id="${escapeHtml(currentBrand.id || '')}">Set up destination</button>` : ''}</div>
      </section>
      <section class="panel delivery-card">
        <p class="kicker">Website</p><h2>Embed on the matching page</h2><p>Export code independently, or apply it only to a supported, source-current destination.</p>
        ${siteReceipt ? siteReceiptMarkup(siteReceipt) : ''}
        <dl class="package-details"><dt>Website type</dt><dd>${escapeHtml(destination.site?.adapter === 'wildlife' ? 'Wildlife source copy' : destination.site?.type || 'Not set')}</dd><dt>Target</dt><dd>${escapeHtml(destination.site?.pageUrl || destination.site?.pagePath || destination.site?.sourceFile || 'Not set')}</dd></dl>
        ${!siteReadiness.complete ? `<p class="queue-error">${escapeHtml(siteReadiness.reason)}</p>` : ''}
        <div class="form-actions"><button class="button button-secondary" type="button" data-action="export-embed" data-job-id="${escapeHtml(job.id)}" ${!published ? 'disabled' : ''}>Prepare embed code</button></div>
        ${embed ? `<div class="code-box"><label class="sr-only" for="embed-code-${escapeHtml(job.id)}">Embed code</label><textarea id="embed-code-${escapeHtml(job.id)}" readonly data-embed-code>${escapeHtml(embed.html || '')}</textarea><button class="button button-quiet button-small" type="button" data-action="copy-embed">Copy code</button></div>` : ''}
        <label class="confirm-box"><input type="checkbox" data-confirm-site><span>I checked the target page and want the supported site adapter to apply this embed.</span></label>
        <div class="form-actions"><button class="button button-primary" type="button" data-action="apply-embed" data-job-id="${escapeHtml(job.id)}" ${!published || !siteReadiness.complete || isUnknownOutcome(job) || siteDone || isActiveJob(job) ? 'disabled' : ''}>${siteDone ? 'Placed on website' : siteReadiness.supported ? 'Apply to website' : 'Export only'}</button>${!siteReadiness.complete && !job.destination ? `<button class="button button-quiet" type="button" data-action="edit-destination" data-brand-id="${escapeHtml(currentBrand.id || '')}">Set up website</button>` : ''}</div>
      </section>
    </div>
  </div>`;
}

function siteApplyReadiness(site, credentialEnv) {
  if (!site?.type) return { supported: false, complete: false, reason: 'Set up a matching website destination before applying an embed.' };
  if (site.type === 'squarespace') return { supported: false, complete: false, reason: 'Squarespace is export-only because no qualified page-content write route is available.' };
  if (site.type === 'wordpress' && site.contentOwner !== 'wordpress') return { supported: false, complete: false, reason: 'Oxygen-owned content is export-only until a qualified write contract is available.' };
  if (site.type === 'wordpress') {
    const complete = Boolean(site.conditionalWrite?.ownerQualified === true && site.conditionalWrite?.contract === 'wvs-companion-v1' && site.baseUrl && site.pageId !== undefined && site.pageId !== '' && site.pageUrl && site.expectedSourceHash && credentialEnv);
    return { supported: true, complete, reason: complete ? '' : 'WordPress apply needs the installed Studio companion, base URL, page ID, matching page URL, expected content hash, and credential environment name.' };
  }
  if (site.type === 'static' && site.adapter === 'wildlife') {
    const complete = Boolean(site.sourceRoot && site.pagePath && site.expectedSourceFingerprint?.registrySha256 && site.expectedSourceFingerprint?.generatorSha256);
    return { supported: true, complete, reason: complete ? '' : 'Wildlife apply needs its owned source root, canonical page path, registry hash, and generator hash.' };
  }
  if (site.type === 'static') {
    const complete = Boolean(site.sourceRoot && site.sourceFile && site.expectedSourceHash);
    return { supported: true, complete, reason: complete ? '' : 'Static apply needs its owned source root, page file, and expected source hash.' };
  }
  return { supported: false, complete: false, reason: 'This website type supports embed export only.' };
}

function downloadMarkup(job, kind, label, icon) {
  const field = { video: 'videoPath', thumbnail: 'thumbnailPath', captions: 'captionsPath', manifest: 'manifestPath' }[kind];
  if (!job.package?.[field]) return '';
  return `<a class="download-link" href="/api/jobs/${encodeURIComponent(job.id)}/files/${kind}" download><span class="download-icon" aria-hidden="true">${escapeHtml(icon)}</span><span>${escapeHtml(label)}</span></a>`;
}

function publicationReceiptMarkup(receipt) {
  const id = receipt.video?.id || receipt.videoId || receipt.youtubeId;
  const status = receipt.status || receipt.processingStatus || 'Saved';
  return `<div class="receipt"><strong>YouTube receipt saved</strong><p>${id ? `Video ID: ${escapeHtml(id)} · ` : ''}${escapeHtml(status)}</p></div>`;
}

function siteReceiptMarkup(receipt) {
  const status = receipt.status || (receipt.applied ? 'Applied and read back' : 'Saved');
  return `<div class="receipt"><strong>Website receipt saved</strong><p>${escapeHtml(status)}${receipt.limitation ? ' · '+escapeHtml(receipt.limitation) : ''}</p></div>`;
}

async function exportEmbed(jobId, button) {
  setBusy(button, true, 'Preparing…');
  try {
    const result = await api(`/api/jobs/${encodeURIComponent(jobId)}/embed`, { method: 'POST', body: { apply: false } });
    ui.embedByJob.set(jobId, result);
    renderDelivery();
    toast('Embed code prepared. Nothing was changed on the website.');
  } catch (error) { showAlert('Embed code is not available', normalizeApiError(error)); }
  finally { setBusy(button, false); }
}

function renderCapabilities() {
  const cards = readinessCards(appState.readiness);
  const target = $('#capability-grid');
  if (!cards.some(card => card.known)) {
    target.innerHTML = emptyMarkup('Readiness has not been reported', 'Refresh after the local provider and renderer modules are available.', true);
    return;
  }
  target.innerHTML = cards.map(card => {
    const tone = card.ready ? 'success' : card.known ? 'warning' : 'neutral';
    const status = card.ready ? 'Ready' : card.known ? 'Not ready' : 'Not reported';
    return `<article class="capability-card" data-tone="${tone}"><span class="status-badge" data-tone="${tone}">${status}</span><h2>${escapeHtml(card.title)}</h2><p>${escapeHtml(card.description)}</p>${card.detail ? `<p>${escapeHtml(card.detail)}</p>` : ''}${card.issues.length ? `<ul>${card.issues.slice(0, 3).map(issue => `<li>${escapeHtml(issue)}</li>`).join('')}</ul>` : ''}</article>`;
  }).join('');
}

function hydrateSettingsForm() {
  const form = $('#settings-form');
  const settings = appState.settings || {};
  setControlValue(form, 'mediaRoot', settings.mediaRoot);
  setControlValue(form, 'maxMediaGiB', (Number(settings.maxMediaBytes ?? 2147483648) / 1073741824).toFixed(2).replace(/\.00$/, ''));
  setControlValue(form, 'maxJobMiB', Math.round(Number(settings.maxJobBytes ?? 268435456) / 1048576));
  setControlValue(form, 'concurrency', settings.concurrency ?? 1);
  setControlValue(form, 'reservePercent', settings.reservePercent ?? 10);
  setControlValue(form, 'retentionDays', settings.retentionDays ?? 30);
  setControlValue(form, 'ffmpegPath', settings.ffmpegPath ?? 'ffmpeg');
  setControlValue(form, 'ffprobePath', settings.ffprobePath ?? 'ffprobe');
  setControlValue(form, 'codexPath', settings.codexPath);
  setControlValue(form, 'codexHome', settings.codexHome);
  setControlValue(form, 'chromePath', settings.chromePath);
  setControlValue(form, 'codexModel', settings.codexModel ?? 'gpt-5.6-sol');
  setControlValue(form, 'codexEffort', settings.codexEffort ?? 'xhigh');
  setControlValue(form, 'codexTimeoutMinutes', (Number(settings.codexTimeoutMs ?? 600000) / 60000).toFixed(1).replace(/\.0$/, ''));
}

async function submitSettings(form, submitter) {
  showFormMessage('settings');
  setBusy(submitter, true, 'Saving…');
  try {
    const maxMediaBytes = Math.round(Number(formControl(form, 'maxMediaGiB').value) * 1073741824);
    const maxJobBytes = Math.round(Number(formControl(form, 'maxJobMiB').value) * 1048576);
    if (!Number.isFinite(maxMediaBytes) || !Number.isFinite(maxJobBytes) || maxJobBytes > maxMediaBytes) throw new Error('The per-job limit must fit inside the total media limit.');
    const timeoutMinutes = Number(formControl(form, 'codexTimeoutMinutes').value);
    if (!Number.isFinite(timeoutMinutes) || timeoutMinutes < 0.5 || timeoutMinutes > 30) throw new Error('Provider timeout must be between 0.5 and 30 minutes.');
    const payload = {
      mediaRoot: formControl(form, 'mediaRoot').value.trim(),
      maxMediaBytes,
      maxJobBytes,
      concurrency: 1,
      reservePercent: safeInteger(formControl(form, 'reservePercent').value, { name: 'Reserve', min: 10, max: 90 }),
      retentionDays: safeInteger(formControl(form, 'retentionDays').value, { name: 'Retention', min: 1, max: 365 }),
      ffmpegPath: formControl(form, 'ffmpegPath').value.trim() || 'ffmpeg',
      ffprobePath: formControl(form, 'ffprobePath').value.trim() || 'ffprobe',
      codexPath: formControl(form, 'codexPath').value.trim() || undefined,
      codexHome: formControl(form, 'codexHome').value.trim() || undefined,
      chromePath: formControl(form, 'chromePath').value.trim() || undefined,
      codexModel: formControl(form, 'codexModel').value.trim() || 'gpt-5.6-sol',
      codexEffort: formControl(form, 'codexEffort').value,
      codexTimeoutMs: Math.round(timeoutMinutes * 60000),
    };
    await api('/api/settings', { method: 'PUT', body: payload });
    ui.settingsDirty = false;
    await loadState({ quiet: true });
    toast('Local settings saved. No job was started.');
  } catch (error) { showFormMessage('settings', normalizeApiError(error)); }
  finally { setBusy(submitter, false); }
}

function setBusy(button, busy, label = '') {
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.textContent = label || button.textContent;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  } else {
    if (button.dataset.originalLabel) button.textContent = button.dataset.originalLabel;
    delete button.dataset.originalLabel;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

function navigate(screen, { replace = false, focus = true } = {}) {
  if (!SCREEN_TITLES[screen]) screen = 'brands';
  ui.screen = screen;
  for (const section of $$('[data-screen]')) section.hidden = section.dataset.screen !== screen;
  for (const button of $$('[data-screen-target]')) {
    if (button.dataset.screenTarget === screen) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('[data-current-screen]').textContent = SCREEN_TITLES[screen];
  const hash = `#${screen}`;
  if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState']({}, '', hash);
  if (focus) {
    const heading = $(`#screen-${screen} h1`);
    heading?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function syncColorPair(form, changed) {
  const colorName = changed.name === 'primaryText' ? 'primary' : changed.name === 'accentText' ? 'accent' : changed.name;
  const textName = colorName === 'primary' ? 'primaryText' : 'accentText';
  const color = formControl(form, colorName);
  const text = formControl(form, textName);
  if (changed === color) text.value = color.value.toUpperCase();
  else if (/^#[0-9a-f]{6}$/i.test(text.value)) color.value = text.value;
}

document.addEventListener('submit', event => {
  event.preventDefault();
  const route = formRoute(event.target);
  if (route === 'brand-form') submitBrand(event.target, event.submitter);
  if (route === 'page-form') submitPage(event.target, event.submitter);
  if (route === 'plan-form') savePlan(event.target, event.submitter);
  if (route === 'settings-form') submitSettings(event.target, event.submitter);
});

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action], [data-screen-target]');
  if (!control) return;
  if (control.dataset.screenTarget) { navigate(control.dataset.screenTarget); return; }
  const action = control.dataset.action;
  if (action === 'refresh-state') loadState();
  if (action === 'dismiss-alert') clearAlert();
  if (action === 'new-brand' || action === 'reset-brand-form') { resetBrandForm(); $('[name="name"]', $('#brand-form')).focus(); }
  if (action === 'edit-brand') {
    const brand = appState.brands.find(item => item.id === control.dataset.brandId);
    if (brand) fillBrandForm(brand);
  }
  if (action === 'create-jobs') createJobs(control);
  if (action === 'edit-page') {
    const page = appState.pages.find(item => item.id === control.dataset.pageId);
    if (page && writer.open(page)) navigate('writer');
  }
  if (action === 'open-job') { ui.selectedJobId = control.dataset.jobId; ui.planDirty = false; renderJobPickers(); renderStudio(); navigate('studio'); }
  if (action === 'plan-job') jobAction(control.dataset.jobId, 'plan', control);
  if (action === 'run-job') {
    if (ui.planDirty) { showAlert('Save the review first', 'Your scene changes have not been saved. Save review before starting media.'); return; }
    jobAction(control.dataset.jobId, 'run', control);
  }
  if (action === 'cancel-job') jobAction(control.dataset.jobId, 'cancel', control);
  if (action === 'resume-job') jobAction(control.dataset.jobId, control.dataset.resumeAction || 'run', control);
  if (action === 'refresh-destination') jobAction(control.dataset.jobId, 'destination', control);
  if (action === 'reconcile-job') jobAction(control.dataset.jobId, 'reconcile', control);
  if (action === 'add-scene') {
    const form = control.closest('form');
    const job = appState.jobs.find(item => item.id === form.dataset.jobId);
    const list = $('[data-scene-list]', form);
    if (list.children.length >= 30) { toast('The script already has 30 scenes.'); return; }
    const quote = control.hasAttribute('data-passage-index') ? scenePassages(job.page)[Number(control.dataset.passageIndex)] : '';
    const preset = quote ? { sourceQuote: quote, narration: quote.length <= 1000 ? quote : '' } : {};
    list.insertAdjacentHTML('beforeend', sceneCardMarkup(preset, list.children.length, job));
    ui.planDirty = true;
    $(preset.narration ? '[name="visualPrompt"]' : '[name="sceneNarration"]', list.lastElementChild).focus();
  }
  if (action === 'remove-scene') {
    const list = control.closest('[data-scene-list]');
    if (list.children.length <= 1) { $('[data-plan-message]', control.closest('form')).textContent = 'A plan needs at least one scene.'; $('[data-plan-message]', control.closest('form')).hidden = false; return; }
    control.closest('[data-scene-card]').remove();
    $$('.scene-number', list).forEach((node, index) => { node.textContent = index + 1; node.setAttribute('aria-label', `Scene ${index + 1}`); });
    ui.planDirty = true;
  }
  if (action === 'publish-job') {
    const card = control.closest('.delivery-card');
    if (!$('[data-confirm-publish]', card)?.checked) { showAlert('Confirm the destination', 'Check the channel and visibility, then select the confirmation box.'); return; }
    jobAction(control.dataset.jobId, 'publish', control);
  }
  if (action === 'export-embed') exportEmbed(control.dataset.jobId, control);
  if (action === 'apply-embed') {
    const card = control.closest('.delivery-card');
    if (!$('[data-confirm-site]', card)?.checked) { showAlert('Confirm the website target', 'Check the target page, then select the confirmation box.'); return; }
    jobAction(control.dataset.jobId, 'embed', control, { apply: true });
  }
  if (action === 'copy-embed') {
    const textarea = $('[data-embed-code]', control.closest('.code-box'));
    navigator.clipboard?.writeText(textarea.value).then(() => toast('Embed code copied.')).catch(() => { textarea.select(); document.execCommand('copy'); toast('Embed code copied.'); });
  }
  if (action === 'edit-destination') {
    const brand = appState.brands.find(item => item.id === control.dataset.brandId);
    navigate('brands');
    if (brand) fillBrandForm(brand);
  }
});

document.addEventListener('change', event => {
  const target = event.target;
  if (target.matches('[name="type"]')) {
    $$('[data-import-fields]').forEach(group => { group.hidden = group.dataset.importFields !== target.value; });
  }
  if (target.matches('[name="siteType"]')) showSiteFields(target.value);
  if (target.matches('[data-page-select]')) {
    if (target.checked) ui.selectedPageIds.add(target.dataset.pageSelect);
    else ui.selectedPageIds.delete(target.dataset.pageSelect);
    renderPages();
    announce(`${ui.selectedPageIds.size} pages selected.`);
  }
  if (target.matches('[data-job-picker]')) { ui.selectedJobId = target.value; ui.planDirty = false; renderStudio(); }
  if (target.matches('[data-delivery-job-picker]')) { ui.deliveryJobId = target.value; renderDelivery(); }
  if (target.matches('#brand-logo')) {
    const file = target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.addEventListener('load', () => showLogoPreview(String(reader.result || ''), file.name), { once: true });
      reader.readAsDataURL(file);
    }
  }
  if (target.matches('[name="primary"], [name="accent"], [name="primaryText"], [name="accentText"]')) syncColorPair($('#brand-form'), target);
});

document.addEventListener('input', event => {
  if (event.target.matches('[data-page-search]')) { ui.pageSearch = event.target.value; renderPages(); }
  const planForm = event.target.closest('#plan-form');
  if (planForm) {
    ui.planDirty = true;
    if (event.target.name === 'sourceQuote') {
      const job = appState.jobs.find(item => item.id === planForm.dataset.jobId);
      $('[data-scene-origin]', event.target.closest('[data-scene-card]')).textContent = sceneOrigin(job?.page, event.target.value);
    }
  }
  if (event.target.closest('#settings-form')) ui.settingsDirty = true;
  if (event.target.matches('[name="primaryText"], [name="accentText"]')) syncColorPair($('#brand-form'), event.target);
});

document.addEventListener('click', event => {
  const filter = event.target.closest('[data-job-filter]');
  if (!filter) return;
  ui.queueFilter = filter.dataset.jobFilter;
  $$('[data-job-filter]').forEach(button => button.setAttribute('aria-pressed', String(button === filter)));
  renderQueue();
});

window.addEventListener('hashchange', () => navigate(location.hash.slice(1), { replace: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadState({ quiet: true }); else window.clearTimeout(ui.pollTimer); });

const writer = bindWriter({
  api, appState, toast, loadState,
  hasUnsavedPlan: () => ui.planDirty,
  openStudio(job) {
    ui.selectedJobId = job.id;
    ui.deliveryJobId = job.id;
    renderJobPickers();
    renderStudio();
    navigate('studio');
  },
});
resetBrandForm();
navigate(location.hash.slice(1) || 'brands', { replace: true, focus: false });
loadState();

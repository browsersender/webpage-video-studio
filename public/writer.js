function briefFromForm(field) {
  let extra = {};
  if (field('extraBrief').value.trim()) {
    try { extra = JSON.parse(field('extraBrief').value); }
    catch { throw new Error('Check the JSON in Additional brief fields.'); }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra) ||
        Object.keys(extra).some(key => !['verifiedFacts', 'protectedText', 'customerQuestions', 'siblingPages'].includes(key))) {
      throw new Error('Additional fields can include verifiedFacts, protectedText, customerQuestions and siblingPages.');
    }
  }
  return {
    ...extra, pageRole: field('pageRole').value, primaryQuestion: field('primaryQuestion').value.trim(),
    requiredLinks: field('requiredLinks').value.split(/\r?\n/).map(url => url.trim()).filter(Boolean),
  };
}

export function writerReport(result) {
  const audit = result.audit ?? result.simon?.audit;
  const lines = [];
  if (audit) {
    lines.push(`Audit · ${audit.status.replaceAll('_', ' ')} · ${audit.counts.total} findings`);
    for (const f of audit.findings) lines.push(`${f.severity} · ${f.problem}\n${f.fix}`);
    for (const q of audit.factRequests) lines.push(`Evidence needed · ${q.question}\n${q.reason}`);
    for (const q of audit.questionCoverage) lines.push(`${q.status} · ${q.question}\n${q.reason}`);
    for (const claim of audit.claimChecks) lines.push(`${claim.id} · ${claim.consistency}\n${claim.reason}`);
    lines.push(...audit.validationWarnings);
    lines.push('Check the original sources before publishing. This review uses your supplied evidence.');
  } else if (result.validation?.errors?.length) {
    lines.push('Check the brief', ...result.validation.errors);
  }
  return lines.join('\n\n');
}

function bindRecovery(api, loadState) {
  const panel = document.querySelector('[data-writer-recovery]');
  const picker = panel.querySelector('select');
  const read = panel.querySelector('[data-attempt-read]');
  const close = panel.querySelector('[data-attempt-close]');
  const result = panel.querySelector('[data-attempt-result]');
  const status = panel.querySelector('[data-attempt-status]');
  const reset = () => {
    result.hidden = true;
    panel.querySelector('textarea').value = '';
    status.textContent = '';
  };
  picker.addEventListener('change', reset);
  async function review(acknowledge) {
    const key = picker.value;
    picker.disabled = read.disabled = close.disabled = true;
    try {
      const { data } = await api('/api/universal-writer/reconcile', { method: 'POST', body: { key, acknowledge } });
      if (data.closed) {
        reset();
        await loadState({quiet:true});
      } else if (picker.value === key) {
        panel.querySelector('textarea').value = data.text;
        result.hidden = false;
        status.textContent = data.text ? '' : 'No response was found. The outcome is still unknown.';
      }
    } catch (error) { status.textContent = error.message; }
    finally { picker.disabled = read.disabled = close.disabled = false; }
  }
  read.addEventListener('click', () => review(false));
  close.addEventListener('click', () => review(true));
  return (attempts = []) => {
    const previous = picker.value;
    panel.hidden = !attempts.length;
    picker.replaceChildren(...attempts.map(({title, key}) => new Option(title, key)));
    if (attempts.some(entry => entry.key === previous)) picker.value = previous;
    else reset();
  };
}

export function bindWriter({ api, appState, toast, loadState, hasUnsavedPlan, openStudio }) {
  const refreshRecovery = bindRecovery(api, loadState);
  const form = document.querySelector('#writer-form');
  const field = name => form.elements.namedItem(name);
  const find = selector => form.querySelector(selector);
  const fields = find('[data-writer-fields]');
  const content = field('content');
  const brand = field('brandId');
  const report = find('[data-writer-report]');
  const message = find('[data-form-message="writer"]');
  const status = find('[data-writer-status]');
  const undo = find('[data-writer-undo]');
  const newPage = document.querySelector('[data-writer-new]');
  const download = find('[data-writer-download]');
  let page = null;
  let busy = false;
  let dirty = false;
  let previousCopy = '';

  function refresh() {
    const words = content.value.trim().split(/\s+/).filter(Boolean).length;
    find('[data-word-count]').textContent = `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`;
    find('[data-draft-state]').textContent = [page ? `Revision ${page.revision}` : 'New page', dirty && 'Unsaved'].filter(Boolean).join(' · ');
    find('[value="video"]').textContent = words ? 'Make video' : 'Write & make video';
    find('[value="save"]').disabled = find('[value="audit"]').disabled = download.disabled = !words;
    undo.hidden = !previousCopy;
    newPage.disabled = busy;
    fields.disabled = busy;
    brand.disabled = Boolean(page);
    document.querySelector('[data-writer-setup]').hidden = appState.brands.length > 0;
  }

  function changed() {
    dirty = true;
    report.hidden = message.hidden = true;
    status.textContent = '';
    refresh();
  }

  function open(saved = null) {
    if (busy) { toast('Wait for Writer to finish first.'); return false; }
    if (dirty && !window.confirm('Discard unsaved changes in Writer?')) return false;
    const selected = brand.value;
    form.reset();
    page = saved;
    brand.value = page?.brandId || selected;
    field('topic').value = page?.title || '';
    field('url').value = page?.url || '';
    content.value = page?.writer?.content ?? page?.content ?? '';
    if (page?.writer) {
      const { type, config } = page.writer;
      field('format').value = type;
      for (const name of ['keywords', 'city', 'wordCount', 'sourceContent']) field(name).value = config[name];
      field('pipeline').checked = config.pipeline;
      const { pageRole, primaryQuestion, requiredLinks, ...extra } = config.brief;
      field('pageRole').value = pageRole;
      field('primaryQuestion').value = primaryQuestion;
      field('requiredLinks').value = requiredLinks.join('\n');
      const entries = Object.entries(extra).filter(([, value]) => value.length);
      if (entries.length) field('extraBrief').value = JSON.stringify(Object.fromEntries(entries), null, 2);
    }
    previousCopy = '';
    dirty = false;
    report.hidden = message.hidden = true;
    status.textContent = page && !page.writer ? 'You are editing the extracted text. Saving creates a new local revision.' : '';
    refresh();
    return true;
  }

  function showReport(result) {
    report.textContent = writerReport(result);
    report.dataset.review = String(result.requiresReview || !result.validation?.ok);
    report.hidden = !report.textContent;
  }

  async function submit(event) {
    event.preventDefault();
    const action = event.submitter?.value;
    if (busy || !action) return;
    message.hidden = true;
    status.textContent = '';
    const inputBrand = appState.brands.find(item => item.id === brand.value);
    try {
      if (!inputBrand) throw new Error('Save and select a brand before continuing.');
      if (action === 'video' && hasUnsavedPlan()) throw new Error('Save your open script in Studio before switching jobs.');
      const input = {
        brandId: inputBrand.id, brandRevision: inputBrand.revision, pageId: page?.id, revision: page?.revision,
        topic: field('topic').value.trim(), type: field('format').value, url: field('url').value.trim(),
        content: content.value,
        config: {
          keywords: field('keywords').value, city: field('city').value, wordCount: Number(field('wordCount').value),
          sourceContent: field('sourceContent').value, pipeline: field('pipeline').checked, brief: briefFromForm(field),
        },
      };
      const post = async operation => (await api(`/api/universal-writer/${operation}`, { method: 'POST', body: input })).data;
      busy = true;
      refresh();
      if (action === 'audit') {
        status.textContent = 'Checking this copy against your brief with ChatGPT…';
        showReport(await post('audit'));
        status.textContent = 'Audit complete. Your copy is unchanged.';
        return;
      }
      if (action === 'generate' || (action === 'video' && !input.content.trim())) {
        if (window.matchMedia('(max-width: 1080px)').matches) content.scrollIntoView({ block: 'center' });
        status.textContent = input.config.pipeline ? 'Planning, writing and auditing with ChatGPT…' : 'Writing with ChatGPT…';
        const result = await post('generate');
        previousCopy = content.value;
        content.value = result.content;
        input.content = content.value;
        dirty = true;
        showReport(result);
        if (result.requiresReview) {
          status.textContent = 'Review the flagged items before starting a video. The draft is unsaved.';
          return;
        }
        if (action === 'generate') {
          status.textContent = 'Draft ready. Edit it here, then save the page or make a video.';
          return;
        }
      }
      status.textContent = 'Saving page…';
      const result = await post(action);
      page = result.page;
      dirty = false;
      if (!result.validation.ok) showReport(result);
      status.textContent = `Saved revision ${page.revision} in Pages.`;
      await loadState({ quiet: true });
      if (result.job) {
        if (hasUnsavedPlan() || !appState.jobs.some(job => job.id === result.job.id)) {
          toast('Page saved. Open the video in Queue.'); return;
        }
        openStudio(result.job);
        toast(result.queued ? 'Page saved. Planning the script and scenes.' : `Same video source. Opened the job from revision ${result.job.page.revision}.`);
      }
    } catch (error) {
      status.textContent = '';
      if (error.code === 'UNKNOWN_OUTCOME') await loadState({ quiet: true });
      message.hidden = false;
      message.textContent = error.message;
      message.scrollIntoView({ block: 'nearest' });
    } finally {
      busy = false;
      refresh();
    }
  }

  form.addEventListener('submit', submit);
  form.addEventListener('input', changed);
  newPage.addEventListener('click', () => { if (open()) field('topic').focus(); });
  undo.addEventListener('click', () => {
    [content.value, previousCopy] = [previousCopy, content.value];
    changed();
  });
  download.addEventListener('click', () => {
    const link = document.createElement('a');
    const slug = field('topic').value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
    link.download = slug + '.md';
    link.href = URL.createObjectURL(new Blob([content.value], { type: 'text/markdown;charset=utf-8' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  window.addEventListener('beforeunload', event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = true; }
  });
  refresh();
  return { open, refresh() { refresh(); refreshRecovery(appState.writerAttempts); } };
}

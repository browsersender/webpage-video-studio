const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu;

function finiteSeconds(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a finite non-negative number.`);
  return number;
}

function captionText(value) {
  if (typeof value !== 'string') throw new Error('Caption text is required.');
  const text = value.normalize('NFKC').replace(/\r\n?/gu, '\n').replace(CONTROL, '')
    .split('\n').map(line => line.replace(/[\t ]+/gu, ' ').trim()).filter(Boolean).join('\n').trim();
  if (!text || text.length > 500) throw new Error('Caption text must contain 1 to 500 characters.');
  return text;
}

export function validateCaptionCues(cues, durationSeconds) {
  const duration = finiteSeconds(durationSeconds, 'Package duration');
  if (!Array.isArray(cues) || cues.length === 0) throw new Error('Measured timed caption cues are required for a complete package.');
  let previousEnd = 0;
  return cues.map((cue, index) => {
    if (!cue || typeof cue !== 'object') throw new Error(`Caption cue ${index + 1} is invalid.`);
    const start = finiteSeconds(cue.start, `Caption cue ${index + 1} start`);
    const end = finiteSeconds(cue.end, `Caption cue ${index + 1} end`);
    if (end <= start) throw new Error(`Caption cue ${index + 1} must end after it starts.`);
    if (start + 0.0005 < previousEnd) throw new Error(`Caption cue ${index + 1} overlaps the previous cue.`);
    if (end > duration + 0.050) throw new Error(`Caption cue ${index + 1} ends after the package clock.`);
    previousEnd = end;
    return { start, end: Math.min(end, duration), text: captionText(cue.text) };
  });
}

function srtTimestamp(seconds) {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const secs = Math.floor((milliseconds % 60_000) / 1000);
  const millis = milliseconds % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function captionCuesToSrt(cues) {
  return cues.map((cue, index) => `${index + 1}\n${srtTimestamp(cue.start)} --> ${srtTimestamp(cue.end)}\n${cue.text}\n`).join('\n');
}

function parseTimestamp(value) {
  const match = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/u.exec(value.trim());
  if (!match) throw new Error(`Invalid SRT timestamp: ${value}`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
}

export function parseSrt(text) {
  const normalized = String(text).replace(/\r\n?/gu, '\n').trim();
  if (!normalized) return [];
  return normalized.split(/\n{2,}/u).map((block, index) => {
    const lines = block.split('\n');
    if (!/^\d+$/u.test(lines[0] || '')) throw new Error(`Invalid SRT cue number at block ${index + 1}.`);
    const timing = /^(.*?)\s+-->\s+(.*?)$/u.exec(lines[1] || '');
    if (!timing) throw new Error(`Invalid SRT timing at block ${index + 1}.`);
    return { start: parseTimestamp(timing[1]), end: parseTimestamp(timing[2]), text: lines.slice(2).join('\n').trim() };
  });
}

export function normalizeOverlayText(value, { maxLines = 1, lineLength = 54 } = {}) {
  const words = String(value ?? '').normalize('NFKC').replace(/\r\n?/gu, ' ').replace(CONTROL, '')
    .replace(/\s+/gu, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return '';
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= lineLength || !current) {
      current = candidate.slice(0, lineLength);
      continue;
    }
    lines.push(current);
    current = word.slice(0, lineLength);
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  const joinedWords = lines.join(' ').split(/\s+/u).length;
  if (joinedWords < words.length && lines.length) {
    const last = lines.length - 1;
    lines[last] = `${lines[last].slice(0, Math.max(1, lineLength - 1)).trimEnd()}…`;
  }
  return lines.slice(0, maxLines).join('\n');
}

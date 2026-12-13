import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Only this fixed example belongs in a share file. Never read project or user data.
export async function buildStoryboard() {
  const asset = (name, encoding) => readFile(new URL('../public/porchlight/' + name, import.meta.url), encoding);
  let html = await asset('index.html', 'utf8');
  const css = await asset('story.css', 'utf8');
  const js = await asset('story.js', 'utf8');
  html = html.replace('<link rel="stylesheet" href="story.css">', () => '<style>' + css + '</style>')
    .replace('<script src="story.js"></script>', () => '<script>' + js + '</script>');
  for (const file of ['before.jpg', 'after.jpg', 'compare.jpg']) {
    const data = await asset(file, 'base64');
    html = html.replace('src="' + file + '"', () => 'src="data:image/jpeg;base64,' + data + '"');
  }
  if (/\b(?:src|href)="(?!data:)/.test(html)) throw new Error('The storyboard still needs an external file.');
  return html;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = path.resolve(process.argv[2] || 'Webpage-Video-Studio.html');
  if (path.extname(target).toLowerCase() !== '.html') throw new Error('Choose a new .html file for the storyboard.');
  await writeFile(target, await buildStoryboard(), { flag: 'wx' });
  console.log('Open this file in a browser or send it on its own.\n' + target);
}

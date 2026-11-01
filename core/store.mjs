/**
 * Minimal JSON file store (replaces Ghost Engine core/store.mjs).
 * One JSON file per record under <UW_DATA_DIR or ./data>/<namespace>/<id>.json.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function safeId(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]/g, '_');
}

export class Store {
  constructor(namespace) {
    const base = process.env.UW_DATA_DIR || path.join(ROOT, 'data');
    this.dir = path.join(base, safeId(namespace));
  }

  async save(id, value) {
    await fs.mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, `${safeId(id)}.json`);
    await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf8');
    return file;
  }

  async load(id) {
    try {
      return JSON.parse(await fs.readFile(path.join(this.dir, `${safeId(id)}.json`), 'utf8'));
    } catch {
      return null;
    }
  }

  async list() {
    try {
      return (await fs.readdir(this.dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    } catch {
      return [];
    }
  }
}

export default Store;

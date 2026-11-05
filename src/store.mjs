import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
export const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export const id = () => randomUUID();
export const now = () => new Date().toISOString();
export function createStore(root) {
  fs.mkdirSync(root, {recursive:true});
  const db = new DatabaseSync(path.join(root, 'studio.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(kind,id));');
  const get = db.prepare('SELECT body FROM records WHERE kind=? AND id=?');
  const list = db.prepare('SELECT body FROM records WHERE kind=? ORDER BY rowid DESC');
  const write = db.prepare('INSERT INTO records(kind,id,body) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body');
  const insert = db.prepare('INSERT INTO records(kind,id,body) VALUES(?,?,?)');
  return {root, get:(kind,id)=>{const r=get.get(kind,id);return r?JSON.parse(r.body):null;}, list:kind=>list.all(kind).map(r=>JSON.parse(r.body)), put:(kind,value)=>{(kind.endsWith('Versions')?insert:write).run(kind,value.id,JSON.stringify(value));return value;}, version:(kind,value)=>{const singular=kind==='brands'?'brand':'page';db.exec('BEGIN IMMEDIATE');try{const previous=get.get(kind,value.id);if((previous?JSON.parse(previous.body).revision:0)!==value.revision-1)throw new Error('Version conflict. Refresh before saving.');insert.run(singular+'Versions',`${value.id}:${value.revision}`,JSON.stringify({...value,id:`${value.id}:${value.revision}`,[singular+'Id']:value.id}));write.run(kind,value.id,JSON.stringify(value));db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}, close:()=>db.close()};
}

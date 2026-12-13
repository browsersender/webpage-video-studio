/**
 * Standalone HTTP server for the SEO Universal Writer.
 *   POST /api/universal-writer/generate   body = generate() request
 *   GET  /health
 * Port: UW_PORT (default 3710). Binds to 127.0.0.1 unless UW_HOST is set.
 */
import http from 'node:http';
import { routes } from './index.mjs';
import { getDefaultModel } from './core/llm.mjs';

const PORT = Number(process.env.UW_PORT) || 3710;
const HOST = process.env.UW_HOST || '127.0.0.1';
const MAX_BODY = 1024 * 1024;

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, name: 'seo-universal-writer', model: await getDefaultModel() });
  }
  const route = routes.find((r) => r.method === req.method && r.path === url.pathname);
  if (!route) return send(res, 404, { success: false, error: 'not found' });
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const out = await route.handler(Object.fromEntries(url.searchParams), body);
    return send(res, out && out.success === false ? 400 : 200, out);
  } catch (e) {
    return send(res, 400, { success: false, error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`seo-universal-writer listening on http://${HOST}:${PORT}`);
});

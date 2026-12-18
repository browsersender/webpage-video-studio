import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { hash } from './store.mjs';
import { analyzeZones } from '../writer/lib/zones.mjs';
const LIMIT = 2*1024*1024;
export function isPublicAddress(address) {
  if(net.isIP(address)===4) {
    const [a,b,c] = address.split('.').map(Number);
    return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0))||(a===100&&b>=64&&b<=127)||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
  }
  const a=address.toLowerCase();
  if(a.startsWith('::ffff:')) return isPublicAddress(a.slice(7));
  return net.isIP(a)===6 && /^[23]/.test(a) && !a.startsWith('2001:db8:') && !a.startsWith('2002:') && !/^2001:0*:/i.test(a);
}
export async function fetchPage(input, redirects=0) {
  const url=new URL(input); if(!['http:','https:'].includes(url.protocol)||url.username||url.password) throw new Error('Use a public http or https page URL.');
  if(url.port&&url.port!==(url.protocol==='https:'?'443':'80'))throw new Error('Page imports use the standard HTTP or HTTPS port.');
  const hostname=url.hostname.replace(/^\[|\]$/g,'');
  const addresses=net.isIP(hostname)?[{address:hostname,family:net.isIP(hostname)}]:await dns.lookup(hostname,{all:true});
  const local=new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map(a=>normalizeAddress(a.address)));
  if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)||local.has(normalizeAddress(a.address)))) throw new Error('Private and local network URLs cannot be imported.');
  const selected=addresses[0];
  const response=await new Promise((resolve,reject)=>{
    const req=(url.protocol==='https:'?https:http).get(url,{headers:{'User-Agent':'WebpageVideoStudio/0.1','Accept':'text/html,text/plain','Accept-Encoding':'identity'},lookup:(_host,options,cb)=>cb(null,options.all?[selected]:selected.address,selected.family)},res=>{
      if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();return resolve({redirect:new URL(res.headers.location,url).href});}
      if(res.statusCode!==200){res.resume();return reject(new Error(`Page returned HTTP ${res.statusCode}`));}
      if(!/^(text\/html|text\/plain|application\/xhtml\+xml)/i.test(res.headers['content-type']||'')){res.resume();return reject(new Error('The URL must return an HTML or text page.'));}
      let bytes=0; const chunks=[];res.on('data',c=>{bytes+=c.length;if(bytes>LIMIT)req.destroy(new Error('Page exceeds 2 MiB intake limit.'));else chunks.push(c);});
      res.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8'),url:url.href}));res.on('error',reject);
    });req.on('socket',socket=>socket.once('connect',()=>{if(normalizeAddress(socket.remoteAddress)!==normalizeAddress(selected.address))req.destroy(new Error('Page connection did not match its resolved public address.'));}));req.setTimeout(20000,()=>req.destroy(new Error('Page request timed out.')));req.on('error',reject);
  });
  if(response.redirect){if(redirects>=4)throw new Error('Too many page redirects.');return fetchPage(response.redirect,redirects+1);}return response;
}
function normalizeAddress(address){const a=String(address||'').replace(/^::ffff:/i,'');return net.isIP(a)===6?new URL(`http://[${a}]`).hostname:a;}
function extractCopy(copy, html) {
  if (typeof copy !== 'string' || Buffer.byteLength(copy) > LIMIT) throw new Error('HTML must be text under 2 MiB.');
  return analyzeZones(copy, { html });
}

export function sourceFromZones(zones, type, url, title = zones.title) {
  const content = zones.text;
  if (content.length < 20) throw new Error('The page needs at least 20 characters of usable content.');
  if (content.length > 200000) throw new Error('Extracted content exceeds 200,000 characters.');
  // The derived map is not a new video identity. Keep older reviewed scripts reusable.
  const zoneMap = { end: zones.zone1.end, sections: zones.sections };
  return { title, content, url, sourceType: type, sourceHash: hash({ url, title, content }), zoneMap };
}

export function extractHtml(html) {
  const { title, content } = sourceFromZones(extractCopy(html, true), 'html', '');
  return { title, content };
}
export function normalizePageUrl(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid page URL.'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid page URL.');
  url.hash = '';
  return url.href;
}
export async function importSource(input) {
  let url=input.url||'',zones,title=input.title;
  if(input.type==='url'){const response=await fetchPage(url);url=response.url;zones=extractCopy(response.html, true);}
  else if(input.type==='html')zones=extractCopy(input.html, true);
  else if(input.type==='writer'){
    let result=input.writer;if(typeof result==='string'){try{result=JSON.parse(result);}catch{result={content:result};}}
    if(result?.success===false)throw new Error('The Writer result reports a failure.');
    const data=result?.data||result;if(typeof data?.content!=='string')throw new Error('Writer input must contain content or data.content.');
    zones=extractCopy(data.content, false);title ||= data.title || 'SEO article';
  }else throw new Error('Choose URL, HTML, or Writer content.');
  return sourceFromZones(zones, input.type, normalizePageUrl(url), title || zones.title);
}

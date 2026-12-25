const strings=names=>Object.fromEntries(names.split(' ').map(key=>[key,'string']));
const numbers=names=>Object.fromEntries(names.split(' ').map(key=>[key,'number']));
const env='env';
const site={...strings('type adapter sourceRoot sourceFile expectedSourceHash expectedContentHash expectedGeneratorHash expectedBuildScriptHash registryPath generatorPath buildScript outputRoot pagePath contentOwner editor baseUrl pageUrl authScheme'),pageId:'scalar',buildTimeoutMs:'number',credentialEnv:env,expectedSourceFingerprint:strings('registrySha256 generatorSha256'),conditionalWrite:{ownerQualified:'boolean',...strings('contract pluginVersion')}};
export const brandSchema={...strings('id name website logoPath logoUrl cta visualStyle channelId visibility updatedAt'),revision:'number',durationSeconds:'number',colors:strings('primary accent'),referenceAssets:'references',youtubeCredentialEnv:env,siteCredentialEnv:env,credentialEnv:env,youtube:{credentialEnv:env},site};
export const settingsSchema={...strings('id mediaRoot ffmpegPath ffprobePath codexPath codexHome codexModel codexEffort chromePath textProvider auditProvider planningProvider imageProvider narrationProvider storageMode renderStyle aspectRatio ttsVoice geminiModel anthropicModel openaiModel ollamaModel'),sceneContinuity:'boolean',surgicalRepair:'boolean',...numbers('maxMediaBytes maxJobBytes concurrency reservePercent retentionDays codexTimeoutMs'),publication:{youtube:{credentialEnvByBrand:'envMap',...strings('captionLanguage'),...numbers('chunkSizeBytes timeoutMs')},site:{credentialEnvByBrand:'envMap',timeoutMs:'number'}}};
export const unavailableVideoMessage='Generated moving footage is unavailable through the verified ChatGPT workflow. Create a new video using ChatGPT images with pan and zoom; existing jobs are preserved.';
export function validateConfig(value,schema,label='configuration'){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(`${label} must be an object.`);
 for(const [key,v]of Object.entries(value)){
  const rule=schema[key];if(!rule)throw new Error(`Unknown ${label} field: ${key}.`);
  if(rule==='env'){if(v!==''&&(typeof v!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(v)))throw new Error(`${key} must be an environment variable name.`);}
  else if(rule==='envMap'){if(!v||typeof v!=='object'||Array.isArray(v))throw new Error(`${key} must map brand IDs to variable names.`);for(const x of Object.values(v))validateConfig({ref:x},{ref:env},key);}
  else if(rule==='string'){if(typeof v!=='string'||v.length>32768)throw new Error(`${key} must be bounded text.`);}
  else if(rule==='number'){if(!Number.isFinite(Number(v)))throw new Error(`${key} must be numeric.`);}
  else if(rule==='boolean'){if(typeof v!=='boolean')throw new Error(`${key} must be true or false.`);}
  else if(rule==='scalar'){if(!['number','string'].includes(typeof v))throw new Error(`${key} must be text or numeric.`);}
  else if(rule==='references'){if(!Array.isArray(v)||v.length>10)throw new Error('Use at most ten reference images.');for(const x of v)validateConfig(x,strings('path sha256 role'),key);}
  else validateConfig(v,rule,`${label}.${key}`);
 }
 return value;
}
export function safeError(message){let value=String(message||'Operation failed.');for(const [key,secret]of Object.entries(process.env)){if(/token|secret|password|api_?key|credential/i.test(key)&&secret?.length>=8)value=value.split(secret).join('[redacted]');}return value.slice(0,2000).replace(/Bearer\s+[\w.\-]+/gi,'Bearer [redacted]');}

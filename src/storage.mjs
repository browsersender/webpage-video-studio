import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
const exec=promisify(execFile);
export const defaults={mediaRoot:'',storageMode:'sola',maxMediaBytes:2147483648,maxJobBytes:268435456,concurrency:1,reservePercent:10,retentionDays:30,ffmpegPath:'ffmpeg',ffprobePath:'ffprobe'};
export function contained(root,target){const relative=path.relative(path.resolve(root),path.resolve(target));return relative===''||(!relative.startsWith('..')&&!path.isAbsolute(relative));}
export async function directoryBytes(root){let total=0;try{for(const item of await fs.readdir(root,{withFileTypes:true})){const full=path.join(root,item.name);if(item.isSymbolicLink())throw new Error('Media roots cannot contain symbolic links.');if(item.isDirectory())total+=await directoryBytes(full);else total+=(await fs.stat(full)).size;}}catch(error){if(error.code!=='ENOENT')throw error;}return total;}
async function ensureNoSymlinkAncestors(target){
  let cursor=target;
  while(cursor!==path.dirname(cursor)){
    try{if((await fs.lstat(cursor)).isSymbolicLink())throw new Error('Media path cannot traverse a link.');}
    catch(e){if(e.code!=='ENOENT')throw e;}
    cursor=path.dirname(cursor);
  }
}
async function existingAncestor(target){
  let cursor=target;
  while(cursor!==path.dirname(cursor)){
    try{await fs.stat(cursor);return cursor;}
    catch(e){if(e.code!=='ENOENT')throw e;}
    cursor=path.dirname(cursor);
  }
  return cursor;
}
export async function qualifyLocalStorage(settings){
  if(!settings.mediaRoot||!path.isAbsolute(settings.mediaRoot))throw new Error('Select an absolute app-owned folder in Settings for local media storage.');
  const mediaRoot=path.resolve(settings.mediaRoot);
  if(mediaRoot===path.parse(mediaRoot).root)throw new Error('Choose an app-owned subfolder, not the volume root.');
  await ensureNoSymlinkAncestors(mediaRoot);
  const used=await directoryBytes(mediaRoot);
  const ancestor=await existingAncestor(mediaRoot);
  const stats=await fs.statfs(ancestor);
  const freeBytes=Number(stats.bavail)*Number(stats.bsize);
  const maxJobBytes=Number(settings.maxJobBytes??defaults.maxJobBytes);
  const maxMediaBytes=Number(settings.maxMediaBytes??defaults.maxMediaBytes);
  if(used+maxJobBytes>maxMediaBytes||freeBytes<maxJobBytes)throw new Error('Media budget or free space is too low for another job.');
  await fs.mkdir(mediaRoot,{recursive:true});
  return {ready:true,issues:[],root:mediaRoot,volume:{label:'LOCAL_MEDIA',mode:'local',path:mediaRoot},usedBytes:used,freeBytes};
}
export async function qualifyStorage(settings) {
  if(String(settings?.storageMode||'').toLowerCase()==='local')return qualifyLocalStorage(settings);
  if(!settings.mediaRoot||!path.isAbsolute(settings.mediaRoot))throw new Error('Select an absolute folder on a qualified SOLA_MEDIA volume in Settings.');
  const mediaRoot=path.resolve(settings.mediaRoot);
  if(process.platform!=='win32')throw new Error('SOLA_MEDIA volume qualification currently requires Windows. Set storageMode to "local" in Settings for a verified local folder.');
  const drive=path.parse(mediaRoot).root.slice(0,2);
  if(!/^[A-Za-z]:$/.test(drive))throw new Error('A local SOLA_MEDIA volume is required.');
  const script=`$ErrorActionPreference='Stop'; $mediaVolume=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${drive}'"; $mediaDisk=Get-Partition -DriveLetter '${drive[0]}' | Get-Disk; [pscustomobject]@{DeviceID=$mediaVolume.DeviceID;VolumeName=$mediaVolume.VolumeName;VolumeSerialNumber=$mediaVolume.VolumeSerialNumber;FreeSpace=$mediaVolume.FreeSpace;DiskUniqueId=$mediaDisk.UniqueId;DiskSerialNumber=$mediaDisk.SerialNumber} | ConvertTo-Json -Compress`;
  const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:10000});
  const volume=JSON.parse(stdout);if(volume.VolumeName!=='SOLA_MEDIA'||!volume.VolumeSerialNumber||!String(volume.DiskUniqueId||'').trim())throw new Error('The selected drive is not an identified SOLA_MEDIA volume and physical disk.');
  if(mediaRoot===path.parse(mediaRoot).root)throw new Error('Choose an app-owned subfolder, not the volume root.');
  await ensureNoSymlinkAncestors(mediaRoot);
  const used=await directoryBytes(mediaRoot);if(used+settings.maxJobBytes>settings.maxMediaBytes||Number(volume.FreeSpace)<settings.maxJobBytes)throw new Error('Media budget or free space is too low for another job.');
  await fs.mkdir(mediaRoot,{recursive:true});return {ready:true,issues:[],root:mediaRoot,volume:{label:volume.VolumeName,serial:volume.VolumeSerialNumber,physicalDiskId:String(volume.DiskUniqueId).trim(),physicalDiskSerial:String(volume.DiskSerialNumber||'').trim()},usedBytes:used};
}

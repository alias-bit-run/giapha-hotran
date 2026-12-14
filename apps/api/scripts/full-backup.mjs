// Offline snapshot: stop all API writers before running.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { backupDatabase, defaultDbPath } from '../src/db.js';
const hash = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const [mode, location, confirmation] = process.argv.slice(2);
if (!['save','restore','verify'].includes(mode) || !location || (mode !== 'verify' && confirmation !== '--offline')) throw Error('Usage: full-backup.mjs save|restore|verify DIRECTORY [--offline]');
const dbPath = path.resolve(process.env.DB_PATH || defaultDbPath);
const bundle = path.resolve(location);
function verify(dir) {
 const manifest = JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw Error('Invalid manifest');
 const names = new Set();
 for (const item of manifest.files) {
  if (!/^(database\.sqlite|media\/[a-f0-9-]{36})$/.test(item.name) || names.has(item.name)) throw Error('Invalid file name');
  names.add(item.name); const p=path.join(dir,item.name);
  if (!fs.lstatSync(p).isFile() || hash(p)!==item.sha256) throw Error('Checksum mismatch: '+item.name);
 }
 if (!names.has('database.sqlite')) throw Error('Missing database');
 const db=new DatabaseSync(path.join(dir,'database.sqlite'),{readOnly:true});
 try {
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw Error('Invalid database');
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='album_media'").get()) for(const row of db.prepare('SELECT id,size FROM album_media').all()) {
   if(!names.has('media/'+row.id) || fs.statSync(path.join(dir,'media',row.id)).size!==row.size) throw Error('Missing media: '+row.id);
  }
 } finally {db.close();}
 return manifest;
}
if(mode==='save') {
 if(!fs.existsSync(dbPath)||fs.existsSync(bundle)) throw Error('Database missing or destination exists');
 const temp=bundle+'.partial-'+randomUUID(); fs.mkdirSync(path.join(temp,'media'),{recursive:true,mode:0o700});
 try {
  const db=new DatabaseSync(dbPath,{readOnly:true}); try {backupDatabase(db,path.join(temp,'database.sqlite'));} finally {db.close();}
  const copy=new DatabaseSync(path.join(temp,'database.sqlite'),{readOnly:true});
  const files=['database.sqlite'];
  try {if(copy.prepare("SELECT 1 FROM sqlite_master WHERE name='album_media'").get()) for(const {id} of copy.prepare('SELECT id FROM album_media').all()) {
   if(!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid media ID');
   fs.copyFileSync(path.join(path.dirname(dbPath),'media',id),path.join(temp,'media',id)); files.push('media/'+id);
  }} finally {copy.close();}
  fs.writeFileSync(path.join(temp,'manifest.json'),JSON.stringify({version:1,created:new Date().toISOString(),files:files.map(name=>({name,sha256:hash(path.join(temp,name))}))},null,2));
  verify(temp); fs.renameSync(temp,bundle);
 } catch(e){fs.rmSync(temp,{recursive:true,force:true});throw e;}
} else if(mode==='restore') {
 const manifest=verify(bundle); const dest=path.dirname(dbPath); const media=path.join(dest,'media');
 if([dbPath,dbPath+'-wal',dbPath+'-shm',media].some(p=>fs.existsSync(p))) throw Error('Restore requires an empty destination; existing data untouched');
 fs.mkdirSync(dest,{recursive:true}); const temp=fs.mkdtempSync(path.join(dest,'.restore-'));
 try {fs.mkdirSync(path.join(temp,'media')); for(const {name} of manifest.files) fs.copyFileSync(path.join(bundle,name),path.join(temp,name));
 fs.renameSync(path.join(temp,'media'),media); fs.renameSync(path.join(temp,'database.sqlite'),dbPath);
 } finally {fs.rmSync(temp,{recursive:true,force:true});}
} else verify(bundle);
console.log('OK: '+mode+' '+bundle);

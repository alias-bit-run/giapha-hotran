import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {defaultDbPath} from '../src/db.js';
const [source,flag]=process.argv.slice(2);
if(!source||flag!=='--offline') throw Error('Stop API first; supply SQLite file and --offline');
const dest=path.resolve(process.env.DB_PATH||defaultDbPath), src=path.resolve(source);
if(src===dest||!fs.existsSync(src)||!fs.existsSync(dest)) throw Error('Invalid source or destination');
for(const p of [dest,src]) for(const suffix of ['-wal','-shm']) if(fs.existsSync(p+suffix)) throw Error('SQLite sidecar exists; stop API and checkpoint first: '+p+suffix);
const db=new DatabaseSync(src,{readOnly:true});
try{if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed');for(const table of ['users','people'])if(!db.prepare('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?').get(table))throw Error('Missing table: '+table); }finally{db.close();}
const backup=dest+'.before-restore-'+Date.now();fs.copyFileSync(dest,backup,fs.constants.COPYFILE_EXCL);const temp=dest+'.restore-tmp';fs.copyFileSync(src,temp,fs.constants.COPYFILE_EXCL);try{fs.renameSync(temp,dest);}catch(e){fs.rmSync(temp,{force:true});throw e;}console.log('RESTORE OK. Previous database: '+backup+'; media not restored.');

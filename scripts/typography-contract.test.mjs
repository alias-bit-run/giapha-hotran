import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const stylesDir=join(root,'apps/web/src');
const sheets=Object.fromEntries(readdirSync(stylesDir).filter(name=>name.endsWith('.css'))
 .map(name=>[name,readFileSync(join(stylesDir,name),'utf8')]));
const main=readFileSync(join(stylesDir,'main.jsx'),'utf8');

test('Noto Sans is the only authoritative Vietnamese font family',()=>{
 const definitions=[];
 for(const [file,css] of Object.entries(sheets))
  for(const match of css.matchAll(/--app-font-family\s*:/g))
   definitions.push(file);
 assert.deepEqual(definitions,['styles.css'],'Do not redefine the primary font in phase or mobile overrides');
 assert.match(sheets['styles.css'],/--app-font-family\s*:\s*"Noto Sans","Segoe UI",Arial,sans-serif/);
 assert.match(sheets['mobile.css'],/@fontsource\/noto-sans\/400\.css/);
 assert.match(sheets['mobile.css'],/@fontsource\/noto-sans\/600\.css/);
 assert.match(sheets['mobile.css'],/@fontsource\/noto-sans\/700\.css/);
});

test('Heritage headings share the same font without an unloaded serif fallback',()=>{
 assert.match(sheets['di-san-viet.css'],/--ds-heading-font\s*:\s*var\(--app-font-family\)/);
 assert.match(sheets['di-san-viet.css'],/var\(--ds-heading-font\)/);
 for(const [file,css] of Object.entries(sheets)){
  assert.doesNotMatch(css,/Noto Serif|Times New Roman|font-family\s*:\s*(?:["']?Georgia\b)/i,
   file+' must not select an unloaded second typeface');
 }
 assert.match(main,/import\s+["']\.\/di-san-viet\.css["']/);
});

test('Text-size accessibility preferences continue to scale typography independently of family',()=>{
 assert.match(sheets['phase34.css'],/--reading-size\s*:\s*18px/);
 assert.match(sheets['phase34.css'],/font-size\s*:\s*var\(--reading-size\)/);
 assert.match(sheets['phase34.css'],/html\[data-senior=true\]/);
 assert.match(sheets['mobile.css'],/@media\s*\(max-width:\s*800px\)/);
});

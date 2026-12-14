import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
mkdirSync('menu-artifacts', {recursive:true});
await build({stdin:{contents:`import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; import {Icon,heritageIconNames} from './apps/web/src/HeritageIcon.jsx'; export const names=heritageIconNames; export const render=(name,small=false)=>renderToStaticMarkup(React.createElement(Icon,{children:name,small}));`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,platform:'node',format:'cjs',external:['react','react-dom/server'],outfile:'menu-artifacts/icon-fixture.cjs'});
const require = createRequire(import.meta.url);
const {names,render}=require('../menu-artifacts/icon-fixture.cjs');
for(const name of names)test('Vector icon '+name,()=>{
 const html=render(name);assert.ok(html.includes('data-icon="'+name+'"'));assert.ok(html.includes('aria-hidden="true"'));assert.ok(html.includes('focusable="false"'));assert.ok(html.includes('viewBox="0 0 24 24"'));assert.ok(html.includes('stroke-width="1.7"'));assert.ok(!/<(?:img|image|script|foreignObject)|\bid=|\bhref=|\bonload=/i.test(html));
});
test('approved symbols are distinct and line icons are not mistaken for navigation buttons',()=>{
 for(const n of ['home','roots','lineage','calendar','scroll','book','mail','inbox','user','shield','settings','search','more'])assert.ok(names.includes(n));
 assert.notEqual(render('mail'),render('inbox'));assert.ok(render('user',true).includes('heritage-action'));assert.ok(!render('home').includes('<button'));
 assert.ok(render('not-a-symbol').includes('data-icon="activity"'));assert.ok(render('__proto__').includes('data-icon="activity"'));
});
test('navigation uses the existing permission-filtered items and leaves private routes private',()=>{
 const main=readFileSync('apps/web/src/main.jsx','utf8');assert.ok(main.includes('items={visibleNavigation}'));assert.ok(main.includes('<PublicNavigation sections={sections}'));
 const component=readFileSync('apps/web/src/HeritageNavigation.jsx','utf8');assert.ok(!component.includes('fetch('));assert.ok(!component.includes('/api/'));assert.ok(!component.includes('window.location ='));
});

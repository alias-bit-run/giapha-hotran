// One-time, idempotent source integration, run and committed by feature-branch CI.
// Abort on unexpected source instead of replacing unrelated code.
import {readFileSync,writeFileSync} from 'node:fs';
const path='apps/web/src/main.jsx';let source=readFileSync(path,'utf8');
const marker='// Contact center integration v1';
if(!source.includes(marker)){
 const importAnchor='import "./phase51.css";';
 if(source.split(importAnchor).length!==2)throw Error('Expected one phase51 import');
 source=source.replace(importAnchor,importAnchor+'\n'+marker+'\nimport { ContactInbox, PublicContact } from "./ContactCenter.jsx";');
 const start=source.indexOf('function InboxPage('),end=source.indexOf('\nfunction WebsitePage(',start);
 if(start<0||end<start)throw Error('Inbox component boundary not found');
 source=source.slice(0,start)+'function InboxPage() { return <ContactInbox />; }\n'+source.slice(end);
 const anchor='{section === "Liên hệ" && <section className="public-section public-form-section">';
 const from=source.indexOf(anchor),finish=source.indexOf('</form></section>}',from);
 if(from<0||finish<from||source.split(anchor).length!==2)throw Error('Public contact form boundary not found');
 source=source.slice(0,from)+'{section === "Liên hệ" && <PublicContact templeAddress={templeAddress} />}'+source.slice(finish+'</form></section>}'.length);
 writeFileSync(path,source);
}
const configPath='wrangler.jsonc';let config=readFileSync(configPath,'utf8');
if(!config.includes('"main":"cloudflare/contact-worker.mjs"')&&!config.includes('"main": "cloudflare/contact-worker.mjs"')){
 const expr=/"main"\s*:\s*"cloudflare\/worker\.mjs"/g;
 if([...config.matchAll(expr)].length!==1)throw Error('Unexpected Worker entrypoint');
 config=config.replace(expr,'"main": "cloudflare/contact-worker.mjs"');writeFileSync(configPath,config);
}
console.log('Contact center source integration complete. Database data was not touched.');

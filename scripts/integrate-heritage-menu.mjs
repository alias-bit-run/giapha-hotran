import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'apps/web/src/main.jsx';
let source = readFileSync(path, 'utf8');
function once(old, replacement) {
  assert.equal(source.split(old).length, 2, 'Expected unique navigation anchor: ' + old.slice(0, 100));
  source = source.replace(old, replacement);
}
if (!source.includes('// Heritage menu integration v1')) {
  once('import { SafetyCenter } from "./SafetyCenter.jsx";', 'import { SafetyCenter } from "./SafetyCenter.jsx";\n// Heritage menu integration v1\nimport { PublicNavigation, MemberQuickNavigation } from "./HeritageNavigation.jsx";');
  once('{ id: "inbox", label: "Hòm thư", icon: "mail", badge: true }', '{ id: "inbox", label: "Hòm thư", icon: "inbox", badge: true }');
  once('{ id: "website", label: "Website dòng họ", icon: "palace",', '{ id: "website", label: "Website dòng họ", icon: "settings",');
  once('{ id: "safety", label: "An toàn dữ liệu", icon: "archive" }', '{ id: "safety", label: "An toàn dữ liệu", icon: "safety" }');
  once('{ id: "admins", label: "Quản trị viên", icon: "stewards" }', '{ id: "admins", label: "Quản trị viên", icon: "shield" }');
  once('<button className="mobile-menu-toggle" aria-expanded={mobileMenu} onClick={()=>setMobileMenu(v=>!v)}>☰ Menu dòng họ</button><nav className="side-nav">', '<MemberQuickNavigation items={visibleNavigation} active={active === "personProfile" ? profileReturnPage : active} open={mobileMenu} onToggle={() => setMobileMenu(v => !v)} onClose={() => setMobileMenu(false)} onNavigate={id => { navigateToSection(id); setMobileMenu(false); }} panelId="family-navigation" />\n        <nav id="family-navigation" className="side-nav" aria-label="Tất cả menu dòng họ">');
  once('<button className={`nav-item ${active === item.id || active === "personProfile" && profileReturnPage === item.id ? "active" : ""}`} onClick=', '<button aria-current={active === item.id || active === "personProfile" && profileReturnPage === item.id ? "page" : undefined} className={`nav-item ${active === item.id || active === "personProfile" && profileReturnPage === item.id ? "active" : ""}`} onClick=');
  once('<nav aria-label="Điều hướng website">{sections.map((item) => <button className={section === item ? "selected" : ""} aria-current={section === item ? "page" : undefined} key={item} onClick={() => {setOpenPostId(""); setSection(item);}}><Icon className="public-menu-icon">{publicNavigationIcons[item]}</Icon><span>{item}</span></button>)}</nav>', '<PublicNavigation sections={sections} icons={publicNavigationIcons} section={section} onSelect={item => { setOpenPostId(""); setSection(item); }} />');
  writeFileSync(path, source);
}
// Existing mobile contact regression follows the newly disclosed menu, without
// weakening any submission, attachment, permission or restore assertion.
const testPath = 'scripts/contact-browser-test.mjs';
let test = readFileSync(testPath, 'utf8');
const old = "await publicPage.goto(origin);await publicPage.locator('.public-nav nav button').filter({hasText:/^Liên hệ$/}).click();";
const replacement = "await publicPage.goto(origin);await publicPage.locator('.public-nav nav').waitFor();\n const more=publicPage.locator('.hm-more');if(await more.isVisible())await more.click();\n await publicPage.locator('.public-nav nav button').filter({hasText:/^Liên hệ$/}).click();";
if (!test.includes('const more=publicPage.locator')) {
  assert.equal(test.split(old).length, 2, 'Contact navigation anchor');
  writeFileSync(testPath, test.replace(old, replacement));
}
console.log('Menu integration complete: frontend and test navigation only. No database commands.');

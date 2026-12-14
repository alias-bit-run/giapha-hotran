import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, createWriteStream, rmSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chromium } from '@playwright/test';

// Isolated CI fixtures only: never connect to the production D1 database.
assert.equal(process.env.CI, 'true', 'Run this test in an isolated CI checkout.');
const origin = 'http://127.0.0.1:8798';
const state = '.wrangler/tree-label-qa';
const baseline = process.env.TREE_LABEL_EXPECT_OVERLAP === '1';
const prefix = baseline ? 'baseline' : 'fixed';
mkdirSync('tree-label-artifacts', { recursive: true });
const results = [], errors = [];
let server, browser, page, log;
function stopServer() {
  if (!server) return;
  try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); }
  server.stdout?.destroy(); server.stderr?.destroy();
}
const timer = setTimeout(() => { stopServer(); process.exit(1); }, 240000);
const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function geometry(name, zoom = 100) {
  const measured = await page.locator('.tree-canvas').evaluate(canvas => {
    const labels = [...canvas.querySelectorAll('.tree-generation:not([hidden])')];
    const cards = [...canvas.querySelectorAll('.tree-node')].map(node => node.getBoundingClientRect());
    const rows = labels.map(label => {
      const rect = label.getBoundingClientRect();
      const card = label.parentElement.querySelector(':scope > .tree-couple').getBoundingClientRect();
      return { generation: label.dataset.generation, gap: card.top - rect.bottom,
        overlaps: cards.filter(c => rect.left < c.right - .5 && rect.right > c.left + .5 && rect.top < c.bottom - .5 && rect.bottom > c.top + .5).length };
    });
    const siblingDrift = [...canvas.querySelectorAll('.tree-children')].map(list => {
      const tops = [...list.children].map(branch => branch.querySelector(':scope > .tree-couple').getBoundingClientRect().top);
      return tops.length ? Math.max(...tops) - Math.min(...tops) : 0;
    });
    const stems = [...canvas.querySelectorAll('.tree-children > .tree-family')].map(branch => {
      const before = getComputedStyle(branch, '::before');
      return Math.abs(parseFloat(before.top) + parseFloat(before.height) - parseFloat(getComputedStyle(branch).paddingTop));
    });
    return { rows, siblingDrift: Math.max(0, ...siblingDrift), stemGap: Math.max(0, ...stems) };
  });
  assert.ok(measured.rows.length, 'No generation labels: ' + name);
  assert.equal(new Set(measured.rows.map(r => r.generation)).size, measured.rows.length, 'Duplicate generation labels: ' + name);
  if (!baseline) {
    assert.ok(measured.rows.every(r => !r.overlaps && r.gap >= 8 * zoom / 100 - 1), name + ': ' + JSON.stringify(measured));
    assert.ok(measured.siblingDrift <= 1, 'Sibling cards shifted: ' + name);
    assert.ok(measured.stemGap <= 1, 'Disconnected vertical connector: ' + name);
  }
  results.push({ name, ...measured });
  return measured;
}
async function screenshot(name) {
  await page.locator('.tree-canvas').evaluate(canvas => {
    const label = canvas.querySelector('.tree-generation[data-generation="4"]:not([hidden])');
    if (!label) return;
    const c = canvas.getBoundingClientRect(), r = label.getBoundingClientRect();
    canvas.scrollLeft += r.left - c.left - 18;
    canvas.scrollTop += r.top - c.top - 26;
  });
  await settle();
  await page.locator('.tree-canvas').screenshot({ path: 'tree-label-artifacts/' + prefix + '-' + name + '.png', animations: 'disabled' });
}
try {
  rmSync(state, { recursive: true, force: true });
  const password = randomBytes(24).toString('hex'), bootstrap = randomBytes(32).toString('hex');
  writeFileSync('.dev.vars', 'ADMIN_BOOTSTRAP_TOKEN=' + bootstrap + '\n');
  execFileSync('npx', ['--yes', 'wrangler@4.173.1', 'd1', 'execute', 'giapha-hotran-db', '--local', '--persist-to=' + state, '--file=cloudflare/demo-d1.sql'], { stdio: 'pipe', timeout: 90000, maxBuffer: 10000000 });
  server = spawn('npx', ['--yes', 'wrangler@4.173.1', 'dev', '--local', '--persist-to=' + state, '--ip', '127.0.0.1', '--port', '8798'], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  log = createWriteStream('tree-label-artifacts/' + prefix + '-worker.log'); server.stdout.pipe(log); server.stderr.pipe(log);
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(origin + '/api/health', { signal: AbortSignal.timeout(2000) })).status === 200) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  assert.ok(ready, 'Local Worker failed to start');
  const login = await fetch(origin + '/api/auth/bootstrap', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tree QA Admin', email: 'tree-qa@example.org', password, bootstrapToken: bootstrap }) });
  assert.equal(login.status, 200, await login.clone().text());
  const value = /family_session=([^;]+)/.exec(login.headers.get('set-cookie'))[1];
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'family_session', value, domain: '127.0.0.1', path: '/', httpOnly: true, secure: false, sameSite: 'Strict' }]);
  page = await context.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin);
  await page.locator('.nav-item').filter({ hasText: /^Phả đồ$/ }).click();
  await page.locator('.tree-canvas').waitFor();
  await page.getByLabel('Độ sâu hiển thị', { exact: true }).selectOption('5');
  await page.getByRole('button', { name: 'Mở tất cả nhánh', exact: true }).click();
  await page.locator('.tree-generation[data-generation="4"]:not([hidden])').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  if (baseline) {
    await page.evaluate(() => document.documentElement.style.setProperty('--reading-size', '32px'));
    await settle();
    const old = await geometry('unmodified CSS, 32px');
    assert.ok(old.rows.some(r => r.generation === '4' && r.overlaps > 0), 'Original generation-4 overlap was not reproduced');
    await page.getByLabel('Độ sâu hiển thị', { exact: true }).selectOption('4');
    await screenshot('generation4-desktop');
  } else {
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const font of [14, 18, 22, 28, 32]) for (const zoom of [50, 100, 150]) {
        await page.evaluate(({ font, zoom }) => {
          document.documentElement.style.setProperty('--reading-size', font + 'px');
          document.documentElement.dataset.senior = 'false';
          document.querySelector('.tree-inner').style.zoom = zoom / 100;
        }, { font, zoom });
        await settle(); await geometry(width + 'px / font ' + font + ' / zoom ' + zoom, zoom);
      }
    }
    await page.evaluate(() => { document.documentElement.dataset.senior = 'true'; document.querySelector('.tree-inner').style.zoom = '1'; });
    await settle(); await geometry('senior text 32px');
    await page.getByLabel('Ẩn hôn phối', { exact: true }).check();
    await settle(); await geometry('spouses hidden');
    await page.getByLabel('Ẩn hôn phối', { exact: true }).uncheck();
    await page.getByLabel('Hiện đường nối', { exact: true }).uncheck();
    await settle();
    // Hidden connectors are intentionally excluded from the stem assertion.
    assert.equal(await page.locator('.tree-canvas.no-connectors').count(), 1);
    await page.getByLabel('Hiện đường nối', { exact: true }).check();
    await page.getByRole('button', { name: 'Thu gọn tất cả', exact: true }).click();
    await settle(); await geometry('collapsed branches');
    await page.getByRole('button', { name: 'Mở tất cả nhánh', exact: true }).click();
    await settle(); await geometry('expanded branches');
    await page.getByLabel('Tìm theo đời', { exact: true }).selectOption('4');
    await settle(); await geometry('generation 4 filter');
    await page.getByLabel('Tìm theo đời', { exact: true }).selectOption('all');
    await page.getByLabel('Tìm thành viên trong phả đồ', { exact: true }).fill('Trần Minh Đức');
    await settle(); await geometry('search member');
    await page.getByLabel('Tìm thành viên trong phả đồ', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Theo thế hệ', exact: true }).click();
    await page.locator('.generation-columns').waitFor();
    await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
    await page.locator('.tree-directory').waitFor();
    await page.getByRole('button', { name: 'Theo dòng dõi', exact: true }).click();
    await page.locator('.tree-canvas').waitFor();
    await settle(); await geometry('return to lineage');
    await page.getByRole('button', { name: 'Phóng to phả đồ', exact: true }).click();
    await settle(); await geometry('actual zoom control 110%', 110);
    await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
    await page.getByLabel('Độ sâu hiển thị', { exact: true }).selectOption('4');
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const font of [18, 32]) {
        await page.evaluate(font => { document.documentElement.dataset.senior = 'false'; document.documentElement.style.setProperty('--reading-size', font + 'px'); }, font);
        await settle(); await screenshot('generation4-' + width + '-' + font);
      }
    }
    await page.locator('.tree-node').filter({ hasText: 'Trần Minh Đức' }).first().click();
    await page.waitForFunction(() => new URL(location.href).searchParams.has('member'));
    assert.equal(await page.getByText('Giao diện gặp lỗi', { exact: true }).count(), 0);
  }
  assert.deepEqual(errors, []);
  const report = { passed: true, baseline, commit: process.env.GITHUB_SHA, checks: results.length, results, errors, productionWrites: false };
  writeFileSync('tree-label-artifacts/' + prefix + '-results.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: true, baseline, checks: results.length, productionWrites: false }));
} catch (e) {
  writeFileSync('tree-label-artifacts/' + prefix + '-results.json', JSON.stringify({ passed: false, results, errors, error: String(e.stack) }, null, 2));
  if (page) await page.screenshot({ path: 'tree-label-artifacts/' + prefix + '-failure.png', fullPage: true, timeout: 5000 }).catch(() => {});
  throw e;
} finally { clearTimeout(timer); await browser?.close(); stopServer(); log?.end(); }

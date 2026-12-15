import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync, mkdtempSync, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

const out = 'toolbar-artifacts';
mkdirSync(out, { recursive: true });
const origin = 'http://127.0.0.1:8801';
const persist = mkdtempSync(join(tmpdir(), 'giapha-toolbar-'));
const password = randomBytes(18).toString('hex');
const bootstrap = randomBytes(32).toString('hex');
const priorVars = existsSync('.dev.vars') ? readFileSync('.dev.vars', 'utf8') : null;
const passed = [], errors = [];
let browser, page, server, log;
const stage = text => { console.log('TOOLBAR CHECK:', text); writeFileSync(out + '/stage.txt', text); };
const stop = () => { if (!server) return; try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); } server.stdout?.destroy(); server.stderr?.destroy(); };
const watchdog = setTimeout(() => { stop(); process.exit(1); }, 240000);
const shot = name => page.screenshot({ path: out + '/' + name + '.png', fullPage: true, animations: 'disabled', timeout: 10000 });
try {
  stage('isolated local Worker and D1');
  writeFileSync('.dev.vars', 'ADMIN_BOOTSTRAP_TOKEN=' + bootstrap + '\n');
  execFileSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'giapha-hotran-db', '--local', '--persist-to', persist, '--file=cloudflare/demo-d1.sql'], { stdio: 'pipe', timeout: 90000, maxBuffer: 10000000, env: { ...process.env, CI: 'true' } });
  server = spawn('npx', ['--yes', 'wrangler@4', 'dev', '--local', '--persist-to', persist, '--ip', '127.0.0.1', '--port', '8801'], { detached: true, env: { ...process.env, CI: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] });
  log = createWriteStream(out + '/worker.log'); server.stdout.pipe(log); server.stderr.pipe(log);
  let ready = false;
  for (let i = 0; i < 180; i++) { try { if ((await fetch(origin + '/api/health', { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve, 350)); }
  assert.ok(ready, 'Worker did not start');
  const admin = await fetch(origin + '/api/auth/bootstrap', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'CI Toolbar Admin', email: 'toolbar-test@example.org', password, bootstrapToken: bootstrap }) });
  assert.equal(admin.status, 200, await admin.clone().text());
  const cookieValue = /family_session=([^;]+)/.exec(admin.headers.get('set-cookie'))[1];
  const cookie = { name: 'family_session', value: cookieValue, domain: '127.0.0.1', path: '/', httpOnly: true, secure: false, sameSite: 'Strict' };
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([cookie]);
  page = await ctx.newPage(); page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin + '/?member=d41-002');
  await page.locator('.person-profile-page').waitFor();
  stage('mailbox navigation clears member profile route');
  await page.locator('.toolbar-mailbox').click();
  await page.locator('.cc-inbox').waitFor();
  assert.equal(new URL(page.url()).searchParams.has('member'), false);
  await expect(page.locator('.toolbar-mailbox')).toHaveAttribute('aria-current', 'page');
  passed.push('mailbox opens from profile and clears stale member route');

  stage('drag does not resize the page or write storage on every movement');
  const openReading = async target => {
    const control=target.locator('.topbar .display-options');
    if(!await control.evaluate(el=>el.open))await control.locator('summary').click();
  };
  await openReading(page);
  const slider = page.getByRole('slider', { name: 'Cỡ chữ', exact: true });
  await slider.press('Home');
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--reading-size'))).toBe('14px');
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    window.toolbarStorageWrites = 0;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) { if (key === 'giapha.display.v1') window.toolbarStorageWrites++; return original.call(this, key, value); };
  });
  await slider.scrollIntoViewIfNeeded();
  const before = await slider.boundingBox();
  await page.mouse.move(before.x + 8, before.y + before.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 24; step++) {
    await page.mouse.move(before.x + 8 + (before.width - 16) * step / 24, before.y + before.height / 2);
    const box = await slider.boundingBox();
    assert.ok(Math.abs(box.x - before.x) < 1 && Math.abs(box.y - before.y) < 1 && box.width === before.width, 'Slider moves under the pointer');
  }
  await expect(slider).toHaveValue('32');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--reading-size')), '14px');
  assert.equal(await page.evaluate(() => window.toolbarStorageWrites), 0);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--reading-size'))).toBe('32px');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('giapha.display.v1')).size)).toBe(32);
  assert.equal(await page.evaluate(() => window.toolbarStorageWrites), 1);
  passed.push('24 drag steps: fixed control geometry, no global reflow/storage until release, one preference write');
  await page.reload();
  await openReading(page);
  await expect(slider).toHaveValue('32');
  await page.getByRole('button', { name: 'Giảm cỡ chữ', exact: true }).click();
  await expect(slider).toHaveValue('31');
  await slider.press('ArrowLeft'); await expect(slider).toHaveValue('30');
  await page.getByRole('button', { name: 'Tăng cỡ chữ', exact: true }).click(); await expect(slider).toHaveValue('31');
  await slider.press('Home'); for (let i = 0; i < 4; i++) await slider.press('ArrowRight');
  await expect(slider).toHaveValue('18');
  passed.push('keyboard, A+/A-, range bounds and persisted size work');

  stage('mail notification count follows read actions without waiting 30 seconds');
  const sent = await ctx.request.post(origin + '/api/public/contact', { headers: { Origin: origin }, data: { name: 'Toolbar Visitor', email: 'toolbar-guest@example.org', subject: 'Toolbar notification test', message: 'Isolated CI test message', category: 'general' } });
  assert.equal(sent.status(), 201, await sent.text());
  const summary = await (await ctx.request.get(origin + '/api/admin/contact-messages/summary')).json();
  await page.locator('.toolbar-mailbox').click();
  await expect(page.locator('.toolbar-mail-count')).toHaveText(String(summary.unread));
  await page.locator('.cc-open').filter({ hasText: 'Toolbar notification test' }).click();
  await page.locator('.cc-dialog textarea').first().waitFor();
  await expect(page.locator('.toolbar-mail-count')).toHaveText(String(summary.unread - 1), { timeout: 5000 });
  await page.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
  await page.locator('.cc-heading').getByRole('button', { name: 'Thông tin & sao lưu', exact: true }).click();
  await page.locator('.cc-settings').waitFor();
  await page.locator('.toolbar-mailbox').click();
  await expect(page.locator('.cc-settings')).toHaveCount(0);
  await page.locator('.cc-open').first().waitFor();
  passed.push('numeric unread badge updates immediately; mailbox shortcut returns from settings and refreshes');

  stage('account menu, keyboard dismissal and password form');
  const avatar = page.getByRole('button', { name: 'Tài khoản: CI Toolbar Admin', exact: true });
  await avatar.click();
  await expect(page.getByRole('region', { name: 'Tài khoản của tôi' })).toContainText('toolbar-test@example.org');
  await expect(page.getByRole('region', { name: 'Tài khoản của tôi' })).toContainText('Quản trị viên');
  await page.keyboard.press('Escape'); await expect(avatar).toBeFocused();
  await expect(page.locator('.toolbar-account-panel')).toHaveCount(0);
  await avatar.click(); await page.locator('.page-heading h1').click(); await expect(page.locator('.toolbar-account-panel')).toHaveCount(0);
  await avatar.click(); await page.locator('.toolbar-account-panel').getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await page.getByRole('dialog', { name: 'Đổi mật khẩu', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  passed.push('account menu shows name/email/role, supports Escape/outside click, opens real password dialog');
  await avatar.click(); await shot('toolbar-desktop-account'); await page.keyboard.press('Escape');

  stage('small screens and large reading size');
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await openReading(page);
    await slider.press('End');
    await expect(slider).toHaveValue('32');
    assert.ok(await page.locator('.topbar').evaluate(el => el.scrollWidth <= el.clientWidth + 2), 'Toolbar overflow at ' + width);
    await avatar.click();
    const panel = await page.locator('.toolbar-account-panel').boundingBox();
    assert.ok(panel.x >= -1 && panel.x + panel.width <= width + 1, 'Account popup outside viewport');
    await shot('toolbar-' + width + '-large-text');
    await page.keyboard.press('Escape');
  }
  passed.push('toolbar and account popup fit 360/390/768px at 32px reading size');

  stage('touch dragging');
  const touchCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await touchCtx.addCookies([cookie]);
  const touch = await touchCtx.newPage(); touch.on('pageerror', e => errors.push(e.message));
  await touch.goto(origin);
  await openReading(touch);
  const touchSlider = touch.getByRole('slider', { name: 'Cỡ chữ', exact: true });
  await touchSlider.press('Home'); await touchSlider.scrollIntoViewIfNeeded();
  const bounds = await touchSlider.boundingBox();
  const cdp = await touchCtx.newCDPSession(touch);
  const y = bounds.y + bounds.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bounds.x + 8, y }] });
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bounds.x + 8 + (bounds.width - 16) * i / 10, y }] });
  assert.equal(await touch.evaluate(() => document.documentElement.style.getPropertyValue('--reading-size')), '14px');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => touch.evaluate(() => document.documentElement.style.getPropertyValue('--reading-size'))).toBe('32px');
  await touchCtx.close(); passed.push('touch drag commits only on finger release');

  stage('password change and logout on test account only');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReading(page);
  await slider.press('Home');
  await avatar.click(); await page.locator('.toolbar-account-panel').getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  const nextPassword = randomBytes(18).toString('hex');
  await page.locator('input[name=currentPassword]').fill(password);
  await page.locator('input[name=newPassword]').fill(nextPassword);
  await page.locator('input[name=confirmPassword]').fill(nextPassword);
  await page.locator('.password-form').getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await expect(page.locator('.password-modal')).toHaveCount(0);
  await avatar.click(); await page.locator('.toolbar-account-panel').getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.locator('.public-site').waitFor();
  const status = await (await ctx.request.get(origin + '/api/auth/status')).json(); assert.equal(status.user, null);
  passed.push('password changed and session logged out successfully in isolated database');
  assert.deepEqual(errors, []);
  writeFileSync(out + '/results.json', JSON.stringify({ passed: true, checks: passed, browserErrors: errors }, null, 2));
  console.log(JSON.stringify(passed, null, 2));
} catch (error) {
  if (page) { await shot('failure').catch(() => {}); writeFileSync(out + '/failure-dom.html', await page.content().catch(() => '')); }
  writeFileSync(out + '/results.json', JSON.stringify({ passed: false, checks: passed, browserErrors: errors, error: String(error.stack) }, null, 2));
  throw error;
} finally {
  clearTimeout(watchdog); await browser?.close(); stop(); log?.end();
  if (priorVars === null) { if (existsSync('.dev.vars')) unlinkSync('.dev.vars'); } else writeFileSync('.dev.vars', priorVars);
}

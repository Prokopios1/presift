#!/usr/bin/env node
// Smooth Gate — the measurable "smooth" contract for presift.web.app.
// Eight hard pass/fail rows. No aggregate score. Reads perf_budget.json, writes smooth_report.json,
// exits 1 if any row fails.
//
//   node scripts/smooth_gate.mjs                  # against https://presift.web.app
//   SMOOTH_BASE=http://localhost:5173 node scripts/smooth_gate.mjs
//   SMOOTH_CDP=http://127.0.0.1:9222 (default 9111 = BrowserOS neo)
//
// Read-only: every non-GET request is aborted in the audit contexts and recorded.

import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(process.cwd());
const BUDGET = JSON.parse(fs.readFileSync(path.join(ROOT, 'perf_budget.json'), 'utf8'));
const BASE = (process.env.SMOOTH_BASE || BUDGET.target).replace(/\/$/, '');
const CDP = process.env.SMOOTH_CDP || 'http://127.0.0.1:9111';
const OUT = path.join(ROOT, 'smooth_report.json');

const INIT = `
  window.__sg = { lcp: 0, clsAll: 0, fcp: 0, longtasks: [] };
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__sg.lcp = Math.round(e.startTime); })
      .observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__sg.clsAll += e.value; })
      .observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__sg.fcp = Math.round(e.startTime); })
      .observe({ type: 'paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__sg.longtasks.push(Math.round(e.duration)); })
      .observe({ type: 'longtask', buffered: true });
  } catch (e) {}
`;

const rows = [];
const add = (name, status, metrics, budget, note = '') => rows.push({ name, status, metrics, budget, note });
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const browser = await chromium.connectOverCDP(CDP);

async function newCtx({ lang = 'gr', width = 1440, height = 900, readOnly = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'el-GR' });
  if (lang) await ctx.addInitScript((l) => { try { localStorage.setItem('presift_language', l); } catch (e) {} }, lang);
  await ctx.addInitScript(INIT);
  const aborted = [];
  if (readOnly) {
    await ctx.route('**/*', (route) => {
      const r = route.request();
      if (r.method() !== 'GET') { aborted.push(r.method() + ' ' + r.url().slice(0, 90)); return route.abort(); }
      return route.continue();
    });
  }
  return { ctx, aborted };
}

// ---------------------------------------------------------------- 1. Arrival + 2. Main thread
{
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const { ctx } = await newCtx({ lang: 'gr' });
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    const v = await p.evaluate(() => ({
      ttfb: Math.round(performance.getEntriesByType('navigation')[0].responseStart),
      fcp: window.__sg.fcp, lcp: window.__sg.lcp,
      longtask: Math.max(0, ...window.__sg.longtasks),
    }));
    runs.push(v);
    await ctx.close();
  }
  const m = { ttfb_ms: median(runs.map(r => r.ttfb)), fcp_ms: median(runs.map(r => r.fcp)), lcp_ms: median(runs.map(r => r.lcp)) };
  const b = BUDGET.arrival;
  const ok = m.ttfb_ms <= b.ttfb_ms && m.fcp_ms <= b.fcp_ms && m.lcp_ms <= b.lcp_ms;
  add('arrival', ok ? 'PASS' : 'FAIL', m, b, `median of 3 loads; runs=${JSON.stringify(runs)}`);
  const lt = Math.max(...runs.map(r => r.longtask));
  const mb = BUDGET.main_thread;
  add('main_thread', lt <= mb.max_long_task_ms ? 'PASS' : 'FAIL', { max_long_task_ms: lt }, mb, 'longest task on load');
}

// ---------------------------------------------------------------- 3. Response + 4. Stability
{
  const { ctx } = await newCtx({ lang: 'gr' });
  const p = await ctx.newPage();
  await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForTimeout(2000);
  const clsLoad = await p.evaluate(() => +window.__sg.clsAll.toFixed(4));
  const lat = []; let clsToggle = 0;
  for (let i = 0; i < 3; i++) {
    const before = await p.evaluate(() => window.__sg.clsAll);
    const ms = await p.evaluate(() => new Promise((res) => {
      const btn = document.querySelector('header button') || document.querySelector('button');
      const t = performance.now();
      btn.click();
      requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - t))));
    }));
    await p.waitForTimeout(1100);
    const after = await p.evaluate(() => window.__sg.clsAll);
    lat.push(ms);
    clsToggle = Math.max(clsToggle, +(after - before).toFixed(4));
  }
  await ctx.close();
  const rb = BUDGET.response;
  const clickMs = median(lat);
  add('response', clickMs <= rb.click_next_paint_ms ? 'PASS' : 'FAIL', { click_next_paint_ms: clickMs, samples: lat }, rb, 'language toggle click -> 2nd rAF');
  const sb = BUDGET.stability;
  const ok = clsLoad <= sb.cls_load && clsToggle <= sb.cls_toggle;
  add('stability', ok ? 'PASS' : 'FAIL', { cls_load: clsLoad, cls_toggle: clsToggle }, sb, 'all layout-shift entries, incl. shifts right after the user click');
}

// ---------------------------------------------------------------- 5. Dead clicks
{
  const listClicks = (page) => page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('a,button,[role=button],[role=tab],[onclick],summary')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') continue;
      out.push({ tag: el.tagName, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href'),
        x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
    }
    return out;
  });
  const snap = (page) => page.evaluate(() => {
    const t = document.body.innerText; let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    const a = document.querySelector('a[href^="#"]');
    let tgt = null;
    if (a) {
      const id = a.getAttribute('href').slice(1); const el = document.getElementById(id);
      if (el) { const r = el.getBoundingClientRect(); tgt = { exists: true, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= innerHeight }; }
      else tgt = { exists: false };
    }
    return { url: location.href, scrollY: Math.round(scrollY), textHash: h, textLen: t.length,
      overlays: document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open],video').length, anchorTarget: tgt };
  });

  const results = [];
  for (const lang of ['gr', 'en']) {
    const { ctx: c0 } = await newCtx({ lang, readOnly: true });
    const p0 = await c0.newPage();
    await p0.goto(BASE + '/', { waitUntil: 'load' });
    await p0.waitForTimeout(900);
    const items = await listClicks(p0);
    await c0.close();
    for (const it of items) {
      const { ctx, aborted } = await newCtx({ lang, readOnly: true });
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', () => {});
      await p.goto(BASE + '/', { waitUntil: 'load' });
      await p.waitForTimeout(900);
      const loc = p.locator(`${it.tag.toLowerCase()}${it.href ? `[href="${it.href}"]` : ''}`).filter({ hasText: it.text.slice(0, 12) }).first();
      const before = await snap(p);
      let clicked = false;
      try {
        await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(100);
        const b = await loc.boundingBox();
        await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        clicked = true;
      } catch (e) { errs.push('click: ' + String(e).slice(0, 60)); }
      await p.waitForTimeout(1500);
      const after = await snap(p);
      await ctx.close();

      const urlChanged = before.url !== after.url;
      const scrollMoved = Math.abs(after.scrollY - before.scrollY) > 2;
      const overlayOpened = after.overlays > before.overlays;
      const textChanged = before.textHash !== after.textHash;
      const isAnchor = it.href && it.href.startsWith('#');
      let pass, why;
      if (isAnchor) {
        const t = before.anchorTarget || {};
        const t2 = after.anchorTarget || {};
        pass = !!(t.exists && t2.exists && !t.fullyVisible && scrollMoved);
        why = pass ? 'scrolled to a section that was not fully visible' : `target exists=${t.exists} wasFullyVisible=${t.fullyVisible} scrollMoved=${scrollMoved}`;
      } else {
        pass = urlChanged || overlayOpened || textChanged || scrollMoved;
        why = pass ? [urlChanged && 'url', scrollMoved && 'scroll', overlayOpened && 'overlay', textChanged && 'state'].filter(Boolean).join('+') : 'no URL / scroll / overlay / state change';
      }
      results.push({ lang, element: `${it.tag} "${it.text}"${it.href ? ' href=' + it.href : ''}`, pass, why, urlChanged, scrollMoved, overlayOpened, textChanged, aborted: aborted.length, errs });
    }
  }
  const failed = results.filter(r => !r.pass);
  const b = BUDGET.dead_clicks;
  add('dead_clicks', failed.length <= b.max_failed ? 'PASS' : 'FAIL', { failed: failed.length, total: results.length }, b, JSON.stringify(results.map(r => `${r.lang} ${r.element.split(' ')[0]}:${r.pass ? 'ok' : 'FAIL'} (${r.why})`)));
  if (failed.length) for (const f of failed) console.log('dead-click FAIL', f.lang, f.element, f.why);
}

// ---------------------------------------------------------------- 6. Silence
{
  const errs = [], failedReq = [], badStatus = [];
  const { ctx } = await newCtx({ lang: 'gr' });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 100)); });
  p.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  p.on('requestfailed', r => failedReq.push(r.url().slice(0, 90)));
  p.on('response', r => { if (r.status() >= 400) badStatus.push(r.status() + ' ' + r.url().slice(0, 80)); });
  for (const path2 of ['/', '/register', '/terms', '/privacy', '/dpa']) {
    await p.goto(BASE + path2, { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    if (path2 === '/') { await p.locator('header button').first().click(); await p.waitForTimeout(700); }
  }
  await ctx.close();
  const b = BUDGET.silence;
  const ok = errs.length <= b.console_errors && failedReq.length <= b.failed_requests && badStatus.length <= b.http_4xx_5xx;
  add('silence', ok ? 'PASS' : 'FAIL', { console_errors: errs.length, failed_requests: failedReq.length, http_4xx_5xx: badStatus.length }, b, JSON.stringify({ errs: errs.slice(0, 5), failedReq: failedReq.slice(0, 5), badStatus: badStatus.slice(0, 5) }));
}

// ---------------------------------------------------------------- 7. Layout
{
  const b = BUDGET.layout; const res = []; let over = 0;
  for (const w of b.viewports) {
    for (const lang of (w === 1440 ? ['gr', 'en'] : ['gr'])) {
      const { ctx } = await newCtx({ lang, width: w, height: 900 });
      const p = await ctx.newPage();
      await p.goto(BASE + '/', { waitUntil: 'load' });
      await p.waitForTimeout(700);
      const v = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      await ctx.close();
      const overflow = Math.max(0, v.sw - v.iw);
      over = Math.max(over, overflow);
      res.push(`${w}/${lang}: ${v.sw}<=${v.iw}${overflow ? ' OVERFLOW ' + overflow : ''}`);
    }
  }
  add('layout', over <= b.max_overflow_px ? 'PASS' : 'FAIL', { max_overflow_px: over, viewports: res }, b);
}

// ---------------------------------------------------------------- 8. Forms
{
  const b = BUDGET.forms; const res = [];
  for (const lang of ['gr', 'en']) {
    const { ctx, aborted } = await newCtx({ lang, readOnly: true });
    const p = await ctx.newPage();
    await p.goto(BASE + '/register', { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    const noValidate = await p.evaluate(() => document.querySelector('form')?.noValidate === true);
    const submit = p.locator('form button[type=submit]').first();
    await submit.click(); await p.waitForTimeout(500);
    const emptyErrs = await p.evaluate(() => [...document.querySelectorAll('[role=alert]')].map(e => e.innerText.trim()).filter(t => t.length > 3 && !/^[A-Za-z ]+$/.test('') ));
    const emptyTexts = await p.evaluate(() => [...document.querySelectorAll('form [role=alert], form p[id$="-error"], form .text-red-600')].map(e => e.innerText.trim()).filter(Boolean));
    await p.fill('#name', 'Ann'); await p.fill('#email', 'not-an-email'); await p.fill('#password', '123');
    await p.locator('form button[type=submit]').first().click(); await p.waitForTimeout(600);
    const after = await p.evaluate(() => ({
      name: document.querySelector('#name').value, email: document.querySelector('#email').value, password: document.querySelector('#password').value,
      msgs: [...document.querySelectorAll('form [role=alert], form p[id$="-error"], form .text-red-600')].map(e => e.innerText.trim()).filter(Boolean),
      ariaInvalid: document.querySelectorAll('[aria-invalid="true"]').length,
    }));
    const allMsgs = after.msgs.join(' | ');
    const hasGreek = /[\u0370-\u03FF]/.test(allMsgs);
    const langOk = lang === 'gr' ? hasGreek : !hasGreek;
    const preserved = after.name === 'Ann' && after.email === 'not-an-email' && after.password === '123';
    const minErrs = b.min_inline_errors_on_empty_submit;
    res.push({ lang, noValidate, emptyErrs: emptyTexts.length, msgs: after.msgs, preserved, langOk, ariaInvalid: after.ariaInvalid, submitAttempts: aborted.length });
    await ctx.close();
  }
  const ok = res.every(r => r.noValidate === b.register_no_validate && r.emptyErrs >= b.min_inline_errors_on_empty_submit && r.preserved === b.inputs_preserved && r.langOk === b.messages_in_app_language && r.submitAttempts === 0);
  add('forms', ok ? 'PASS' : 'FAIL', { checks: res }, b, 'register page: empty submit, invalid email + short password, values kept, message language, no request on invalid submit');
}

// ---------------------------------------------------------------- report
const failedTools = rows.filter(r => r.status === 'FAIL');
const report = { generated: new Date().toISOString(), base: BASE, budget: BUDGET, passed: rows.length - failedTools.length, failed: failedTools.length, rows };
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
for (const r of rows) console.log(`${r.status.padEnd(4)} ${r.name.padEnd(12)} ${JSON.stringify(r.metrics).slice(0, 300)}`);
console.log(`\n${report.passed}/${rows.length} rows pass · report: ${OUT}`);
await browser.close();
process.exit(report.failed ? 1 : 0);

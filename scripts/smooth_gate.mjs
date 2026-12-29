#!/usr/bin/env node
// Smooth Gate — the measurable "smooth" contract for presift.web.app.
// Eight hard pass/fail rows, measured across desktop + phone widths, both languages,
// and all public pages. Reads perf_budget.json, writes smooth_report.json, exits 1 on any FAIL.
//
//   node scripts/smooth_gate.mjs
//   SMOOTH_BASE=http://localhost:5173 node scripts/smooth_gate.mjs
//   SMOOTH_CDP=http://127.0.0.1:9222 (default 9111 = BrowserOS neo)
//
// Read-only: non-GET requests are aborted in every audit context and recorded.

import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(process.cwd());
const BUDGET = JSON.parse(fs.readFileSync(path.join(ROOT, 'perf_budget.json'), 'utf8'));
const BASE = (process.env.SMOOTH_BASE || BUDGET.target).replace(/\/$/, '');
const CDP = process.env.SMOOTH_CDP || 'http://127.0.0.1:9111';
const OUT = path.join(ROOT, 'smooth_report.json');
const PAGES = BUDGET.pages;
const LANGS = ['gr', 'en'];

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
const add = (name, status, metrics, budgetRow, note = '') => rows.push({ name, status, metrics, budget: budgetRow, note });
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r4 = (n) => +Number(n).toFixed(4);

const browser = await chromium.connectOverCDP(CDP);

async function newCtx({ lang = 'gr', width = 1440, height, readOnly = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: height || (width < 768 ? 844 : 900) }, locale: 'el-GR' });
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

// ---------------------------------------------------------------- 1 + 2. Arrival / main thread (desktop + phone)
{
  const runsAll = []; let maxLongTask = 0;
  for (const w of BUDGET.arrival.viewports) {
    for (let i = 0; i < 3; i++) {
      const { ctx } = await newCtx({ lang: 'gr', width: w });
      const p = await ctx.newPage();
      await p.goto(BASE + '/', { waitUntil: 'load' });
      await p.waitForTimeout(2500);
      const v = await p.evaluate(() => ({
        ttfb: Math.round(performance.getEntriesByType('navigation')[0].responseStart),
        fcp: window.__sg.fcp, lcp: window.__sg.lcp, longtask: Math.max(0, ...window.__sg.longtasks),
      }));
      runsAll.push({ w, ...v }); maxLongTask = Math.max(maxLongTask, v.longtask);
      await ctx.close();
    }
  }
  const m = {};
  for (const w of BUDGET.arrival.viewports) {
    const rs = runsAll.filter(r => r.w === w);
    m[w] = { ttfb: median(rs.map(r => r.ttfb)), fcp: median(rs.map(r => r.fcp)), lcp: median(rs.map(r => r.lcp)) };
  }
  const b = BUDGET.arrival;
  const worst = { ttfb_ms: Math.max(...Object.values(m).map(x => x.ttfb)), fcp_ms: Math.max(...Object.values(m).map(x => x.fcp)), lcp_ms: Math.max(...Object.values(m).map(x => x.lcp)) };
  add('arrival', worst.ttfb_ms <= b.ttfb_ms && worst.fcp_ms <= b.fcp_ms && worst.lcp_ms <= b.lcp_ms ? 'PASS' : 'FAIL', { worst, per_viewport: m }, b, 'median of 3 loads per viewport');
  const mb = BUDGET.main_thread;
  add('main_thread', maxLongTask <= mb.max_long_task_ms ? 'PASS' : 'FAIL', { max_long_task_ms: maxLongTask }, mb, 'longest task on load');
}

// ---------------------------------------------------------------- 3 + 4. Response / stability (all viewports, both languages)
{
  const res = []; let maxClsLoad = 0, maxClsToggle = 0; const latAll = [];
  for (const w of BUDGET.stability.viewports) {
    for (const lang of LANGS) {
      const { ctx } = await newCtx({ lang, width: w });
      const p = await ctx.newPage();
      await p.goto(BASE + '/', { waitUntil: 'load' });
      await p.waitForTimeout(2200);
      const clsLoad = r4(await p.evaluate(() => window.__sg.clsAll));
      let clsToggle = 0; const lat = [];
      for (let i = 0; i < 3; i++) {
        const before = await p.evaluate(() => window.__sg.clsAll);
        const ms = await p.evaluate(() => new Promise((res2) => {
          const btn = document.querySelector('header button') || document.querySelector('button');
          const t = performance.now();
          btn.click();
          requestAnimationFrame(() => requestAnimationFrame(() => res2(Math.round(performance.now() - t))));
        }));
        await p.waitForTimeout(1100);
        const after = await p.evaluate(() => window.__sg.clsAll);
        lat.push(ms); clsToggle = Math.max(clsToggle, r4(after - before));
      }
      await ctx.close();
      maxClsLoad = Math.max(maxClsLoad, clsLoad); maxClsToggle = Math.max(maxClsToggle, clsToggle);
      latAll.push({ w, lang, ms: median(lat) });
      res.push({ w, lang, cls_load: clsLoad, cls_toggle: clsToggle, click_ms: median(lat) });
    }
  }
  const rb = BUDGET.response;
  const worstLat = Math.max(...latAll.map(x => x.ms));
  add('response', worstLat <= rb.click_next_paint_ms ? 'PASS' : 'FAIL', { worst_click_next_paint_ms: worstLat, per_viewport: latAll.filter(x => x.w === 1440) }, rb, 'language toggle click -> 2nd rAF, worst over 5 widths');
  const sb = BUDGET.stability;
  add('stability', maxClsLoad <= sb.cls_load && maxClsToggle <= sb.cls_toggle ? 'PASS' : 'FAIL', { worst_cls_load: maxClsLoad, worst_cls_toggle: maxClsToggle, per_viewport: res }, sb, 'all layout-shift entries, incl. shifts right after the user click');
}

// ---------------------------------------------------------------- 5. Dead clicks (2 viewports x 2 languages)
{
  const listClicks = (page) => page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('a,button,[role=button],[role=tab],[onclick],summary')) {
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
      out.push({ tag: el.tagName, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href') });
    }
    return out;
  });
  const snap = (page) => page.evaluate(() => {
    const t = document.body.innerText; let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    const a = document.querySelector('a[href^="#"]');
    let anchor = null;
    if (a) {
      const id = a.getAttribute('href').slice(1); const el = document.getElementById(id);
      if (el) { const r = el.getBoundingClientRect(); anchor = { exists: true, top: Math.round(r.top), inView: r.top < innerHeight && r.bottom > 0, fullyVisible: r.top >= 0 && r.bottom <= innerHeight }; }
      else anchor = { exists: false };
    }
    return { url: location.href, scrollY: Math.round(scrollY), textHash: h, textLen: t.length,
      overlays: document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open],video').length, anchor };
  });

  const results = [];
  for (const w of BUDGET.dead_clicks.viewports) for (const lang of LANGS) {
    const { ctx: c0 } = await newCtx({ lang, width: w, readOnly: true });
    const p0 = await c0.newPage();
    await p0.goto(BASE + '/', { waitUntil: 'load' }); await p0.waitForTimeout(800);
    const items = await listClicks(p0);
    await c0.close();
    for (const it of items) {
      const { ctx } = await newCtx({ lang, width: w, readOnly: true });
      const p = await ctx.newPage();
      await p.goto(BASE + '/', { waitUntil: 'load' }); await p.waitForTimeout(800);
      const loc = p.locator(`${it.tag.toLowerCase()}${it.href ? `[href="${it.href}"]` : ''}`).filter({ hasText: it.text.slice(0, 12) }).first();
      const before = await snap(p);
      let err = null;
      try {
        await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(80);
        const bx = await loc.boundingBox();
        await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);
      } catch (e) { err = String(e).slice(0, 60); }
      await p.waitForTimeout(1500);
      const after = await snap(p);
      await ctx.close();
      const isAnchor = !!(it.href && it.href.startsWith('#'));
      const urlChanged = before.url !== after.url, scrollMoved = Math.abs(after.scrollY - before.scrollY) > 2;
      const overlayOpened = after.overlays > before.overlays, textChanged = before.textHash !== after.textHash;
      let pass, why;
      if (isAnchor) {
        const t0 = before.anchor || {}, t1 = after.anchor || {};
        pass = !!(t0.exists && t1.exists && !t0.fullyVisible && scrollMoved);
        why = pass ? 'scrolled to a section not fully visible' : `anchor exists=${t0.exists} wasFullyVisible=${t0.fullyVisible} scrolled=${scrollMoved}`;
      } else {
        pass = urlChanged || overlayOpened || textChanged || scrollMoved;
        why = pass ? [urlChanged && 'url', scrollMoved && 'scroll', overlayOpened && 'overlay', textChanged && 'state'].filter(Boolean).join('+') : 'no URL / scroll / overlay / state change';
      }
      results.push({ w, lang, element: `${it.tag} "${it.text}"${it.href ? ' href=' + it.href : ''}`, pass, why, err });
    }
  }
  const failed = results.filter(r => !r.pass);
  const b = BUDGET.dead_clicks;
  add('dead_clicks', failed.length <= b.max_failed ? 'PASS' : 'FAIL', { failed: failed.length, total: results.length, runs: [...new Set(results.map(r => r.w + '/' + r.lang))] }, b, JSON.stringify(failed.slice(0, 8)));
}

// ---------------------------------------------------------------- 6 + 7. Silence + layout (all pages, all viewports, both languages)
{
  const errs = [], failedReq = [], badStatus = [], over = []; let maxOver = 0;
  for (const w of BUDGET.layout.viewports) for (const lang of LANGS) {
    const { ctx } = await newCtx({ lang, width: w });
    const p = await ctx.newPage();
    if (w === 1440) {
      p.on('console', m => { if (m.type() === 'error') errs.push(`${lang} console: ${m.text().slice(0, 90)}`); });
      p.on('pageerror', e => errs.push(`${lang} pageerror: ${String(e).slice(0, 90)}`));
      p.on('requestfailed', r => failedReq.push(r.url().slice(0, 80)));
      p.on('response', r => { if (r.status() >= 400) badStatus.push(r.status() + ' ' + r.url().slice(0, 70)); });
    }
    for (const path2 of PAGES) {
      await p.goto(BASE + path2, { waitUntil: 'load' });
      await p.waitForTimeout(w === 1440 ? 700 : 450);
      const v = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      const o = Math.max(0, v.sw - v.iw);
      if (o > maxOver) maxOver = o;
      if (o > 0) over.push(`${w}/${lang}${path2}: +${o}px`);
    }
    await ctx.close();
  }
  const sb = BUDGET.silence;
  const okS = errs.length <= sb.console_errors && failedReq.length <= sb.failed_requests && badStatus.length <= sb.http_4xx_5xx;
  add('silence', okS ? 'PASS' : 'FAIL', { console_errors: errs.length, failed_requests: failedReq.length, http_4xx_5xx: badStatus.length, pages: PAGES.length, langs: LANGS.length }, sb, JSON.stringify({ errs: errs.slice(0, 5), failedReq: failedReq.slice(0, 5), badStatus: badStatus.slice(0, 5) }));
  const lb = BUDGET.layout;
  add('layout', maxOver <= lb.max_overflow_px ? 'PASS' : 'FAIL', { max_overflow_px: maxOver, checks: BUDGET.layout.viewports.length * LANGS.length * PAGES.length }, lb, JSON.stringify(over.slice(0, 10)));
}

// ---------------------------------------------------------------- 8. Forms (2 viewports x 2 languages)
{
  const b = BUDGET.forms; const res = [];
  for (const w of b.viewports) for (const lang of LANGS) {
    const { ctx, aborted } = await newCtx({ lang, width: w, readOnly: true });
    const p = await ctx.newPage();
    await p.goto(BASE + '/register', { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    const noValidate = await p.evaluate(() => document.querySelector('form')?.noValidate === true);
    await p.locator('form button[type=submit]').first().click(); await p.waitForTimeout(500);
    const emptyTexts = await p.evaluate(() => [...document.querySelectorAll('form [role=alert], form p[id$="-error"], form .text-red-600')].map(e => e.innerText.trim()).filter(Boolean));
    await p.fill('#name', 'Ann'); await p.fill('#email', 'not-an-email'); await p.fill('#password', '123');
    await p.locator('form button[type=submit]').first().click(); await p.waitForTimeout(600);
    const after = await p.evaluate(() => ({
      name: document.querySelector('#name').value, email: document.querySelector('#email').value, password: document.querySelector('#password').value,
      msgs: [...document.querySelectorAll('form [role=alert], form p[id$="-error"], form .text-red-600')].map(e => e.innerText.trim()).filter(Boolean),
      ariaInvalid: document.querySelectorAll('[aria-invalid="true"]').length,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    const hasGreek = /[\u0370-\u03FF]/.test(after.msgs.join(' | '));
    const langOk = lang === 'gr' ? hasGreek : !hasGreek;
    res.push({ w, lang, noValidate, emptyErrs: emptyTexts.length, msgs: after.msgs, preserved: after.name === 'Ann' && after.email === 'not-an-email' && after.password === '123', langOk, ariaInvalid: after.ariaInvalid, overflow: after.overflow, submitAttempts: aborted.length });
    await ctx.close();
  }
  const ok = res.every(r => r.noValidate === b.register_no_validate && r.emptyErrs >= b.min_inline_errors_on_empty_submit && r.preserved === b.inputs_preserved && r.langOk === b.messages_in_app_language && r.submitAttempts === 0 && r.overflow <= BUDGET.layout.max_overflow_px);
  add('forms', ok ? 'PASS' : 'FAIL', { checks: res }, b, 'register: empty submit, invalid email + short password, values kept, message language, no request on invalid submit, no overflow at 390');
}

// ---------------------------------------------------------------- report
const failedRows = rows.filter(r => r.status === 'FAIL');
const report = { generated: new Date().toISOString(), base: BASE, budget: BUDGET, passed: rows.length - failedRows.length, failed: failedRows.length, rows };
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
for (const r of rows) console.log(`${r.status.padEnd(4)} ${r.name.padEnd(12)} ${JSON.stringify(r.metrics).slice(0, 320)}`);
console.log(`\n${report.passed}/${rows.length} rows pass · report: ${OUT}`);
await browser.close();
process.exit(report.failed ? 1 : 0);

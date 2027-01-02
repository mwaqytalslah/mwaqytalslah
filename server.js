const express = require('express');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const app = express();
app.use(express.json({ limit: process.env.JSON_LIMIT || '2mb' }));
const port = Number(process.env.PORT || 8080);
const token = String(process.env.RENDER_SERVICE_TOKEN || '').trim();
const pageFile = path.join(__dirname, 'render-page.html');
let browserPromise;

function auth(req) {
  if (!token) return true;
  const value = String(req.headers.authorization || '');
  return value === `Bearer ${token}`;
}

function validate(payload) {
  if (!payload || !payload.row || !payload.design || !Array.isArray(payload.fields)) {
    throw new Error('بيانات الرسم ناقصة: row/design/fields مطلوبة.');
  }
  const w = Number(payload.canvas && payload.canvas.width) || 761;
  const h = Number(payload.canvas && payload.canvas.height) || 1344;
  const scale = Number(payload.canvas && payload.canvas.scale) || 2;
  if (w !== 761 || h !== 1344 || scale < 1 || scale > 3) throw new Error('أبعاد الرسم غير مدعومة.');
  return { w, h, scale };
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] })
      .then(b => { b.on('disconnected', () => { browserPromise = undefined; }); return b; })
      .catch(e => { browserPromise = undefined; throw e; });
  }
  const browser = await browserPromise;
  if (!browser.isConnected()) { browserPromise = undefined; return getBrowser(); }
  return browser;
}

app.get('/healthz', (req, res) => res.json({ ok: true, service: 'imsakiyah-canvas-renderer' }));

app.post('/render', async (req, res) => {
  if (!auth(req)) return res.status(401).json({ ok: false, error: 'غير مصرح.' });
  let size;
  try { size = validate(req.body); } catch (e) { return res.status(400).json({ ok: false, error: e.message }); }
  let context;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({ deviceScaleFactor: size.scale, viewport: { width: size.w, height: size.h } });
    const page = await context.newPage();
    await page.goto(`file://${pageFile}?renderOnly=1`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; });
    await page.evaluate(async payload => {
      if (!window.renderFromPayload) throw new Error('نسخة الواجهة لا تحتوي renderFromPayload.');
      await window.renderFromPayload(payload);
    }, req.body);
    await page.waitForFunction(() => window.__renderReady === true, null, { timeout: 30000 });
    const dataUrl = await page.evaluate(() => {
      const canvas = document.getElementById('canvas');
      if (!canvas) throw new Error('عنصر Canvas غير موجود.');
      return typeof window.highResolutionPng === 'function' ? window.highResolutionPng(2) : canvas.toDataURL('image/png');
    });
    const png = Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    return res.status(200).send(png);
  } catch (e) {
    return res.status(500).json({ ok: false, error: `فشل رسم التصميم: ${e.message || e}` });
  } finally {
    if (context) await context.close().catch(() => {});
  }
});

app.listen(port, () => console.log(`imsakiyah renderer listening on ${port}`));
process.on('SIGTERM', async () => { if (browserPromise) { const b = await browserPromise.catch(() => null); if (b) await b.close().catch(() => {}); } process.exit(0); });

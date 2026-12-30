// Temporary: photographs the built Font Studio with an agent at work, then this file goes away.
// The account behind /api/agent-fonts is made up here; nothing real is read or written.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const dist = resolve('../../apps/font-studio/dist');
const out = resolve(process.argv[2] ?? 'look');
mkdirSync(out, { recursive: true });
const ID = '11111111-1111-4111-8111-111111111111';
const sample = JSON.parse(readFileSync('samples/mixed-sample.design.json', 'utf8')).letters;
const pick = (char) => sample.find((l) => l.char === char);
const H = { char: 'H', source: { kind: 'drawn', d: 'M 0 0 L 0 700 L 250 700 L 250 470 L 330 470 L 330 700 L 580 700 L 580 0 L 330 0 L 330 250 L 250 250 L 250 0 Z' }, left: 14, right: 14 };
const B = {
  char: 'B',
  source: {
    kind: 'drawn',
    d: [
      'M 0,0 L 0,700 L 360,700 L 480,660 L 550,580 L 550,460 L 490,370',
      'L 570,300 L 590,180 L 510,50 L 380,0 Z',
      'M 230,550 L 230,440 L 310,440 L 340,495 L 310,550 Z',
      'M 230,280 L 230,150 L 330,150 L 370,215 L 330,280 Z',
    ].join(' '),
  },
  left: 14,
  right: 14,
};
const draft = (letters, params = {}) => ({
  design: { designVersion: 1, family: 'Malecon Redonda', charset: 'spanish', capitalsOnly: true, params: { verticalStem: 170, ...params }, letters },
  license: 'private',
  weights: [400],
});
const FULL = draft([H, pick('A'), B, pick('N')]);

const acct = { mode: 'ok', draft: FULL, revision: 1, at: Date.now(), agentFirst: null };
const write = (d) => { acct.draft = d; acct.revision += 1; acct.at = Date.now(); };
const reset = (over = {}) => Object.assign(acct, { mode: 'ok', draft: FULL, revision: 1, at: Date.now(), agentFirst: null }, over);
const entry = () => ({ id: ID, family: acct.draft.design.family, revision: acct.revision, seconds_ago: Math.round((Date.now() - acct.at) / 1000) });
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain' };

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
  if (pathname.startsWith('/api/agent-fonts') && acct.mode !== 'missing') {
    if (acct.mode === 'signed-out') return json(401, { error: 'signed-out' });
    if (pathname === '/api/agent-fonts') return json(200, { fonts: acct.mode === 'empty' ? [] : [entry()] });
    if (!pathname.endsWith(ID)) return json(404, { error: 'not-found' });
    if (req.method === 'GET') return json(200, { ...entry(), draft: acct.draft });
    let text = '';
    for await (const c of req) text += c;
    const body = JSON.parse(text);
    if (acct.agentFirst) { write(acct.agentFirst); acct.agentFirst = null; }
    if (body.revision !== acct.revision) return json(409, { error: 'changed' });
    write(body.draft);
    return json(200, entry());
  }
  const file = join(dist, pathname);
  const real = pathname !== '/' && existsSync(file) ? file : join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(real)] ?? 'application/octet-stream' });
  res.end(readFileSync(real));
});
await new Promise((r) => server.listen(4173, r));

const browser = await chromium.launch();
const report = [];
async function visit(name, { locale = 'es-ES', width = 1280, height = 800, dark = false, path = '/' }, steps) {
  const context = await browser.newContext({ locale, viewport: { width, height }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', hasTouch: width < 600, isMobile: width < 600 });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const shot = async (label) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}${label ? `-${label}` : ''}.jpg`), type: 'jpeg', quality: 88 });
    const text = await page.evaluate(() => document.querySelector('[data-testid="agent-bar"]')?.innerText ?? null);
    const wide = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      return [...document.querySelectorAll('button, p, h1, h2, input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.tagName).slice(0, 40)).slice(0, 8);
    });
    report.push({ name: `${name}${label ? `-${label}` : ''}`, bar: text, outside: wide });
  };
  try {
    await page.goto(`http://localhost:4173${path}`);
    await page.waitForTimeout(3500);
    await steps(page, shot);
  } catch (e) {
    problems.push(`script: ${e.message.split('\n')[0]}`);
    await page.screenshot({ path: join(out, `${name}-FAILED.jpg`), type: 'jpeg' });
  }
  report.push({ name, problems });
  await context.close();
}
const menu = (page) => page.locator('button[aria-haspopup="menu"]').first().click();
const open = `/?draft=${ID}`;
const atWork = async (page, shot) => {
  write(draft([H, pick('A')]));
  await page.waitForTimeout(4500);
  write(FULL);
  await page.waitForTimeout(4500);
  await shot();
};
const start = () => reset({ draft: draft([H]) });

reset({ at: Date.now() - 6 * 3600e3 });
await visit('es-menu', {}, async (p, shot) => { await menu(p); await shot(); });
reset();
await visit('es-otra-fuente', {}, async (p, shot) => { await shot(); await menu(p); await shot('menu'); });
start();
await visit('es-trabajando', { path: open }, async (p, shot) => {
  await atWork(p, shot);
  await p.getByRole('button', { name: 'Deshacer', exact: true }).last().click();
  await p.waitForTimeout(1500);
  await shot('deshecho');
  write(FULL);
  await p.waitForTimeout(4500);
  acct.agentFirst = draft([H, pick('A'), B, pick('N'), pick('E')]);
  await p.getByRole('button', { name: 'Deshacer', exact: true }).last().click();
  await p.waitForTimeout(3500);
  await shot('agente-antes');
  await p.getByRole('button', { name: 'Abrir una copia para editar' }).click();
  await p.waitForTimeout(3500);
  await shot('copia');
});
reset({ at: Date.now() - 40 * 60e3 });
await visit('es-parado', { path: open }, async (p, shot) => { await shot(); });
reset({ mode: 'signed-out' });
await visit('es-sin-sesion', { path: open }, async (p, shot) => { await shot(); });
reset();
await visit('es-sesion-termina', { path: open }, async (p, shot) => { acct.mode = 'signed-out'; await p.waitForTimeout(4500); await shot(); });
reset();
await visit('es-ajena', { path: '/?draft=22222222-2222-4222-8222-222222222222' }, async (p, shot) => { await shot(); });
start();
await visit('es-telefono', { width: 390, height: 844, path: open }, async (p, shot) => { await atWork(p, shot); await menu(p); await shot('menu'); await p.keyboard.press('Escape');
  await p.evaluate(() => document.querySelector('main .overflow-y-auto').scrollTo(0, 1e6)); await shot('final'); });
reset();
await visit('es-telefono-sesion', { width: 390, height: 844, path: open }, async (p, shot) => { acct.mode = 'signed-out'; await p.waitForTimeout(4500); await shot(); });
reset();
await visit('es-telefono-otra', { width: 390, height: 844 }, async (p, shot) => { await shot(); });
start();
await visit('en-working', { locale: 'en-US', path: open }, atWork);
reset({ at: Date.now() - 6 * 3600e3 });
await visit('en-menu', { locale: 'en-US' }, async (p, shot) => { await menu(p); await shot(); });
reset({ at: Date.now() - 40 * 60e3 });
await visit('en-stopped', { locale: 'en-US', path: open }, async (p, shot) => { await shot(); });
start();
await visit('en-working-dark', { locale: 'en-US', dark: true, path: open }, atWork);
reset({ mode: 'missing' });
await visit('es-sin-la-889', {}, async (p, shot) => { await menu(p); await shot(); });
await visit('es-sin-la-889-enlace', { path: open }, async (p, shot) => { await shot(); });

writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
await browser.close();
server.close();

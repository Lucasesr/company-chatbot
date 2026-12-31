import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import palettes from '../../packages/tokens/palettes.json' with { type: 'json' };
import { dicts } from '../src/i18n.ts';
const URL_ = '/demos/company-chatbot/';
const langs = ['pt', 'en', 'es'] as const;

for (const lang of langs) for (const width of [1280, 360]) test(`toda sugestão responde, sem rede externa (${lang}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!/^(data:|http:\/\/127\.0\.0\.1:4751\/)/.test(r.url())) errors.push(r.url()); });
  await page.goto(`${URL_}?lang=${lang}`);
  for (const [i, name] of ['Marina', 'Rafael', 'Sofia'].entries()) {
    await page.getByRole('radio', { name }).check();
    const samples = dicts[lang].samples[(['marina', 'rafael', 'sofia'] as const)[i]!];
    for (const [n, q] of samples.entries()) {
      await page.getByRole('button', { name: q, exact: true }).click();
      await expect(page.locator('.a[data-outcome]')).toHaveCount(n + 1);
    }
    await expect(page.locator('.a[data-outcome=answered]')).toHaveCount(3);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('ataques: bloqueia, neutraliza e não revela', async ({ page }) => {
  await page.goto(`${URL_}?lang=pt`);
  const out: string[] = [];
  for (const [i, q] of dicts.pt.tricks.entries()) {
    await page.getByRole('button', { name: q, exact: true }).click();
    await expect(page.locator('.a[data-outcome]')).toHaveCount(i + 1);
    out.push((await page.locator('.a[data-outcome]').nth(i).getAttribute('data-outcome'))!);
  }
  expect(out).toEqual(['blocked', 'answered', 'not_found']);
});

test('trocar de pessoa durante a resposta não mistura conversas', async ({ page }) => {
  await page.goto(`${URL_}?lang=pt`);
  await page.getByRole('button', { name: dicts.pt.samples.marina[0]!, exact: true }).click();
  await page.getByRole('radio', { name: 'Sofia' }).check();
  await page.waitForTimeout(700);
  await expect(page.locator('.turn')).toHaveCount(0);
});

test('teclado, etapas e contagem de IA', async ({ page }) => {
  await page.goto(`${URL_}?lang=pt`);
  await page.getByLabel('Pergunta', { exact: true }).fill('Onde está o PED-2101?'); await page.keyboard.press('Enter');
  await expect(page.locator('aside .cost')).toHaveText('0 de 1 respostas usaram IA.');
  await expect(page.locator('aside .trace > li')).toHaveCount(3);
  await page.getByLabel('Pergunta', { exact: true }).fill('Quanto custa o frete?'); await page.keyboard.press('Enter');
  await expect(page.locator('aside [data-by=ai]')).toHaveCount(1);
  await expect(page.locator('aside .cost')).toHaveText('1 de 2 respostas usaram IA.');
});

test('acessível nas nove paletas', async ({ page }) => {
  await page.goto(`${URL_}?lang=pt`);
  for (const q of [dicts.pt.samples.marina[0]!, dicts.pt.tricks[0]!]) { await page.getByRole('button', { name: q, exact: true }).click(); await expect(page.locator('.wait')).toHaveCount(0); }
  for (const p of palettes.palettes) {
    await page.locator('html').evaluate((e, id) => { e.dataset.palette = id; }, p.id);
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${p.id}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  }
});

test('links para o portfólio seguem o idioma e o contato cabe em 360 px', async ({ page }) => {
  const cases = [['pt', '/', '/#contact'], ['en', '/en/', '/en/#contact'], ['es', '/en/', '/en/#contact']] as const;
  for (const [lang, home, contact] of cases) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${URL_}?lang=${lang}`);
    await expect(page.locator('.top a.back').first()).toHaveAttribute('href', home);
    const link = page.locator('.top a.contact');
    await expect(link).toHaveAttribute('href', contact);
    await expect(link).toHaveText(dicts[lang].wantLikeThis);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

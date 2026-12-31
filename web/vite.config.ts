import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Paleta e idioma resolvidos inline no <head>, antes do CSS. */
const inlineBootstrap = (): Plugin => ({
  name: 'inline-bootstrap',
  transformIndexHtml: (html) => html.replace('<!--BOOTSTRAP-->', () => `<script>${readFileSync(path.resolve(here, '../packages/tokens/bootstrap.js'), 'utf8')}</script>`),
});

export default defineConfig({
  root: here,
  base: '/demos/company-chatbot/',
  plugins: [vue(), inlineBootstrap()],
  build: { outDir: path.resolve(here, process.env.VITE_ADAPTER === 'http' ? '../dist-http' : '../dist-web'), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  server: { port: 4751, strictPort: true, host: '127.0.0.1', fs: { allow: [path.resolve(here, '..')] } },
});

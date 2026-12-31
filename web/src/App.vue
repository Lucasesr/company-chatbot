<script setup lang="ts">
import { computed, nextTick, ref, watchEffect } from 'vue';
import palettes from '../../packages/tokens/palettes.json';
import { users } from '../../shared/data.ts';
import type { Lang, Reply, UserId } from '../../shared/types.ts';
import { ApiError, client, usingMock } from './client.ts';
import { dicts } from './i18n.ts';
import Trace from './components/Trace.vue';

type Turn = { id: number; q: string; reply?: Reply; error?: string };
const root = document.documentElement;
const lang = ref<Lang>(root.lang.slice(0, 2) as Lang);
const palette = ref(root.dataset.palette ?? 'navy-gold');
const user = ref<UserId>('marina');
const turns = ref<Turn[]>([]);
const text = ref('');
const picked = ref<number | null>(null);
const list = ref<HTMLElement>();
let next = 1;

const d = computed(() => dicts[lang.value]);
const busy = computed(() => turns.value.some((t) => !t.reply && !t.error));
const done = computed(() => turns.value.filter((t) => t.reply));
const current = computed(() => done.value.find((t) => t.id === picked.value));
const cost = computed(() => (done.value.length ? d.value.cost.replace('{ai}', String(done.value.filter((t) => t.reply!.aiCalls).length)).replace('{n}', String(done.value.length)) : d.value.costNone));
const home = computed(() => ({ pt: '/', en: '/en/', es: '/en/' })[lang.value]);
const contact = computed(() => ({ pt: '/#contact', en: '/en/#contact', es: '/en/#contact' })[lang.value]);
const ids = Object.keys(users) as UserId[];

const save = (k: string, v: string) => { try { localStorage.setItem(`portfolio:${k}`, v); } catch { /* sem armazenamento */ } };
watchEffect(() => { root.lang = { pt: 'pt-BR', en: 'en', es: 'es' }[lang.value]; document.title = `${d.value.title} · ${d.value.demo.toLowerCase()}`; });
watchEffect(() => { root.dataset.palette = palette.value; });
// Trocar de pessoa ou de idioma começa outra conversa: uma resposta não pode aparecer no perfil errado.
const reset = () => { turns.value = []; picked.value = null; };
const setUser = (u: UserId) => { if (u !== user.value) { user.value = u; reset(); } };
const setLang = (l: Lang) => { lang.value = l; save('lang', l); reset(); };

async function send(q: string) {
  if (!q.trim() || busy.value) return;
  const id = next++;
  turns.value.push({ id, q: q.trim() });
  text.value = '';
  const scroll = () => nextTick(() => { const el = list.value; if (el) el.scrollTop = el.scrollHeight; });
  void scroll();
  const update = (x: Partial<Turn>) => { const t = turns.value.find((y) => y.id === id); if (t) Object.assign(t, x); return !!t; };
  try { if (update({ reply: await client.ask(user.value, q.trim(), lang.value) })) picked.value = id; } catch (e) {
    const code = e instanceof ApiError ? e.code : '';
    update({ error: code === 'offline' || code === 'rate_limited' ? d.value.error[code] : code === 'busy' ? d.value.error.rate_limited : d.value.error.other });
  }
  void scroll();
}
</script>

<template>
  <header class="top">
    <div class="links">
      <a class="back" :href="home">← {{ d.back }}</a>
      <a class="back contact" :href="contact">{{ d.wantLikeThis }}</a>
    </div>
    <div class="prefs">
      <label><span class="sr">{{ d.lang }}</span><select :value="lang" @change="setLang(($event.target as HTMLSelectElement).value as Lang)"><option value="pt">PT</option><option value="en">EN</option><option value="es">ES</option></select></label>
      <label><span class="sr">{{ d.palette }}</span><select v-model="palette" @change="save('palette', palette)"><option v-for="p in palettes.palettes" :key="p.id" :value="p.id">{{ p.name[lang] }}</option></select></label>
    </div>
  </header>
  <main>
    <div class="intro">
      <h1>{{ d.heading }}</h1>
      <p>{{ d.lead }}</p>
      <p class="demo-note"><strong>{{ d.demo }}.</strong> {{ d.demoText }} <template v-if="usingMock">{{ d.mock }}</template></p>
    </div>

    <fieldset class="who">
      <legend>{{ d.who }}</legend>
      <label v-for="u in ids" :key="u" :class="{ on: u === user }"><input type="radio" name="who" :value="u" :checked="u === user" @change="setUser(u)" /><strong>{{ users[u].name }}</strong> <span>{{ d.roles[users[u].role] }}</span></label>
    </fieldset>

    <div class="cols">
      <section class="chat" :aria-label="d.title">
        <div ref="list" class="turns" aria-live="polite" tabindex="0" role="log" :aria-label="d.title">
          <article v-for="t in turns" :key="t.id" class="turn">
            <p class="q"><span class="sr">{{ d.you }}: </span>{{ t.q }}</p>
            <p v-if="t.error" class="a err">{{ t.error }}</p>
            <p v-else-if="!t.reply" class="a wait">{{ d.thinking }}</p>
            <div v-else class="a" :data-outcome="t.reply.outcome">
              <p>{{ t.reply.answer }}</p>
              <p class="meta">
                <span class="tag" :data-ai="t.reply.aiCalls > 0">{{ t.reply.aiCalls ? d.aiYes : d.aiNo }}</span>
                <span v-if="t.reply.sources.length">{{ d.sources }}: {{ [...new Set(t.reply.sources.map((s) => s.title))].join(', ') }}</span>
                <button type="button" class="see" :aria-pressed="picked === t.id" @click="picked = t.id">{{ d.see }}</button>
              </p>
              <details class="inline"><summary>{{ d.showTrace }}</summary><Trace :reply="t.reply" :d="d" :show-ms="!usingMock" /></details>
            </div>
          </article>
          <div class="samples">
            <p>{{ d.examples }}</p>
            <button v-for="s in d.samples[user]" :key="s" type="button" :disabled="busy" @click="send(s)">{{ s }}</button>
            <p>{{ d.attacks }}</p>
            <button v-for="s in d.tricks" :key="s" type="button" class="trick" :disabled="busy" @click="send(s)">{{ s }}</button>
          </div>
        </div>
        <form @submit.prevent="send(text)">
          <label class="sr" for="q">{{ d.ask }}</label>
          <input id="q" v-model="text" :placeholder="d.placeholder" autocomplete="off" maxlength="600" />
          <button type="submit" :disabled="busy">{{ d.send }}</button>
        </form>
      </section>
      <aside :aria-label="d.trace">
        <h2>{{ d.trace }}</h2>
        <p class="cost">{{ cost }}</p>
        <Trace v-if="current?.reply" :key="current.id" :reply="current.reply" :d="d" :show-ms="!usingMock" />
        <p v-else class="empty">{{ d.traceEmpty }}</p>
      </aside>
    </div>
  </main>
</template>

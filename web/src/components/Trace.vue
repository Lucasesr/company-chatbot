<script setup lang="ts">
import type { Reply, Step } from '../../../shared/types.ts';
import type { Dict } from '../i18n.ts';
const props = defineProps<{ reply: Reply; d: Dict; showMs: boolean }>();
const text = (s: Step): string => props.d.outcomes[`${s.id}.${s.outcome}`] ?? props.d.outcomes[`${s.id}.other`] ?? '';
const bad = (s: Step): boolean => ['injection', 'denied', 'failed', 'too_long', 'sql'].includes(s.outcome);
</script>
<template>
  <ol class="trace">
    <li v-for="s in reply.steps" :key="s.id" :data-step="s.id" :data-by="s.by" :data-bad="bad(s)">
      <p class="t-head"><strong>{{ d.steps[s.id] }}</strong><span class="by">{{ d.by[s.by] }}<template v-if="showMs"> · {{ s.ms }} ms</template></span></p>
      <p class="t-text">{{ text(s) }}</p>
      <code v-if="s.call">{{ s.call }}</code>
      <ul v-if="s.hits?.length"><li v-for="h in s.hits" :key="h.id">{{ h.title }} <span class="pid">{{ h.id }}</span></li></ul>
    </li>
  </ol>
</template>

import { describe, it, expect } from 'vitest';
import { dicts } from '../web/src/i18n.ts';

describe('links para o portfólio', () => {
  it('todos os idiomas têm o texto do contato', () => {
    for (const l of ['pt', 'en', 'es'] as const) expect(dicts[l].wantLikeThis).not.toBe('');
  });
});

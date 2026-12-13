/* Valfri kvittoläsning och läckanalys med Claude via Anthropic API.
   Laddas bara in när någon har lagt in en API-nyckel (sparas lokalt på enheten). */
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';

function client(apiKey) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

async function ask(apiKey, content, { maxTokens = 16000 } = {}) {
  const res = await client(apiKey).beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { code: 'refusal' });
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

const blobToB64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

export async function readReceipt(apiKey, blob, prompt) {
  const data = await blobToB64(blob);
  const text = await ask(apiKey, [
    { type: 'image', source: { type: 'base64', media_type: blob.type || 'image/jpeg', data } },
    { type: 'text', text: prompt },
  ]);
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Inget JSON-svar');
  return JSON.parse(m[0]);
}

export async function analyse(apiKey, prompt) {
  return ask(apiKey, [{ type: 'text', text: prompt }]);
}

export function explainError(e) {
  if (e?.code === 'refusal') return 'Claude kunde inte läsa just den här bilden.';
  const s = e?.status;
  if (s === 401) return 'API-nyckeln fungerar inte. Kolla den under Budget → Mina inställningar.';
  if (s === 429) return 'För många förfrågningar just nu – vänta en stund och försök igen.';
  if (s === 400 && /credit|balance/i.test(e?.message || '')) return 'Kontot hos Anthropic saknar krediter.';
  if (s >= 500) return 'Claude är upptagen just nu – försök igen om en stund.';
  return null;
}

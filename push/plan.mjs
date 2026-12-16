// Ren logik för lönepåminnelsen (testbar utan Firebase).

export const REMIND_DAY = 23;
export const REMIND_HOUR = 11;
const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

// Datum och timme i svensk tid
export function stockholm(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour };
}

// Lönen som kommer runt den 25:e används nästa månad, så den läggs in på nästa månads nyckel
// (lönen 25 december → 2027-01).
export function targetMonth({ y, m }) {
  const n = m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
  return { key: n.y + '-' + String(n.m).padStart(2, '0'), name: MONTHS[n.m - 1] };
}

export const isDue = (t) => t.d === REMIND_DAY && t.h >= REMIND_HOUR;

// Löner (inkomster som varierar varje månad) som saknas för månaden
export function missingIncomes(cfg, monthDoc) {
  const inc = (monthDoc && monthDoc.inc) || {};
  return ((cfg && cfg.incomes) || []).filter((i) => i.monthly && inc[i.id] == null);
}

// Vem äger en inkomst? "Lön Daniel" → Daniel. null om inget namn matchar.
const ownerOf = (income, names) => names.find((n) => n && new RegExp('(^|\\s)' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s)?(\\s|$)', 'i').test(income.name || '')) || null;

// subs: [{id, uid, name}] → [{sub, body}] för de som ska få en påminnelse
export function recipients(missing, subs, monthName) {
  const names = [...new Set(subs.map((s) => s.name).filter(Boolean))];
  const owned = missing.map((i) => ({ i, owner: ownerOf(i, names) }));
  const out = [];
  for (const sub of subs) {
    const mine = owned.filter((x) => x.owner && x.owner === sub.name);
    const shared = owned.filter((x) => !x.owner || !sub.name);
    if (!mine.length && !shared.length) continue;
    out.push({ sub, body: mine.length ? `Lägg in din lön för ${monthName}.` : `Lägg in lönen för ${monthName}.` });
  }
  return out;
}

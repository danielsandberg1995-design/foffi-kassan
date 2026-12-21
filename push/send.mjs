// Körs av GitHub Actions (.github/workflows/lonepaminnelse.yml).
// MODE=schedule: den 23:e från kl 11 svensk tid, påminn den vars lön för nästa månad saknas (en gång per månad).
// MODE=test: skicka en testnotis till alla telefoner som slagit på påminnelsen.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as webpush from 'web-push';
import fs from 'node:fs';
import { stockholm, targetMonth, isDue, missingIncomes, recipients } from './plan.mjs';

const MODE = process.env.MODE || 'schedule';
const K = JSON.parse(fs.readFileSync(new URL('../kassa.json', import.meta.url), 'utf8'));
const APP_URL = K.adress;
if (!process.env.FIREBASE_SERVICE_ACCOUNT) { console.error('Saknar hemligheten FIREBASE_SERVICE_ACCOUNT.'); process.exit(1); }
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();

// VAPID-nycklar: skapas första gången. Den privata ligger i server/ som appen inte kan läsa.
let vapid = (await db.doc('server/vapid').get()).data();
if (!vapid) { vapid = webpush.generateVAPIDKeys(); await db.doc('server/vapid').set(vapid); console.log('Skapade nya notisnycklar.'); }
const pub = (await db.doc('config/push').get()).data();
if (pub?.publicKey !== vapid.publicKey) await db.doc('config/push').set({ publicKey: vapid.publicKey });
webpush.setVapidDetails(APP_URL, vapid.publicKey, vapid.privateKey);

async function loadSubs() {
  const snap = await db.collectionGroup('push').get();
  const names = {};
  const subs = [];
  for (const d of snap.docs) {
    const uid = d.ref.parent.parent?.id;
    if (!uid || d.ref.parent.parent.parent.id !== 'users') continue;
    if (!(uid in names)) names[uid] = (await db.doc(`users/${uid}/settings/me`).get()).data()?.name || '';
    subs.push({ id: d.id, uid, ref: d.ref, name: names[uid] || d.data().name || '', endpoint: d.data().endpoint, keys: d.data().keys });
  }
  return subs;
}

async function send(sub, payload) {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal' });
    console.log('Skickat till', sub.name || sub.uid);
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { await sub.ref.delete(); console.log('Tog bort utgången prenumeration för', sub.name || sub.uid); }
    else console.error('Kunde inte skicka till', sub.name || sub.uid, e.statusCode || '', e.body || e.message);
    return false;
  }
}

const now = stockholm();
const subs = await loadSubs();
console.log(`Svensk tid ${now.y}-${now.m}-${now.d} kl ${now.h}. ${subs.length} telefon(er) med påminnelse påslagen.`);

if (MODE === 'test') {
  let ok = 0;
  for (const s of subs) ok += await send(s, { title: K.namn, body: 'Testnotis. Påminnelsen om lönen fungerar.', tag: 'test', url: APP_URL });
  console.log(subs.length ? `Testnotis skickad till ${ok} av ${subs.length}.` : 'Inga telefoner har slagit på påminnelsen än.');
  process.exit(0);
}

if (!isDue(now)) { console.log('Inte dags (den 23:e från kl 11). Inget skickas.'); process.exit(0); }
const t = targetMonth(now);
const logRef = db.doc('server/pushlog');
if ((await logRef.get()).data()?.[t.key]) { console.log(`Redan kontrollerat för ${t.key}.`); process.exit(0); }

const [cfg, month] = await Promise.all([db.doc('config/budget').get(), db.doc('months/' + t.key).get()]);
const missing = missingIncomes(cfg.data(), month.data());
console.log(`Saknas för ${t.key}:`, missing.map((i) => i.name).join(', ') || 'inget');
let sent = 0;
for (const r of recipients(missing, subs, t.name)) sent += await send(r.sub, { title: K.namn, body: r.body, tag: 'lon-' + t.key, url: `${APP_URL}?m=${t.key}#manad` });
await logRef.set({ [t.key]: { at: new Date().toISOString(), missing: missing.map((i) => i.name), sent } }, { merge: true });
console.log(`Klart. ${sent} påminnelse(r) skickade.`);

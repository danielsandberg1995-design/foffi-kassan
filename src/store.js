/* Datalager: Firebase (riktig drift) eller demo (lokalt i webbläsaren, för test).
   Båda exponerar samma lilla API som appen använder:
     db.doc(path).set(data) / .merge(data) / .delete() / .get() / .onSnapshot(cb, err)
     db.collection(path).doc(id) / .onSnapshot(cb, err)
     auth: onChange(cb), signIn(email, pw), reset(email), signOut()
*/

export async function createFirebase(config) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore'),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  try { await A.setPersistence(auth, A.browserLocalPersistence); } catch (_) {}
  let fs;
  try {
    fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (_) {
    fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  const db = {
    doc: (p) => ({
      set: (d) => F.setDoc(F.doc(fs, p), d),
      merge: (d) => F.setDoc(F.doc(fs, p), d, { merge: true }),
      delete: () => F.deleteDoc(F.doc(fs, p)),
      get: async () => { const s = await F.getDoc(F.doc(fs, p)); return s.exists() ? s.data() : null; },
      onSnapshot: (cb, err) => F.onSnapshot(F.doc(fs, p), (s) => cb({ exists: s.exists(), data: () => s.data(), metadata: s.metadata }), err),
    }),
    collection: (p) => ({
      doc: (id) => db.doc(p + '/' + id),
      onSnapshot: (cb, err) => F.onSnapshot(F.collection(fs, p), (s) => cb({ docs: s.docs.map((d) => ({ id: d.id, data: () => d.data() })), metadata: s.metadata }), err),
    }),
    batchSet: async (entries) => {
      // entries: [[path, data], ...] – max 400 per batch
      for (let i = 0; i < entries.length; i += 400) {
        const b = F.writeBatch(fs);
        entries.slice(i, i + 400).forEach(([p, d]) => b.set(F.doc(fs, p), d));
        await b.commit();
      }
    },
  };
  const authApi = {
    onChange: (cb) => A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null)),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    reset: (email) => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth),
  };
  return { db, auth: authApi, kind: 'firebase' };
}

/* ---------- Demo: allt sparas i localStorage, delat mellan flikar ---------- */
/* keep=false: inget läses från eller sparas i webbläsaren */
export function createDemo(who, seed, keep = true) {
  const KEY = 'kassan.demo.v2';
  const load = () => { if (!keep) return JSON.parse(JSON.stringify(seed)); try { return JSON.parse(localStorage.getItem(KEY)) || seed || {}; } catch (_) { return seed || {}; } };
  let data = load();
  const subs = new Set();
  const save = () => { if (keep) try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {} subs.forEach((f) => f()); };
  if (keep) window.addEventListener('storage', (e) => { if (e.key === KEY) { data = load(); subs.forEach((f) => f()); } });
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const isMap = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const mix = (a, b) => { const o = { ...(a || {}) }; for (const k in b) o[k] = isMap(b[k]) ? mix(isMap(o[k]) ? o[k] : {}, b[k]) : b[k]; return o; };
  const sub = (fn) => { subs.add(fn); setTimeout(() => subs.has(fn) && fn(), 0); return () => subs.delete(fn); };
  const db = {
    doc: (p) => ({
      set: async (d) => { data[p] = clone(d); save(); },
      merge: async (d) => { data[p] = mix(data[p], clone(d)); save(); },
      delete: async () => { delete data[p]; save(); },
      get: async () => clone(data[p]) ?? null,
      onSnapshot: (cb) => sub(() => cb({ exists: p in data, data: () => clone(data[p]), metadata: { fromCache: false } })),
    }),
    collection: (p) => ({
      doc: (id) => db.doc(p + '/' + id),
      onSnapshot: (cb) => sub(() => {
        const pre = p + '/';
        const docs = Object.keys(data).filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'))
          .map((k) => ({ id: k.slice(pre.length), data: () => clone(data[k]) }));
        cb({ docs, metadata: { fromCache: false } });
      }),
    }),
    batchSet: async (entries) => { entries.forEach(([p, d]) => { data[p] = clone(d); }); save(); },
  };
  const user = { uid: 'demo-' + who, email: who + '@demo' };
  const authApi = {
    onChange: (cb) => { setTimeout(() => cb(user), 0); return () => {}; },
    signIn: async () => {}, reset: async () => {}, signOut: async () => { location.href = location.pathname; },
  };
  return { db, auth: authApi, kind: 'demo' };
}

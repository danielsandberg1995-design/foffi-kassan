# Foffi-kassan

Hushållskassa för Daniel & Sofie som installeras på hemskärmen (PWA). Ingen Claude-inloggning behövs.

- **Webbapp:** statiska filer i `docs/` som publiceras med GitHub Pages.
- **Data:** Firebase (Firestore + inloggning med e-post/lösenord). Gemensam data synkas direkt mellan telefonerna, och privata köp ligger under `users/{uid}` som bara ägaren kan läsa (se `firestore.rules`).
- **Kvittoläsning (valfritt):** av som standard. Lägg in en egen Anthropic API-nyckel under Budget → Mina inställningar, så läser Claude kvittobilder. Nyckeln sparas bara på den enheten.
- **Demoläge:** `?demo=daniel` eller `?demo=sofie` – allt sparas lokalt i webbläsaren.

## Bygga

```
npm install
node build.mjs   # bygger till docs/
```

Firebase-inställningarna ligger i `public/config.js` (kopieras till `docs/config.js`). De är inte hemliga: åtkomsten styrs av databasreglerna i `firestore.rules`, som klistras in i Firebase-konsolen.

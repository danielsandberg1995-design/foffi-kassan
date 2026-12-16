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

Appens namn, vilka personer som använder den och adressen står i `kassa.json`. Med en enda person i `personer` döljs allt som handlar om privat och gemensamt.

Firebase-inställningarna ligger i `public/config.js` (kopieras till `docs/config.js`). De är inte hemliga: åtkomsten styrs av databasreglerna i `firestore.rules`, som klistras in i Firebase-konsolen.

## Påminnelse om lönen (push-notiser)

Den 23:e varje månad från kl 11 svensk tid får den som slagit på "Påminnelse om lönen" i inställningarna en notis, om hens lön för nästa månad inte är inlagd (lönen 25 december läggs i januari). Utskicket görs av GitHub Actions (`.github/workflows/lonepaminnelse.yml`, kod i `push/`) eftersom Firebase Spark inte har Cloud Functions.

- Kräver repo-hemligheten `FIREBASE_SERVICE_ACCOUNT` (hela JSON-filen från Firebase → Projektinställningar → Tjänstkonton → Generera ny privat nyckel).
- Första körningen skapar notisnycklarna (`server/vapid`, som appen inte kan läsa, och den publika i `config/push`).
- Testa: Actions → Påminnelse om lönen → Run workflow (med "Skicka en testnotis" ikryssad).
- iPhone: appen måste vara tillagd på hemskärmen och öppnad därifrån.

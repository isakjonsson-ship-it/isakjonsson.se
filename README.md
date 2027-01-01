# isakjonsson.se

Statisk sida för isakjonsson.se. Inget byggsteg krävs — filerna kan publiceras som de är på Vercel. Strukturen lämnar plats för React och Vite senare, utan att de aktiva experimenten behöver flyttas.

## Mappstruktur

```
/
├── index.html                  # startsida, maneten fyller vyn tills den fälls ihop
├── locked/index.html           # visas när ett case saknar giltig share-länk
├── admin/index.html            # privat yta för att skapa och återkalla share-länkar
├── middleware.js               # låser /work/* och original case-media utan giltig ij_access-cookie
├── case-media/                 # originalbilder och video för case studies
├── api/                        # share-länk, admin-login, länk-API och AIsak
├── data/aisak-brain.md         # systemprompt och kunskapsbas för AIsak
├── lib/aisak.js                # prompt, guardrails och LLM-anrop för AIsak
├── vercel.json                 # rewrite /s/:slug till share-endpointen och /ingest till PostHog
├── work/
│   ├── strawberry-check-in/
│   │   └── index.html          # första caset; samma mall för nästa
│   ├── vend-research-practice/
│   │   └── index.html          # andra caset; samma mall
│   ├── vend-menu-component/
│   │   └── index.html          # tredje caset; samma mall
│   ├── personligskylt/
│   │   └── index.html          # fjärde caset; samma mall
│   └── strawberry-navigation/
│       └── index.html          # femte caset; samma mall
├── experiments/
│   ├── index.html              # översikt över aktiva experiment
│   ├── aisak/
│   │   └── index.html          # Get AIsak's opinion
│   ├── bayer-jellyfish/
│   │   └── index.html          # fristående 1-bit WebGL-manet
│   └── fading-merging-ascii-animations/
│       ├── index.html          # crossfade mellan fyra städer
│       └── perlin-reveal.html  # fraktal-reveal med zoom
├── archive/                    # tidigare rotfiler, flyttade med git mv
├── styles/                     # landing.css, case.css, type.css
├── scripts/                    # landing.js och case.js
├── assets/                     # publika bilder, bland annat Work-placeholders i assets/work
├── README.md
└── .gitignore
```

`assets/` är en tom platshållare. `styles/` och `scripts/` håller startsidans CSS och JavaScript — inget byggsteg. När sidan byggs om i React/Vite kan de bli källmappar eller `public/`-tillgångar, medan `index.html` i roten redan följer Vites konvention.

## Aktiva experiment

- **Get AIsak's opinion** (`/experiments/aisak/`) — samtalsyta för rekryterare och design managers. I production kräver sidan samma case-åtkomst som `/work/*`. Sidan anropar `/api/aisak`, som läser `data/aisak-brain.md`. Promptlogiken ligger i `lib/aisak.js` så att samma kunskapsbas senare kan exponeras via MCP.
- **Bayer Jellyfish** (`/experiments/bayer-jellyfish/`) — fristående 1-bit, 8×8 Bayer, raymarchad manet. Samma shader ligger bakom startsidans hero: helskärm tills "Let's go" eller en scroll nedåt, sedan ett band högst upp.
- **ASCII** under `/experiments/fading-merging-ascii-animations/`:
  - **Crossfade** (`index.html`) — Mariefred, Stockholm, Shanghai och Rio de Janeiro tonar in i varandra.
  - **Fraktal-reveal** (`perlin-reveal.html`) — bilden zoomas från 400 % till 150 % och träder fram. Startas med knappen GO.

Äldre HTML-, base64- och JPG-filer från rotnivån finns kvar i `archive/` så att inget går förlorat.

### Animeringsregler

Rörelsen får bara vara subtilt ytbrus, som vatten, löv och moln.

- Ingen kamerarörelse.
- Ingen förflyttning av objekt.
- Inga väderomslag.

## Förhandsvisning lokalt

Från repots rot:

```bash
python3 -m http.server
```

eller

```bash
npx serve .
```

Öppna sedan `http://localhost:8000/`. Länkarna mellan startsidan, `/experiments/`, crossfaden och fraktal-revealen är rotrelativa och fungerar när katalogen serveras statiskt.

## Publicering

Repot publiceras på Vercel. Statiska filer serveras från projektroten. `package.json` finns bara för `@vercel/functions` i middleware och API. Inget byggkommando behövs.

Vercel Web Analytics laddas från `scripts/analytics.js` på produktionsvärdarna. PostHog laddas från `scripts/posthog.js` på sajtens live-sidor, via `/ingest`, med `cookieless_mode: "always"` så att PostHog inte skriver cookies eller webbläsarlagring. Unika besökare räknas med en daglig serverhash av IP, user agent och värdnamn. I PostHog måste **Enable cookieless tracking** vara på under Settings → Project → Web analytics, annars slängs cookieless-eventen. Session replay startar inte i cookieless-läge; replay-konfigurationen med maskerade inmatningsfält ligger kvar. En giltig share-länk lägger etiketten, inte sluggen, på eventen som `share_link_label`. `?ij_me=1` markerar den egna enheten som intern trafik och `is_internal` stämplas på varje event. Förhandsvisning och localhost skickar inga PostHog-event om inte `?posthog_debug=1` finns i URL:en.

Case-sidor under `/work/` kräver en giltig share-länk i production. En besökare öppnar `/s/<slug>`, får cookien `ij_access` och skickas till `/`. Med `?to=/work/...` kan en giltig länk i stället landa på en case-sida. Målet måste vara en relativ sökväg som börjar med `/work/`; allt annat faller tillbaka till `/`. Saknad, utgången eller återkallad åtkomst går till `/locked/`. På Vercel preview- och development-deployments släpper middleware igenom `/work/*` utan share-länk. Adminytan ligger på `/admin/`.

Originalbilder och video för casen ligger i `/case-media/` och kräver samma åtkomst som `/work/*` i production. Work-översikten visar försuddade placeholders från `/assets/work/` tills `/api/case-access` bekräftar åtkomst. About-porträttet, typsnitt och övriga startsidetillgångar förblir publika. Middleware matchar `/assets/*` och `/case-media/*` eftersom de här filerna annars skulle serveras som statiska filer från projektroten.

Ask AI-me på startsidan syns bara när besökaren har case-åtkomst. Knappen och panelen återanvänder `/api/aisak`. I production kräver både `/api/aisak` och `/experiments/aisak/` samma share-cookie som `/work/*`. Preview och lokal utveckling släpper igenom, precis som `/work/*`.

Sätt dessa miljövariabler i Vercel för production och preview:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SHARE_COOKIE_SECRET`
- `ADMIN_PASSWORD`

AIsak behöver en modellnyckel. Sätt i första hand:

- `AI_GATEWAY_API_KEY`

Valfritt:

- `AISAK_MODEL` (standard `anthropic/claude-sonnet-4.5`)
- `OPENAI_API_KEY` eller `ANTHROPIC_API_KEY` som fallback om gateway-nyckeln saknas

På Vercel kan `VERCEL_OIDC_TOKEN` också autentisera mot AI Gateway.

När React/Vite läggs till senare kan Vercel identifiera ramverket utifrån det nya projektet, och experimenten kan ligga kvar som statiska sidor under `/experiments/`.

# isakjonsson.se

Statisk sida för isakjonsson.se. Inget byggsteg krävs — filerna kan publiceras som de är på Vercel. Strukturen lämnar plats för React och Vite senare, utan att de aktiva experimenten behöver flyttas.

## Mappstruktur

```
/
├── index.html                  # startsida, maneten fyller vyn tills den fälls ihop
├── experiments/
│   ├── index.html              # översikt över aktiva experiment
│   ├── bayer-jellyfish/
│   │   └── index.html          # fristående 1-bit WebGL-manet
│   ├── bayer-horse/
│   │   ├── index.html          # 1-bit Bayer-ditherad galopp
│   │   ├── horse.css
│   │   ├── horse.js
│   │   ├── horse.mp4
│   │   ├── horse.webm
│   │   └── poster.jpg
│   └── fading-merging-ascii-animations/
│       ├── index.html          # crossfade mellan fyra städer
│       └── perlin-reveal.html  # fraktal-reveal med zoom
├── archive/                    # tidigare rotfiler, flyttade med git mv
├── styles/                     # landing.css för startsidan
├── scripts/                    # jellyfish.js och landing.js för startsidan
├── assets/                     # reserverad för bilder och övriga filer
├── README.md
└── .gitignore
```

`assets/` är en tom platshållare. `styles/` och `scripts/` håller startsidans CSS och JavaScript — inget byggsteg. När sidan byggs om i React/Vite kan de bli källmappar eller `public/`-tillgångar, medan `index.html` i roten redan följer Vites konvention.

## Aktiva experiment

- **Bayer Jellyfish** (`/experiments/bayer-jellyfish/`) — fristående 1-bit, 8×8 Bayer, raymarchad manet. Samma shader ligger bakom startsidans hero: helskärm tills "Let's go" eller en scroll nedåt, sedan ett band högst upp.
- **Bayer Horse** (`/experiments/bayer-horse/`) — fristående 1-bit, 8×8 Bayer. En mättad, centrerad galopp från ett Pexels-klipp (RDNE Stock project, Pexels License), dithrad som maneten. Kameran står stilla.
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

Repot är redo för statisk publicering på Vercel utan byggsteg. Det finns inget `package.json` och inget byggkommando — projektroten är det som ska serveras. När React/Vite läggs till senare kan Vercel identifiera ramverket utifrån det nya projektet, och experimenten kan ligga kvar som statiska sidor under `/experiments/`.

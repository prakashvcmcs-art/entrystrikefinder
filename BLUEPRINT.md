# Entry Finder Application Blueprint

This document explains how to recreate the current NextDayStrikeEntry application for another user: its screens, data files, calculations, configuration, and run steps.

## 1. Application at a glance

Entry Finder is a local, browser-based market-analysis calculator with two tabs:

1. **LAST NIFTY** — calculates pivot levels, a next-day strike, option levels, and signal alignment from Yahoo Finance's latest completed session for the selected underlying.
2. **CURRENT NIFTY** — loads today's 09:15 OHLC for a selected underlying, then shows ATM strike, pivot levels, option levels, and signal alignment.

The app does not connect to a broker or place orders. Candle inputs are editable unless marked read-only, and the calculations are educational tools rather than trade recommendations.

Live CE/PE spot-price fetching is paused. The Entry Finder's previous-session OHLC is fetched from Yahoo Finance for the selected underlying through the local Node server. There is no in-app IND MCP candle-refresh button or OAuth flow.

## 2. Architecture and file map

The application has no frontend framework or package dependencies. `npm start` serves it locally; Netlify uses a small build script to copy only the public assets into `dist` and deploys the Yahoo Finance routes as Functions:

```text
Browser
  index.html ── app.js ── localStorage
       │           │
       └── styles.css
                   │
Local Node server (scripts/server.mjs)
  ├── serves HTML, JavaScript, CSS, and manifest files
  ├── fetches LAST NIFTY's latest completed daily OHLC and CURRENT NIFTY's 09:15 intraday OHLC from Yahoo Finance
  └── exposes a paused INDstocks quote endpoint

Netlify
  ├── publishes the copied assets from dist/
  ├── rewrites /api/underlying-ohlc and /api/underlying-opening to Functions
  └── Functions reuse scripts/yahoo-finance.mjs
```

| File | Purpose |
|---|---|
| [index.html](./index.html) | Semantic page structure, tab panels, labels, inputs, and output containers. Loads the stylesheet and JavaScript module. |
| [styles.css](./styles.css) | Dark theme, cards, metric/level layouts, status chips, colors, and responsive breakpoints. |
| [app.js](./app.js) | Browser calculations, input event handlers, local persistence, and UI updates. Calculation functions are exported for tests. |
| [scripts/server.mjs](./scripts/server.mjs) | Serves the local app and static files, fetches Yahoo Finance OHLC through an API route, and returns a paused response from the quote route. |
| [scripts/yahoo-finance.mjs](./scripts/yahoo-finance.mjs) | Maps supported underlyings to Yahoo Finance tickers and selects current/previous sessions in India Standard Time. |
| [scripts/netlify-handler.mjs](./scripts/netlify-handler.mjs) | Shared Netlify Function request and error handling for the OHLC endpoints. |
| [netlify/functions/](./netlify/functions/) | Netlify Function entry points for the previous-session and current-opening OHLC routes. |
| [netlify.toml](./netlify.toml) | Netlify build, Node version, function bundling, and API rewrite configuration. |
| [scripts/build.mjs](./scripts/build.mjs) | Copies only the browser app assets into the Netlify publish directory. |
| [scripts/indstocks-quotes.mjs](./scripts/indstocks-quotes.mjs) | Parses the INDstocks instrument CSV and contains the paired CE/PE quote request implementation. It is not reached while the server pause flag is enabled. |
| [app.test.js](./app.test.js) | Node tests for core formulas and Yahoo daily/09:15 OHLC selection. |
| [package.json](./package.json) | Project name, ES-module mode, and `start`/`build`/`test` scripts. There are no npm dependencies. |
| [manifest.webmanifest](./manifest.webmanifest) | App name, start URL, standalone display, and theme colors for browser installation metadata. |
| [.mcp.json](./.mcp.json), [.vscode/mcp.json](./.vscode/mcp.json) | Optional VS Code INDmoney MCP server configuration. These files do not power the app's current candle workflow. |

## 3. User interface

### Shared header

- **ENTRY FINDER** browser/app title and page header; the tabs are **LAST NIFTY** and **CURRENT NIFTY**.
- **Reset all values** button resets inputs and saved state in both tabs, restores the default underlying and gap, then reloads their Yahoo Finance OHLC.
- Two tab buttons switch between the calculators. Only the active panel is shown.

### Tab 1 — LAST NIFTY

**Home / Market setup**

- Underlying: NIFTY 50, BANKNIFTY, or SENSEX.
- Changing Underlying fetches its previous-session OHLC from Yahoo Finance; no CSV is used for spot OHLC.
- Strike step: fixed internally at 100 points; it is not shown as a control.
- Market setup layout: Underlying, Gap %, and all four OHLC fields appear in one row on wider screens.
- Hero output: next-day strike with a CE label for CALL bias or PE for PUT bias, plus Pivot P, R1, and S1.

**Previous-session spot OHLC**

- Open, High, Low, Close are loaded from Yahoo Finance for the previous completed session of the selected underlying and remain editable.
- Cards appear in this order: Market Setup, side-by-side CALL/CE and PUT/PE option cards, then Signal Alignment. Market Setup spans the row above the paired option cards; Pivot P, R1, S1, and bias are shown in the hero card instead of Market Setup.

**Option levels**

- Gap percentage (default 0.5%).
- Manually entered CALL/CE and PUT/PE OHLC inputs. Changing Underlying clears both option candles.
- Each side displays entry trigger, three targets, and stop loss.

**Signal alignment**

- Shows Pivot, Swing, and Analyser sides.
- Shows candle-position strength for the CALL option candle.
- Direction result is ALIGNED, CONFLICT, or UNRESOLVED.

### Tab 2 — CURRENT NIFTY

**Hero**

- Shows the ATM strike calculated from today's 09:15 Open, with a CE label for CALL bias or PE for PUT bias, plus Pivot P, R1, and S1.

**01 · Market setup**

- Underlying: NIFTY 50, BANKNIFTY, or SENSEX.
- Current OHLC is today's 09:15 five-minute Yahoo Finance candle and remains editable.
- CURRENT NIFTY makes one Yahoo Finance intraday request; it does not fetch prior-day OHLC.
- If Yahoo Finance has no 09:15 candle for today (for example, on a market holiday), the current OHLC and hero outputs remain unavailable rather than falling back to another day.
- Strike step is fixed internally at 100 points and is not shown as a control.
- Market setup layout: Underlying, Option entry gap %, and all four OHLC fields appear in one row on wider screens.

**02/03 · Selected strike candles**

- Manually entered CALL/CE and PUT/PE Open, High, Low, Close, displayed side by side on desktop.
- Changing Underlying clears both option candles.
- Option entry gap (default 0.5%).
- CE/PE spot-price labels follow the calculated ATM strike. Fetching is paused in the current version.
- Each option displays its analyser entry, T1/T2/T3, and stop.

**04 · Signal alignment**

- Shows Pivot, Swing, Analyser, CALL Strength, and ALIGNED/CONFLICT/UNRESOLVED using the same calculation as LAST NIFTY. The current 09:15 underlying candle supplies the Pivot side.

### Visual design and responsive behavior

- The page uses a dark Teal Blue palette with a deep teal-navy gradient background, slate-teal cards, subtle borders, rounded corners, and soft shadows. Teal primary and sky-blue accents distinguish the active tab and key strike/entry values.
- Green marks CALL/positive states and targets; red marks PUT/negative states and stops; amber is available for warnings. Text and labels use high-contrast white and muted blue-gray colors.
- Typography uses Inter with Segoe UI/system fallbacks. Labels and section headings are compact, uppercase, and letter-spaced; prices use tabular-number styling where applicable.
- At widths up to 420px, padding and cards shrink, the hero strike stacks, and workflow controls fit narrow screens. Option-candle OHLC inputs remain in two columns, while Market Setup keeps all four underlying OHLC fields in one row after its controls. At widths up to 380px, compact spacing and five-column option-level summaries reduce scrolling while keeping controls readable. At 760px and wider, controls and signal/metric groups expand. At 900px and wider, both tabs place market setup first, paired CALL/PUT cards next, and Signal Alignment last; mobile layouts stack the cards. Short desktop windows (900px+ wide and up to 850px high) use compact spacing and four-column OHLC inputs so both tabs fit without vertical scrolling; narrow windows retain normal scrolling.

## 4. Calculation rules

All formulas below are implemented in `app.js`. Prices are JavaScript numbers; display formatting uses the `en-IN` locale and two decimal places unless a label explicitly rounds to a whole point.

### 4.1 Pivot and next-day strike (ENTRY FINDER)

For input Open `O`, High `H`, Low `L`, Close `C`:

```text
Pivot P = (H + L + C) / 3
R1      = 2P - L
S1      = 2P - H
```

The OHLC must be finite and `H >= L`. Bias is based on Close versus Pivot:

```text
C > P  → CALL
C < P  → PUT
C = P  → NEUTRAL
```

For CALL, the strike reference is S1. For PUT, it is R1. The reference is rounded to the nearest strike interval:

```text
rounded strike = Math.round(reference / STRIKE_STEP) × STRIKE_STEP
```

Neutral bias has no selected strike. `STRIKE_STEP` is a fixed internal value of 100 points and is not exposed in the UI.

### 4.2 Entry Finder option levels

For option candle Close `C` and gap percentage `g`:

```text
Entry   = C × (1 + g / 100)
Target1 = Entry × 1.10
Target2 = Entry × 1.20
Target3 = Entry × 1.30
Stop    = Entry - 20
```

The Entry Finder displays target/stop percentages relative to Entry.

### 4.3 Signal alignment

- **Pivot side:** previous-session spot Close above Pivot → CALL; below → PUT; equal → NEUTRAL.
- **Swing side:** CALL option candle Close above its Open → CALL; below → PUT; equal or incomplete → unresolved.
- **Analyser side:** compares percentage returns for the CALL and PUT candles:

  ```text
  CALL return = (CALL close - CALL open) / CALL open
  PUT return  = (PUT close - PUT open) / PUT open
  ```

  The larger return determines the side; equal or invalid returns are unresolved.
- **Strength:** uses where the CALL close sits within its High–Low range. For a bullish CALL candle it is `(Close - Low) / (High - Low) × 100`; for bearish it is `(High - Close) / (High - Low) × 100`. The result is clamped to 0–100. It is candle-position strength, not a probability.
- **Direction:** ALIGNED only when Pivot, Swing, and Analyser all resolve to the same non-neutral side; CONFLICT when resolved sides disagree; otherwise UNRESOLVED.

### 4.4 CURRENT NIFTY ATM and confirmation

For the selected underlying's current-session Open `O`:

```text
ATM = floor(O / 100) × 100
```

The current candle is today's 09:15–09:20 five-minute candle. Its High, Low, and Close produce Pivot P, R1, and S1 using the classic pivot formulas above. The hero bias is based on the 09:15 Close relative to Pivot. CURRENT NIFTY requests only this intraday candle; LAST NIFTY continues to fetch the previous completed daily candle independently.

CURRENT NIFTY's Signal Alignment uses the same Pivot, Swing, Analyser, CALL Strength, and direction result calculation as LAST NIFTY, with the current 09:15 underlying candle as the Pivot source.

### 4.5 CURRENT NIFTY option levels

For a valid option candle with High `H`, Low `L`, Close `C`, actual range `r = H - L`, and gap percentage `g`:

```text
raw entry = C × (1 + g / 100)
entry     = raw entry truncated down to two decimal places
effective range = max(r, 20)
T1 = entry + 0.8 × effective range
T2 = entry + 1.6 × effective range
T3 = entry + 2.8 × effective range
stop = L - 0.3 × actual range
```

The stop intentionally uses the actual range, not the minimum effective range.

### 4.6 Input validation

For CURRENT NIFTY candles, validity requires all four values to be finite, Low to be positive, High to be at least Low, and Open and Close to lie within Low–High. Entry Finder's pivot calculator validates finite OHLC values and `High >= Low`; it does not apply the stricter range/bounds checks. Missing or invalid inputs withhold the corresponding calculated levels.

## 5. Data sources

The application does not load CSV files. LAST NIFTY and CURRENT NIFTY underlying OHLC come from Yahoo Finance; all CE/PE option OHLC values are entered manually.

## 6. JSON files and external services

### `package.json`

- `"type": "module"` enables ES modules.
- `npm start` runs `node scripts/server.mjs`.
- `npm run build` copies the static browser assets to `dist/` for Netlify.
- `npm test` runs Node's built-in test runner.
- No npm dependencies are required.

### `manifest.webmanifest`

Contains the app's display name, short name, `./` start URL, standalone display mode, and theme/background colors. It is metadata only; the app has no service worker or offline asset cache.

### MCP configuration

`.mcp.json` and `.vscode/mcp.json` declare an INDmoney MCP server at `https://mcp.indmoney.com/mcp` for editor tooling. The local web app does not call that MCP server for opening-candle refresh.

### Yahoo Finance OHLC

LAST NIFTY calls `/api/underlying-ohlc` for the previous completed daily session. CURRENT NIFTY calls `/api/underlying-opening` for today's 09:15 five-minute candle (`range=5d`, `interval=5m`) only; it does not request daily OHLC. If the opening candle is unavailable (such as a holiday or before the bar is published), the current status shows the reason. Both routes map NIFTY 50 to `^NSEI`, BANKNIFTY to `^NSEBANK`, and SENSEX to `^BSESN`; session dates and times are interpreted in Asia/Kolkata.

On Netlify, these same API paths are rewritten to `netlify/functions/underlying-ohlc.mjs` and `netlify/functions/underlying-opening.mjs`. The functions call the shared Yahoo Finance module; no API key or environment secret is required for this data source.

### INDstocks quote code (currently paused)

The retained quote service uses `INDSTOCKS_ACCESS_TOKEN` on the Node server, not in browser JavaScript. It resolves the nearest active NIFTY CE/PE pair for a strike from INDstocks' instrument CSV, caches that instrument CSV for six hours, then requests both LTPs together.

Live fetching is deliberately disabled in two places:

- `liveSpotQuotePollingPaused` in `app.js`.
- `liveSpotQuoteFetchingPaused` in `scripts/server.mjs`.

With these flags true, the client does not start its one-second timer or fetch when the ATM changes, and the server quote route responds with HTTP 503 before reading the token or calling INDstocks. Keep a token out of source control and chat. If a future copy should enable live prices, verify the provider's current API/schema and token policy, configure the token in the server environment, and change the pause gates intentionally.

## 7. Persistence

Browser `localStorage` stores separate state objects:

- `next-day-strike-entry-v1`: Entry Finder underlying/gap, spot OHLC, and CE/PE OHLC.
- `entry-finder-opening-workflow-v1`: selected underlying, current OHLC, current OHLC edit flag, gap, and manual CE/PE OHLC.

Calculated values are recomputed from saved inputs on load. The Entry Finder reset control clears only its own key.

## 8. Run and recreate checklist

1. Install Node.js 20 LTS or newer.
2. Place `index.html`, `styles.css`, `app.js`, the `scripts` directory, and the manifest in one project directory.
3. From the project directory, run:

   ```powershell
   npm start
   ```

4. Open `http://127.0.0.1:4173/`.
5. Run the test suite with:

   ```powershell
   npm test
   ```

6. Do not copy saved browser state or credentials; each user gets their own localStorage and server environment.

### Deploy to Netlify

1. Connect the project repository to Netlify or deploy it with the Netlify CLI.
2. Keep the Netlify build command as `npm run build` and the publish directory as `dist` (these are set in `netlify.toml`).
3. Deploy. Netlify builds the static files and the two OHLC Functions; the API rewrites are also configured in `netlify.toml`.
4. Verify both tabs load OHLC. Yahoo Finance availability and its returned market data remain external dependencies.

## 9. Extension points

- Add another underlying by mapping its Yahoo Finance ticker in `scripts/yahoo-finance.mjs`, adding it to both Underlying dropdowns, and extending the Yahoo Finance tests.
- Add a new calculation by placing a pure exported function near the top of `app.js`, adding its UI fields/outputs in `index.html`, and adding unit tests in `app.test.js`.
- Keep formulas centralized in pure functions; keep DOM binding, localStorage, and data loading in the browser initialization section.

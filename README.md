# SIGINT SPY — Counter-UAS CTF

A three-stage counter-UAS (anti-drone) signals-intelligence capture-the-flag,
plus an analyst toolkit. Each operator logs in and works a personally-unique
mission against a hostile drone:

1. **CLASSIFY** — identify the drone's control link among a deck of intercepted
   recordings (only one is an aviation two-way datalink → **ACARS**).
2. **LOCALIZE** — multilaterate the drone from sensor **TDOA**.
3. **NEUTRALIZE** — recover the STOP command from a reused-keystream intercept
   (XOR known-plaintext attack) and issue it.

Two attempts per stage; each solved stage yields a per-operator flag; finishing
produces a downloadable **PDF certificate** (operator name, UAE flag,
"PROUD OF YOU", stages solved, captured flags).

> Fictional training content. All telemetry, keys and intercept geometry are
> procedurally generated per operator.

## Repository layout

| Path | What |
|---|---|
| `webgui/` | The deployable **Next.js** web app (the challenge). |
| `tool/` | A local **Gradio** analyst toolkit (TDOA solver + `Neo111x/rf_classifier` audio classifier). Not deployed — run locally. |
| `signals/` | Reference source recordings. |
| `netlify.toml` | Netlify build config (builds `webgui/`). |

## Deploy to Netlify (from GitHub)

The web app uses server-side API routes and signed cookies, so it needs a Node
runtime — **GitHub Pages will not work**; Netlify (with the auto-installed
`@netlify/plugin-nextjs`) does.

1. Push this repo to GitHub.
2. In Netlify: **Add new site → Import from Git**, pick the repo. The root
   `netlify.toml` already sets `base = webgui`, the build command, and Node 20 —
   no manual config needed.
3. Set two **environment variables** in the Netlify site
   (Site settings → Environment variables). Generate each with
   `openssl rand -hex 32`:
   - `SESSION_SECRET` — signs the session cookie.
   - `FLAG_SECRET` — reserved (current flags depend only on the username).
4. Deploy. Operators log in with credentials from `ROSTER.md` (see below).

One-time CLI alternative:

```bash
npm i -g netlify-cli
netlify deploy --build --prod
```

## Logins & the instructor handout

`webgui/lib/users.data.json` ships in the repo but holds **only scrypt password
hashes** (safe to commit). The matching plaintext passwords, per-stage flags and
stage answers live in `webgui/ROSTER.md` + `webgui/credentials.csv`, which are
**git-ignored** — regenerate them locally for your class:

```bash
cd webgui
npm install
npm run gen:roster     # rewrites users.data.json + ROSTER.md + credentials.csv
npm run build          # bundle the new roster, then commit users.data.json
```

A hidden `testuser` / `test` account is always included.

## Local development

```bash
cd webgui
npm install
cp .env.example .env.local     # dev secrets are fine as-is for local use
npm run dev                    # http://localhost:1235
npm run selftest               # proves every operator's mission is solvable
```

## The analyst toolkit (optional, local)

```bash
cd tool
python3 -m venv venv
./venv/bin/pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
./venv/bin/python app.py       # http://localhost:7862
```

See `tool/README.md`. It can also be hosted separately on Hugging Face Spaces;
it is intentionally outside the Netlify deploy.

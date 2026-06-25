# SIGINT SPY — Counter-UAS Mission Range

A cyber-intel **Next.js** training range for **counter-UAS (anti-drone) signals
intelligence**. Each operator logs in and works a single, **personally unique**
three-stage mission against a hostile drone. Each stage gives **2 attempts**
then locks; each **solved** stage yields its **own per-operator flag**; and at
the end the operator types their name and downloads a **PDF certificate** (their
name, the UAE flag, a "PROUD OF YOU" banner, the number of stages solved, and
the flags they captured).

> **Fictional training content.** Sensor geometry, intercepts and keys are
> procedurally generated per operator. The classified *signal* is a real public
> reference (see Stage 1); all telemetry is synthetic.

## The mission — three gated stages

1. **CLASSIFY** — Direction-finding pulled **13 emitters** out of the air
   (one per recording in `public/`, served under **opaque token filenames** like
   `intercept_8207d1c2a7.mp3` so the answer can't be read off the name). Each is
   presented as a neutral slot (`SIG-A`, `SIG-B`, … in a **per-operator shuffled
   order**) with just an audio player and a download link — no RF metadata. The
   operator identifies each recording with the Analyst Toolkit and must deduce
   the **one** that could be the drone's
   command link — applying the storyline rule that it must be **(a) an aviation
   system AND (b) a two-way, addressed datalink**. Decoys include aviation
   broadcast-only signals (**ADS-B**, **ATIS**) and an acronym trap (**ATCS** =
   *Advanced Train Control*, not air). Only **ACARS** satisfies both tests. The
   operator selects the slot and names it (case-insensitive; spelled-out name
   accepted). On success the full classification table is revealed.

2. **LOCALIZE** — Four ground sensors report **TDOA** (time difference of
   arrival) for the same burst. The operator converts each TDOA to a range
   difference (`Δr = TDOA·c`, `c = 299,792,458 m/s`), intersects the hyperbolae,
   and submits the drone's position in a local **East/North metre grid**. A
   dark **Leaflet/OSM map** plots the sensors; click to drop a trial fix and
   fine-tune. Pass within **150 m**.

3. **NEUTRALIZE** — The drone's command channel is a **XOR stream cipher** and
   **no key is given** — but the ground station **reused the same keystream**
   for two messages. The operator is handed exactly three things: one **known**
   command (plaintext + its ciphertext) and the **target ciphertext** (the stop
   command, encrypted). They recover the keystream and decrypt the target
   **themselves**:

   ```
   keystream    = known_plaintext  XOR  known_ciphertext
   stop_command = target_ciphertext XOR keystream
   ```

   then read the bytes back as ASCII (trailing `0x20` are padding) and issue
   the exact command (verb **and** per-operator code) to reveal the flag.

Each stage unlocks the next; the server enforces the gate.

## Attempts, flags & certificate

- **2 attempts per stage.** Each wrong submission is counted server-side; after
  the second miss the stage **locks as `failed`** and the mission moves on to
  the next stage (a failed stage doesn't end the run — it just costs you that
  flag). Attempt counts live in the signed session cookie.
- **A flag per stage.** Every *solved* stage returns its own per-operator flag
  (`SIGINT{<stage>_<username>_<token>}`), shown in-stage and carried to the
  certificate. Flags are derived from username+stage and never stored in source.
- **Certificate.** Once all three stages are resolved (solved or locked), a
  debrief panel asks the operator for their name and generates a **PDF
  certificate** client-side (jsPDF): their name, the **UAE flag**, a **"PROUD OF
  YOU"** banner, **stages solved / 3**, and the captured flags. No answers are
  baked into the PDF generator — it only renders flags the operator actually
  earned this session.

## Per-operator uniqueness (no shared answers)

Everything is derived from the operator's **username** via a keyed hash
(`lib/mission.core.mjs`): sensor positions, TDOA, the link keystream, the known
command + its ciphertext, the target ciphertext, the **stop command**, and the
**flag** (`SIGINT{<username>-<token>}`). Two operators get different puzzles; the same
username always regenerates the same one. The **answers are never stored** —
they are recomputed from the same code that builds the challenge, and the
browser only ever receives the *solvable* projection (`toMissionView`), never
the key, true position, stop command, or flag.

## How the puzzle stays honest

- **Stage 1**: the deck shipped to the browser carries only opaque filenames,
  neutral slot ids and RF hints — never the identities or which slot is the
  culprit. The API verifies the chosen slot is the culprit and that the name
  resolves to it; the full truth table is returned only after a correct submit.
- **Stage 2**: the API recomputes the true position from the (derived) geometry
  and accepts any fix within tolerance. The browser never receives it.
- **Stage 3**: the browser receives only the crib (known plaintext + its
  ciphertext) and the target ciphertext — never the keystream or the stop
  command. That is exactly the keystream-reuse known-plaintext attack material,
  solvable by **XOR alone, no key, no brute force**. `scripts/selftest.mjs`
  reproduces the attack and proves every operator's instance is solvable.

## Architecture (mirrors `../../exercice_2/webgui`)

- **Mission core** (`lib/mission.core.mjs`, plain ESM) — deterministic per-agent
  generation, XOR stream-cipher crypto, TDOA solver, keystream-reuse solver, and the
  answer checkers. Shared verbatim by the app, the roster generator and the
  self-test. `lib/mission.ts` is the typed wrapper the app imports.
- **Flags** (`lib/flag.server.ts`, `server-only`) — `SIGINT{<username>-<token>}`,
  returned only after all three stages are solved.
- **Operators** (`lib/users.server.ts` + `lib/users.data.json`) — scrypt salted
  hashes only; **no plaintext passwords in the repo**.
- **Session/progress** (`lib/session.server.ts`) — one HMAC-signed cookie
  (`sgs_session`) tracking per-stage status. No database.
- **Routes** — `/login`, `/` (the mission console), and API routes
  `auth/login`, `auth/logout`, `mission/classify`, `mission/localize`,
  `mission/neutralize`.
- **UI** — `components/Console.tsx` (three-stage console), `MapView.tsx`
  (Leaflet), `HelpOverlay.tsx` (field manual / help menu with a keystream-reuse
  XOR illustration).

## Run locally

```bash
cd webgui
npm install
npm run gen:roster      # 26 operators + testuser -> lib/users.data.json, ROSTER.md, credentials.csv
npm run selftest        # prove every operator's mission is solvable from shipped data
npm run dev             # http://localhost:1235
```

`ROSTER.md` and `credentials.csv` (git-ignored) are the instructor handout:
each operator's password, expected drone position, **stop command**, and flag.
A hidden `testuser` / `test` account is included.

Production build:

```bash
npm run build && npm run start   # http://localhost:1235
```

## Environment variables

| Var | Purpose |
|---|---|
| `SESSION_SECRET` | signs the session cookie (HMAC). |
| `FLAG_SECRET`    | reserved; current flags depend only on the username so the instructor sheet matches any deployment. Set a strong value anyway. |

Generate strong values with `openssl rand -hex 32`. Dev fallbacks let
`npm run dev` work without setup; **set both in production**.

## Deploy to Netlify

The `webgui/` folder is what Netlify builds (`netlify.toml`). Set the env vars
in the site, commit `lib/users.data.json` (hashes only — safe), and keep
`ROSTER.md` / `credentials.csv` private.

"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import type { MissionView, MissionProgress, StageProgress, StageStatus, RevealedSignal } from "@/lib/types";
import { MAX_ATTEMPTS } from "@/lib/types";
import HelpOverlay from "./HelpOverlay";
import Certificate from "./Certificate";
import styles from "./console.module.css";

const MapView = dynamic(() => import("./MapView"), { ssr: false });

type StageKey = "classify" | "localize" | "neutralize";
type Flags = Record<StageKey, string | null>;
// What a stage reports back after a submission.
export type StageResult = { status: StageStatus; attempts: number; flag?: string | null };

export default function Console({
  username,
  view,
  progress,
}: {
  username: string;
  view: MissionView;
  progress: MissionProgress;
}) {
  const router = useRouter();
  const [prog, setProg] = useState<MissionProgress>(progress);
  const [flags, setFlags] = useState<Flags>({ classify: null, localize: null, neutralize: null });
  const [helpOpen, setHelpOpen] = useState(false);

  function resolved(s: StageProgress) {
    return s.status === "solved" || s.status === "failed";
  }
  // active stage = first unresolved (open) stage
  const active: StageKey = !resolved(prog.classify)
    ? "classify"
    : !resolved(prog.localize)
      ? "localize"
      : "neutralize";

  const allResolved = resolved(prog.classify) && resolved(prog.localize) && resolved(prog.neutralize);
  const solvedCount = (["classify", "localize", "neutralize"] as StageKey[]).filter(
    (k) => prog[k].status === "solved",
  ).length;

  function applyResult(stage: StageKey, r: StageResult) {
    setProg((p) => ({ ...p, [stage]: { status: r.status, attempts: r.attempts } }));
    if (r.flag) setFlags((f) => ({ ...f, [stage]: r.flag! }));
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className={styles.wrap}>
      {/* ---------- top bar ---------- */}
      <header className={styles.topbar}>
        <div className={styles.brand}>
          SIGINT<span>SPY</span>
          <em className="tag">COUNTER-UAS MISSION RANGE</em>
        </div>
        <div className={styles.topRight}>
          <span className={styles.op}>
            <span className="live-dot" /> OPERATOR&nbsp;<b>{username}</b>
          </span>
          <button className={styles.ghostBtn} onClick={() => setHelpOpen(true)}>
            ❔ HELP
          </button>
          <button className={styles.ghostBtn} onClick={logout}>
            ⤬ SIGN OUT
          </button>
        </div>
      </header>

      {/* ---------- stage tracker ---------- */}
      <div className={styles.tracker}>
        <StageChip n={1} label="CLASSIFY" state={prog.classify.status} active={active === "classify"} />
        <span className={styles.trackLine} />
        <StageChip n={2} label="LOCALIZE" state={prog.localize.status} active={active === "localize"} />
        <span className={styles.trackLine} />
        <StageChip n={3} label="NEUTRALIZE" state={prog.neutralize.status} active={active === "neutralize"} />
      </div>

      <div className={styles.body}>
        <ClassifyStage
          view={view}
          prog={prog.classify}
          flag={flags.classify}
          active={active === "classify"}
          onResult={(r) => applyResult("classify", r)}
        />

        <LocalizeStage
          view={view}
          locked={!resolved(prog.classify)}
          prog={prog.localize}
          flag={flags.localize}
          active={active === "localize"}
          onResult={(r) => applyResult("localize", r)}
        />

        <NeutralizeStage
          view={view}
          locked={!resolved(prog.localize)}
          prog={prog.neutralize}
          flag={flags.neutralize}
          active={active === "neutralize"}
          onResult={(r) => applyResult("neutralize", r)}
        />

        {allResolved && (
          <Certificate
            username={username}
            solved={solvedCount}
            total={3}
            stages={[
              { key: "classify", label: "CLASSIFY", solved: prog.classify.status === "solved", flag: flags.classify },
              { key: "localize", label: "LOCALIZE", solved: prog.localize.status === "solved", flag: flags.localize },
              { key: "neutralize", label: "NEUTRALIZE", solved: prog.neutralize.status === "solved", flag: flags.neutralize },
            ]}
          />
        )}
      </div>

      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </main>
  );
}

// shared helper: turn an API response into a StageResult + UI message.
async function postStage(
  url: string,
  payload: unknown,
): Promise<{ data: any; result: StageResult }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  const status: StageStatus = data.ok ? "solved" : data.status === "failed" ? "failed" : "open";
  const attempts =
    typeof data.attemptsLeft === "number" ? MAX_ATTEMPTS - data.attemptsLeft : status === "solved" ? 0 : 0;
  return { data, result: { status, attempts, flag: data.flag ?? null } };
}

function StageFlag({ flag }: { flag: string | null }) {
  if (!flag) return null;
  return (
    <div className={styles.stageFlag}>
      <span className="tag">FLAG CAPTURED</span>
      <code className={styles.flagCode}>{flag}</code>
    </div>
  );
}

function AttemptsPill({ prog }: { prog: StageProgress }) {
  if (prog.status === "solved") return <span className={styles.solvedBadge}>SOLVED ✓</span>;
  if (prog.status === "failed") return <span className={styles.failBadge}>LOCKED ✕</span>;
  const left = MAX_ATTEMPTS - prog.attempts;
  return <span className={styles.attemptsBadge}>{left} / {MAX_ATTEMPTS} ATTEMPTS LEFT</span>;
}

function StageChip({
  n,
  label,
  state,
  active,
}: {
  n: number;
  label: string;
  state: StageStatus;
  active: boolean;
}) {
  const cls = [
    styles.chip,
    state === "solved" ? styles.chipDone : "",
    state === "failed" ? styles.chipFail : "",
    active ? styles.chipActive : "",
  ]
    .filter(Boolean)
    .join(" ");
  const mark = state === "solved" ? "✓" : state === "failed" ? "✕" : n;
  return (
    <div className={cls}>
      <span className={styles.chipNum}>{mark}</span>
      <span>{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// STAGE 1 — CLASSIFY
// ---------------------------------------------------------------------------
function ClassifyStage({
  view,
  prog,
  flag,
  active,
  onResult,
}: {
  view: MissionView;
  prog: StageProgress;
  flag: string | null;
  active: boolean;
  onResult: (r: StageResult) => void;
}) {
  const done = prog.status === "solved";
  const failed = prog.status === "failed";
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<RevealedSignal[] | null>(null);

  async function submit() {
    if (!selected) {
      setMsg({ ok: false, text: "Select the intercept you believe is the UAS command link first." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const { data, result } = await postStage("/api/mission/classify", { slotId: selected, name });
      setMsg({ ok: !!data.ok, text: data.ok ? data.message : data.error });
      if (data.reveal) setReveal(data.reveal as RevealedSignal[]);
      onResult(result);
    } finally {
      setBusy(false);
    }
  }

  const revealById = useMemo(() => {
    const m = new Map<string, RevealedSignal>();
    if (reveal) for (const r of reveal) m.set(r.id, r);
    return m;
  }, [reveal]);

  const inputsDisabled = done || failed;

  return (
    <section className={`panel ${styles.stage} ${active ? styles.stageActive : ""} ${failed ? styles.stageFailed : ""}`}>
      <h2 className={styles.stageTitle}>
        <span className={styles.stageTag}>STAGE 1</span> CLASSIFY THE INTERCEPTS
        <span className={styles.badgeSlot}><AttemptsPill prog={prog} /></span>
      </h2>
      <StageFlag flag={flag} />
      <p className={styles.brief}>
        Direction-finding pulled <b>{view.slots.length} emitters</b> out of the air over the
        target area — but only the raw recordings, no metadata. <b>Download each one and identify
        the protocol yourself</b> (the SIGINT Analyst Toolkit&apos;s classifier and spectrogram
        will name a signal from its audio). Then reason about which one is the drone&apos;s link.
      </p>
      <p className={styles.hint}>
        ⓘ HINT — the link controlling the hostile drone must be an <b>aviation</b> system{" "}
        <b>and</b> a <b>two-way, addressed datalink</b>: a ground station can message one specific
        airframe and get data back. Pure broadcasts (position/voice), and anything that isn&apos;t
        aviation, are decoys. Exactly <b>one</b> intercept fits both tests — select it and enter
        its protocol name.
      </p>

      <div className={styles.deck}>
        {view.slots.map((slot) => {
          const rv = revealById.get(slot.id);
          const isSel = selected === slot.id;
          return (
            <div
              key={slot.id}
              className={`${styles.card} ${isSel ? styles.cardSel : ""} ${rv?.isCulprit ? styles.cardCulprit : ""}`}
            >
              <div className={styles.cardHead}>
                <span className={styles.cardId}>{slot.id}</span>
                {!inputsDisabled && (
                  <button
                    type="button"
                    className={`${styles.pick} ${isSel ? styles.pickOn : ""}`}
                    onClick={() => setSelected(slot.id)}
                  >
                    {isSel ? "● SELECTED" : "○ this is the link"}
                  </button>
                )}
                {rv && (
                  <span className={styles.cardVerdict}>
                    {rv.isCulprit ? "◀ UAS LINK" : `${rv.aviation ? "aviation" : "non-aviation"} · ${rv.datalink ? "datalink" : "broadcast/one-way"}`}
                  </span>
                )}
              </div>

              <audio className={styles.audio} controls preload="none" src={slot.file} />
              <a className={styles.downloadSm} href={slot.file} download>
                ⭳ download
              </a>

              {rv && (
                <div className={styles.cardReveal}>
                  <b>{rv.name}</b> — {rv.note}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!inputsDisabled && (
        <div className={styles.formRow}>
          <input
            className={styles.input}
            placeholder={selected ? `protocol name of ${selected}` : "select an intercept above, then name it"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            spellCheck={false}
          />
          <button className={styles.go} disabled={busy} onClick={submit}>
            {busy ? "…" : "CLASSIFY ▸"}
          </button>
        </div>
      )}
      {msg && <div className={msg.ok ? styles.ok : styles.err}>{msg.text}</div>}
      {failed && !msg && <div className={styles.err}>Out of attempts — this stage is locked. The mission continues.</div>}
    </section>
  );
}

// ---------------------------------------------------------------------------
// STAGE 2 — LOCALIZE (TDOA)
// ---------------------------------------------------------------------------
function LocalizeStage({
  view,
  locked,
  prog,
  flag,
  active,
  onResult,
}: {
  view: MissionView;
  locked: boolean;
  prog: StageProgress;
  flag: string | null;
  active: boolean;
  onResult: (r: StageResult) => void;
}) {
  const done = prog.status === "solved";
  const failed = prog.status === "failed";
  const inputsDisabled = done || failed;
  const [fx, setFx] = useState("");
  const [fy, setFy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fix = useMemo(() => {
    const x = Number(fx);
    const y = Number(fy);
    return Number.isFinite(x) && Number.isFinite(y) && fx !== "" && fy !== "" ? { x, y } : null;
  }, [fx, fy]);

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      const { data, result } = await postStage("/api/mission/localize", { x: Number(fx), y: Number(fy) });
      setMsg({ ok: !!data.ok, text: data.ok ? data.message : data.error });
      onResult(result);
    } finally {
      setBusy(false);
    }
  }

  if (locked) return <LockedStage n={2} title="LOCALIZE THE DRONE" need="resolve CLASSIFY" />;

  return (
    <section className={`panel ${styles.stage} ${active ? styles.stageActive : ""} ${failed ? styles.stageFailed : ""}`}>
      <h2 className={styles.stageTitle}>
        <span className={styles.stageTag}>STAGE 2</span> LOCALIZE BY TDOA
        <span className={styles.badgeSlot}><AttemptsPill prog={prog} /></span>
      </h2>
      <StageFlag flag={flag} />
      <p className={styles.brief}>
        Four ground sensors heard the same burst. Positions are in a local East/North grid
        (metres) about the origin (lat {view.geo_origin.lat}, lon {view.geo_origin.lon}). TDOA is
        each sensor&apos;s arrival time minus reference sensor <b>S0</b>&apos;s. Convert each TDOA to a
        range difference (<code>Δr = TDOA·c</code>, <code>c = 299,792,458 m/s</code>), intersect the
        hyperbolae, and submit the fix. Tolerance ≤ {view.localize_tol_m} m.
      </p>

      <div className={styles.localizeGrid}>
        <div className={styles.mapBox}>
          <MapView
            origin={view.geo_origin}
            sensors={view.sensors}
            tdoaNs={view.tdoa_ns}
            fix={fix}
            onPick={(x, y) => {
              setFx(String(x));
              setFy(String(y));
            }}
          />
        </div>
        <div className={styles.sensorSide}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>SENSOR</th>
                <th>EAST m</th>
                <th>NORTH m</th>
                <th>TDOA ns</th>
              </tr>
            </thead>
            <tbody>
              {view.sensors.map((s, i) => (
                <tr key={s.id}>
                  <td>{s.id}</td>
                  <td>{s.x.toFixed(1)}</td>
                  <td>{s.y.toFixed(1)}</td>
                  <td>{view.tdoa_ns[i].toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!inputsDisabled && (
            <>
              <div className={styles.hintLine}>Tip: click the map to drop a candidate fix, then fine-tune.</div>
              <div className={styles.formRow}>
                <input className={styles.input} placeholder="east (m)" value={fx} onChange={(e) => setFx(e.target.value)} />
                <input className={styles.input} placeholder="north (m)" value={fy} onChange={(e) => setFy(e.target.value)} />
                <button className={styles.go} disabled={busy} onClick={submit}>
                  {busy ? "…" : "FIX ▸"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {msg && <div className={msg.ok ? styles.ok : styles.err}>{msg.text}</div>}
      {failed && !msg && <div className={styles.err}>Out of attempts — this stage is locked. The mission continues.</div>}
    </section>
  );
}

// ---------------------------------------------------------------------------
// STAGE 3 — NEUTRALIZE (keystream-reuse known-plaintext attack)
// ---------------------------------------------------------------------------
function NeutralizeStage({
  view,
  locked,
  prog,
  flag,
  active,
  onResult,
}: {
  view: MissionView;
  locked: boolean;
  prog: StageProgress;
  flag: string | null;
  active: boolean;
  onResult: (r: StageResult) => void;
}) {
  const done = prog.status === "solved";
  const failed = prog.status === "failed";
  const inputsDisabled = done || failed;
  const [cmd, setCmd] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      const { data, result } = await postStage("/api/mission/neutralize", { command: cmd });
      setMsg({ ok: !!data.ok, text: data.ok ? data.message : data.error });
      onResult(result);
    } finally {
      setBusy(false);
    }
  }

  if (locked) return <LockedStage n={3} title="NEUTRALIZE THE THREAT" need="resolve LOCALIZE" />;

  const c = view.cipher;

  return (
    <section className={`panel ${styles.stage} ${active ? styles.stageActive : ""} ${failed ? styles.stageFailed : ""}`}>
      <h2 className={styles.stageTitle}>
        <span className={styles.stageTag}>STAGE 3</span> NEUTRALIZE — BREAK THE COMMAND LINK
        <span className={styles.badgeSlot}><AttemptsPill prog={prog} /></span>
      </h2>
      <StageFlag flag={flag} />
      <p className={styles.brief}>
        The drone&apos;s command channel is a <b>stream cipher</b>: each {c.msg_len}-byte command is
        XOR-ed with a secret keystream. You don&apos;t have the key — but the ground station{" "}
        <b>reused the same keystream</b> for two messages. You captured one command already decoded
        (the <b>known</b> message) together with its ciphertext, plus the ciphertext of the command
        that <b>stops the drone</b>. Recover the keystream and decrypt the target <b>yourself</b>,
        then issue the command.
      </p>

      <div className={styles.cribGrid}>
        <CribRow label="KNOWN COMMAND (plaintext)" mono={`"${c.known_plaintext}"`} hint="ASCII →" />
        <CribRow label="KNOWN COMMAND (hex)" mono={c.known_plaintext_hex} />
        <CribRow label="KNOWN COMMAND — CIPHERTEXT (hex)" mono={c.known_cipher_hex} accent />
        <CribRow label="STOP COMMAND — CIPHERTEXT (hex)  ◀ decrypt this" mono={c.target_cipher_hex} target />
      </div>

      <div className={styles.recipe}>
        <code>keystream = known_plaintext ⊕ known_ciphertext</code>
        <code>stop_command = stop_ciphertext ⊕ keystream</code>
        <span className={styles.hintLine}>
          XOR the two known hex strings byte-for-byte to get the keystream, XOR that into the stop
          ciphertext, then read the bytes back as ASCII (trailing spaces are padding).
        </span>
      </div>

      {!inputsDisabled && (
        <div className={styles.formRow}>
          <input
            className={styles.input}
            placeholder="decrypted STOP command (e.g. DISARM_MOTORS#8ED2)"
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            spellCheck={false}
          />
          <button className={styles.go} disabled={busy} onClick={submit}>
            {busy ? "…" : "NEUTRALIZE ▸"}
          </button>
        </div>
      )}
      {msg && <div className={msg.ok ? styles.ok : styles.err}>{msg.text}</div>}
      {failed && !msg && <div className={styles.err}>Out of attempts — this stage is locked. The mission continues.</div>}
    </section>
  );
}

function CribRow({
  label,
  mono,
  hint,
  accent,
  target,
}: {
  label: string;
  mono: string;
  hint?: string;
  accent?: boolean;
  target?: boolean;
}) {
  return (
    <div className={`${styles.cribRow} ${target ? styles.cribTarget : ""} ${accent ? styles.cribAccent : ""}`}>
      <span className={styles.cribLabel}>{label}</span>
      <code className={styles.cribMono}>
        {hint && <span className={styles.cribHint}>{hint} </span>}
        {mono}
      </code>
    </div>
  );
}

function LockedStage({ n, title, need }: { n: number; title: string; need: string }) {
  return (
    <section className={`panel ${styles.stage} ${styles.stageLocked}`}>
      <h2 className={styles.stageTitle}>
        <span className={styles.stageTag}>STAGE {n}</span> {title}
        <span className={styles.lockBadge}>🔒 LOCKED</span>
      </h2>
      <p className={styles.brief}>Complete the previous stage ({need}) to unlock this objective.</p>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <span className={styles.fieldValue}>{children}</span>
    </div>
  );
}

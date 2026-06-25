"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import styles from "./console.module.css";

type CertStage = { key: string; label: string; solved: boolean; flag: string | null };

export default function Certificate({
  username,
  solved,
  total,
  stages,
}: {
  username: string;
  solved: number;
  total: number;
  stages: CertStage[];
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function generate() {
    if (!name.trim()) {
      setErr("Enter your name for the certificate.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      // dynamic imports keep jsPDF out of the initial bundle
      const [{ default: JsPDF }, { buildCertificate }] = await Promise.all([
        import("jspdf"),
        import("@/lib/certificate"),
      ]);
      const doc = buildCertificate(JsPDF, {
        name: name.trim(),
        operator: username,
        solved,
        total,
        dateISO: new Date().toISOString().slice(0, 10),
        stages: stages.map((s) => ({ label: s.label, solved: s.solved, flag: s.flag })),
      });
      const safe = name.trim().replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "") || "operator";
      doc.save(`SIGINT_SPY_Certificate_${safe}.pdf`);
    } catch (e) {
      setErr("Could not generate the PDF. " + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.section
      className={`panel ${styles.stage} ${styles.certPanel}`}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <h2 className={styles.stageTitle}>
        <span className={styles.stageTag}>DEBRIEF</span> MISSION COMPLETE
        <span className={styles.badgeSlot}>
          <span className={styles.solvedBadge}>{solved} / {total} SOLVED</span>
        </span>
      </h2>
      <p className={styles.brief}>
        All stages resolved. {solved === total
          ? "Flawless run — every objective cleared."
          : `You solved ${solved} of ${total} objectives.`}{" "}
        Enter your name to generate your <b>certificate of completion</b> (PDF) — it carries the
        UAE flag, your solved count, and the flags you captured.
      </p>

      <div className={styles.certFlags}>
        {stages.map((s) => (
          <div key={s.key} className={styles.certFlagRow}>
            <span className={s.solved ? styles.certOk : styles.certNo}>
              {s.solved ? "✓" : "✕"} {s.label}
            </span>
            <code className={styles.flagCode}>{s.solved && s.flag ? s.flag : "— no flag —"}</code>
          </div>
        ))}
      </div>

      <div className={styles.formRow}>
        <input
          className={styles.input}
          placeholder="your full name (for the certificate)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && generate()}
          spellCheck={false}
        />
        <button className={styles.go} disabled={busy} onClick={generate}>
          {busy ? "…" : "⭳ GENERATE CERTIFICATE"}
        </button>
      </div>
      {err && <div className={styles.err}>{err}</div>}
    </motion.section>
  );
}

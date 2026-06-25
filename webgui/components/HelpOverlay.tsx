"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import styles from "./help.module.css";

type Topic = {
  key: string;
  label: string;
  tag: string;
  title: string;
  body: React.ReactNode;
};

const TOPICS: Topic[] = [
  {
    key: "mission",
    label: "Mission Overview",
    tag: "BRIEFING",
    title: "Counter-UAS mission — three stages",
    body: (
      <>
        <p>
          A hostile UAS (drone) is loitering in controlled airspace. Three objectives stand
          between you and neutralizing it. Each unlocks the next, and every operator&apos;s
          instance is <b>unique</b> — your sensor geometry, TDOA, link key, stop command and
          flag are keyed to your operator ID.
        </p>
        <ol className={styles.list}>
          <li><b>CLASSIFY</b> — identify the intercepted control link from its RF profile.</li>
          <li><b>LOCALIZE</b> — multilaterate the drone from sensor TDOA.</li>
          <li><b>NEUTRALIZE</b> — recover the STOP command from a reused-keystream intercept and issue it.</li>
        </ol>
      </>
    ),
  },
  {
    key: "classify",
    label: "1 · Classify",
    tag: "STAGE 1",
    title: "Classifying the intercepted link",
    body: (
      <>
        <p>
          Direction-finding captured a whole <b>deck of intercepts</b> — play and download each,
          and classify them all. The recordings have <b>opaque filenames</b> on purpose: identify
          them by ear and by their RF profile, not by the name.
        </p>
        <p>
          The drone&apos;s command link must pass <b>two tests</b>: it is an <b>aviation</b> system{" "}
          <b>and</b> a <b>two-way, addressed datalink</b> (a ground station can message one
          specific airframe and get data back). Watch the traps: <b>ADS-B</b> and <b>ATIS</b> are
          aviation but <b>broadcast / one-way</b>; <b>ATCS</b> sounds like air-traffic control but
          is <b>Advanced Train Control</b> (rail); the rest aren&apos;t aviation at all
          (satellite, taxi, Bluetooth, time signals, HF…).
        </p>
        <p>
          Only <b>ACARS</b> (Aircraft Communications Addressing and Reporting System) satisfies
          both — buzzy <b>MSK-over-AM</b> burst modem tones on the <b>VHF airband</b>. Select that
          slot and name it (any case) to clear the stage; the full classification table is then
          revealed.
        </p>
      </>
    ),
  },
  {
    key: "localize",
    label: "2 · Localize (TDOA)",
    tag: "STAGE 2",
    title: "TDOA multilateration",
    body: (
      <>
        <p>
          Each sensor reports <b>TDOA</b> — its arrival time minus reference sensor <b>S0</b>&apos;s.
          Multiply a TDOA (in seconds) by the speed of light to get a <b>range difference</b>:
        </p>
        <pre className={styles.code}>Δr_i = TDOA_i × c        c = 299,792,458 m/s
|P − S_i| − |P − S0| = Δr_i     (one hyperbola per sensor)</pre>
        <p>
          Each equation is a hyperbola with foci at (S0, S_i). Intersect them (e.g. least-squares
          over all four sensors) to solve for the drone position <code>P = (east, north)</code> in
          metres. Click the map to drop a trial fix, then fine-tune the numbers. You pass within
          the stated tolerance.
        </p>
      </>
    ),
  },
  {
    key: "neutralize",
    label: "3 · Neutralize (XOR keystream reuse)",
    tag: "STAGE 3",
    title: "Known-plaintext attack on a reused keystream",
    body: (
      <>
        <p>
          The command channel is a <b>stream cipher</b>: each fixed-length command is{" "}
          <b>XOR-ed with a secret keystream</b>. You don&apos;t have the key — but the ground
          station made the classic mistake of <b>reusing the same keystream</b> for two messages.
          XOR is its own inverse, so the key cancels out.
        </p>
        <EcbAnim />
        <p>
          You are given exactly three things: a command already decoded (the <b>known
          plaintext</b>), its <b>ciphertext</b>, and the <b>ciphertext of the stop command</b>.
          Recover the keystream, then decrypt the target:
        </p>
        <pre className={styles.code}>keystream    = known_plaintext  XOR  known_ciphertext
stop_command = stop_ciphertext XOR  keystream</pre>
        <p>
          Work byte-for-byte over the hex (e.g. with CyberChef, Python, or by hand), then read the
          result as ASCII — trailing <code>0x20</code> bytes are space padding. Submit the exact
          command (verb <b>and</b> code).
        </p>
        <p className={styles.note}>
          No brute force and no key needed — reusing a keystream turns two ciphertexts into a
          solvable system. This is why real systems never reuse a keystream / nonce.
        </p>
      </>
    ),
  },
];

function EcbAnim() {
  return (
    <div className={styles.ecb}>
      <div className={styles.ecbRow}>
        <span className={styles.ecbPt}>known_pt ⊕ known_ct</span>
        <span className={styles.ecbArrow}>=</span>
        <span className={styles.ecbCt}>keystream</span>
      </div>
      <div className={styles.ecbRow}>
        <span className={styles.ecbPt}>stop_ct ⊕ keystream</span>
        <span className={styles.ecbArrow}>=</span>
        <span className={styles.ecbCt}>STOP CMD</span>
      </div>
      <div className={styles.ecbCaption}>reused keystream → XOR cancels the key</div>
    </div>
  );
}

export default function HelpOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [active, setActive] = useState(TOPICS[0].key);
  const topic = TOPICS.find((t) => t.key === active) ?? TOPICS[0];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.scrim}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className={`panel ${styles.modal}`}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.head}>
              <span className="tag">FIELD MANUAL · COUNTER-UAS SIGINT</span>
              <button className={styles.close} onClick={onClose}>✕</button>
            </div>
            <div className={styles.grid}>
              <nav className={styles.nav}>
                {TOPICS.map((t) => (
                  <button
                    key={t.key}
                    className={`${styles.navItem} ${active === t.key ? styles.navActive : ""}`}
                    onClick={() => setActive(t.key)}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>
              <div className={styles.content}>
                <span className={styles.contentTag}>{topic.tag}</span>
                <h3 className={styles.contentTitle}>{topic.title}</h3>
                <div className={styles.contentBody}>{topic.body}</div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

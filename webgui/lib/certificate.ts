// Client-side PDF certificate generator (jsPDF, dynamically imported by the
// caller). Draws a mission-completion certificate with the operator's name, the
// UAE flag, a "PROUD OF YOU" banner, the number of stages solved, and the
// per-stage flags they earned.

import type jsPDF from "jspdf";

export type CertStage = {
  label: string; // "CLASSIFY"
  solved: boolean;
  flag: string | null; // the flag they earned (only if solved)
};

export type CertData = {
  name: string; // the name the operator typed
  operator: string; // their login (e.g. operator07)
  solved: number; // stages solved (0..3)
  total: number; // 3
  stages: CertStage[];
  dateISO: string; // caller passes a date string (no Date.now in this module)
};

// --- palette ---------------------------------------------------------------
const INK = "#0a1018";
const PANEL = "#0e1622";
const CYAN = "#58e7ff";
const ICE = "#cdeffb";
const DIM = "#8aa6bd";
const GOLD = "#ffcf6b";
const GREEN = "#57f2a4";

// UAE flag colours
const UAE_RED = "#ce1126";
const UAE_GREEN = "#009639";
const UAE_WHITE = "#ffffff";
const UAE_BLACK = "#000000";

// Draw the UAE flag: red vertical hoist band + green/white/black horizontal
// stripes. (x,y) is top-left; w,h overall size.
function drawUaeFlag(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const hoist = w * 0.28; // red band width
  // horizontal thirds for the fly
  const flyX = x + hoist;
  const flyW = w - hoist;
  const third = h / 3;
  doc.setFillColor(UAE_GREEN);
  doc.rect(flyX, y, flyW, third, "F");
  doc.setFillColor(UAE_WHITE);
  doc.rect(flyX, y + third, flyW, third, "F");
  doc.setFillColor(UAE_BLACK);
  doc.rect(flyX, y + 2 * third, flyW, third, "F");
  doc.setFillColor(UAE_RED);
  doc.rect(x, y, hoist, h, "F");
  // thin frame
  doc.setDrawColor(DIM);
  doc.setLineWidth(0.3);
  doc.rect(x, y, w, h, "S");
}

function drawScope(doc: jsPDF, cx: number, cy: number, r: number) {
  doc.setDrawColor(CYAN);
  doc.setLineWidth(0.6);
  doc.circle(cx, cy, r, "S");
  doc.setLineWidth(0.3);
  doc.circle(cx, cy, r * 0.66, "S");
  doc.circle(cx, cy, r * 0.33, "S");
  doc.line(cx - r, cy, cx + r, cy);
  doc.line(cx, cy - r, cx, cy + r);
  doc.setDrawColor(GREEN);
  doc.setLineWidth(0.8);
  doc.line(cx, cy, cx + r * Math.cos(-0.6), cy + r * Math.sin(-0.6));
  doc.setFillColor(GOLD);
  doc.circle(cx + r * 0.4, cy - r * 0.25, 0.7, "F");
  doc.circle(cx - r * 0.5, cy + r * 0.3, 0.7, "F");
}

export function buildCertificate(JsPDF: typeof jsPDF, data: CertData): jsPDF {
  const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = 297;
  const H = 210;

  // ---- background ----
  doc.setFillColor(INK);
  doc.rect(0, 0, W, H, "F");
  doc.setFillColor(PANEL);
  doc.roundedRect(10, 10, W - 20, H - 20, 3, 3, "F");

  // ---- double border ----
  doc.setDrawColor(CYAN);
  doc.setLineWidth(0.8);
  doc.roundedRect(13, 13, W - 26, H - 26, 2, 2, "S");
  doc.setDrawColor(GOLD);
  doc.setLineWidth(0.3);
  doc.roundedRect(15.5, 15.5, W - 31, H - 31, 2, 2, "S");

  // ---- UAE flag + scope emblem ----
  drawUaeFlag(doc, 24, 24, 34, 22);
  drawScope(doc, W - 38, 36, 14);

  // ---- header ----
  doc.setTextColor(ICE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("SIGINT SPY — COUNTER-UAS MISSION RANGE", W / 2, 32, { align: "center" });

  doc.setTextColor(CYAN);
  doc.setFontSize(26);
  doc.text("CERTIFICATE OF COMPLETION", W / 2, 46, { align: "center" });

  doc.setDrawColor(GOLD);
  doc.setLineWidth(0.5);
  doc.line(W / 2 - 70, 51, W / 2 + 70, 51);

  // ---- recipient ----
  doc.setTextColor(DIM);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text("This certifies that", W / 2, 66, { align: "center" });

  doc.setTextColor(GOLD);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.text(data.name || "—", W / 2, 82, { align: "center" });

  doc.setTextColor(DIM);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(
    `operator "${data.operator}" — completed the counter-UAS signals-intelligence mission`,
    W / 2,
    92,
    { align: "center" },
  );

  // ---- PROUD OF YOU banner ----
  doc.setTextColor(GREEN);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("PROUD OF YOU", W / 2, 110, { align: "center" });

  // ---- score ----
  doc.setTextColor(ICE);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(
    `CHALLENGES SOLVED:  ${data.solved} / ${data.total}`,
    W / 2,
    124,
    { align: "center" },
  );

  // ---- per-stage flags table ----
  const tableTop = 134;
  const rowH = 12;
  const tableW = 200;
  const tx = (W - tableW) / 2;
  data.stages.forEach((s, i) => {
    const ry = tableTop + i * rowH;
    doc.setDrawColor("#22425a");
    doc.setLineWidth(0.2);
    doc.line(tx, ry + rowH - 2, tx + tableW, ry + rowH - 2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(s.solved ? GREEN : "#ff6b76");
    doc.text(`${i + 1}. ${s.label}`, tx, ry + 4);
    doc.text(s.solved ? "SOLVED" : "NOT SOLVED", tx + 42, ry + 4);

    doc.setFont("courier", "normal");
    doc.setFontSize(10);
    doc.setTextColor(s.solved ? GOLD : DIM);
    doc.text(s.solved && s.flag ? s.flag : "— no flag —", tx + 78, ry + 4);
  });

  // ---- footer ----
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(DIM);
  doc.text(`Issued ${data.dateISO}`, tx, H - 22);
  doc.text("United Arab Emirates · Counter-UAS Training", W - tx, H - 22, { align: "right" });

  doc.setTextColor("#3a5163");
  doc.setFontSize(8);
  doc.text(
    "Fictional training content. Flags are per-operator and for this exercise only.",
    W / 2,
    H - 16,
    { align: "center" },
  );

  return doc;
}

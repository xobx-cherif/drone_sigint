#!/usr/bin/env python3
"""
SIGINT SPY — Analyst Toolkit (Gradio)
=====================================

Two field tools for the counter-UAS mission, in one app:

  1. TDOA SOLVER — enter the ground-sensor positions (local East/North metres)
     and the range differences recovered from their time-difference-of-arrival,
     and the tool multilaterates the emitter position by least squares. It also
     plots the sensors + the solved fix and reports per-sensor residuals.

  2. SIGNAL CLASSIFIER — upload one of the intercepted recordings (after
     downloading it from the mission console) and the tool runs the
     Audio Spectrogram Transformer model `Neo111x/rf_classifier` to predict
     the RF signal class. The analyst uses that to decide which intercept is
     the drone's command link, then goes back to the console to select the
     right file and type the protocol name.

The classifier is NOT a verdict on the mission — it just names the signal. The
analyst still has to reason which named signal is the UAS command link.

Run:  python app.py    (model downloads from Hugging Face on first use)
"""

import math

import gradio as gr
import numpy as np
import plotly.graph_objects as go

C_LIGHT = 299_792_458.0  # m/s

# --------------------------------------------------------------------------- #
# 1) TDOA SOLVER
# --------------------------------------------------------------------------- #

DEFAULT_SENSORS = """S0, 3029.7, -3513.7, 0
S1, 1847.0, 2297.3, 9544.33
S2, 3124.5, 3894.9, 15813.05
S3, -1846.9, -1647.3, 1997.60"""


def _parse_sensor_table(text, value_is_ns):
    """Parse 'name, east_m, north_m, value' rows. value is range-diff metres
    (value_is_ns=False) or TDOA nanoseconds (True). Returns sensors, rd."""
    sensors, rd = [], []
    for raw in text.strip().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.replace("\t", ",").split(",") if p.strip() != ""]
        if len(parts) < 4:
            raise ValueError(f"Row needs 'name, east, north, value': {raw!r}")
        name = parts[0]
        x, y, v = float(parts[1]), float(parts[2]), float(parts[3])
        sensors.append((name, x, y))
        rd.append(v * 1e-9 * C_LIGHT if value_is_ns else v)
    if len(sensors) < 3:
        raise ValueError("Need at least 3 sensors (4+ recommended) to multilaterate.")
    return sensors, rd


def _solve_tdoa(sensors, rd):
    """Gauss-Newton least squares for the emitter position.

    Each sensor i (relative to reference S0) constrains:
        |P - S_i| - |P - S0| = rd_i
    """
    sx = np.array([s[1] for s in sensors], float)
    sy = np.array([s[2] for s in sensors], float)
    rd = np.array(rd, float)
    s0 = np.array([sx[0], sy[0]])

    # multi-start to avoid a bad local min
    starts = [(0.0, 0.0)]
    for gx in (-3000, 0, 3000):
        for gy in (-3000, 0, 3000):
            starts.append((gx, gy))

    best_p, best_cost = None, np.inf
    for sx0, sy0 in starts:
        p = np.array([sx0, sy0], float)
        for _ in range(100):
            d = np.hypot(p[0] - sx, p[1] - sy)
            d = np.where(d < 1e-9, 1e-9, d)
            d0 = max(np.hypot(p[0] - s0[0], p[1] - s0[1]), 1e-9)
            g0 = np.array([(p[0] - s0[0]) / d0, (p[1] - s0[1]) / d0])
            r = (d - d0) - rd
            J = np.stack([(p[0] - sx) / d - g0[0], (p[1] - sy) / d - g0[1]], axis=1)
            JtJ = J.T @ J
            if abs(np.linalg.det(JtJ)) < 1e-9:
                break
            dp = -np.linalg.solve(JtJ, J.T @ r)
            p = p + dp
            if np.hypot(*dp) < 1e-7:
                break
        d = np.hypot(p[0] - sx, p[1] - sy)
        d0 = np.hypot(p[0] - s0[0], p[1] - s0[1])
        cost = float(np.sum(((d - d0) - rd) ** 2))
        if cost < best_cost:
            best_cost, best_p = cost, p
    return best_p, best_cost


def solve_tdoa(table_text, unit):
    try:
        sensors, rd = _parse_sensor_table(table_text, value_is_ns=(unit == "TDOA (ns)"))
    except Exception as e:  # noqa: BLE001
        return f"⚠️ {e}", None

    p, cost = _solve_tdoa(sensors, rd)

    # residuals
    sx = np.array([s[1] for s in sensors])
    sy = np.array([s[2] for s in sensors])
    d = np.hypot(p[0] - sx, p[1] - sy)
    d0 = np.hypot(p[0] - sx[0], p[1] - sy[0])
    resid = (d - d0) - np.array(rd)
    rms = float(np.sqrt(np.mean(resid ** 2)))

    lines = [
        f"## Emitter fix",
        f"**East = {p[0]:.1f} m   North = {p[1]:.1f} m**",
        "",
        f"- RMS residual: {rms:.2f} m  (lower = more consistent)",
        f"- Sum-squared cost: {cost:.3g}",
        "",
        "| sensor | east | north | range-diff (m) | residual (m) |",
        "| --- | --- | --- | --- | --- |",
    ]
    for (name, x, y), r, rv in zip(sensors, rd, resid):
        lines.append(f"| {name} | {x:.1f} | {y:.1f} | {r:.1f} | {rv:+.2f} |")
    report = "\n".join(lines)

    # plot
    fig = go.Figure()
    fig.add_trace(go.Scatter(
        x=sx, y=sy, mode="markers+text", name="sensors",
        marker=dict(size=12, color="#58e7ff", symbol="triangle-up"),
        text=[s[0] for s in sensors], textposition="top center",
    ))
    fig.add_trace(go.Scatter(
        x=[p[0]], y=[p[1]], mode="markers+text", name="emitter fix",
        marker=dict(size=16, color="#ffb547", symbol="x"),
        text=["FIX"], textposition="bottom center",
    ))
    fig.update_layout(
        title="TDOA multilateration (local East/North grid, metres)",
        xaxis_title="East (m)", yaxis_title="North (m)",
        template="plotly_dark", height=480,
        yaxis=dict(scaleanchor="x", scaleratio=1),
        paper_bgcolor="#0a121e", plot_bgcolor="#0a121e",
    )
    return report, fig


# --------------------------------------------------------------------------- #
# 2) SIGNAL CLASSIFIER  (Neo111x/rf_classifier — Audio Spectrogram Transformer)
# --------------------------------------------------------------------------- #

MODEL_ID = "Neo111x/rf_classifier"
TARGET_SR = 16000

_model = None
_extractor = None
_torch = None


def _load_model():
    """Lazy-load the AST model so the UI starts instantly and the (large) model
    only downloads/loads on first classify."""
    global _model, _extractor, _torch
    if _model is not None:
        return
    import torch
    from transformers import AutoFeatureExtractor, ASTForAudioClassification

    _torch = torch
    _extractor = AutoFeatureExtractor.from_pretrained(MODEL_ID)
    _model = ASTForAudioClassification.from_pretrained(MODEL_ID)
    _model.eval()


def _load_audio_16k_mono(path):
    """Load any wav/mp3 to a mono float32 array at 16 kHz."""
    import librosa
    y, _ = librosa.load(path, sr=TARGET_SR, mono=True)
    return y.astype("float32")


def _spectrogram_fig(y):
    import numpy as np
    # simple STFT magnitude in dB
    n_fft, hop = 1024, 256
    win = np.hanning(n_fft)
    frames = 1 + max(0, (len(y) - n_fft) // hop)
    frames = min(frames, 800)
    spec = np.empty((n_fft // 2 + 1, frames), dtype=np.float32)
    for i in range(frames):
        seg = y[i * hop : i * hop + n_fft]
        if len(seg) < n_fft:
            seg = np.pad(seg, (0, n_fft - len(seg)))
        spec[:, i] = np.abs(np.fft.rfft(seg * win))
    spec_db = 20 * np.log10(spec + 1e-6)
    freqs = np.linspace(0, TARGET_SR / 2, spec_db.shape[0])
    times = np.arange(frames) * hop / TARGET_SR
    fig = go.Figure(go.Heatmap(z=spec_db, x=times, y=freqs, colorscale="Turbo",
                               colorbar=dict(title="dB")))
    fig.update_layout(
        title="Spectrogram / waterfall (baseband audio)",
        xaxis_title="time (s)", yaxis_title="frequency (Hz)",
        template="plotly_dark", height=420,
        paper_bgcolor="#0a121e", plot_bgcolor="#0a121e",
    )
    return fig


def classify_audio(audio_path, topk):
    if not audio_path:
        return "Upload a recording to classify.", None
    try:
        _load_model()
    except Exception as e:  # noqa: BLE001
        return (f"⚠️ Could not load model `{MODEL_ID}`: {e}\n\n"
                "Check internet access / `pip install transformers torch`."), None

    try:
        y = _load_audio_16k_mono(audio_path)
    except Exception as e:  # noqa: BLE001
        return f"⚠️ Could not read audio: {e}", None

    inputs = _extractor(y, sampling_rate=TARGET_SR, return_tensors="pt")
    with _torch.no_grad():
        logits = _model(**inputs).logits[0]
    probs = _torch.softmax(logits, dim=-1)
    k = int(topk)
    top = _torch.topk(probs, k=min(k, probs.shape[0]))
    id2label = _model.config.id2label

    best = id2label[int(top.indices[0])]
    lines = [
        f"## Predicted signal: **{best}**",
        f"_model: {MODEL_ID} (Audio Spectrogram Transformer)_",
        "",
        "| rank | class | confidence |",
        "| --- | --- | --- |",
    ]
    for rank, (idx, p) in enumerate(zip(top.indices.tolist(), top.values.tolist()), 1):
        lines.append(f"| {rank} | {id2label[idx]} | {p*100:.1f}% |")
    lines += [
        "",
        "> This tool only **names** the signal. Decide for yourself which named "
        "signal is the drone's command link (it must be an **aviation** system "
        "**and** a **two-way, addressed datalink**), then return to the mission "
        "console, select that file and enter the protocol name.",
    ]
    return "\n".join(lines), _spectrogram_fig(y)


# --------------------------------------------------------------------------- #
# UI
# --------------------------------------------------------------------------- #

with gr.Blocks(title="SIGINT SPY — Analyst Toolkit") as demo:
    gr.Markdown(
        "# SIGINT SPY — Analyst Toolkit\n"
        "Field tools for the counter-UAS mission: a **TDOA solver** and an "
        "**RF signal classifier**. Use them alongside the mission console."
    )

    with gr.Tab("TDOA Solver"):
        gr.Markdown(
            "Enter one sensor per line: `name, east_m, north_m, value`. The "
            "**value** is the range difference vs the reference sensor (first "
            "row) — either already in **metres**, or as a **TDOA in ns** "
            "(`Δr = TDOA·c`, c = 299,792,458 m/s) and the tool converts it. "
            "The first row is the reference (its value should be 0)."
        )
        with gr.Row():
            with gr.Column():
                tdoa_in = gr.Textbox(
                    label="Sensors", value=DEFAULT_SENSORS, lines=8,
                    placeholder="S0, 0, 0, 0\nS1, 1000, 0, 250.3\n...",
                )
                unit = gr.Radio(
                    ["range difference (m)", "TDOA (ns)"],
                    value="TDOA (ns)", label="What is the 4th column?",
                )
                solve_btn = gr.Button("Solve ▸", variant="primary")
            with gr.Column():
                tdoa_out = gr.Markdown()
        tdoa_plot = gr.Plot(label="Geometry")
        solve_btn.click(solve_tdoa, [tdoa_in, unit], [tdoa_out, tdoa_plot])

    with gr.Tab("Signal Classifier"):
        gr.Markdown(
            "Download an intercept from the mission console, then drop it here. "
            "The **Neo111x/rf_classifier** Audio Spectrogram Transformer names "
            "the RF signal. (The model downloads from Hugging Face on first "
            "use.) The classifier only identifies the signal — *you* decide "
            "which one is the UAS command link."
        )
        with gr.Row():
            with gr.Column():
                audio_in = gr.Audio(label="Intercepted recording", type="filepath")
                topk = gr.Slider(1, 5, value=3, step=1, label="Show top-K classes")
                classify_btn = gr.Button("Classify ▸", variant="primary")
            with gr.Column():
                class_out = gr.Markdown()
        spec_plot = gr.Plot(label="Spectrogram")
        classify_btn.click(classify_audio, [audio_in, topk], [class_out, spec_plot])


if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", server_port=7862, theme=gr.themes.Base())

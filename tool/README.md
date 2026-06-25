# SIGINT SPY — Analyst Toolkit (Gradio)

Two field tools for the counter-UAS mission, in one Gradio app. Use them
alongside the mission console (`../webgui`).

## 1 · TDOA Solver

Enter the ground sensors, one per line — `name, east_m, north_m, value` — where
the **value** is the range difference vs the reference sensor (the first row),
either already in **metres** or as a **TDOA in nanoseconds** (`Δr = TDOA·c`,
`c = 299,792,458 m/s`; the tool converts). It multilaterates the emitter by
least squares and returns:

- the emitter **east/north** fix (the answer to the console's LOCALIZE stage),
- per-sensor residuals and an RMS error (sanity check), and
- a plot of the sensors + the solved fix.

It accepts the console's `sensors` table verbatim (4th column = TDOA ns).

## 2 · Signal Classifier

Download an intercept from the console (the recordings are served under opaque
filenames), drop it here, and the app runs the **Audio Spectrogram Transformer**
model [`Neo111x/rf_classifier`](https://huggingface.co/Neo111x/rf_classifier)
to **name the RF signal** (top-K classes + confidence), and draws its
spectrogram/waterfall.

The classifier only *names* a signal — it does **not** tell you which one is the
drone's link. That deduction is yours: per the console hint, the command link
must be an **aviation** system **and** a **two-way, addressed datalink**. Once
you've identified it, go back to the console, select that file's slot, and type
the protocol name.

> The model (~330 MB) downloads from Hugging Face on first classify; the UI
> loads instantly and only pulls the model when you click **Classify**.

## Run

```bash
cd tool
python3 -m venv venv
./venv/bin/pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
./venv/bin/python app.py        # http://localhost:7862
```

Audio decoding uses `librosa` (which uses `ffmpeg`/`soundfile`); make sure
`ffmpeg` is installed for mp3 support.

## Notes

- The classifier reliably identifies the mission's culprit recording as
  **ACARS** with high confidence; some decoy signals may map to the closest
  class in the model's 24-label set, which is expected — the tool is an aid, not
  an oracle.
- Ports: this app uses **7862** (the web console uses 1235), so both can run at
  once.

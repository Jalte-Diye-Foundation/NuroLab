import csv
import io
import math
import struct
import tempfile
from pathlib import Path

import mne
import numpy as np
from scipy.signal import welch

BANDS = (
    ("Delta", 0.5, 4),
    ("Theta", 4, 8),
    ("Alpha", 8, 13),
    ("Beta", 13, 30),
    ("Gamma", 30, 45),
)
MAX_FILE_SIZE = 20 * 1024 * 1024
MAX_CHANNELS = 64
MAX_VALUES = 2_000_000
MAX_BINARY_VALUES = 8_000_000


class AnalysisError(ValueError):
    pass


def _validate_rate(rate):
    if not math.isfinite(rate) or not 90 < rate <= 4096:
        raise AnalysisError("Sampling rate must be greater than 90 and at most 4096 Hz.")


def _read_csv(upload, rate):
    if rate is None:
        raise AnalysisError("Enter the sampling rate for CSV files.")
    _validate_rate(rate)
    rows = []
    try:
        with io.TextIOWrapper(upload.file, encoding="utf-8-sig", newline="") as text:
            reader = csv.reader(text, strict=True)
            header = next(reader, None)
            if not header or any(not item.strip() for item in header):
                raise AnalysisError("CSV must have a header naming each EEG channel.")
            if len(header) > MAX_CHANNELS:
                raise AnalysisError(f"CSV must have at most {MAX_CHANNELS} channels.")
            for row in reader:
                if len(row) != len(header):
                    raise AnalysisError("Each CSV row must match the number of header columns.")
                rows.append([float(value) for value in row])
                if len(rows) * len(header) > MAX_VALUES:
                    raise AnalysisError("CSV contains too many samples to analyze.")
    except (UnicodeDecodeError, csv.Error, ValueError) as exc:
        if isinstance(exc, AnalysisError):
            raise
        raise AnalysisError("CSV must contain UTF-8 text with numeric EEG values.") from exc
    return np.asarray(rows, dtype=float), rate


def _read_recording(upload, suffix):
    with tempfile.TemporaryDirectory(prefix="nurolab-eeg-") as directory:
        path = Path(directory) / f"recording{suffix}"
        with path.open("wb") as target:
            for chunk in upload.chunks():
                target.write(chunk)
        reader = mne.io.read_raw_edf if suffix == ".edf" else mne.io.read_raw_bdf
        try:
            with reader(path, preload=False, infer_types=True, verbose="ERROR") as raw:
                rate = float(raw.info["sfreq"])
                _validate_rate(rate)
                picks = mne.pick_types(raw.info, eeg=True, exclude="bads")
                if len(picks) == 0:
                    raise AnalysisError("No EEG channels were found in this recording.")
                if len(picks) > MAX_CHANNELS or raw.n_times * len(picks) > MAX_BINARY_VALUES:
                    raise AnalysisError("Recording is too large to analyze locally.")
                return raw.get_data(picks=picks).T, rate
        except AnalysisError:
            raise
        except (ValueError, OSError, EOFError, IndexError, UnicodeDecodeError, struct.error) as exc:
            raise AnalysisError("Could not read the EDF/BDF file. Check that it is a valid recording.") from exc


def analyze(upload, rate=None):
    if upload.size > MAX_FILE_SIZE:
        raise AnalysisError("File must be no larger than 20 MB.")
    suffix = Path(upload.name).suffix.lower()
    if suffix == ".csv":
        data, rate = _read_csv(upload, rate)
    elif suffix in {".edf", ".bdf"}:
        data, rate = _read_recording(upload, suffix)
    else:
        raise AnalysisError("Upload an EDF, BDF, or CSV file.")

    if data.ndim != 2 or len(data) < math.ceil(rate * 4):
        raise AnalysisError("The recording must contain at least 4 seconds of EEG data.")
    if not np.isfinite(data).all():
        raise AnalysisError("The recording contains non-finite EEG values.")

    frequencies, density = welch(data, fs=rate, nperseg=min(len(data), round(rate * 4)), axis=0)
    powers = np.array([
        density[(frequencies >= low) & (frequencies < high if high < 45 else frequencies <= high)].sum()
        for _, low, high in BANDS
    ])
    total = powers.sum()
    if not np.isfinite(total) or total <= 0:
        raise AnalysisError("No usable EEG power was found between 0.5 and 45 Hz.")
    tenths = powers / total * 1000
    rounded = np.floor(tenths).astype(int)
    remaining = 1000 - int(rounded.sum())
    for index in np.argsort(-(tenths - rounded))[:remaining]:
        rounded[index] += 1
    return [
        {"name": band[0], "percentage": f"{value / 10:.1f}", "css": band[0].lower()}
        for band, value in zip(BANDS, rounded)
    ]

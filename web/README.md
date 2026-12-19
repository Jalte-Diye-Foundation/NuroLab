# Local account preview

This development-only Django site stores username/password accounts and sessions in
a local PostgreSQL database. The live hosted website is not connected to it.
Registration is open in this local private-beta preview. The password reset and
email verification flows are not implemented. Do not use real or sensitive data.
This setup is not suitable for public deployment.

The GitHub Pages site uses the repository-root `index.html` and the shared
assets in `web/assets/`. It is a static preview: accounts, server uploads,
and device connections are unavailable there. The Django template in
`web/templates/index.html` is only rendered by the local Django application.

## Public recording viewer

The public page can display locally selected continuous EDF/EDF+, BDF/BDF+,
and CSV recordings. Files are read in the browser, not uploaded or saved by the
page. Playback shows recorded signals, not a live device; channel
traces are automatically scaled to the visible five-second window and their
visible value ranges and units are shown. The first channel is displayed by
default; the signal-channel selector can show another channel or all channels.
The signal traces appear above the band-power analysis section.
This display choice does not change the channel chosen for analysis. On CSV
rate changes, the display selection is retained; opening a new file resets it
to the first channel. Drag or swipe a trace horizontally to pan only that
trace; vertical touch scrolling remains available. Panning pauses playback.
The position slider and Play button re-align all traces to the shared position.
Each trace shows its own visible time or sample range, and the pink position
marker is shown when the shared position is within that range. EDF/BDF channels retain their own
sampling rates and physical units; annotation channels are omitted.
Discontinuous EDF+/BDF+ is not supported.

For a tutorial, download the sample from the viewer card and upload it using
the normal file chooser. It is an original, mathematically generated 32-second,
two-channel signal sampled at 256 Hz, not a person's recording or real EEG.
The first and second halves use different synthetic frequency mixtures to
demonstrate interval comparison and grouping. The sample is fetched from this
site; user-selected files are still read locally and never uploaded. Usage
permission for this sample is in `assets/nurolab-synthetic-demo-license.txt`.
To try the comparison, select Synthetic Fp1 and compare 0–16 seconds with
16–32 seconds.

CSV files must be comma-separated, with a header and at least two numeric
sample rows. Each signal column is a channel. A trailing empty header caused
by an extra comma is accepted when it has no data. An optional column named
`time`, `time_s`, or `seconds` gives uniformly spaced times in seconds.
Repeated header rows are skipped and reported. Irregular or non-increasing
timestamps are not used; the viewer preserves data row order and warns the
user. Without usable timestamps or a sampling rate, it displays sample order
and disables timed playback; enter the rate in Hz and leave the field to enable
it. The "Sample rate" field beside the upload button applies only to CSV files;
EDF/BDF rates come from their headers. When timestamps are ignored,
verify that the entered rate applies to the file before using timed playback.
CSV values are displayed in their original units, which the viewer cannot infer.
The viewer cannot determine whether values are raw signals or derived features.
Maximum file size is 128 MiB for EDF/BDF and 20 MiB for CSV. Recordings are
limited to 64 channels and 16 million values.

The viewer can calculate relative EEG band power for one explicitly selected
channel across the recording. The user must confirm that it contains consecutive,
uniformly sampled raw EEG (or the synthetic tutorial sample) and that its
sampling rate is correct. The rate must be above 90 Hz and at most 4096 Hz, with
at least four seconds of data. Estimates
use Welch's method with periodic Hann windows, per-window mean removal, four-second
windows, 50% overlap, and zero-padding to a power of two. Incomplete final windows
are omitted. The summed spectral bins are normalized across delta 0.5–4 Hz,
theta 4–8 Hz, alpha 8–13 Hz, beta 13–30 Hz, and gamma 30–45 Hz; upper boundaries
are exclusive except 45 Hz. The percentages describe only the 0.5–45 Hz range.
They are not diagnostic, and no artifact removal is performed.
The whole-recording pie chart uses the same rounded percentages and band colors
as the adjacent bars; its slices describe relative power within that range.

Whole-recording analysis and interval comparison also report beta/(alpha +
theta), theta/beta, (delta + theta)/(alpha + beta + gamma), alpha/theta, and
five-band Shannon entropy (-sum(p * ln(p)), in nats). The calculations use
unrounded band shares, so results may not exactly match the rounded percentages
on screen. A zero denominator or non-finite ratio is shown as unavailable
instead of adding an arbitrary constant. A denominator below 0.1% of total
band power is marked as potentially sensitive to noise, including differences
where either interval has a low denominator. Five-band entropy describes the
distribution of power among these five bands, not time-domain signal
irregularity. The metrics are research descriptors and do not determine
attention, drowsiness, emotion or a diagnosis.
The whole-recording entropy bar spans zero to ln(5) nats. Comparison band bars
share a 0–100% scale; feature bars are scaled separately to the larger A or B
value in each row and omitted when either value is unavailable. Feature bars
cannot be compared across rows. Difference bars are centered at zero: red
extends right for a positive change and blue extends left for a negative change.
Each band-difference table rescales to the largest absolute displayed difference
and states its scale; lengths cannot be compared across tables. Feature
differences use the larger A or B value in that row as their scale. Very small
nonzero differences use a minimum-size visible marker, so consult the numerical
values. Color indicates direction, not quality or clinical significance.
Eye, muscle, movement and electrode artifacts can affect the measurements.
For background, see the [NASA engagement-index study](https://ntrs.nasa.gov/citations/19970003078)
and this [review of EEG features for drowsiness research](https://pmc.ncbi.nlm.nih.gov/articles/PMC8198610/).

The interval comparison uses the same selected channel and confirmation to
compare two user-entered intervals in seconds from the recording start. Times
are rounded to the nearest sample, and each interval must contain at least four
seconds of samples. The display reports the sample-aligned range actually
covered by complete Welch windows; trailing incomplete windows are omitted.
The table compares relative 0.5–45 Hz band shares in percentage points, not
absolute power. Differences use percentages rounded to 0.1%, so smaller
differences may appear as zero; adaptive scaling does not establish statistical
significance. A larger share may reflect a decrease in other bands rather
than an increase in that band's absolute power. The viewer does not identify
recording conditions, emotions, or medical conditions.

The grouping duration slider is bounded by the selected channel's data and the
4–1,000 interval limit. An adjacent field allows precise durations. Changing
either control automatically recomputes grouping, with updates throttled while
the control moves; processing time depends on the recording. A new change
cancels any in-progress grouping. Earlier results remain visible and are marked
as such until the updated grouping finishes.

For interval comparison, choose "Select A on graph" or "Select B on graph"
and click two endpoints on any trace, or drag across a trace in either
direction. Selection mode takes precedence over panning. Playback pauses during
selection. The position slider can move
between clicks to select across visible windows. Graph selections require a
known sampling rate, are shown on all traces, and populate the editable time
fields; canceling an unfinished selection restores the previous times. The
four-second minimum and sample rounding still apply.

The exploratory grouping feature uses the selected, confirmed channel and
requires 4 to 1,000 complete non-overlapping intervals. The editable duration
defaults to four seconds and must be at least four seconds; the valid upper
duration depends on the selected channel's length. Durations are rounded to
samples, with at least four seconds of samples per interval. A trailing partial
interval is omitted. Each interval uses the same Welch band-power method as
above, omitting any samples not covered by complete Welch windows. A four-second
interval uses only one window, so it has no averaging across windows. If an
interval has no usable power, grouping stops and identifies it rather than
silently dropping it.

The five unrounded shares have 0.000001 added to each before taking logarithms
and subtracting their mean (CLR). The offset makes zero shares usable but can
affect small bands; the interface reports how many were below it. Deterministic
two-centroid k-means groups the CLR vectors, without feature standardization or
training labels. Group averages are arithmetic means of the original shares.
Grouping forces a split even if it is not meaningful; labels are arbitrary and
cannot identify experimental conditions or health states. Artifacts can drive
the results. The group timeline displays equal-width interval assignments in
recording order, with magenta for group 1 and teal for group 2; group band bars
use a 0–100% scale. Group 2 minus group 1
is calculated from the displayed rounded percentages and uses an independently
scaled, zero-centered difference chart. Identical compositions,
empty clusters, and failure to converge are reported as errors. This is
exploratory, not a validated classifier.

## Setup on Windows

Install PostgreSQL with port 5432, keeping its connections restricted to
localhost. Create a Python virtual environment and install dependencies:

```powershell
python -m venv web\.venv
web\.venv\Scripts\python.exe -m pip install -r web\requirements.txt
web\.venv\Scripts\python.exe web\setup_local.py
```

The setup prompts for the PostgreSQL `postgres` administrator password and a
new password for the application database role. Enter passwords only at the
prompts, not in chat. It creates a `nurolab` database and `nurolab_web` login,
and stops without changing existing objects if either name is already in use.

## Start

```powershell
web\.venv\Scripts\python.exe web\start_local.py
```

Enter the application database password at the prompt. After migrations finish,
open http://127.0.0.1:8001/. Keep the terminal open; Ctrl+C stops the web server.
PostgreSQL must be running. The application secret changes on each start, so
users must sign in again after a restart; accounts remain in PostgreSQL.

Port 3000 serves a separate static preview without working accounts.

Light/dark and page zoom controls are available on the home and account pages.
Preferences are saved in the browser for this site and do not automatically
carry across domains.

## EEG file analysis

Log in or create an account to upload recordings and view analysis results.
The local preview accepts EDF, BDF, and CSV files up to 20 MiB. CSV files must
have a header followed by numeric EEG-only columns, one sample per row, with no
timestamps or non-EEG columns. Specify the CSV sampling rate in the form.
EDF/BDF rates and EEG channel types come from the recording header; check that
the channel labels and types are correct.

Recordings must contain at least four seconds of data with a sampling rate above
90 Hz and at most 4096 Hz. At most 64 EEG channels are accepted; CSV is limited
to two million values and EDF/BDF to eight million EEG values. The analysis
calculates Welch power spectra for EEG channels, then normalizes the sum across
channels and the following bands to 100%: delta 0.5–4 Hz, theta 4–8 Hz, alpha
8–13 Hz, beta 13–30 Hz, and gamma 30–45 Hz. Upper boundaries are exclusive
except for 45 Hz. Percentages are rounded to tenths while retaining a total of
100%. No artifact removal or clinical interpretation is performed.

Files are processed locally and are not saved to the database. Large uploads and
EDF/BDF decoding use temporary files, which are removed after the request;
interrupted processes may leave temporary files behind. This development setup
is not designed to protect sensitive recordings.

## Tests

From the repository root, run `python -m http.server 8000` and open
http://localhost:8000/web/tests/viewer.html to run the public recording viewer's
CSV, EDF/BDF, playback, and validation tests.

The tests use an in-memory SQLite database and do not test PostgreSQL:

```powershell
$env:NUROLAB_SECRET_KEY = 'test-key'
$env:NUROLAB_DB_NAME = 'test'
$env:NUROLAB_DB_USER = 'test'
$env:NUROLAB_DB_PASSWORD = 'test'
web\.venv\Scripts\python.exe web\manage.py test siteconfig.tests --settings=siteconfig.test_settings
```

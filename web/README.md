# Local account preview

This development-only Django site stores username/password accounts and sessions in
a local PostgreSQL database. The live hosted website is not connected to it.
Registration is open in this local private-beta preview. The password reset and
email verification flows are not implemented. Do not use real or sensitive data.
This setup is not suitable for public deployment.

The GitHub Pages site uses the repository-root `index.html` and the shared
assets in `web/assets/`. It is a static preview: accounts, uploads, analysis,
and device connections are unavailable there. The Django template in
`web/templates/index.html` is only rendered by the local Django application.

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

The tests use an in-memory SQLite database and do not test PostgreSQL:

```powershell
$env:NUROLAB_SECRET_KEY = 'test-key'
$env:NUROLAB_DB_NAME = 'test'
$env:NUROLAB_DB_USER = 'test'
$env:NUROLAB_DB_PASSWORD = 'test'
web\.venv\Scripts\python.exe web\manage.py test siteconfig.tests --settings=siteconfig.test_settings
```

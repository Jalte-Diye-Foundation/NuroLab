from pathlib import Path

from django import forms

from .eeg import MAX_FILE_SIZE


class EEGUploadForm(forms.Form):
    recording = forms.FileField(
        label="EEG recording",
        widget=forms.ClearableFileInput(attrs={"accept": ".edf,.bdf,.csv"}),
    )
    sampling_rate = forms.FloatField(
        label="CSV sampling rate (Hz)",
        required=False,
        min_value=90,
        max_value=4096,
        help_text="Required for CSV; leave blank for EDF/BDF.",
    )

    def clean_recording(self):
        recording = self.cleaned_data["recording"]
        if Path(recording.name).suffix.lower() not in {".edf", ".bdf", ".csv"}:
            raise forms.ValidationError("Upload an EDF, BDF, or CSV file.")
        if recording.size > MAX_FILE_SIZE:
            raise forms.ValidationError("File must be no larger than 20 MB.")
        return recording

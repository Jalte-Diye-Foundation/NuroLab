from django.contrib.auth import login
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.views import redirect_to_login
from django.shortcuts import redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .eeg import AnalysisError, analyze
from .forms import EEGUploadForm


@never_cache
@require_http_methods(["GET", "POST"])
def home(request):
    if request.method == "POST" and not request.user.is_authenticated:
        return redirect_to_login(request.get_full_path())
    form = EEGUploadForm(request.POST or None, request.FILES or None)
    results = None
    if request.method == "POST" and form.is_valid():
        try:
            results = analyze(form.cleaned_data["recording"], form.cleaned_data["sampling_rate"])
        except AnalysisError as exc:
            form.add_error(None, str(exc))
    return render(request, "index.html", {"upload_form": form, "results": results})


@require_http_methods(["GET", "POST"])
def signup(request):
    if request.user.is_authenticated:
        return redirect("home")
    form = UserCreationForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        user = form.save()
        login(request, user)
        return redirect("home")
    return render(request, "auth.html", {"form": form, "signup": True})

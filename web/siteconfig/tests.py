import math
import struct
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.urls import reverse

from .eeg import analyze


class AccountTests(TestCase):
    def test_signup_login_and_logout(self):
        response = self.client.post(reverse("signup"), {
            "username": "beta-user",
            "password1": "Uncommon-local-passphrase-472!",
            "password2": "Uncommon-local-passphrase-472!",
        })
        self.assertRedirects(response, reverse("home"))
        user = User.objects.get(username="beta-user")
        self.assertTrue(user.check_password("Uncommon-local-passphrase-472!"))
        self.assertNotEqual(user.password, "Uncommon-local-passphrase-472!")
        self.assertContains(self.client.get(reverse("home")), "Hi, beta-user")
        self.client.post(reverse("logout"))
        self.assertContains(self.client.get(reverse("home")), "Log in")
        response = self.client.post(reverse("login"), {
            "username": "beta-user",
            "password": "Uncommon-local-passphrase-472!",
        })
        self.assertRedirects(response, reverse("home"))
        self.assertContains(self.client.get(reverse("home")), "Hi, beta-user")

    def test_invalid_signup_and_login(self):
        response = self.client.post(reverse("signup"), {
            "username": "other-user",
            "password1": "password",
            "password2": "password",
        })
        self.assertEqual(response.status_code, 200)
        self.assertFalse(User.objects.filter(username="other-user").exists())
        response = self.client.post(reverse("login"), {
            "username": "missing-user",
            "password": "incorrect",
        })
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("_auth_user_id", self.client.session)


class EEGAnalysisTests(TestCase):
    def setUp(self):
        user = User.objects.create_user(username="analyst", password="test-passphrase-472")
        self.client.force_login(user)

    def test_anonymous_users_cannot_upload_or_analyze(self):
        self.client.logout()
        response = self.client.get(reverse("home"))
        self.assertNotContains(response, 'name="recording"')
        self.assertContains(response, "Create an account or log in")
        upload = SimpleUploadedFile("test.csv", b"channel\n1\n")
        with patch("siteconfig.views.analyze") as analysis:
            response = self.client.post(reverse("home"), {"recording": upload, "sampling_rate": "200"})
        self.assertRedirects(response, "/login/?next=/")
        analysis.assert_not_called()

    def test_csv_alpha_signal_and_result_page(self):
        samples = "\n".join(
            str(math.sin(2 * math.pi * 10 * index / 200))
            for index in range(1600)
        )
        upload = SimpleUploadedFile("alpha.csv", f"channel1\n{samples}\n".encode())
        response = self.client.post(reverse("home"), {"recording": upload, "sampling_rate": "200"})
        self.assertContains(response, "Relative band power")
        results = response.context["results"]
        self.assertGreater(float(next(band["percentage"] for band in results if band["name"] == "Alpha")), 99)
        self.assertAlmostEqual(sum(float(band["percentage"]) for band in results), 100)

    def test_invalid_csv_inputs_show_errors(self):
        for contents, rate, message in (
            (b"channel\n1\n2\n", "200", "at least 4 seconds"),
            (b"channel\nnot-a-number\n", "200", "numeric EEG values"),
            (b"channel\n1\n", "", "Enter the sampling rate"),
            (b"channel\n1\n", "90", "greater than 90"),
        ):
            with self.subTest(message=message):
                upload = SimpleUploadedFile("test.csv", contents)
                response = self.client.post(reverse("home"), {"recording": upload, "sampling_rate": rate})
                self.assertContains(response, message)
                self.assertIsNone(response.context["results"])

    def test_edf_and_corrupt_recording(self):
        def fixed(value, width):
            return str(value).ljust(width).encode("ascii")

        header = b"".join((
            fixed("0", 8), fixed("X", 80), fixed("X", 80),
            fixed("01.01.01", 8), fixed("00.00.00", 8), fixed("512", 8),
            fixed("", 44), fixed("8", 8), fixed("1", 8), fixed("1", 4),
            fixed("EEG Fp1", 16), fixed("", 80), fixed("uV", 8),
            fixed("-100", 8), fixed("100", 8), fixed("-32768", 8),
            fixed("32767", 8), fixed("", 80), fixed("200", 8), fixed("", 32),
        ))
        samples = b"".join(
            struct.pack("<h", round(16000 * math.sin(2 * math.pi * 20 * index / 200)))
            for index in range(1600)
        )
        response = self.client.post(reverse("home"), {
            "recording": SimpleUploadedFile("beta.edf", header + samples),
        })
        self.assertContains(response, "Relative band power")
        results = response.context["results"]
        self.assertGreater(float(next(band["percentage"] for band in results if band["name"] == "Beta")), 99)
        self.assertAlmostEqual(sum(float(band["percentage"]) for band in results), 100)

        response = self.client.post(reverse("home"), {
            "recording": SimpleUploadedFile("invalid.edf", b"invalid"),
        })
        self.assertContains(response, "Could not read the EDF/BDF file")

    def test_repository_bdf_recording(self):
        path = Path(__file__).resolve().parents[2] / "data" / "sub-hc1_ses-hc_task-rest_eeg.bdf"
        with path.open("rb") as source:
            upload = SimpleUploadedFile(path.name, source.read())
        results = analyze(upload)
        self.assertAlmostEqual(sum(float(band["percentage"]) for band in results), 100)

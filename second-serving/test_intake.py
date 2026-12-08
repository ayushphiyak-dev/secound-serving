"""Integration checks for evidence, uncertainty and the optional network reader."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from app import create_app
from food_model import examples, local_model
from rescue import read_note

MESSAGE = ("18 portions of cinnamon swirls from Olive Oven in Indiranagar. "
           "Collect at the side counter within 60 minutes.")


class IntakeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.client = create_app(Path(directory.name) / "intake.sqlite3", False).test_client()
        self.client.get("/api/board")

    def parse(self, **options):
        return self.client.post("/api/parse", headers={"X-Board-Request": "1"},
                                json={"note": MESSAGE, **options})

    def test_offline_ai_and_field_evidence(self):
        with patch("gemini.extract_spans", side_effect=AssertionError("unexpected network request")):
            result = self.parse().json
        self.assertEqual(result["reader"], "local")
        self.assertEqual(result["fields"], dict(title="Cinnamon swirls", donor="Olive Oven",
            portions=18, area="Indiranagar", minutes=60, pickup="the side counter", category="Bakery"))
        self.assertEqual(set(result["fields"]),set(result["evidence"]))
        self.assertTrue(all(quote in MESSAGE for quote in result["evidence"].values()))
        self.assertIn(result["classification"]["example"], [text for _, text in examples("training.tsv")])

    def test_conflicting_facts_require_donor(self):
        for note in ("12 or 16 portions of dal", "10 to 20 portions", "3 boxes and 6 servings"):
            self.assertNotIn("portions", read_note(note)["fields"])
        result = read_note("Collect from Mango Bakery in Jayanagar or Whitefield, within 30 minutes or within 2 hours.")
        for key in ("category","donor","minutes","area"):
            self.assertNotIn(key, result["fields"])
        self.assertTrue(result["review"])

    def test_reading_does_not_publish(self):
        self.assertEqual(self.parse().status_code, 200)
        self.assertEqual(self.client.get("/api/board").json["offers"], [])
        self.assertEqual(self.parse(reader="unknown").status_code, 400)

    def test_gemini_missing_key_falls_back(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}):
            self.assertFalse(self.client.get("/api/board").json["geminiAvailable"])
            result = self.parse(reader="gemini").json
        self.assertEqual(result["reader"], "local")
        self.assertTrue(result["notice"])
        self.assertEqual(result["fields"]["category"], "Bakery")

    @patch.dict(os.environ, {"GEMINI_API_KEY": "test-only"})
    @patch("gemini.HTTPSConnection")
    def test_cloud_quotes_are_grounded_and_extra_fields_ignored(self, connection):
        spans = {"donor":"Olive Oven","title":"A fabricated cake","minutes":180,"pickup":"side counter"}
        response = connection.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(spans)}]}}]}).encode()
        result = self.parse(reader="gemini").json
        self.assertEqual(result["reader"], "gemini")
        self.assertEqual(result["fields"]["title"], "Cinnamon swirls")
        self.assertEqual(result["fields"]["minutes"], 60)
        self.assertEqual(result["fields"]["pickup"], "side counter")
        connection.return_value.close.assert_called_once()

    @patch.dict(os.environ, {"GEMINI_API_KEY": "test-only"})
    @patch("gemini.HTTPSConnection")
    def test_cloud_timeout_malformed_and_quota_errors_use_local_model(self, connection):
        response = connection.return_value.getresponse.return_value
        for status, body in ((429,b""),(200,b"{}"),(200,b"x"*32769),(200,b"bad json")):
            response.status, response.read.return_value = status, body
            self.assertEqual(self.parse(reader="gemini").json["reader"], "local")
        connection.return_value.getresponse.side_effect = TimeoutError()
        self.assertEqual(self.parse(reader="gemini").json["fields"]["category"], "Bakery")

    @patch.dict(os.environ, {"GEMINI_API_KEY": "test-only"})
    @patch("gemini.extract_spans", return_value={})
    def test_cloud_budget_leaves_offline_reading_available(self, cloud):
        for _ in range(30):
            self.assertEqual(self.parse(reader="gemini").json["reader"], "gemini")
        self.assertEqual(self.parse(reader="gemini").json["reader"], "local")
        self.assertEqual(cloud.call_count, 30)
        self.assertEqual(self.parse().json["fields"]["portions"], 18)

    def test_evaluation_messages_stay_out_of_training(self):
        training = {text.casefold().strip() for _, text in examples("training.tsv")}
        evaluation = examples("evaluation.tsv")
        self.assertFalse(training & {text.casefold().strip() for _,text in evaluation})
        for label, text in evaluation:
            with self.subTest(text=text):
                self.assertEqual(local_model().predict(text)["label"], label)

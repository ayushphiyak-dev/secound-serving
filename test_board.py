"""Run python -m unittest -v. All records live in disposable test databases."""
import os
import secrets
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

from app import create_app
from board.database import Database
from rescue import parse_note

HEADERS = {"X-Board-Request": "1"}
OFFER = dict(title="Vegetable pulao", donor="Courtyard Kitchen", category="Prepared meals",
             area="Jayanagar", portions=24, minutes=90, pickup="Courtyard reception", notes="Packed boxes")


class BoardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.app = create_app(self.path, demo=False)
        self.donor, self.volunteer, self.other = (self.client() for _ in range(3))

    def client(self):
        client = self.app.test_client()
        self.assertEqual(client.get("/api/board").status_code, 200)
        return client

    def create(self, **overrides):
        data = OFFER | {"requestId": secrets.token_hex(16)} | overrides
        return self.donor.post("/api/offers", json=data, headers=HEADERS)

    def change(self, client, oid, action, **body):
        return client.post(f"/api/offers/{oid}/{action}", json=body, headers=HEADERS)

    def board(self, client):
        return client.get("/api/board").get_json()

    def test_two_party_handover_and_exactly_once_impact(self):
        oid = self.create().json["id"]
        public = self.board(self.volunteer)["offers"][0]
        for private in ("pickup", "code", "owner", "claimant"):
            self.assertNotIn(private, public)
        self.assertEqual(self.change(self.volunteer, oid, "reserve").status_code, 200)
        self.assertEqual(self.board(self.other)["offers"], [])
        held = self.board(self.volunteer)["offers"][0]
        self.assertNotIn("code", held)
        self.assertEqual(held["pickup"], OFFER["pickup"])
        code = self.board(self.donor)["offers"][0]["code"]
        self.assertEqual(self.change(self.volunteer, oid, "collect", code=code).status_code, 200)
        self.assertEqual(self.change(self.volunteer, oid, "collect", code=code).status_code, 409)
        self.assertEqual(self.board(self.other)["impact"]["community"], {"rescues": 1, "portions": 24})

    def test_release_reopens_pickup(self):
        oid = self.create().json["id"]
        self.change(self.volunteer, oid, "reserve")
        self.assertEqual(self.change(self.volunteer, oid, "release").status_code, 200)
        listing = self.board(self.volunteer)["offers"][0]
        self.assertFalse(listing["claimed"])
        self.assertNotIn("pickup", listing)
        self.assertEqual(self.change(self.other, oid, "reserve").status_code, 200)

    def test_permissions_and_withdrawal(self):
        oid = self.create().json["id"]
        self.assertEqual(self.change(self.donor, oid, "reserve").status_code, 403)
        self.assertEqual(self.change(self.other, oid, "withdraw").status_code, 403)
        self.change(self.volunteer, oid, "reserve")
        for action in ("release", "collect"):
            self.assertEqual(self.change(self.other, oid, action).status_code, 403)
        self.assertEqual(self.change(self.donor, oid, "withdraw").status_code, 409)
        self.change(self.volunteer, oid, "release")
        self.assertEqual(self.change(self.donor, oid, "withdraw").status_code, 200)
        self.assertEqual(self.board(self.other)["offers"], [])

    def test_simultaneous_reservation_has_one_winner(self):
        oid = self.create().json["id"]
        gate = Barrier(2)
        def attempt(client):
            gate.wait(timeout=5)
            return self.change(client, oid, "reserve").status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, [self.volunteer, self.other]))
        self.assertEqual(sorted(results), [200,409])

    def test_expired_reservation_and_listing(self):
        oid = self.create().json["id"]
        self.change(self.volunteer, oid, "reserve")
        second = self.create().json["id"]
        with patch("app.time.time",return_value=time.time()+91*60):
            self.assertEqual(self.board(self.other)["offers"], [])
            self.assertEqual(self.board(self.volunteer)["offers"][0]["state"], "expired")
            self.assertEqual(self.change(self.other, second, "reserve").status_code, 409)
            self.assertEqual(self.change(self.volunteer, oid, "collect", code="123456").status_code, 409)
        self.assertEqual(self.board(self.donor)["impact"]["community"]["portions"], 0)

    def test_code_cooldown_then_recovery(self):
        oid = self.create().json["id"]
        self.change(self.volunteer, oid, "reserve")
        code = self.board(self.donor)["offers"][0]["code"]
        for _ in range(5):
            self.assertEqual(self.change(self.volunteer, oid, "collect", code="wrong").status_code, 400)
        self.assertEqual(self.change(self.volunteer, oid, "collect", code=code).status_code, 429)
        with patch("app.time.time",return_value=time.time()+61):
            self.assertEqual(self.change(self.volunteer, oid, "collect", code=code).status_code, 200)

    def test_retry_does_not_duplicate_listing(self):
        key = secrets.token_hex(16)
        first = self.create(requestId=key)
        retry = self.create(requestId=key)
        self.assertEqual((first.status_code,retry.status_code), (201,200))
        self.assertEqual(first.json, retry.json)
        self.assertEqual(len(self.board(self.donor)["offers"]), 1)

    def test_input_validation(self):
        for key, value in (("portions", True), ("portions", 1001), ("portions", 1.5), ("title", " "),
                           ("area", "unknown"), ("category", None), ("minutes", 90.0),
                           ("notes","x"*351), ("requestId", "bad")):
            with self.subTest(key=key,value=value):
                self.assertEqual(self.create(**{key:value}).status_code, 400)
        self.assertEqual(self.board(self.donor)["offers"], [])

    def test_post_guards_and_limits(self):
        url = "/api/parse"
        self.assertEqual(self.donor.post(url, json={}).status_code, 403)
        self.assertEqual(self.donor.post(url, headers=HEADERS, data="abc").status_code, 415)
        self.assertEqual(self.donor.post(url, headers=HEADERS, json=[]).status_code, 400)
        headers = HEADERS | {"Origin": "https://unrelated.example"}
        self.assertEqual(self.donor.post(url, json={}, headers=headers).status_code, 403)
        self.assertEqual(self.donor.post(url, json={"note":"x"*9000}, headers=HEADERS).status_code, 413)
        self.assertEqual(self.app.test_client().post(url, json={}, headers=HEADERS).status_code, 403)

    def test_active_listing_cap(self):
        for _ in range(20):
            self.assertEqual(self.create().status_code, 201)
        self.assertEqual(self.create().status_code, 429)

    def test_restart_preserves_session_and_does_not_reseed(self):
        self.create()
        fresh = create_app(self.path, demo=True).test_client()
        fresh.set_cookie("session", self.donor.get_cookie("session").value)
        offers = self.board(fresh)["offers"]
        self.assertEqual(len(offers), 1)
        self.assertTrue(offers[0]["mine"])

    def test_demo_handover_keeps_community_totals_clean(self):
        demo = create_app(self.path.with_name("demo.sqlite3")).test_client()
        listing = self.board(demo)["offers"][0]
        oid = listing["id"]
        self.change(demo,oid,"reserve")
        code = self.board(demo)["offers"][0]["code"]
        self.change(demo,oid,"collect",code=code)
        totals = self.board(demo)["impact"]
        self.assertEqual(totals["sample"], {"portions":listing["portions"],"rescues":1})
        self.assertEqual(totals["community"], {"portions":0,"rescues":0})

    def test_frontend_assets_and_response_headers(self):
        for name in ("index.html","ui.js","forms.js","board.js","styles.css","art/crate.webp",
                     "art/meals.webp","art/produce.webp","art/bakery.webp"):
            with self.donor.get("/assets/"+name) as response:
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        with self.donor.get("/favicon.svg?v=2") as response:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.mimetype, "image/svg+xml")
        with self.donor.get("/favicon.ico?v=2") as response:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.mimetype, "image/vnd.microsoft.icon")
        with self.donor.get("/") as response:
            page = response.get_data(as_text=True)
            self.assertIn('href="/favicon.ico?v=2"', page)
            self.assertIn('href="/favicon.svg?v=2"', page)
        self.assertIn("no-store", self.donor.get("/api/board").headers["Cache-Control"])

    def test_private_project_files_are_not_public_routes(self):
        for path in ("/app.py", "/rescue.py", "/gemini.py", "/requirements.txt",
                     "/model_data/training.tsv", "/test_board.py", "/.env",
                     "/.git/config", "/data/board.sqlite3"):
            with self.subTest(path=path):
                self.assertEqual(self.donor.get(path).status_code, 404)

    def test_postgres_query_parameters_are_translated(self):
        class Recorder:
            def execute(self, query, parameters):
                self.query = query
                self.parameters = parameters
                return self

        connection = Recorder()
        Database(connection, postgres=True).execute(
            "SELECT * FROM offers WHERE id=? AND owner=:owner", {"owner": "donor"}
        )
        self.assertEqual(connection.query, "SELECT * FROM offers WHERE id=%s AND owner=%(owner)s")
        self.assertEqual(connection.parameters, {"owner": "donor"})

    def test_vercel_without_database_returns_a_clear_json_error(self):
        with patch.dict(os.environ, {"VERCEL": "1", "DATABASE_URL": "", "SECOND_SERVING_DB": ""}):
            app = create_app()
        client = app.test_client()
        with client.get("/") as page:
            self.assertEqual(page.status_code, 200)
        response = client.get("/api/board")
        self.assertEqual(response.status_code, 503)
        self.assertIn("DATABASE_URL", response.get_json()["error"])

    def test_next_demo_batch_preserves_history_and_real_deadlines(self):
        demo = create_app(self.path.with_name("rotation.sqlite3")).test_client()
        original = self.board(demo)["offers"]
        held_id = original[0]["id"]
        self.change(demo, held_id, "reserve")
        real = demo.post("/api/offers",json=OFFER | {"requestId":secrets.token_hex(16)},headers=HEADERS).json["id"]
        with patch("app.time.time",return_value=max(x["deadline"] for x in original)+1):
            offers = self.board(demo)["offers"]
            fresh = [x for x in offers if x["state"]=="open"]
            self.assertEqual(len(fresh), 6)
            self.assertTrue(all(x["sample"] and x["id"]>real for x in fresh))
            self.assertEqual({x["id"] for x in offers if x["state"]=="expired"}, {real, held_id})
            self.assertEqual(len(self.board(demo)["offers"]), len(offers))


class ParserTests(unittest.TestCase):
    def test_message_to_reviewable_fields(self):
        note = "24 portions of vegetable pulao from Courtyard Kitchen in Jayanagar, within 90 minutes."
        self.assertEqual(parse_note(note), {k:OFFER[k] for k in ("title","donor","category","area","minutes","portions")})

    def test_missing_and_uncertain_input(self):
        self.assertEqual(parse_note("Some food available this evening"), {})
        for text in ("-8 portions", "2.5 portions", "1001 portions", "1,200 portions"):
            self.assertNotIn("portions",parse_note(text))
        self.assertNotIn("minutes",parse_note("Ready within 37 minutes"))
        self.assertEqual(parse_note("BREAD in WHITEFIELD within 2 hours"),
                         {"category":"Bakery","area":"Whitefield","minutes":120})


if __name__ == "__main__":
    unittest.main()

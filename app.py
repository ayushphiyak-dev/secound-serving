"""Second Serving. Run python app.py for a loopback-only demo."""
import argparse
import os
import re
import secrets
import sqlite3
import time
from contextlib import closing, contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, abort, g, jsonify, request, send_from_directory, session
from werkzeug.exceptions import HTTPException
import gemini
from rescue import AREAS, CATEGORIES, SAMPLES, WINDOWS, clean_text, read_note, validate

ROOT = Path(__file__).resolve().parent
SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS offers (
 id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, donor TEXT NOT NULL,
 area TEXT NOT NULL, pickup TEXT NOT NULL, notes TEXT NOT NULL,
 portions INTEGER NOT NULL CHECK(portions BETWEEN 1 AND 1000),
 deadline INTEGER NOT NULL, owner TEXT NOT NULL, claimant TEXT,
 state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','reserved','collected','withdrawn')),
 code TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0,
 collected_at INTEGER, sample INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS offers_deadline ON offers(state, deadline);
CREATE INDEX IF NOT EXISTS offers_by_owner ON offers(owner);
CREATE INDEX IF NOT EXISTS offers_by_claimant ON offers(claimant);
CREATE INDEX IF NOT EXISTS sample_deadlines ON offers(deadline) WHERE sample=1;
CREATE TABLE IF NOT EXISTS reader_usage (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), hour INTEGER NOT NULL, calls INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS submissions (
 owner TEXT NOT NULL, request_id TEXT NOT NULL, offer_id INTEGER NOT NULL REFERENCES offers(id),
 PRIMARY KEY(owner, request_id)
);
"""


def seed_samples(db, now):
    for title, category, area, donor, portions, minutes, pickup, notes in SAMPLES:
        db.execute("""INSERT INTO offers(title,category,area,donor,portions,deadline,pickup,notes,owner,sample)
                      VALUES (?,?,?,?,?,?,?,?,'sample',1)""",
                   (title, category, area, donor, portions, now + minutes * 60, pickup, notes))


def samples_due(db, now):
    latest = db.execute("SELECT MAX(deadline) FROM offers WHERE sample=1").fetchone()[0]
    return latest is not None and latest <= now


def create_app(database=None, demo=None):
    app = Flask(__name__, static_folder="static", static_url_path="/assets")
    database = Path(database or os.getenv("SECOND_SERVING_DB") or ROOT / "data" / "board.sqlite3")
    if demo is None:
        demo = os.getenv("SECOND_SERVING_DEMO", "1") == "1"
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database)) as db, db:
        db.executescript(SCHEMA)
        db.execute("BEGIN IMMEDIATE")
        db.execute("INSERT OR IGNORE INTO settings VALUES ('secret', ?)", (secrets.token_hex(32),))
        secret = db.execute("SELECT value FROM settings WHERE name='secret'").fetchone()[0]
        if db.execute("INSERT OR IGNORE INTO settings VALUES ('initialized','1')").rowcount and demo:
            seed_samples(db, int(time.time()))
    hosts = ["localhost", "127.0.0.1"]
    public_host = os.getenv("SECOND_SERVING_HOST")
    if public_host:
        hosts.append(public_host)
    app.config.update(SECRET_KEY=secret, TRUSTED_HOSTS=hosts,
                      MAX_CONTENT_LENGTH=8192, SESSION_COOKIE_HTTPONLY=True,
                      SESSION_COOKIE_SAMESITE="Strict", SESSION_COOKIE_SECURE=os.getenv("HTTPS_ONLY") == "1")

    def connection():
        if "db" not in g:
            g.db = sqlite3.connect(database, timeout=5, isolation_level=None)
            g.db.row_factory = sqlite3.Row
        return g.db

    @contextmanager
    def transaction():
        db = connection()
        db.execute("BEGIN IMMEDIATE")
        try:
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise

    @app.teardown_appcontext
    def close_db(error):
        if "db" in g:
            g.db.close()

    @app.before_request
    def protect_writes():
        if request.path.startswith("/api/"):
            if request.method == "POST":
                origin = request.headers.get("Origin")
                if (origin and urlsplit(origin).netloc != request.host) or request.headers.get("X-Board-Request") != "1":
                    abort(403, "Open the board and try again.")
                if not request.is_json:
                    abort(415, "Send a JSON object.")
                if not isinstance(request.get_json(), dict):
                    abort(400, "Send a JSON object.")
                if "actor" not in session:
                    abort(403, "Refresh the board to start a session.")
            elif "actor" not in session:
                session["actor"] = secrets.token_urlsafe(24)

    @app.after_request
    def headers(response):
        response.headers.update({"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            "X-Frame-Options": "DENY", "Cache-Control": "no-store" if request.path.startswith("/api/") else "no-cache"})
        return response

    @app.errorhandler(HTTPException)
    def api_error(error):
        return jsonify(error=error.description), error.code

    @app.errorhandler(ValueError)
    def bad_input(error):
        return jsonify(error=str(error)), 400

    @app.get("/")
    def home():
        return send_from_directory(ROOT / "static", "index.html")

    @app.get("/api/board")
    def board():
        actor = session["actor"]
        now = int(time.time())
        if samples_due(connection(), now):
            with transaction() as db:
                if samples_due(db, now):
                    seed_samples(db, now)
                    db.execute("DELETE FROM offers WHERE sample=1 AND state='open' AND deadline<=?", (now,))
        rows = connection().execute("""SELECT * FROM offers WHERE
            (state='open' AND deadline>?) OR owner=? OR claimant=? ORDER BY deadline,id""", (now, actor, actor))
        offers = []
        for row in rows:
            item = {key: row[key] for key in ("id","title","category","area","donor","portions","deadline","state","notes","sample")}
            owner, claimant = row["owner"] == actor, row["claimant"] == actor
            if item["deadline"] <= now and item["state"] in ("open","reserved"):
                item["state"] = "expired"
            item.update(mine=owner, claimed=claimant)
            if owner or claimant:
                item["pickup"] = row["pickup"]
                if item["state"] == "reserved" and (owner or row["sample"]):
                    item["code"] = row["code"]
            offers.append(item)
        totals = connection().execute("""SELECT sample, COUNT(*) AS rescues, SUM(portions) AS portions
             FROM offers WHERE state='collected' GROUP BY sample""")
        impact = {k: {"rescues": 0, "portions": 0} for k in ("community","sample")}
        for row in totals:
            impact["sample" if row["sample"] else "community"] = {"rescues":row["rescues"],"portions":row["portions"]}
        return jsonify(offers=offers, impact=impact, areas=AREAS, categories=CATEGORIES, windows=WINDOWS,
                       now=now, geminiAvailable=gemini.configured())

    @app.post("/api/parse")
    def parse():
        note = clean_text(request.json.get("note"), "the food note", 3, 600)
        reader = request.json.get("reader", "local")
        if reader not in ("local", "gemini"):
            abort(400, "Choose a supported message reader.")
        spans = {}
        notice = ""
        if reader == "gemini":
            try:
                if not gemini.configured():
                    raise gemini.ReaderUnavailable()
                with transaction() as db:
                    usage = db.execute("""INSERT INTO reader_usage VALUES(1,?,1)
                        ON CONFLICT(singleton) DO UPDATE SET hour=excluded.hour,
                        calls=CASE WHEN hour=excluded.hour THEN calls+1 ELSE 1 END
                        WHERE hour!=excluded.hour OR calls<30""", (int(time.time()) // 3600,))
                    if usage.rowcount == 0:
                        raise gemini.ReaderUnavailable()
                spans = gemini.extract_spans(note)
            except gemini.ReaderUnavailable:
                reader = "local"
                notice = "Gemini was unavailable. The local reader prepared this draft."
        return jsonify(**read_note(note, spans), reader=reader, notice=notice)

    @app.post("/api/offers")
    def post_offer():
        fields = validate(request.json)
        request_id = request.json.get("requestId")
        if not isinstance(request_id, str) or not re.fullmatch(r"[a-zA-Z0-9-]{16,64}", request_id):
            abort(400, "Supply a valid submission ID.")
        fields.update(deadline=int(time.time()) + fields.pop("minutes") * 60, owner=session["actor"])
        with transaction() as db:
            previous = db.execute("SELECT offer_id FROM submissions WHERE owner=? AND request_id=?",
                                  (fields["owner"], request_id)).fetchone()
            if previous:
                return jsonify(id=previous["offer_id"]), 200
            count = db.execute("SELECT COUNT(*) FROM offers WHERE owner=? AND state IN ('open','reserved') AND deadline>?",
                               (fields["owner"], int(time.time()))).fetchone()[0]
            if count >= 20:
                abort(429, "Your browser already has 20 active listings.")
            cursor = db.execute("""INSERT INTO offers(title,category,donor,area,pickup,notes,portions,deadline,owner)
                VALUES (:title,:category,:donor,:area,:pickup,:notes,:portions,:deadline,:owner)""", fields)
            db.execute("INSERT INTO submissions VALUES (?,?,?)", (fields["owner"], request_id, cursor.lastrowid))
        return jsonify(id=cursor.lastrowid), 201

    @app.post("/api/offers/<int:offer_id>/<action>")
    def change(offer_id, action):
        actor, now = session["actor"], int(time.time())
        if action not in {"reserve","release","collect","withdraw"}:
            abort(404)
        with transaction() as db:
            row = db.execute("SELECT * FROM offers WHERE id=?", (offer_id,)).fetchone()
            if not row:
                abort(404, "Listing could not be found.")
            if row["deadline"] <= now:
                abort(409, "The pickup window has ended.")
            required_state = "open" if action in ("reserve", "withdraw") else "reserved"
            if row["state"] != required_state:
                abort(409, "This listing has changed. Check its current status.")
            if action == "reserve":
                if row["owner"] == actor:
                    abort(403, "Choose a listing from another donor.")
                db.execute("UPDATE offers SET state='reserved',claimant=?,code=?,attempts=0,retry_at=0 WHERE id=?",
                           (actor, f"{secrets.randbelow(1000000):06d}", offer_id))
            elif action == "withdraw":
                if row["owner"] != actor:
                    abort(403, "Only the donor can withdraw this listing.")
                db.execute("UPDATE offers SET state='withdrawn' WHERE id=?", (offer_id,))
            else:
                if row["claimant"] != actor:
                    abort(403, "This pickup belongs to another volunteer.")
                if action == "release":
                    db.execute("UPDATE offers SET state='open',claimant=NULL,code='' WHERE id=?", (offer_id,))
                elif row["retry_at"] > now:
                    abort(429, "Wait one minute before trying the code again.")
                elif not secrets.compare_digest(str(request.json.get("code", "")).encode(), row["code"].encode()):
                    attempts = row["attempts"] + 1
                    db.execute("UPDATE offers SET attempts=?,retry_at=? WHERE id=?",
                               (attempts % 5, now + 60 if attempts % 5 == 0 else 0, offer_id))
                    return jsonify(error="That code did not match. Check with the donor."), 400
                else:
                    db.execute("UPDATE offers SET state='collected',collected_at=?,code='' WHERE id=?", (now, offer_id))
        return jsonify(ok=True)

    return app


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=8765)
    cli.add_argument("--db", type=Path, help="SQLite database path")
    cli.add_argument("--empty", action="store_true", help="Start a new database without example listings")
    args = cli.parse_args()
    create_app(args.db, not args.empty).run(host="127.0.0.1", port=args.port, debug=False)

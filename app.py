"""Second Serving. Run python app.py for a loopback-only demo."""
import argparse
import os
import secrets
import time
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, abort, g, jsonify, request, send_from_directory, session
from werkzeug.exceptions import HTTPException
from board import repository, service
from board.database import (
    connect_database,
    initialize_database,
    seed_samples as repository_seed,
    transaction,
)
import gemini
from rescue import AREAS, CATEGORIES, WINDOWS, read_note

ROOT = Path(__file__).resolve().parent


def create_app(database=None, demo=None):
    app = Flask(__name__, static_folder=None)
    is_vercel = bool(os.getenv("VERCEL"))
    database = database or os.getenv("DATABASE_URL") or None
    if database is None and not is_vercel:
        database = os.getenv("SECOND_SERVING_DB") or ROOT / "data" / "board.sqlite3"
    if database is not None:
        database = str(database)
        if demo is None:
            demo = os.getenv("SECOND_SERVING_DEMO", "1") == "1"
        secret = initialize_database(database, demo)
    else:
        secret = os.getenv("SECRET_KEY") or secrets.token_hex(32)
    hosts = ["localhost", "127.0.0.1"]
    for name in ("SECOND_SERVING_HOST", "VERCEL_URL", "VERCEL_BRANCH_URL",
                 "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.getenv(name)
        if host:
            hosts.append(host)
    app.config.update(SECRET_KEY=secret, TRUSTED_HOSTS=hosts,
                      MAX_CONTENT_LENGTH=8192, SESSION_COOKIE_HTTPONLY=True,
                      SESSION_COOKIE_SAMESITE="Strict",
                      SESSION_COOKIE_SECURE=os.getenv("HTTPS_ONLY") == "1" or bool(os.getenv("VERCEL")))

    def connection():
        if database is None:
            raise RuntimeError("A persistent database is required.")
        if "db" not in g:
            g.db = connect_database(database)
        return g.db

    @app.teardown_appcontext
    def close_db(error):
        if "db" in g:
            g.db.close()

    @app.before_request
    def require_database():
        if database is None and request.path.startswith("/api/"):
            return jsonify(error="Board storage is not configured. Set DATABASE_URL to a persistent PostgreSQL database in Vercel project settings, then redeploy."), 503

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

    @app.errorhandler(service.BoardError)
    def board_error(error):
        return jsonify(error=str(error)), error.status

    @app.errorhandler(Exception)
    def unexpected_error(error):
        if isinstance(error, HTTPException):
            return error
        app.logger.exception("Unhandled request error", exc_info=error)
        if request.path.startswith("/api/"):
            return jsonify(error="An unexpected server error occurred."), 500
        return "Internal Server Error", 500

    @app.get("/")
    def home():
        built_page = ROOT / "public" / "build" / "index.html"
        if built_page.is_file():
            return send_from_directory(built_page.parent, built_page.name)
        return send_from_directory(ROOT / "public", "index.html")

    @app.get("/build/<path:filename>")
    def built_assets(filename):
        return send_from_directory(ROOT / "public" / "build", filename)

    @app.get("/favicon.svg")
    def favicon():
        return send_from_directory(ROOT / "public", "favicon.svg")

    @app.get("/favicon.ico")
    def favicon_ico():
        return send_from_directory(ROOT / "public", "favicon.ico")

    @app.get("/assets/<path:filename>")
    def assets(filename):
        if filename == "index.html":
            return send_from_directory(ROOT / "public", filename)
        return send_from_directory(ROOT / "public" / "assets", filename)

    @app.get("/api/board")
    def board():
        """Return the caller's listings, available pickups, and impact totals."""
        now = int(time.time())
        offers, impact = service.board_data(connection(), session["actor"], now, repository_seed)
        return jsonify(offers=offers, impact=impact, areas=AREAS, categories=CATEGORIES, windows=WINDOWS,
                       now=now, geminiAvailable=gemini.configured())

    @app.post("/api/parse")
    def parse():
        """Parse a donor note into an evidence-backed, unpublished draft."""
        note = service.read_note_payload(request.json)
        reader = request.json.get("reader", "local")
        service.validate_reader(reader)
        spans = {}
        notice = ""
        if reader == "gemini":
            try:
                if not gemini.configured():
                    raise gemini.ReaderUnavailable()
                with transaction(connection()) as db:
                    if not service.consume_reader_quota(db, int(time.time())):
                        raise gemini.ReaderUnavailable()
                spans = gemini.extract_spans(note)
            except gemini.ReaderUnavailable:
                reader = "local"
                notice = "Gemini was unavailable. The local reader prepared this draft."
        return jsonify(**read_note(note, spans), reader=reader, notice=notice)

    @app.post("/api/offers")
    def post_offer():
        """Validate and publish an idempotent food listing."""
        with transaction(connection()) as db:
            offer_id, status = service.create_offer(
                db, request.json, session["actor"], request.json.get("requestId"), int(time.time())
            )
        return jsonify(id=offer_id), status

    @app.post("/api/offers/<int:offer_id>/<action>")
    def change(offer_id, action):
        """Apply one authorized reserve, release, collect, or withdraw action."""
        with transaction(connection()) as db:
            result = service.change_offer(
                db, offer_id, action, session["actor"],
                request.json.get("code"), int(time.time()),
            )
        if result is False:
            return jsonify(error="That code did not match. Check with the donor."), 400
        return jsonify(ok=True)

    return app


app = create_app()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=8765)
    cli.add_argument("--db", type=Path, help="SQLite database path")
    cli.add_argument("--empty", action="store_true", help="Start a new database without example listings")
    args = cli.parse_args()
    create_app(args.db, not args.empty).run(host="127.0.0.1", port=args.port, debug=False)

"""Board operations and domain validation."""
import re
import secrets

from rescue import clean_text, validate
from board import repository
from board.database import transaction


class BoardError(Exception):
    """A user-facing board error with its expected HTTP status."""

    def __init__(self, message, status):
        super().__init__(message)
        self.status = status


def board_data(db, actor, now, seed):
    """Return caller-visible listings and impact, rotating expired demo data."""
    if repository.samples_due(db, now):
        with transaction(db):
            repository.rotate_samples(db, now, seed)
    return repository.fetch_board(db, actor, now)


def read_note_payload(payload):
    """Validate and normalize the donor's food note."""
    return clean_text(payload.get("note"), "the food note", 3, 600)


def validate_reader(reader):
    """Reject unsupported parsing backends with a client error."""
    if reader not in ("local", "gemini"):
        raise BoardError("Choose a supported message reader.", 400)


def consume_reader_quota(db, now):
    """Atomically consume one cloud-reader request from the current UTC hour."""
    return repository.consume_reader_quota(db, now // 3600)


def create_offer(db, payload, actor, request_id, now):
    """Validate and persist an idempotent listing submission."""
    fields = validate(payload)
    validate_request_id(request_id)
    fields.update(deadline=now + fields.pop("minutes") * 60, owner=actor)
    db.lock("submissions:" + actor)
    existing = repository.find_submission(db, actor, request_id)
    if existing:
        return existing["offer_id"], 200
    if repository.count_active_offers(db, actor, now) >= 20:
        raise BoardError("Your browser already has 20 active listings.", 429)
    offer_id = repository.insert_offer(db, fields)
    repository.insert_submission(db, actor, request_id, offer_id)
    return offer_id, 201


def validate_request_id(request_id):
    """Validate the bounded client idempotency key."""
    if not isinstance(request_id, str) or not re.fullmatch(
        r"[a-zA-Z0-9-]{16,64}", request_id
    ):
        raise BoardError("Supply a valid submission ID.", 400)


def change_offer(db, offer_id, action, actor, code, now):
    """Authorize and apply one listing state transition."""
    validate_action(action)
    row = repository.find_offer(db, offer_id)
    validate_offer_state(row, action, actor, now)
    return apply_offer_action(db, row, action, actor, code, now)


def validate_action(action):
    """Ensure the requested action is supported."""
    if action not in {"reserve", "release", "collect", "withdraw"}:
        raise BoardError("Not found", 404)


def validate_offer_state(row, action, actor, now):
    """Check that the offer exists, is current, and allows this transition."""
    if not row:
        raise BoardError("Listing could not be found.", 404)
    if row["deadline"] <= now:
        raise BoardError("The pickup window has ended.", 409)
    required = "open" if action in ("reserve", "withdraw") else "reserved"
    if row["state"] != required:
        raise BoardError("This listing has changed. Check its current status.", 409)
    validate_actor(row, action, actor)


def validate_actor(row, action, actor):
    """Enforce donor and volunteer ownership rules."""
    if action == "reserve" and row["owner"] == actor:
        raise BoardError("Choose a listing from another donor.", 403)
    if action == "withdraw" and row["owner"] != actor:
        raise BoardError("Only the donor can withdraw this listing.", 403)
    if action in ("release", "collect") and row["claimant"] != actor:
        raise BoardError("This pickup belongs to another volunteer.", 403)


def apply_offer_action(db, row, action, actor, code, now):
    """Perform the already-authorized listing transition."""
    offer_id = row["id"]
    if action == "reserve":
        repository.reserve_offer(
            db, offer_id, actor, f"{secrets.randbelow(1000000):06d}"
        )
        return None
    if action == "withdraw":
        repository.withdraw_offer(db, offer_id)
        return None
    if action == "release":
        repository.release_offer(db, offer_id)
        return None
    return collect_reserved_offer(db, row, code, now)


def collect_reserved_offer(db, row, code, now):
    """Confirm a pickup code or record a failed attempt."""
    if row["retry_at"] > now:
        raise BoardError("Wait one minute before trying the code again.", 429)
    if not secrets.compare_digest(str(code or "").encode(), row["code"].encode()):
        update_failed_attempts(db, row, now)
        return False
    repository.collect_offer(db, row["id"], now)
    return True


def update_failed_attempts(db, row, now):
    """Track code misses and impose the existing five-attempt cooldown."""
    attempts = row["attempts"] + 1
    attempt_count = attempts % 5
    retry_at = now + 60 if attempt_count == 0 else 0
    repository.record_failed_code(db, row["id"], attempt_count, retry_at)

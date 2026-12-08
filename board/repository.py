"""Raw SQL operations for board persistence."""


def samples_due(db, now):
    """Check whether the latest demo pickup window has expired."""
    result = db.execute(
        "SELECT MAX(deadline) AS latest FROM offers WHERE sample=1"
    ).fetchone()
    return result["latest"] is not None and result["latest"] <= now


def rotate_samples(db, now, seed):
    """Rotate expired open samples while preserving reserved history."""
    db.lock("sample-rotation")
    if samples_due(db, now):
        seed(db, now)
        db.execute(
            "DELETE FROM offers WHERE sample=1 AND state='open' AND deadline<=?",
            (now,),
        )


def fetch_board(db, actor, now):
    """Fetch visible offers and aggregate verified impact totals."""
    rows = db.execute(
        """SELECT * FROM offers WHERE
           (state='open' AND deadline>?) OR owner=? OR claimant=? ORDER BY deadline,id""",
        (now, actor, actor),
    )
    offers = [format_offer(row, actor, now) for row in rows]
    return offers, fetch_impact(db)


def format_offer(row, actor, now):
    """Shape one database row for the existing board response."""
    item = {
        key: row[key]
        for key in (
            "id", "title", "category", "area", "donor", "portions",
            "deadline", "state", "notes", "sample",
        )
    }
    owner, claimant = row["owner"] == actor, row["claimant"] == actor
    if item["deadline"] <= now and item["state"] in ("open", "reserved"):
        item["state"] = "expired"
    item.update(mine=owner, claimed=claimant)
    if owner or claimant:
        item["pickup"] = row["pickup"]
        if item["state"] == "reserved" and (owner or row["sample"]):
            item["code"] = row["code"]
    return item


def fetch_impact(db):
    """Aggregate collected community and practice listings."""
    totals = db.execute(
        """SELECT sample, COUNT(*) AS rescues, SUM(portions) AS portions
           FROM offers WHERE state='collected' GROUP BY sample"""
    )
    impact = {key: {"rescues": 0, "portions": 0} for key in ("community", "sample")}
    for row in totals:
        impact["sample" if row["sample"] else "community"] = {
            "rescues": row["rescues"],
            "portions": row["portions"],
        }
    return impact


def consume_reader_quota(db, hour):
    """Atomically consume a cloud reader request if the hourly budget allows."""
    result = db.execute(
        """INSERT INTO reader_usage VALUES(1,?,1)
           ON CONFLICT(singleton) DO UPDATE SET hour=excluded.hour,
           calls=CASE WHEN hour=excluded.hour THEN calls+1 ELSE 1 END
           WHERE hour!=excluded.hour OR calls<30""",
        (hour,),
    )
    return result.rowcount != 0


def find_submission(db, owner, request_id):
    """Look up an earlier submission by its owner-scoped idempotency key."""
    return db.execute(
        "SELECT offer_id FROM submissions WHERE owner=? AND request_id=?",
        (owner, request_id),
    ).fetchone()


def count_active_offers(db, owner, now):
    """Count the owner's active, unexpired listings."""
    return db.execute(
        """SELECT COUNT(*) AS count FROM offers
           WHERE owner=? AND state IN ('open','reserved') AND deadline>?""",
        (owner, now),
    ).fetchone()["count"]


def insert_offer(db, fields):
    """Insert a listing and return its generated database identifier."""
    return db.execute(
        """INSERT INTO offers(title,category,donor,area,pickup,notes,portions,deadline,owner)
           VALUES (:title,:category,:donor,:area,:pickup,:notes,:portions,:deadline,:owner)
           RETURNING id""",
        fields,
    ).fetchone()["id"]


def insert_submission(db, owner, request_id, offer_id):
    """Persist the mapping used to deduplicate retried submissions."""
    db.execute(
        "INSERT INTO submissions VALUES (?,?,?)",
        (owner, request_id, offer_id),
    )


def find_offer(db, offer_id):
    """Fetch an offer, locking it for PostgreSQL state transitions."""
    lock = " FOR UPDATE" if db.postgres else ""
    return db.execute(
        "SELECT * FROM offers WHERE id=?" + lock, (offer_id,)
    ).fetchone()


def reserve_offer(db, offer_id, actor, code):
    """Reserve an offer for a volunteer and initialize its handover code."""
    db.execute(
        """UPDATE offers SET state='reserved',claimant=?,code=?,attempts=0,retry_at=0
           WHERE id=?""",
        (actor, code, offer_id),
    )


def withdraw_offer(db, offer_id):
    """Mark an open offer as withdrawn."""
    db.execute("UPDATE offers SET state='withdrawn' WHERE id=?", (offer_id,))


def release_offer(db, offer_id):
    """Reopen an offer after its volunteer releases the reservation."""
    db.execute(
        "UPDATE offers SET state='open',claimant=NULL,code='' WHERE id=?",
        (offer_id,),
    )


def record_failed_code(db, offer_id, attempts, retry_at):
    """Persist failed handover attempts and any active cooldown."""
    db.execute(
        "UPDATE offers SET attempts=?,retry_at=? WHERE id=?",
        (attempts, retry_at, offer_id),
    )


def collect_offer(db, offer_id, now):
    """Mark an offer collected and clear its one-time code."""
    db.execute(
        "UPDATE offers SET state='collected',collected_at=?,code='' WHERE id=?",
        (now, offer_id),
    )

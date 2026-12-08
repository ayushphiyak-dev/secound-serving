"""Database connections and schema lifecycle."""
import re
import sqlite3
import secrets
import time
from contextlib import contextmanager
from pathlib import Path

from rescue import SAMPLES

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS offers (
 id {offer_id}, title TEXT NOT NULL, category TEXT NOT NULL, donor TEXT NOT NULL,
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
 owner TEXT NOT NULL, request_id TEXT NOT NULL,
 offer_id {offer_id_type} NOT NULL REFERENCES offers(id),
 PRIMARY KEY(owner, request_id)
);
"""


class Database:
    """Translate the shared placeholder syntax for SQLite and PostgreSQL."""

    def __init__(self, connection, postgres=False):
        self.connection = connection
        self.postgres = postgres

    def execute(self, query, parameters=()):
        if self.postgres:
            query = query.replace("?", "%s")
            query = re.sub(r"(?<!:):([A-Za-z_][A-Za-z0-9_]*)", r"%(\1)s", query)
        return self.connection.execute(query, parameters)

    def lock(self, key):
        if self.postgres:
            self.execute("SELECT pg_advisory_xact_lock(hashtext(?))", (key,))

    def commit(self):
        self.connection.commit()

    def rollback(self):
        self.connection.rollback()

    def close(self):
        self.connection.close()


def connect_database(database):
    """Open a SQLite or PostgreSQL connection using the board's row format."""
    database = str(database)
    if database.startswith(("postgres://", "postgresql://")):
        import psycopg
        from psycopg.rows import dict_row

        connection = psycopg.connect(
            database, row_factory=dict_row, autocommit=True, connect_timeout=5
        )
        return Database(connection, postgres=True)
    connection = sqlite3.connect(database, timeout=5, isolation_level=None)
    connection.row_factory = sqlite3.Row
    return Database(connection)


@contextmanager
def transaction(db):
    """Run database operations atomically with the backend's locking mode."""
    db.execute("BEGIN" if db.postgres else "BEGIN IMMEDIATE")
    try:
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise


def initialize_database(database, demo):
    """Create the schema and persist the session signing secret."""
    postgres = str(database).startswith(("postgres://", "postgresql://"))
    if not postgres:
        Path(database).parent.mkdir(parents=True, exist_ok=True)
    db = connect_database(database)
    try:
        with transaction(db):
            schema = SCHEMA.format(
                offer_id="BIGSERIAL PRIMARY KEY" if postgres else "INTEGER PRIMARY KEY",
                offer_id_type="BIGINT" if postgres else "INTEGER",
            )
            execute_schema(db, schema)
            db.execute(
                """INSERT INTO settings(name,value) VALUES ('secret',?)
                   ON CONFLICT(name) DO NOTHING""",
                (secrets.token_hex(32),),
            )
            secret = db.execute(
                "SELECT value FROM settings WHERE name='secret'"
            ).fetchone()["value"]
            initialized = db.execute(
                """INSERT INTO settings(name,value) VALUES ('initialized','1')
                   ON CONFLICT(name) DO NOTHING"""
            )
            if initialized.rowcount and demo:
                seed_samples(db, int(time.time()))
        return secret
    finally:
        db.close()


def execute_schema(db, schema):
    for statement in schema.split(";"):
        if statement.strip():
            db.execute(statement)


def seed_samples(db, now):
    for title, category, area, donor, portions, minutes, pickup, notes in SAMPLES:
        db.execute(
            """INSERT INTO offers(title,category,area,donor,portions,deadline,pickup,notes,owner,sample)
               VALUES (?,?,?,?,?,?,?,?,'sample',1)""",
            (title, category, area, donor, portions, now + minutes * 60, pickup, notes),
        )

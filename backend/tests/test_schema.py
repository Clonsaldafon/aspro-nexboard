import os
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest


@pytest.fixture
def db():
    with psycopg.connect(
        host="db",
        dbname=os.environ["POSTGRES_DB"],
        user=os.environ["POSTGRES_USER"],
        password=os.getenv("POSTGRES_PASSWORD")
        or Path("/run/nexboard/password").read_text().strip(),
    ) as conn:
        yield conn
        conn.rollback()


def test_schema_present(db):
    assert db.execute("select to_regclass('task_placements')").fetchone()[0]


def test_placement_constraints(db):
    owner, a, b, x, y, t, other = (uuid4() for _ in range(7))
    db.execute(
        "insert into users(id,email_normalized,password_hash) values (%s,%s,'unused')",
        (owner, str(owner)),
    )
    for board, column, task in [(a, x, t), (b, y, other)]:
        db.execute(
            "insert into boards(id,owner_id,name) values (%s,%s,'Board')",
            (board, owner),
        )
        db.execute(
            "insert into board_columns(id,board_id,name,position) values (%s,%s,'Start',0)",
            (column, board),
        )
        db.execute(
            "insert into tasks(id,owner_id,title) values (%s,%s,'Task')", (task, owner)
        )
    insert = "insert into task_placements(task_id,board_id,column_id,position) values (%s,%s,%s,%s)"
    db.execute(insert, (t, a, x, 0))
    for values, expected in [
        ((t, a, x, 1), psycopg.errors.UniqueViolation),
        ((other, a, x, 0), psycopg.errors.UniqueViolation),
        ((other, a, y, 0), psycopg.errors.ForeignKeyViolation),
    ]:
        with pytest.raises(expected), db.transaction():
            db.execute(insert, values)
            db.execute("set constraints all immediate")

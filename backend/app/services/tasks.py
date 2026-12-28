import re
from datetime import date
from uuid import UUID

from app.db.queries import BOARD_ACCESS, TASK_ACCESS, Queries, summary
from app.realtime.events import notify
from app.services import placements
from app.services.errors import Problem, forbidden, invalid, stale


def validate_dates(start: date | None, due: date | None) -> None:
    if start and due and start > due:
        raise Problem(
            422, "validation_error", "Дата начала не может быть позже срока выполнения"
        )


async def search(
    q: Queries, scope: str, term: str, board: UUID | None, limit: int, offset: int
):
    filters = [TASK_ACCESS]
    params = {"limit": limit + 1, "offset": offset}
    if board:
        if scope == "inbox":
            raise invalid()
        await q.board(board)
        filters.append(
            "EXISTS (SELECT 1 FROM task_placements p WHERE p.task_id=t.id AND p.board_id=:b)"
        )
        params["b"] = board
    if scope == "inbox":
        filters.extend(
            [
                "t.owner_id=:actor",
                "NOT EXISTS (SELECT 1 FROM task_placements p WHERE p.task_id=t.id)",
            ]
        )
    if term:
        if "\0" in term:
            raise invalid()
        match = re.fullmatch(r"NX-(\d{1,18})", term, re.IGNORECASE)
        params["number"] = int(match[1]) if match else -1
        params["term"] = "%" + re.sub(r"([!%_])", r"!\1", term) + "%"
        filters.append("""(t.number=:number OR t.title ILIKE :term ESCAPE '!'
                        OR t.description ILIKE :term ESCAPE '!')""")
    projection = ""
    if board:
        projection = """, (SELECT to_jsonb(p) FROM task_placements p
                           WHERE p.task_id=t.id AND p.board_id=:b) AS placement"""
    rows = await q.rows(
        f"""
        SELECT t.id,t.number,t.title,t.priority,t.start_date,t.due_date,t.version {projection} FROM tasks t
        WHERE {" AND ".join(filters)}
        ORDER BY t.created_at DESC,t.id DESC LIMIT :limit OFFSET :offset
    """,
        **params,
    )
    items = [
        summary(t) | ({"placement": t["placement"]} if board else {})
        for t in rows[:limit]
    ]
    return {"items": items, "has_more": len(rows) > limit}


async def detail(q: Queries, task: UUID):
    row = await q.one(
        f"SELECT t.* FROM tasks t WHERE t.id=:t AND {TASK_ACCESS}", t=task
    )
    visible = await q.rows(
        f"""
        SELECT p.*, b.name AS board_name, b.layout_version, c.name AS column_name
        FROM task_placements p JOIN boards b ON b.id=p.board_id JOIN board_columns c ON c.id=p.column_id
        WHERE p.task_id=:t AND {BOARD_ACCESS} ORDER BY b.created_at,b.id
    """,
        t=task,
    )
    owner = row["owner_id"] == q.actor
    return dict(
        summary(row),
        description=row["description"],
        updated_at=row["updated_at"],
        can_edit=True,
        can_delete=owner,
        can_place=owner,
        placements=visible,
    )


async def create(q: Queries, fields: dict, target: dict | None):
    validate_dates(fields["start_date"], fields["due_date"])
    if target:
        board, column = target["board_id"], target["column_id"]
        await q.board(board, lock=True)
        await placements.check_column(q, board, column)
    row = await q.one(
        """
        INSERT INTO tasks(owner_id,title,description,priority,start_date,due_date)
        VALUES (:actor,:title,:description,:priority,:start_date,:due_date) RETURNING id
    """,
        **fields,
    )
    if target:
        await placements.add_new(q, row["id"], board, column)
    notify(q.db, q.actor)
    return await detail(q, row["id"])


async def update(q: Queries, task: UUID, version: int, changes: dict):
    await q.one(
        f"SELECT t.id FROM tasks t WHERE t.id=:t AND {TASK_ACCESS} FOR UPDATE", t=task
    )
    # Recheck access after waiting. Only known mutable fields may enter SQL.
    if changes.keys() & {"start_date", "due_date"}:
        current = await q.one(
            f"SELECT t.start_date,t.due_date,t.version FROM tasks t WHERE t.id=:t AND {TASK_ACCESS}",
            t=task,
        )
        if current["version"] != version:
            raise stale()
        validate_dates(
            changes.get("start_date", current["start_date"]),
            changes.get("due_date", current["due_date"]),
        )
    fields = [
        f"{k}=:{k}"
        for k in ("title", "description", "priority", "start_date", "due_date")
        if k in changes
    ]
    if not fields:
        raise invalid()
    rows = await q.rows(
        f"""
        UPDATE tasks t SET {", ".join(fields)},version=version+1,updated_at=clock_timestamp()
        WHERE t.id=:t AND t.version=:v AND {TASK_ACCESS} RETURNING t.id
    """,
        t=task,
        v=version,
        **changes,
    )
    if not rows:
        await detail(q, task)
        raise stale()
    for row in await q.rows(
        """
        SELECT owner_id AS id FROM tasks WHERE id=:t
        UNION SELECT b.owner_id FROM task_placements p JOIN boards b ON b.id=p.board_id WHERE p.task_id=:t
        UNION SELECT m.user_id FROM task_placements p JOIN board_members m ON m.board_id=p.board_id WHERE p.task_id=:t
    """,
        t=task,
    ):
        notify(q.db, row["id"])
    return await detail(q, task)


async def remove(q: Queries, task: UUID, version: int):
    row = await q.one(
        f"SELECT t.owner_id FROM tasks t WHERE t.id=:t AND {TASK_ACCESS}", t=task
    )
    if row["owner_id"] != q.actor:
        raise forbidden()
    for _ in range(3):
        # A concurrent publication may have added a board before we acquired the task.
        # Roll back the savepoint to release locks and start again in UUID order.
        point = await q.db.begin_nested()
        locked = await q.rows(
            """
            SELECT b.id FROM boards b JOIN task_placements p ON b.id=p.board_id
            WHERE p.task_id=:t ORDER BY b.id FOR UPDATE OF b
        """,
            t=task,
        )
        row = await q.one(
            "SELECT version FROM tasks WHERE id=:t AND owner_id=:actor FOR UPDATE",
            t=task,
        )
        if row["version"] != version:
            raise stale()
        locations = await q.rows(
            "SELECT board_id,column_id FROM task_placements WHERE task_id=:t ORDER BY board_id",
            t=task,
        )
        if [b["id"] for b in locked] != [p["board_id"] for p in locations]:
            await point.rollback()
            continue
        await q.execute("DELETE FROM tasks WHERE id=:t", t=task)
        for location in locations:
            await placements.compact(q, location["column_id"])
            await q.bump(location["board_id"])
        await point.commit()
        notify(q.db, q.actor)
        return
    raise stale()

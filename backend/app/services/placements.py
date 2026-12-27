from uuid import UUID

from app.db.queries import TASK_ACCESS, Queries
from app.realtime.events import notify
from app.services.errors import Problem, forbidden, missing, stale


async def check_column(q: Queries, board: UUID, column: UUID):
    await q.one(
        "SELECT id FROM board_columns WHERE board_id=:b AND id=:c", b=board, c=column
    )


async def compact(q: Queries, column: UUID):
    await q.execute(
        """
        UPDATE task_placements p SET position=o.pos
        FROM (SELECT id, row_number() OVER (ORDER BY position)-1 AS pos
              FROM task_placements WHERE column_id=:c) o
        WHERE p.id=o.id AND p.position<>o.pos
    """,
        c=column,
    )


async def insert(q: Queries, task: UUID, board: UUID, column: UUID, position: int):
    return await q.one(
        """
        INSERT INTO task_placements(task_id,board_id,column_id,position)
        VALUES (:t,:b,:c,:pos) RETURNING *
    """,
        t=task,
        b=board,
        c=column,
        pos=position,
    )


async def add_new(q: Queries, task: UUID, board: UUID, column: UUID):
    """Append a just-created task. Caller holds the board lock."""
    count = (
        await q.execute(
            "SELECT count(*) FROM task_placements WHERE column_id=:c", c=column
        )
    ).scalar_one()
    await insert(q, task, board, column, count)
    await q.bump(board)


async def arrange(
    q: Queries,
    board: UUID,
    version: int,
    *,
    placement: UUID | None = None,
    task: UUID | None = None,
    column: UUID | None = None,
    before: UUID | None = None,
):
    info = await q.board(board, lock=True)
    old = None
    if placement:
        old = await q.one(
            "SELECT * FROM task_placements WHERE board_id=:b AND id=:p",
            b=board,
            p=placement,
        )
    if column:
        await check_column(q, board, column)
    if info["layout_version"] != version:
        raise stale()
    if not old:
        await q.one(
            f"SELECT t.id FROM tasks t WHERE t.id=:t AND {TASK_ACCESS} FOR UPDATE",
            t=task,
        )
        # Membership on another board may have changed while waiting for the task.
        row = await q.one(
            f"SELECT t.owner_id FROM tasks t WHERE t.id=:t AND {TASK_ACCESS}", t=task
        )
        if row["owner_id"] != q.actor:
            raise forbidden()
        if (
            await q.execute(
                "SELECT id FROM task_placements WHERE task_id=:t AND board_id=:b",
                t=task,
                b=board,
            )
        ).first():
            raise Problem(409, "already_placed", "Задача уже на этой доске")
    if not column:
        owner = await q.one("SELECT owner_id FROM tasks WHERE id=:t", t=old["task_id"])
        notify(q.db, owner["owner_id"])
        await q.execute("DELETE FROM task_placements WHERE id=:p", p=placement)
        await compact(q, old["column_id"])
        await q.bump(board)
        return

    ids = list(
        (
            await q.execute(
                """
        SELECT id FROM task_placements WHERE column_id=:c AND id IS DISTINCT FROM CAST(:p AS uuid)
        ORDER BY position
    """,
                c=column,
                p=placement,
            )
        ).scalars()
    )
    if before and before not in ids:
        raise missing()
    pos = ids.index(before) if before else len(ids)
    if old:
        result = await q.one(
            """
            UPDATE task_placements SET column_id=:c, position=:pos WHERE id=:p RETURNING *
        """,
            c=column,
            pos=pos,
            p=placement,
        )
        if old["column_id"] != column:
            await compact(q, old["column_id"])
    else:
        result = await insert(q, task, board, column, pos)
    ids.insert(pos, result["id"])
    # Position uniqueness is deferred until commit, including swaps in one column.
    await q.execute(
        """
        UPDATE task_placements p SET position=o.n-1
        FROM unnest(CAST(:ids AS uuid[])) WITH ORDINALITY AS o(id,n)
        WHERE p.id=o.id AND p.position<>o.n-1
    """,
        ids=ids,
    )
    return {"placement": result, "layout_version": await q.bump(board)}

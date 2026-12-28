from uuid import UUID

from app.db.queries import BOARD_ACCESS, Queries, summary
from app.realtime.events import notify
from app.services.errors import Problem, missing


async def list_boards(q: Queries):
    return await q.rows(f"""
        SELECT b.id,b.name,b.layout_version,
               EXISTS (SELECT 1 FROM board_members WHERE board_id=b.id) AS is_shared,
               CASE WHEN b.owner_id=:actor THEN 'owner' ELSE 'member' END AS role
        FROM boards b WHERE {BOARD_ACCESS} ORDER BY b.created_at,b.id
    """)


async def layout(q: Queries, board: UUID):
    info = await q.board(board)
    columns = await q.rows(
        """
        SELECT id,name,position,color_index FROM board_columns WHERE board_id=:b ORDER BY position
    """,
        b=board,
    )
    return dict(info, columns=columns)


async def snapshot(q: Queries, board: UUID, *, discussions: bool = True):
    info = await layout(q, board)
    by_id = {col["id"]: dict(col, cards=[]) for col in info["columns"]}
    for row in await q.rows(
        f"""
        SELECT p.id AS pid,p.column_id,p.position,t.id,t.title,t.number,t.priority,t.start_date,t.due_date,t.version,
               CASE WHEN :discussions THEN (SELECT count(*) FROM comments c WHERE c.placement_id=p.id) END AS comment_count,
               (SELECT count(*) FROM task_placements other
                JOIN boards b ON b.id=other.board_id
                WHERE other.task_id=t.id AND {BOARD_ACCESS}) AS visible_board_count
        FROM task_placements p JOIN tasks t ON t.id=p.task_id
        WHERE p.board_id=:b ORDER BY p.column_id,p.position
    """,
        b=board,
        discussions=discussions,
    ):
        placement = {
            "id": row["pid"],
            "board_id": board,
            "column_id": row["column_id"],
            "task_id": row["id"],
            "position": row["position"],
        }
        by_id[row["column_id"]]["cards"].append(
            {
                "task": summary(row),
                "placement": placement,
                "visible_board_count": row["visible_board_count"],
                "comment_count": row["comment_count"],
            }
        )
    return dict(info, columns=list(by_id.values()))


async def create(q: Queries, name: str):
    board = (
        await q.one(
            "INSERT INTO boards(owner_id,name) VALUES (:actor,:name) RETURNING id",
            name=name,
        )
    )["id"]
    await q.execute(
        """
        INSERT INTO board_columns(board_id,name,position,color_index)
        VALUES (:b,'К выполнению',0,0),(:b,'В работе',1,1),(:b,'Готово',2,2)
    """,
        b=board,
    )
    notify(q.db, q.actor)
    return await snapshot(q, board)


async def change(q: Queries, board: UUID, version: int, name: str | None):
    await q.board(board, lock=True, owner=True, version=version)
    if name is None:
        await q.notify_board(board)
        for row in await q.rows(
            """
            SELECT DISTINCT t.owner_id FROM task_placements p JOIN tasks t ON t.id=p.task_id
            WHERE p.board_id=:b
        """,
            b=board,
        ):
            notify(q.db, row["owner_id"])
        await q.execute("DELETE FROM boards WHERE id=:b", b=board)
        return
    await q.execute("UPDATE boards SET name=:name WHERE id=:b", b=board, name=name)
    await q.bump(board)
    return await snapshot(q, board)


async def column(
    q: Queries, board: UUID, version: int, column_id: UUID | None, changes: dict | None
):
    await q.board(board, lock=True, owner=True, version=version)
    ids = list(
        (
            await q.execute(
                "SELECT id FROM board_columns WHERE board_id=:b ORDER BY position",
                b=board,
            )
        ).scalars()
    )
    if column_id is not None and column_id not in ids:
        raise missing()
    if changes is None:
        if len(ids) == 1:
            raise Problem(409, "last_column", "Нельзя удалить последнюю колонку")
        if (
            await q.execute(
                "SELECT 1 FROM task_placements WHERE column_id=:c LIMIT 1", c=column_id
            )
        ).first():
            raise Problem(409, "column_not_empty", "Сначала переместите задачи")
        await q.execute("DELETE FROM board_columns WHERE id=:c", c=column_id)
        ids.remove(column_id)
    elif column_id is None:
        await q.execute(
            """
            INSERT INTO board_columns(board_id,name,position,color_index)
            SELECT :b,:name,:pos,palette.color
            FROM generate_series(0,3) AS palette(color)
            LEFT JOIN board_columns c ON c.board_id=:b AND c.color_index=palette.color
            GROUP BY palette.color ORDER BY count(c.id),palette.color LIMIT 1
            """,
            b=board,
            name=changes["name"],
            pos=len(ids),
        )
    else:
        if "name" in changes:
            await q.execute(
                "UPDATE board_columns SET name=:name WHERE id=:c",
                name=changes["name"],
                c=column_id,
            )
        if "before_column_id" in changes:
            anchor = changes["before_column_id"]
            ids.remove(column_id)
            if anchor and anchor not in ids:
                raise missing()
            ids.insert(ids.index(anchor) if anchor else len(ids), column_id)
    if changes is None or "before_column_id" in changes:
        await q.execute(
            """
            UPDATE board_columns c SET position=o.n-1
            FROM unnest(CAST(:ids AS uuid[])) WITH ORDINALITY AS o(id,n) WHERE c.id=o.id
        """,
            ids=ids,
        )
    await q.bump(board)
    if changes is not None:
        return await snapshot(q, board)


async def members(q: Queries, board: UUID):
    await q.board(board)
    return await q.rows(
        """
        SELECT u.id, u.email_normalized AS email, membership.role
        FROM (
            SELECT owner_id AS id,'owner' AS role FROM boards WHERE id=:b
            UNION ALL SELECT user_id,'member' FROM board_members WHERE board_id=:b
        ) membership JOIN users u ON u.id=membership.id
        ORDER BY membership.role DESC, u.email_normalized
    """,
        b=board,
    )


async def invite(q: Queries, board: UUID, email: str):
    await q.board(board, lock=True, owner=True)
    rows = await q.rows(
        """
        INSERT INTO board_members(board_id,user_id)
        SELECT :b,id FROM users WHERE email_normalized=:email AND id<>:actor
        ON CONFLICT DO NOTHING RETURNING user_id AS id,'member' AS role
    """,
        b=board,
        email=email,
    )
    if not rows:
        raise Problem(422, "invite_failed", "Проверьте почту и список участников")
    await q.notify_board(board)
    return {**rows[0], "email": email}


async def revoke(q: Queries, board: UUID, user: UUID):
    await q.board(board, lock=True, owner=True)
    await q.one(
        "DELETE FROM board_members WHERE board_id=:b AND user_id=:u RETURNING user_id",
        b=board,
        u=user,
    )
    await q.notify_board(board)
    notify(q.db, user, "reset")

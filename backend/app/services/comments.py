from uuid import UUID

from app.db.queries import Queries
from app.services.errors import forbidden, stale


async def require_thread(q: Queries, board: UUID, placement: UUID, *, write: bool):
    # Membership and placement lifetime changes use this same board lock.
    await q.board(board, lock=write)
    await q.one(
        "SELECT id FROM task_placements WHERE board_id=:b AND id=:p",
        b=board,
        p=placement,
    )


READ = """
    SELECT c.id,c.body,c.created_at,c.updated_at,c.version,c.author_id=:actor AS can_edit,
        CASE WHEN b.owner_id=c.author_id OR EXISTS (
            SELECT 1 FROM board_members m WHERE m.board_id=b.id AND m.user_id=c.author_id
        ) THEN u.email_normalized ELSE 'Бывший участник' END AS author
    FROM comments c JOIN users u ON u.id=c.author_id
    JOIN task_placements p ON p.id=c.placement_id JOIN boards b ON b.id=p.board_id
    WHERE c.placement_id=:p AND b.id=:b
"""


async def discussion(q: Queries, board: UUID, placement: UUID, before: UUID | None):
    await require_thread(q, board, placement, write=False)
    query = READ
    params = {"b": board, "p": placement}
    if before:
        anchor = await q.one(
            "SELECT created_at FROM comments WHERE id=:id AND placement_id=:p",
            id=before,
            p=placement,
        )
        params.update(at=anchor["created_at"], before=before)
        query += " AND (c.created_at,c.id)<(:at,:before)"
    page = await q.rows(
        query + " ORDER BY c.created_at DESC,c.id DESC LIMIT 50", **params
    )
    return page[::-1]


async def create(q: Queries, board: UUID, placement: UUID, body: str):
    await require_thread(q, board, placement, write=True)
    comment = await q.one(
        """
        INSERT INTO comments(placement_id,author_id,body) VALUES (:p,:actor,:body) RETURNING id
    """,
        p=placement,
        body=body,
    )
    await q.notify_board(board)
    return await q.one(READ + " AND c.id=:id", b=board, p=placement, id=comment["id"])


async def change(
    q: Queries,
    board: UUID,
    placement: UUID,
    comment: UUID,
    version: int,
    body: str | None,
):
    await require_thread(q, board, placement, write=True)
    row = await q.one(
        """
        SELECT author_id,version FROM comments WHERE placement_id=:p AND id=:id FOR UPDATE
    """,
        p=placement,
        id=comment,
    )
    if row["author_id"] != q.actor:
        raise forbidden()
    if row["version"] != version:
        raise stale()
    if body is None:
        await q.execute(
            "DELETE FROM comments WHERE id=:id AND author_id=:actor", id=comment
        )
        await q.notify_board(board)
        return None
    await q.execute(
        """
        UPDATE comments SET body=:body,updated_at=now(),version=version+1
        WHERE id=:id AND author_id=:actor
    """,
        id=comment,
        body=body,
    )
    await q.notify_board(board)
    return await q.one(READ + " AND c.id=:id", b=board, p=placement, id=comment)

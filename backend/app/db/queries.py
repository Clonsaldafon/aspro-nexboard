from uuid import UUID

from app.realtime.events import notify
from app.services.errors import forbidden, missing, stale
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

BOARD_ACCESS = """(b.owner_id=:actor OR EXISTS (
    SELECT 1 FROM board_members m WHERE m.board_id=b.id AND m.user_id=:actor
))"""
TASK_ACCESS = f"""(t.owner_id=:actor OR EXISTS (
    SELECT 1 FROM task_placements p JOIN boards b ON b.id=p.board_id
    WHERE p.task_id=t.id AND {BOARD_ACCESS}
))"""


class Queries:
    """Request-local queries. Actor always comes from authentication, never JSON."""

    def __init__(self, db: AsyncSession, actor: UUID):
        self.db = db
        self.actor = actor

    async def execute(self, sql: str, **params):
        return await self.db.execute(text(sql), {**params, "actor": self.actor})

    async def rows(self, sql: str, **params):
        return [dict(row) for row in (await self.execute(sql, **params)).mappings()]

    async def one(self, sql: str, **params):
        row = (await self.execute(sql, **params)).mappings().one_or_none()
        if not row:
            raise missing()
        return dict(row)

    async def board(self, board: UUID, *, lock=False, owner=False, version=None):
        if lock:
            # Membership may change while waiting. Check again in a new statement.
            await self.one(
                f"SELECT b.id FROM boards b WHERE b.id=:b AND {BOARD_ACCESS} FOR UPDATE",
                b=board,
            )
        row = await self.one(
            f"""
            SELECT b.id,b.name,b.layout_version,
                EXISTS (SELECT 1 FROM board_members WHERE board_id=b.id) AS is_shared,
                CASE WHEN b.owner_id=:actor THEN 'owner' ELSE 'member' END AS role
            FROM boards b WHERE b.id=:b AND {BOARD_ACCESS}
        """,
            b=board,
        )
        if owner and row["role"] != "owner":
            raise forbidden()
        if version is not None and version != row["layout_version"]:
            raise stale()
        return row

    async def notify_board(self, board: UUID):
        for row in await self.rows(
            """
            SELECT owner_id AS id FROM boards WHERE id=:b
            UNION SELECT user_id FROM board_members WHERE board_id=:b
        """,
            b=board,
        ):
            notify(self.db, row["id"])

    async def bump(self, board: UUID):
        await self.notify_board(board)
        return (
            await self.execute(
                """
            UPDATE boards SET layout_version=layout_version+1 WHERE id=:b
            RETURNING layout_version
        """,
                b=board,
            )
        ).scalar_one()


def summary(row):
    return {
        **{
            k: row[k]
            for k in ("id", "title", "priority", "start_date", "due_date", "version")
        },
        "key": f"NX-{row['number']:03d}",
    }

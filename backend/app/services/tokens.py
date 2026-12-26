import re
import secrets
from uuid import UUID

from app.db.queries import Queries
from app.services.auth import digest
from app.services.errors import Problem
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

METADATA = "id,name,prefix,created_at,expires_at,revoked_at"


async def identify(db: AsyncSession, headers):
    values = headers.getlist("authorization")
    match = (
        re.fullmatch(r"(?i:Bearer) (nb_[a-zA-Z0-9_-]{43})", values[0])
        if len(values) == 1
        else None
    )
    if match:
        result = await db.execute(
            text("""
            SELECT u.id,u.email_normalized AS email
            FROM personal_access_tokens p JOIN users u ON u.id=p.user_id
            WHERE p.secret_hash=:digest AND p.revoked_at IS NULL AND p.expires_at>now()
        """),
            {"digest": digest(match[1])},
        )
        if row := result.mappings().first():
            return dict(row)
    raise Problem(401, "invalid_token", "Токен недействителен или истёк")


async def issue(q: Queries, name: str):
    secret = "nb_" + secrets.token_urlsafe(32)
    metadata = await q.one(
        f"""
        INSERT INTO personal_access_tokens(user_id,name,prefix,secret_hash,expires_at)
        VALUES (:actor,:name,:prefix,:digest,now()+interval '30 days')
        RETURNING {METADATA}
    """,
        name=name,
        prefix=secret[:10],
        digest=digest(secret),
    )
    return {**metadata, "secret": secret}


async def list_owned(q: Queries):
    return await q.rows(f"""
        SELECT {METADATA} FROM personal_access_tokens
        WHERE user_id=:actor ORDER BY created_at DESC
    """)


async def revoke(q: Queries, token_id: UUID):
    await q.one(
        """
        UPDATE personal_access_tokens SET revoked_at=coalesce(revoked_at,now())
        WHERE id=:id AND user_id=:actor RETURNING id
    """,
        id=token_id,
    )

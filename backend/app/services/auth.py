import asyncio
import hashlib
import secrets
from uuid import UUID

from app.services.errors import Problem
from pwdlib import PasswordHash
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

passwords = PasswordHash.recommended()
dummy = passwords.hash(secrets.token_urlsafe())
capacity = asyncio.Semaphore(4)
MOBILE = "mobile:"


def digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


async def identify(db: AsyncSession, secret: str):
    row = (
        (
            await db.execute(
                text("""
        SELECT u.id, u.email_normalized AS email
        FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.secret_hash=:hash AND s.expires_at > now()
    """),
                {"hash": digest(secret)},
            )
        )
        .mappings()
        .first()
    )
    if not row:
        raise Problem(401, "unauthorized", "Войдите в систему")
    return row


async def authenticate(
    db: AsyncSession, email: str, password: str, register: bool, *, mobile: bool = False
):
    async with capacity:
        if register:
            hashed = await asyncio.to_thread(passwords.hash, password)
            user_id = await db.scalar(
                text("""
                INSERT INTO users(email_normalized,password_hash)
                VALUES (:email,:hashed) ON CONFLICT DO NOTHING RETURNING id
            """),
                {"email": email, "hashed": hashed},
            )
            if not user_id:
                raise Problem(409, "email_taken", "Эта почта уже зарегистрирована")
        else:
            user = (
                await db.execute(
                    text("""
                SELECT id,password_hash FROM users WHERE email_normalized=:email
            """),
                    {"email": email},
                )
            ).first()
            valid = await asyncio.to_thread(
                passwords.verify, password, user.password_hash if user else dummy
            )
            if not valid or not user:
                raise Problem(401, "invalid_credentials", "Неверная почта или пароль")
            user_id = user.id
    secret = secrets.token_urlsafe(32)
    await db.execute(
        text("""
        INSERT INTO sessions(user_id,secret_hash,expires_at)
        VALUES (:id,:hash,now()+interval '7 days')
    """),
        {"id": user_id, "hash": digest(MOBILE + secret if mobile else secret)},
    )
    return {"id": user_id, "email": email}, secret


async def logout(db: AsyncSession, user_id: UUID, secret: str):
    await db.execute(
        text("DELETE FROM sessions WHERE user_id=:id AND secret_hash=:hash"),
        {"id": user_id, "hash": digest(secret)},
    )

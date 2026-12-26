from collections import defaultdict, deque
from time import monotonic
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from fastapi.security import APIKeyCookie
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.config import settings
from app.db.session import sessions
from app.services import auth
from app.services.errors import Problem

secure = settings.public_origin.startswith("https://")
cookie = "__Host-nb" if secure else "nb_local"
attempts = defaultdict(deque)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*", mode="before")
    @classmethod
    def no_nul(cls, value):
        if isinstance(value, str) and "\0" in value:
            raise ValueError()
        return value


class Email(Input):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize(cls, value):
        if not isinstance(value, str) or "<" in value:
            raise ValueError()
        return value.strip().lower()


class User(BaseModel):
    id: UUID
    email: str


async def transaction():
    async with sessions.begin() as db:
        yield db


Db = Annotated[AsyncSession, Depends(transaction, scope="function")]
Secret = Annotated[str | None, Depends(APIKeyCookie(name=cookie, auto_error=False))]


async def current(db: Db, secret: Secret):
    return User.model_validate(await auth.identify(db, secret or ""))


Actor = Annotated[User, Depends(current)]


def throttle(request: Request):
    key = (
        request.headers.get("X-Real-IP", request.client.host),
        request.scope["route"].path,
    )
    now = monotonic()
    queue = attempts[key]
    while queue and queue[0] <= now - 60:
        queue.popleft()
    if len(queue) >= 30:
        raise Problem(429, "rate_limited", "Подождите минуту и попробуйте снова")
    queue.append(now)

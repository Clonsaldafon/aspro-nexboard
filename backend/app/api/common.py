from collections import defaultdict, deque
from re import fullmatch
from time import monotonic
from typing import Annotated
from uuid import UUID

from app.db.config import settings
from app.db.queries import Queries
from app.db.session import sessions
from app.realtime.events import publish
from app.services import auth, tokens
from app.services.errors import Problem, forbidden
from fastapi import Depends, Header, Request
from fastapi.security import (
    APIKeyCookie,
    APIKeyHeader,
    HTTPAuthorizationCredentials,
    HTTPBearer,
)
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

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


async def transaction(request: Request):
    async with sessions.begin() as db:
        if request.method == "GET":
            await db.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            )
        yield db
    publish(db)


Db = Annotated[AsyncSession, Depends(transaction, scope="function")]


def session_secret(
    request: Request,
    web: Annotated[str | None, Depends(APIKeyCookie(name=cookie, auto_error=False))],
    header: Annotated[
        str | None,
        Depends(
            APIKeyHeader(
                name="Authorization",
                scheme_name="MobileSession",
                auto_error=False,
                description="Mobile <token> из /mobile/login или /mobile/register",
            )
        ),
    ],
):
    # The internal domain separator must never be accepted from the cookie jar.
    if web and web.startswith(auth.MOBILE):
        raise Problem(401, "unauthorized", "Ошибка авторизации")
    if header and header.lower().startswith("mobile "):
        token = header[7:]
        if (
            cookie in request.cookies
            or len(request.headers.getlist("authorization")) != 1
            or not fullmatch(r"[a-zA-Z0-9_-]{43}", token)
        ):
            raise Problem(401, "unauthorized", "Ошибка авторизации")
        return auth.MOBILE + token
    return web


Secret = Annotated[str | None, Depends(session_secret)]


def is_mobile(secret: str | None) -> bool:
    return bool(secret and secret.startswith(auth.MOBILE))


async def current(request: Request, db: Db, secret: Secret):
    if "authorization" in request.headers and not is_mobile(secret):
        await tokens.identify(db, request.headers)
        raise forbidden()
    return User.model_validate(await auth.identify(db, secret or ""))


Actor = Annotated[User, Depends(current)]


async def public_actor(
    request: Request,
    db: Db,
    secret: Secret,
    bearer: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(HTTPBearer(auto_error=False, scheme_name="PersonalAccessToken")),
    ],
):
    if "authorization" in request.headers and not is_mobile(secret):
        return User.model_validate(await tokens.identify(db, request.headers))
    return await current(request, db, secret)


PublicActor = Annotated[User, Depends(public_actor)]


async def public_store(db: Db, actor: PublicActor):
    return Queries(db, actor.id)


PublicStore = Annotated[Queries, Depends(public_store)]


async def store(db: Db, actor: Actor):
    return Queries(db, actor.id)


def version(if_match: Annotated[str, Header(pattern=r'^"[1-9][0-9]{0,18}"$')]):
    return int(if_match[1:-1])


Store = Annotated[Queries, Depends(store)]
Version = Annotated[int, Depends(version)]


async def throttle(request: Request):
    # No await between pruning, checking and recording on the API event loop.
    key = (
        request.headers.get("X-Real-IP", request.client.host),
        request.scope["route"].path.replace("/mobile/", "/auth/"),
    )
    now = monotonic()
    queue = attempts[key]
    while queue and queue[0] <= now - 60:
        queue.popleft()
    if len(queue) >= 30:
        raise Problem(429, "rate_limited", "Подождите минуту и попробуйте снова")
    queue.append(now)

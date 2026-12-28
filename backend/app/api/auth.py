from app.api.common import (
    Actor,
    Db,
    Email,
    PublicActor,
    Secret,
    User,
    cookie,
    is_mobile,
    secure,
    throttle,
)
from app.realtime import events
from app.services import auth
from fastapi import APIRouter, Depends, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, SecretStr

router = APIRouter()


class Credentials(Email):
    password: SecretStr = Field(min_length=8, max_length=256)


class MobileSession(BaseModel):
    user: User
    token: str


async def mobile_enter(data: Credentials, db: Db, *, register: bool):
    user, token = await auth.authenticate(
        db, data.email, data.password.get_secret_value(), register, mobile=True
    )
    return {"user": user, "token": token}


@router.post("/mobile/register", status_code=201, dependencies=[Depends(throttle)])
async def mobile_register(data: Credentials, db: Db) -> MobileSession:
    return await mobile_enter(data, db, register=True)


@router.post("/mobile/login", dependencies=[Depends(throttle)])
async def mobile_login(data: Credentials, db: Db) -> MobileSession:
    return await mobile_enter(data, db, register=False)


async def enter(data: Credentials, db: Db, response: Response, *, register: bool):
    user, secret = await auth.authenticate(
        db, data.email, data.password.get_secret_value(), register
    )
    response.set_cookie(
        cookie, secret, max_age=604800, httponly=True, secure=secure, samesite="lax"
    )
    return user


@router.post("/auth/register", status_code=201, dependencies=[Depends(throttle)])
async def register(data: Credentials, db: Db, response: Response) -> User:
    return await enter(data, db, response, register=True)


@router.post("/auth/login", dependencies=[Depends(throttle)])
async def login(data: Credentials, db: Db, response: Response) -> User:
    return await enter(data, db, response, register=False)


@router.post("/auth/logout", status_code=204)
async def logout(db: Db, actor: Actor, secret: Secret, response: Response):
    await auth.logout(db, actor.id, secret)
    db.info["logout"] = auth.digest(secret)
    events.notify(db, actor.id)
    if not is_mobile(secret):
        response.delete_cookie(cookie, secure=secure, httponly=True)


@router.get("/me")
async def me(actor: PublicActor) -> User:
    return actor


@router.get("/events", response_class=StreamingResponse)
async def subscribe(actor: Actor, secret: Secret):
    return StreamingResponse(
        events.stream(actor.id, secret, auth.digest(secret)),
        media_type="text/event-stream",
    )

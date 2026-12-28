from uuid import UUID

from app.api.common import (
    Email,
    PublicStore,
    Secret,
    Store,
    Version,
    is_mobile,
    throttle,
)
from app.api.schemas import Board, BoardSnapshot, ColumnPatch, Member, Named
from app.services import boards
from fastapi import APIRouter, Depends, Request

router = APIRouter(prefix="/boards")


@router.get("")
async def index(q: PublicStore) -> list[Board]:
    return await boards.list_boards(q)


@router.post("", status_code=201)
async def create(q: Store, data: Named) -> BoardSnapshot:
    return await boards.create(q, data.name)


@router.get("/{b}")
async def snapshot(
    q: PublicStore, b: UUID, request: Request, secret: Secret
) -> BoardSnapshot:
    return await boards.snapshot(
        q, b, discussions=is_mobile(secret) or "authorization" not in request.headers
    )


@router.patch("/{b}")
async def rename(q: Store, b: UUID, data: Named, version: Version) -> BoardSnapshot:
    return await boards.change(q, b, version, data.name)


@router.delete("/{b}", status_code=204)
async def remove(q: Store, b: UUID, version: Version):
    await boards.change(q, b, version, None)


@router.post("/{b}/columns", status_code=201)
async def add_column(q: Store, b: UUID, data: Named, version: Version) -> BoardSnapshot:
    return await boards.column(q, b, version, None, data.model_dump())


@router.patch("/{b}/columns/{c}")
async def edit_column(
    q: Store, b: UUID, c: UUID, data: ColumnPatch, version: Version
) -> BoardSnapshot:
    return await boards.column(q, b, version, c, data.model_dump(exclude_unset=True))


@router.delete("/{b}/columns/{c}", status_code=204)
async def remove_column(q: Store, b: UUID, c: UUID, version: Version):
    await boards.column(q, b, version, c, None)


@router.get("/{b}/members")
async def members(q: Store, b: UUID) -> list[Member]:
    return await boards.members(q, b)


@router.post("/{b}/members", status_code=201, dependencies=[Depends(throttle)])
async def invite(q: Store, b: UUID, data: Email) -> Member:
    return await boards.invite(q, b, data.email)


@router.delete("/{b}/members/{u}", status_code=204)
async def revoke(q: Store, b: UUID, u: UUID):
    await boards.revoke(q, b, u)

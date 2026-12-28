from datetime import datetime
from typing import Annotated
from uuid import UUID

from app.api.common import Input, Store, Version
from app.services import comments
from fastapi import APIRouter
from pydantic import BaseModel, Field, StringConstraints

router = APIRouter(
    prefix="/boards/{b}/placements/{p}/comments",
    tags=["Обсуждения размещений · пользовательская сессия"],
)


class Message(Input):
    body: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
    ]


class Revision(Message):
    version: int = Field(gt=0)


class Comment(BaseModel):
    id: UUID
    body: str
    author: str
    can_edit: bool
    created_at: datetime
    updated_at: datetime | None
    version: int


@router.get("")
async def discussion(
    q: Store, b: UUID, p: UUID, before: UUID | None = None
) -> list[Comment]:
    """До 50 последних комментариев в хронологическом порядке. before — ID самого раннего на странице."""
    return await comments.discussion(q, b, p, before)


@router.post("", status_code=201)
async def create_comment(q: Store, b: UUID, p: UUID, data: Message) -> Comment:
    return await comments.create(q, b, p, data.body)


@router.patch("/{comment}")
async def edit_comment(
    q: Store, b: UUID, p: UUID, comment: UUID, data: Revision
) -> Comment:
    return await comments.change(q, b, p, comment, data.version, data.body)


@router.delete("/{comment}", status_code=204)
async def delete_comment(q: Store, b: UUID, p: UUID, comment: UUID, version: Version):
    await comments.change(q, b, p, comment, version, None)

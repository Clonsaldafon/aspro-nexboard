from datetime import datetime
from uuid import UUID

from app.api.common import Store
from app.api.schemas import Named
from app.services import tokens
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/tokens", tags=["Личные токены · только веб-сессия"])


class Token(BaseModel):
    id: UUID
    name: str
    prefix: str
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None


class IssuedToken(Token):
    secret: str


@router.get("")
async def list_owned(q: Store) -> list[Token]:
    return await tokens.list_owned(q)


@router.post("", status_code=201)
async def issue(q: Store, data: Named) -> IssuedToken:
    """Сохраните secret сразу. Повторно получить значение нельзя. Срок — 30 дней."""
    return await tokens.issue(q, data.name)


@router.delete("/{token_id}", status_code=204)
async def revoke(q: Store, token_id: UUID):
    await tokens.revoke(q, token_id)

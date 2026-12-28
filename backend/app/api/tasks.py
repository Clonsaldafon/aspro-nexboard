from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from app.api.common import Input, Version
from app.api.common import PublicStore as Store
from app.api.schemas import Placement, Priority, TaskDetail, TaskSummary
from app.services import placements, tasks
from fastapi import APIRouter, Query
from pydantic import (
    BaseModel,
    BeforeValidator,
    Field,
    StringConstraints,
    model_validator,
)

router = APIRouter()
Title = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)
]
Description = Annotated[str, Field(max_length=20000)]


def calendar_date(value):
    if type(value) is date:
        return value
    if isinstance(value, str):
        parsed = date.fromisoformat(value)
        if parsed.isoformat() == value:
            return parsed
    raise ValueError("Ожидается YYYY-MM-DD")


DueDate = Annotated[date, BeforeValidator(calendar_date)]


class Target(Input):
    board_id: UUID
    column_id: UUID


class NewTask(Input):
    title: Title
    description: Description = ""
    priority: Priority = "normal"
    start_date: DueDate | None = None
    due_date: DueDate | None = None
    placement: Target | None = None


class TaskPatch(Input):
    version: int = Field(gt=0)
    title: Title | None = None
    description: Description | None = None
    priority: Priority | None = None
    start_date: DueDate | None = None
    due_date: DueDate | None = None

    @model_validator(mode="after")
    def reject_nulls(self):
        if any(
            getattr(self, k) is None
            for k in self.model_fields_set - {"due_date", "start_date"}
        ):
            raise ValueError()
        return self


class TaskPage(BaseModel):
    items: list[TaskSummary]
    has_more: bool


class Move(Input):
    layout_version: int = Field(gt=0)
    column_id: UUID
    before_placement_id: UUID | None


class Publish(Move):
    task_id: UUID
    before_placement_id: UUID | None = None


class Placed(BaseModel):
    placement: Placement
    layout_version: int


@router.get("/tasks")
async def search(
    store: Store,
    scope: Literal["all", "inbox"] = "all",
    q: str = Query("", max_length=240),
    board_id: UUID | None = None,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=2147483647),
) -> TaskPage:
    return await tasks.search(store, scope, q.strip(), board_id, limit, offset)


@router.post("/tasks", status_code=201)
async def create(q: Store, data: NewTask) -> TaskDetail:
    fields = data.model_dump()
    target = fields.pop("placement")
    return await tasks.create(q, fields, target)


@router.get("/tasks/{t}")
async def detail(q: Store, t: UUID) -> TaskDetail:
    return await tasks.detail(q, t)


@router.patch("/tasks/{t}")
async def update(q: Store, t: UUID, data: TaskPatch) -> TaskDetail:
    return await tasks.update(
        q, t, data.version, data.model_dump(exclude_unset=True, exclude={"version"})
    )


@router.delete("/tasks/{t}", status_code=204)
async def delete(q: Store, t: UUID, version: Version):
    await tasks.remove(q, t, version)


@router.post("/boards/{b}/placements", status_code=201)
async def publish(q: Store, b: UUID, data: Publish) -> Placed:
    return await placements.arrange(
        q,
        b,
        data.layout_version,
        task=data.task_id,
        column=data.column_id,
        before=data.before_placement_id,
    )


@router.patch("/boards/{b}/placements/{p}")
async def move(q: Store, b: UUID, p: UUID, data: Move) -> Placed:
    return await placements.arrange(
        q,
        b,
        data.layout_version,
        placement=p,
        column=data.column_id,
        before=data.before_placement_id,
    )


@router.delete("/boards/{b}/placements/{p}", status_code=204)
async def detach(q: Store, b: UUID, p: UUID, version: Version):
    await placements.arrange(q, b, version, placement=p)

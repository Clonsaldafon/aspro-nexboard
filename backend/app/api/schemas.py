from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from app.api.common import Input
from pydantic import BaseModel, Field, StringConstraints, model_validator

Priority = Literal["low", "normal", "high"]
Role = Literal["owner", "member"]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]


class Named(Input):
    name: Name


class ColumnPatch(Input):
    name: Name | None = None
    before_column_id: UUID | None = None

    @model_validator(mode="after")
    def check_fields(self):
        if not self.model_fields_set or (
            "name" in self.model_fields_set and self.name is None
        ):
            raise ValueError()
        return self


class Member(BaseModel):
    id: UUID
    role: Role
    email: str


class Placement(BaseModel):
    id: UUID
    task_id: UUID
    board_id: UUID
    column_id: UUID
    position: int


class TaskSummary(BaseModel):
    id: UUID
    key: str
    title: str
    priority: Priority
    start_date: date | None
    due_date: date | None
    version: int


class Location(Placement):
    board_name: str
    column_name: str
    layout_version: int


class TaskDetail(TaskSummary):
    description: str
    updated_at: datetime
    can_edit: bool
    can_place: bool
    can_delete: bool
    placements: list[Location]


class Card(BaseModel):
    placement: Placement
    task: TaskSummary
    visible_board_count: int
    comment_count: int | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class Column(BaseModel):
    id: UUID
    name: str
    position: int
    color_index: int
    cards: list[Card]


class Board(BaseModel):
    id: UUID
    name: str
    role: Role
    is_shared: bool
    layout_version: int


class BoardSnapshot(Board):
    columns: list[Column]

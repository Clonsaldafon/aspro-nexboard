import asyncio
from collections import defaultdict
from uuid import UUID

from app.db.session import sessions
from app.services.auth import identify
from app.services.errors import Problem
from sqlalchemy.ext.asyncio import AsyncSession

listeners: dict[UUID, dict[asyncio.Queue, str]] = defaultdict(dict)


def notify(db: AsyncSession, user: UUID, event: str = "invalidate"):
    pending = db.info.setdefault("events", {})
    if pending.get(user) != "reset":
        pending[user] = event


def publish(db: AsyncSession):
    for user, event in db.info.get("events", {}).items():
        for queue, session in listeners.get(user, {}).items():
            signal = "close" if session == db.info.get("logout") else event
            if queue.full():
                while not queue.empty():
                    queue.get_nowait()
                if signal != "close":
                    signal = "reset"
            queue.put_nowait(signal)


async def stream(user: UUID, secret: str, session_hash: str):
    queue = asyncio.Queue(maxsize=32)
    listeners[user][queue] = session_hash
    try:
        yield "event: ready\ndata: {}\n\n"
        while True:
            try:
                signal = await asyncio.wait_for(queue.get(), timeout=15)
            except TimeoutError:
                signal = None
            if signal == "close":
                yield "event: reset\ndata: {}\n\n"
                return
            # Validate before every delivery, including on a continuously busy stream.
            try:
                async with sessions() as db:
                    await identify(db, secret)
            except Problem:
                yield "event: reset\ndata: {}\n\n"
                return
            yield f"event: {signal}\ndata: {{}}\n\n" if signal else ": heartbeat\n\n"
    finally:
        del listeners[user][queue]
        if not listeners[user]:
            del listeners[user]

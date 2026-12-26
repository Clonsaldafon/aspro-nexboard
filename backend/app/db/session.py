from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.config import settings

engine = create_async_engine(
    settings.database, hide_parameters=True, pool_pre_ping=True
)
sessions = async_sessionmaker(engine)

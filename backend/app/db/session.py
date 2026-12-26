from app.db.config import settings
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

engine = create_async_engine(
    settings.database, hide_parameters=True, pool_pre_ping=True
)
sessions = async_sessionmaker(engine)

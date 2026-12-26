from pathlib import Path
from urllib.parse import urlsplit

from pydantic import SecretStr
from pydantic_settings import BaseSettings
from sqlalchemy import URL


class Settings(BaseSettings):
    app_env: str = "local"
    public_origin: str = "http://localhost:3000"
    postgres_db: str
    postgres_user: str
    postgres_password: SecretStr = SecretStr("")

    @property
    def database(self) -> URL:
        password = self.postgres_password.get_secret_value()
        origin = urlsplit(self.public_origin)
        if not origin.hostname or origin.scheme not in ("http", "https") or origin.path:
            raise ValueError("Invalid PUBLIC_ORIGIN")
        if self.app_env != "local" and (not password or origin.scheme != "https"):
            raise ValueError("Production requires HTTPS and POSTGRES_PASSWORD")
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=password or Path("/run/nexboard/password").read_text().strip(),
            host="db",
            database=self.postgres_db,
        )


settings = Settings()

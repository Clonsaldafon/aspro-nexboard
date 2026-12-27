import re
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
    postgres_password_file: Path | None = None

    @property
    def database(self) -> URL:
        password = self.postgres_password.get_secret_value()
        origin = urlsplit(self.public_origin)
        if (
            not origin.hostname
            or not re.fullmatch(r"https?://[a-z0-9.-]+(?::[0-9]+)?", self.public_origin)
            or origin.port == 0
        ):
            raise ValueError("Invalid PUBLIC_ORIGIN")
        if self.postgres_password_file is not None:
            if password:
                raise ValueError("Configure only one PostgreSQL password source")
            password = self.postgres_password_file.read_text().rstrip("\r\n")
            if not password:
                raise ValueError("Empty database secret")
        if self.app_env != "local" and (
            len(password) < 32 or origin.scheme != "https" or origin.port is not None
        ):
            raise ValueError(
                "Production requires HTTPS without a port and a strong PostgreSQL secret"
            )
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=password or Path("/run/nexboard/password").read_text().strip(),
            host="db",
            database=self.postgres_db,
        )


settings = Settings()

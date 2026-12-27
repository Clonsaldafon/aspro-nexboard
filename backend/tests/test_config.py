import secrets

import pytest
from app.db.config import Settings


@pytest.mark.parametrize(
    "origin",
    [
        "http://service.example",
        "https://service.example/",
        "https://service.example?x=1",
        "https://service.example#fragment",
        "https://user@service.example",
        "https://service.example:99999",
        "https://service.example:443",
        "https://service.example:8080",
        "https://service.example other.example",
    ],
)
def test_reject_invalid_production_origin(origin):
    settings = Settings(
        app_env="production",
        public_origin=origin,
        postgres_password_file=None,
        postgres_password=secrets.token_urlsafe(),
    )
    with pytest.raises(ValueError):
        _ = settings.database


def test_production_no_local_fallback(tmp_path):
    config = {
        "app_env": "production",
        "public_origin": "https://service.example",
        "postgres_password": "",
    }
    with pytest.raises(ValueError):
        _ = Settings(**config, postgres_password_file=None).database
    path = tmp_path / "password"
    path.write_text("")
    with pytest.raises(ValueError):
        _ = Settings(**config, postgres_password_file=path).database
    secret = secrets.token_urlsafe()
    path.write_text(secret + "\n")
    settings = Settings(**config, postgres_password_file=path)
    assert settings.database.password == secret
    assert secret not in str(settings.database)

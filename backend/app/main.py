import logging
from time import monotonic
from uuid import uuid4

from alembic.config import Config
from alembic.script import ScriptDirectory
from app.api import auth, boards, comments, tasks, tokens
from app.db.config import settings
from app.db.session import engine
from app.mcp.server import lifespan, secured
from app.services.errors import Problem, forbidden, invalid
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

head = ScriptDirectory.from_config(Config("alembic.ini")).get_current_head()
app = FastAPI(
    title="NEXBOARD",
    lifespan=lifespan,
    description="""Для внешнего клиента: создайте личный токен в разделе «ИИ-агенты».
В Authorize вставьте значение токена без слова Bearer. Доступны /me, чтение досок,
задачи и размещения. Для веб-записи с cookie нужны точный Origin и X-Nexboard: 1.
Мобильный вход: POST /mobile/login или /mobile/register с X-Nexboard: 1 без Origin,
затем Authorization: Mobile <token>. Управление PAT — только через веб-сессию.
Версии раскладки и задачи независимы.
Для If-Match используйте номер в двойных кавычках, например `"7"`.
При 409 перечитайте объект. Недоступные объекты возвращают 404.""",
    docs_url=None,
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
app.include_router(auth.router, prefix="/api/v1")
app.include_router(boards.router, prefix="/api/v1")
app.include_router(tasks.router, prefix="/api/v1")
app.include_router(tokens.router, prefix="/api/v1")
app.include_router(comments.router, prefix="/api/v1")


@app.get("/api/docs", include_in_schema=False)
async def docs():
    return get_swagger_ui_html(
        title="NEXBOARD · REST API",
        openapi_url=app.openapi_url,
        swagger_js_url="/swagger/swagger-ui-bundle.js",
        swagger_css_url="/swagger/swagger-ui.css",
        swagger_favicon_url="/swagger/favicon-32x32.png",
        swagger_ui_parameters={"validatorUrl": None},
    )


@app.exception_handler(Problem)
async def error(request: Request, exc: Problem):
    return JSONResponse(
        {
            "error": {
                "code": exc.code,
                "message": exc.message,
                "request_id": request.state.request_id,
            }
        },
        status_code=exc.status,
    )


@app.exception_handler(RequestValidationError)
async def validation(request: Request, exc: RequestValidationError):
    return await error(request, invalid())


@app.middleware("http")
async def protect(request: Request, call_next):
    start = monotonic()
    request.state.request_id = str(uuid4())
    headers = request.headers
    try:
        if request.url.path.startswith("/api/v1/"):
            bearer = "authorization" in headers
            mobile_entry = request.url.path.rstrip("/") in {
                "/api/v1/mobile/login",
                "/api/v1/mobile/register",
            }
            if mobile_entry and (
                "origin" in headers
                or "cookie" in headers
                or headers.get("x-nexboard") != "1"
            ):
                raise forbidden()
            if bearer and (
                mobile_entry
                or request.url.path.rstrip("/")
                in {
                    "/api/v1/auth/login",
                    "/api/v1/auth/register",
                }
            ):
                raise Problem(401, "unauthorized", "Ошибка авторизации")
            allowed = set()
            if request.method == "GET":
                if request.url.path == "/api/v1/tasks":
                    allowed = {"scope", "q", "board_id", "limit", "offset"}
                elif request.url.path.endswith("/comments"):
                    allowed = {"before"}
            if set(request.query_params) - allowed:
                raise invalid()
            if request.method not in {"GET", "HEAD"}:
                if (
                    not bearer
                    and not mobile_entry
                    and (
                        headers.get("origin") != settings.public_origin
                        or headers.get("x-nexboard") != "1"
                    )
                ):
                    raise forbidden()
                if (
                    headers.get("content-length", "0") != "0"
                    or "transfer-encoding" in headers
                ) and headers.get("content-type", "").split(";")[
                    0
                ] != "application/json":
                    raise invalid()
        response = await call_next(request)
    except Problem as exc:
        response = await error(request, exc)
    # Last HTTP boundary: don't log exception contents (may include request data).
    except Exception as exc:  # noqa: BLE001
        logging.getLogger("uvicorn.error").error(
            "%s %s", request.state.request_id, type(exc).__name__
        )
        response = await error(request, Problem(500, "internal", "Ошибка сервера"))
    response.headers["Cache-Control"] = "no-store"
    if response.status_code == 401 and "authorization" in headers:
        response.headers["WWW-Authenticate"] = (
            "Mobile"
            if headers["authorization"].lower().startswith("mobile ")
            else "Bearer"
        )
    logging.getLogger("uvicorn.error").info(
        "%s %s %s %.1fms",
        request.state.request_id,
        getattr(request.scope.get("route"), "path", "-"),
        response.status_code,
        (monotonic() - start) * 1000,
    )
    return response


@app.get("/health/live")
async def live():
    return {"ok": True}


@app.get("/health/ready")
async def ready(response: Response):
    try:
        async with engine.connect() as conn:
            ok = (
                await conn.scalar(text("select version_num from alembic_version"))
                == head
            )
    except SQLAlchemyError:
        ok = False
    if not ok:
        response.status_code = 503
    return {"ok": ok}


app.mount("/", secured)

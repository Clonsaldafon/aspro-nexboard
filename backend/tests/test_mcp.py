import asyncio
import os
from urllib.parse import urlsplit

import httpx
import httpx2
import pytest
from mcp import Client

URL = "http://web/mcp"
HOST = urlsplit(os.environ["PUBLIC_ORIGIN"]).netloc
TOOLS = {
    "get_current_user",
    "list_boards",
    "get_board",
    "search_tasks",
    "get_task",
    "create_task",
    "update_task",
    "move_task",
    "add_task_to_board",
}


def issue(account):
    return account.post("tokens", json={"name": "Test MCP"}).raise_for_status().json()


class Auth(httpx2.Auth):
    def __init__(self, token):
        self.secret = token["secret"]

    def auth_flow(self, request):
        request.headers["Host"] = HOST
        request.headers["Authorization"] = "Bearer " + self.secret
        yield request


def test_http_boundary(alice):
    token = issue(alice)
    auth = {"Host": HOST, "Authorization": "Bearer " + token["secret"]}
    with httpx.Client() as c:
        assert c.post(URL, headers={"Host": HOST}, json={}).status_code == 401
        assert (
            c.post(
                URL, headers=auth | {"Origin": "https://untrusted.invalid"}, json={}
            ).status_code
            == 403
        )
        assert (
            c.post(URL, headers=auth | {"Host": "wrong.invalid"}, json={}).status_code
            == 403
        )
        assert (
            c.post(
                URL, headers=auth | {"Authorization": "Bearer invalid"}, json={}
            ).status_code
            == 401
        )
        alice.delete("tokens/" + token["id"]).raise_for_status()
        assert c.post(URL, headers=auth, json={}).status_code == 401


@pytest.mark.parametrize("mode", ["auto", "legacy"])
def test_sdk_discovery_and_writes(alice, mode):
    token = issue(alice)
    board = alice.post("boards", json={"name": "Sprint"}).json()
    b = board["id"]
    cols = board["columns"]

    async def run():
        async with Client(URL, auth=Auth(token), mode=mode, cache=None) as client:
            tools = (await client.list_tools()).tools
            assert {t.name for t in tools} == TOOLS
            assert (client.protocol_version == "2026-07-28") == (mode == "auto")

            async def call(name, **args):
                result = await client.call_tool(name, args)
                assert not result.is_error, result.content[0].text
                assert result.content
                return result.structured_content

            assert (await call("get_current_user"))["id"] == alice.get("me").json()[
                "id"
            ]
            invalid_date = await client.call_tool(
                "create_task", {"title": "Date", "due_date": 86400}
            )
            assert invalid_date.is_error
            assert (await call("list_boards"))["items"][0]["id"] == b
            snapshot = await call("get_board", board_id=b)
            assert "cards" not in snapshot["columns"][0]
            row = await call(
                "create_task",
                title="Inbox",
                start_date="2026-12-28",
                due_date="2026-12-30",
            )
            t = row["id"]
            assert row["start_date"] == "2026-12-28"
            backwards = await client.call_tool(
                "update_task", {"task_id": t, "version": 1, "due_date": "2026-12-27"}
            )
            assert backwards.is_error
            update = await call("update_task", task_id=t, version=1, title="Updated")
            assert update["start_date"] == "2026-12-28"
            assert update["due_date"] == "2026-12-30"
            assert (await call("update_task", task_id=t, version=2, due_date=None))[
                "due_date"
            ] is None
            placed = await call(
                "add_task_to_board",
                task_id=t,
                board_id=b,
                column_id=cols[0]["id"],
                layout_version=1,
            )
            page = await call("search_tasks", board_id=b, q=row["key"])
            assert page["items"][0]["start_date"] == "2026-12-28"
            p = page["items"][0]["placement"]["id"]
            assert p == placed["placement"]["id"]
            move = {
                "board_id": b,
                "placement_id": p,
                "column_id": cols[1]["id"],
                "layout_version": 2,
            }
            await call("move_task", **move)
            assert (await call("get_task", task_id=t))["placements"][0][
                "column_id"
            ] == cols[1]["id"]
            stale = await client.call_tool("move_task", move)
            assert stale.is_error and "stale_version" in stale.content[0].text
            for name, args in [
                ("search_tasks", {"limit": 51}),
                ("create_task", {"title": "X", "owner_id": b}),
            ]:
                assert (await client.call_tool(name, args)).is_error

    asyncio.run(run())


def test_boundary_cookie_never_substitutes_for_bearer(alice, bob):
    token = issue(bob)
    auth = "Bearer " + token["secret"]
    headers = {
        "Host": HOST,
        "Cookie": str(alice.build_request("GET", "me").headers["cookie"]),
        "Accept": "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
    }
    with httpx.Client(headers=headers) as client:
        for method, params in [
            ("tools/list", {}),
            ("tools/call", {"name": "get_current_user", "arguments": {}}),
        ]:
            data = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
            for values in ([], ["Bearer invalid"], [auth, auth]):
                response = client.post(
                    URL, json=data, headers=[("Authorization", v) for v in values]
                )
                assert response.status_code == 401
            response = client.post(URL, json=data, headers={"Authorization": auth})
            assert response.status_code == 200
            if method == "tools/call":
                assert (
                    response.json()["result"]["structuredContent"]["id"]
                    == bob.get("me").json()["id"]
                )
        alice.delete("tokens/" + token["id"])
        bob.delete("tokens/" + token["id"]).raise_for_status()
        response = client.post(URL, json=data, headers={"Authorization": auth})
        assert response.status_code == 401


def test_request_size_limit(alice):
    token = issue(alice)
    headers = {"Host": HOST, "Authorization": "Bearer " + token["secret"]}
    for path in (URL, "http://web/api/v1/tasks"):
        result = httpx.post(path, headers=headers, json={"title": "X" * 300000})
        assert result.status_code == 413


def test_concurrent_mcp_visibility_and_revoke(alice, bob):
    a, b = issue(alice), issue(bob)
    private, shared = [
        alice.post("boards", json={"name": name}).json()
        for name in ("Private", "Sprint")
    ]
    member = bob.get("me").json()
    members = f"boards/{shared['id']}/members"
    alice.post(members, json={"email": member["email"]}).raise_for_status()
    hidden = alice.post("tasks", json={"title": "Secret"}).json()
    task = alice.post("tasks", json={"title": "Shared"}).json()
    for board in (private, shared):
        alice.post(
            f"boards/{board['id']}/placements",
            json={
                "task_id": task["id"],
                "column_id": board["columns"][0]["id"],
                "layout_version": 1,
            },
        ).raise_for_status()

    async def run():
        async with (
            Client(URL, auth=Auth(a), cache=None) as owner,
            Client(URL, auth=Auth(b), cache=None) as peer,
        ):
            left, right = await asyncio.gather(
                *[
                    c.call_tool("get_task", {"task_id": task["id"]})
                    for c in (owner, peer)
                ]
            )
            assert len(left.structured_content["placements"]) == 2
            assert len(right.structured_content["placements"]) == 1
            for value in (private["id"], private["name"], private["columns"][0]["id"]):
                assert value not in right.model_dump_json()
            page = await peer.call_tool("search_tasks", {})
            assert [r["id"] for r in page.structured_content["items"]] == [task["id"]]
            for tool, args in [
                ("get_board", {"board_id": private["id"]}),
                ("get_task", {"task_id": hidden["id"]}),
            ]:
                result = await peer.call_tool(tool, args)
                assert result.is_error and "not_found" in result.content[0].text
                assert private["id"] not in result.model_dump_json()
            alice.delete(members + "/" + member["id"]).raise_for_status()
            assert (await peer.call_tool("get_task", {"task_id": task["id"]})).is_error

    asyncio.run(run())


def test_mcp_and_public_rest_emit_to_web(alice, bob):
    token = issue(alice)
    board = alice.post("boards", json={"name": "Test"}).json()
    alice.post(
        f"boards/{board['id']}/members", json={"email": bob.get("me").json()["email"]}
    ).raise_for_status()

    async def run():
        async with Client(URL, auth=Auth(token), cache=None) as agent:
            with bob.stream("GET", "events", timeout=3) as stream:
                lines = stream.iter_lines()

                def event():
                    return [next(lines) for _ in range(3)]

                assert event() == ["event: ready", "data: {}", ""]
                result = await agent.call_tool(
                    "create_task",
                    {
                        "title": "Sync",
                        "placement": {
                            "board_id": board["id"],
                            "column_id": board["columns"][0]["id"],
                        },
                    },
                )
                assert not result.is_error
                assert event() == ["event: invalidate", "data: {}", ""]
                t = result.structured_content["id"]
                alice.patch(
                    "tasks/" + t,
                    json={"version": 1, "title": "Changed"},
                    headers={"Authorization": "Bearer " + token["secret"]},
                ).raise_for_status()
                assert event() == ["event: invalidate", "data: {}", ""]
                assert bob.get("tasks/" + t).json()["title"] == "Changed"

    asyncio.run(run())

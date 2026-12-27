def thread(board, placement):
    return f"boards/{board['id']}/placements/{placement['id']}/comments"


def test_comment_author(alice, bob):
    b = alice.post("boards", json={"name": "Team"}).json()
    members = f"boards/{b['id']}/members"
    member = (
        alice.post(members, json={"email": bob.get("me").json()["email"]})
        .raise_for_status()
        .json()
    )
    task = alice.post(
        "tasks",
        json={
            "title": "Shared",
            "placement": {"board_id": b["id"], "column_id": b["columns"][0]["id"]},
        },
    ).json()
    url = thread(b, task["placements"][0])
    c = alice.post(url, json={"body": "Только для участников"})
    assert c.status_code == 201
    data = c.json()
    assert data["version"] == 1 and data["can_edit"] is True
    assert bob.get(url).json() == [{**data, "can_edit": False}]
    path = url + "/" + data["id"]
    assert bob.patch(path, json={"body": "нет", "version": 1}).status_code == 403
    assert bob.delete(path, headers={"If-Match": '"1"'}).status_code == 403
    token = bob.post("tokens", json={"name": "No discussions"}).json()
    public = bob.get(
        "boards/" + b["id"], headers={"Authorization": "Bearer " + token["secret"]}
    )
    assert public.status_code == 200 and "comment_count" not in public.text
    assert (
        bob.get(url, headers={"Authorization": "Bearer " + token["secret"]}).status_code
        == 403
    )
    assert alice.delete(members + "/" + member["id"]).status_code == 204
    after = bob.get(url)
    assert (
        after.status_code == 404
        and data["body"] not in after.text
        and data["author"] not in after.text
    )


def test_discussions_are_scoped_to_placement(alice, bob, db):
    private, shared = [
        alice.post("boards", json={"name": name}).json() for name in ("Private", "Team")
    ]
    bob_user = bob.get("me").json()
    members = f"boards/{shared['id']}/members"
    alice.post(members, json={"email": bob_user["email"]}).raise_for_status()
    task = alice.post("tasks", json={"title": "Test"}).json()
    places = []
    for board in (private, shared):
        places.append(
            alice.post(
                f"boards/{board['id']}/placements",
                json={
                    "task_id": task["id"],
                    "column_id": board["columns"][0]["id"],
                    "layout_version": 1,
                },
            ).json()["placement"]
        )
    hidden, public = thread(private, places[0]), thread(shared, places[1])
    secret = (
        alice.post(hidden, json={"body": "Only in private"}).raise_for_status().json()
    )
    assert bob.get(public, params={"before": secret["id"]}).status_code == 404
    for url in (hidden, thread(shared, places[0]), thread(private, places[1])):
        assert bob.get(url).status_code == 404
        assert bob.post(url, json={"body": "no"}).status_code == 404
    assert bob.get(public).json() == []
    assert (
        bob.get(f"boards/{shared['id']}").json()["columns"][0]["cards"][0][
            "comment_count"
        ]
        == 0
    )
    assert (
        alice.get(f"boards/{private['id']}").json()["columns"][0]["cards"][0][
            "comment_count"
        ]
        == 1
    )
    for client in (alice, bob):
        path = public + "/" + secret["id"]
        assert (
            client.patch(path, json={"version": 1, "body": "oops"}).status_code == 404
        )
        assert client.delete(path, headers={"If-Match": '"1"'}).status_code == 404
    assert bob.post(public, json={"body": "  "}).status_code == 422
    assert bob.post(public, json={"body": "x" * 4001}).status_code == 422
    own = bob.post(public, json={"body": "  First "}).json()
    assert own["body"] == "First" and own["author"] == bob_user["email"]
    url = public + "/" + own["id"]
    edited = bob.patch(url, json={"version": 1, "body": "Edited"}).json()
    assert edited["version"] == 2 and edited["created_at"] == own["created_at"]
    assert bob.patch(url, json={"version": 1, "body": "stale"}).status_code == 409
    assert bob.delete(url, headers={"If-Match": '"1"'}).status_code == 409
    assert alice.delete(url, headers={"If-Match": '"2"'}).status_code == 403
    assert bob.delete(url, headers={"If-Match": '"2"'}).status_code == 204
    assert alice.get(public).json() == []
    assert alice.get(hidden).json() == [secret]
    for i in range(50):
        alice.post(hidden, json={"body": str(i)}).raise_for_status()
    latest = alice.get(hidden).json()
    assert [c["body"] for c in latest] == list(map(str, range(50)))
    assert alice.get(hidden, params={"before": latest[0]["id"]}).json() == [secret]
    former = bob.post(public, json={"body": "Проверить автора"}).json()
    assert alice.delete(members + "/" + bob_user["id"]).status_code == 204
    after = alice.get(public)
    assert after.json()[0]["author"] == "Бывший участник"
    assert former["author"] not in after.text
    assert bob.get(public).status_code == 404
    assert alice.get(f"tasks/{task['id']}").json()["version"] == 1
    assert (
        alice.delete(
            hidden.removesuffix("/comments"), headers={"If-Match": '"2"'}
        ).status_code
        == 204
    )
    assert (
        db.execute(
            "SELECT count(*) FROM comments WHERE id=%s", (secret["id"],)
        ).fetchone()[0]
        == 0
    )

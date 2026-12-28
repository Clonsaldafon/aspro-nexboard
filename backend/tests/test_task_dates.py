def test_create_dates_validity_and_compat(alice):
    plain = alice.post("tasks", json={"title": "Без дат"}).json()
    assert plain["start_date"] is None and plain["due_date"] is None
    assert plain["version"] == 1
    only_start = alice.post(
        "tasks", json={"title": "Только старт", "start_date": "2027-01-05"}
    ).json()
    assert (only_start["start_date"], only_start["due_date"]) == ("2027-01-05", None)
    equal = alice.post(
        "tasks",
        json={"title": "Равные", "start_date": "2027-01-05", "due_date": "2027-01-05"},
    ).json()
    assert (equal["start_date"], equal["due_date"]) == ("2027-01-05", "2027-01-05")
    for bad in (
        {"start_date": "2027-13-01"},
        {"due_date": "2027-02-30"},
        {"due_date": "05.01.2027"},
    ):
        r = alice.post("tasks", json={"title": "Плохие", **bad})
        assert r.status_code == 422, bad


def test_move_interval_beyond_previous_due_date(alice):
    task = alice.post(
        "tasks",
        json={"title": "Пары", "start_date": "2027-01-01", "due_date": "2027-01-10"},
    ).json()
    url = f"tasks/{task['id']}"
    moved = alice.patch(
        url,
        json={
            "version": task["version"],
            "start_date": "2027-02-01",
            "due_date": "2027-02-05",
        },
    )
    assert moved.status_code == 200
    body = moved.json()
    assert (body["start_date"], body["due_date"]) == ("2027-02-01", "2027-02-05")
    assert body["version"] == 2
    assert alice.get(url).json() == body


def test_outsider_cannot_probe_dates_or_version(alice, bob):
    task = alice.post(
        "tasks",
        json={"title": "Гонка", "start_date": "2027-03-01", "due_date": "2027-03-10"},
    ).json()
    url = f"tasks/{task['id']}"
    assert bob.get(url).status_code == 404
    for version in (1, 99):
        for due in ("2027-02-01", "2027-04-01"):
            assert (
                bob.patch(url, json={"version": version, "due_date": due}).status_code
                == 404
            )
    assert alice.get(url).json() == task
    assert bob.get(url).status_code == 404

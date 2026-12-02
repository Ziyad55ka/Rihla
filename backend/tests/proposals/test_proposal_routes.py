"""Route tests. Supabase, Gemini, Tavily and Ignav are all fake here."""

import json

import httpx2 as httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes import proposals as routes
from app.core.config import Settings
from app.main import create_app
from app.schemas.generation import GenerationInput
from app.services.generation_inputs import GenerationInputsError
from app.services.proposal_generation import GenerationBlocked, GenerationResult
from app.services.supabase import get_supabase_http
from app.services.trip_research import ResearchCost, ResearchError

USER = "11111111-1111-4111-8111-111111111111"
TRIP = "44444444-4444-4444-8444-444444444444"
CLEAR = {"conflicts": [], "own_review": [], "can_generate": True}
STORED = {
    "version": 1,
    "complete": True,
    "generated_at": "2026-11-02T00:00:00Z",
    "generating": False,
    "needs_regeneration": False,
    "proposals": [],
}
INPUT = GenerationInput(
    trip_id=TRIP,
    shared_start="2026-12-13",
    shared_end="2026-12-17",
    members=[
        {"label": "Member 1", "departure_city": "Riyadh", "max_budget_sar": "4000"}
    ],
)


def result(**update) -> GenerationResult:
    base = GenerationResult(
        proposals=[], complete=True, message=None, failures=[], cost=ResearchCost()
    )
    return base.model_copy(update=update)


@pytest.fixture
def rpc_log() -> list[str]:
    return []


@pytest.fixture
def api(tmp_path, rpc_log):
    def build(**answers) -> TestClient:
        responses = {
            "rihla_begin_proposal_generation": httpx.Response(
                200, json={"started": True, "version": 1}
            ),
            "rihla_end_proposal_generation": httpx.Response(200, json={"ended": True}),
            "rihla_get_group_conflicts": httpx.Response(200, json=CLEAR),
            "rihla_get_proposals": httpx.Response(200, json=STORED),
            "rihla_get_trip_approval": httpx.Response(
                200, json={"approved_proposal_id": None, "approved_at": None}
            ),
            **answers,
        }
        app = create_app(
            Settings(
                _env_file=None,
                app_env="test",
                generation_store_db=tmp_path / "store.sqlite3",
            )
        )

        async def fake_http():
            def upstream(request: httpx.Request) -> httpx.Response:
                if request.url.path == "/auth/v1/user":
                    return httpx.Response(
                        200, json={"id": USER, "email": "test@example.test"}
                    )
                name = request.url.path.rsplit("/", 1)[1]
                if name != "rihla_get_trip_approval":  # a read before any work
                    rpc_log.append(name)
                return responses[name]

            async with httpx.AsyncClient(
                base_url="https://supabase.example/",
                transport=httpx.MockTransport(upstream),
            ) as client:
                yield client

        app.dependency_overrides[get_supabase_http] = fake_http
        client = TestClient(app)
        client.headers["Authorization"] = "Bearer current-user"
        return client

    return build


@pytest.fixture
def pipeline(monkeypatch: pytest.MonkeyPatch) -> dict:
    """Replace the private read and generation, recording how they were called."""
    calls: dict = {"fetch": [], "generate": []}

    async def fetch(trip_id, admin_id, settings):
        calls["fetch"].append(str(admin_id))
        return INPUT

    async def generate(generation, settings, **kwargs):
        calls["generate"].append(kwargs)
        return result()

    monkeypatch.setattr(routes, "fetch_generation_inputs", fetch)
    monkeypatch.setattr(routes, "generate_checked", generate)
    return calls


def post(client: TestClient, body=None):
    return client.post(f"/api/trips/{TRIP}/proposals", json=body)


def test_revision_checks_verified_identity_before_ai(api, pipeline, monkeypatch):
    async def denied(args, settings):
        assert args["p_admin_id"] == USER
        raise GenerationInputsError("access_denied")

    monkeypatch.setattr(routes, "revision_context", denied)
    response = api().post(
        f"/api/trips/{TRIP}/proposals/{TRIP}/revise",
        json={"revision": 1, "feedback": "Use a shorter route"},
    )
    assert response.status_code == 403 and not pipeline["fetch"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", f"/api/trips/{TRIP}/conflicts"),
        ("GET", f"/api/trips/{TRIP}/proposals"),
        ("POST", f"/api/trips/{TRIP}/proposals"),
    ],
)
def test_routes_require_authentication(client, method, path) -> None:
    assert client.request(method, path).status_code == 401


@pytest.mark.parametrize("body", [None, {"regenerate": True}])
def test_non_admin_is_refused_before_any_private_read_or_quota(
    api, pipeline, rpc_log, body
) -> None:
    denied = httpx.Response(403, json={"code": "42501"})

    response = post(api(rihla_begin_proposal_generation=denied), body)

    assert response.status_code == 403
    assert pipeline == {"fetch": [], "generate": []}
    assert rpc_log == ["rihla_begin_proposal_generation"]


def test_second_generation_for_the_same_trip_is_refused(api, pipeline) -> None:
    busy = httpx.Response(200, json={"started": False, "version": None})

    response = post(api(rihla_begin_proposal_generation=busy))

    assert response.status_code == 409
    assert "already being generated" in response.json()["detail"]
    assert pipeline["generate"] == []


def test_conflicts_stop_generation_with_categories_only(api, pipeline, rpc_log) -> None:
    conflict = httpx.Response(
        200,
        json={
            "conflicts": ["destinations", "budget"],
            "own_review": ["destinations"],
            "can_generate": False,
        },
    )

    response = post(api(rihla_get_group_conflicts=conflict))

    assert response.status_code == 409
    # Places are wishes the planner combines, so only the budget blocks.
    assert response.json()["detail"]["categories"] == ["budget"]
    assert pipeline == {"fetch": [], "generate": []}
    assert rpc_log[-1] == "rihla_end_proposal_generation"


def test_verified_admin_generates_and_reads_back_through_the_filter(
    api, pipeline, rpc_log
) -> None:
    response = post(api())

    assert response.status_code == 200
    assert pipeline["fetch"] == [USER]
    assert pipeline["generate"][0]["regenerate"] is False
    assert pipeline["generate"][0]["version"] == 1
    assert rpc_log[-1] == "rihla_get_proposals"
    assert response.json()["reused"] is False


def test_regenerate_is_passed_on_for_the_admin(api, pipeline) -> None:
    assert post(api(), {"regenerate": True}).status_code == 200
    assert pipeline["generate"][0]["regenerate"] is True


def test_a_trip_regenerates_twice_a_day_then_waits(api, pipeline, rpc_log) -> None:
    client = api()
    assert post(client, {"regenerate": True}).status_code == 200
    assert post(client, {"regenerate": True}).status_code == 200
    calls = len(pipeline["generate"])

    third = post(client, {"regenerate": True})

    assert third.status_code == 429
    detail = third.json()["detail"]
    assert detail["code"] == "regeneration_limit"
    assert detail["suggestions"][0]["kind"] == "retry_after"
    assert detail["suggestions"][0]["params"]["retry_at"]
    assert int(third.headers["Retry-After"]) > 23 * 3600
    # Stopped before any input is read or search is paid for.
    assert len(pipeline["generate"]) == calls
    assert rpc_log[-1] == "rihla_end_proposal_generation"
    # The first generation of a trip is never limited.
    assert post(client).status_code == 200


def test_regeneration_limit_counts_by_trip_and_forgets_after_a_day(tmp_path):
    from uuid import uuid4

    from fastapi import HTTPException

    from app.services.regeneration_limits import RegenerationLimits

    now = [1_000_000.0]
    limits = RegenerationLimits(tmp_path / "r.sqlite3", 2, clock=lambda: now[0])
    trip, other = uuid4(), uuid4()
    limits.record(trip)
    limits.record(trip)
    assert limits.remaining(trip) == 0
    with pytest.raises(HTTPException):
        limits.check(trip)
    limits.check(other)
    now[0] += 24 * 3600 + 1
    limits.check(trip)
    assert limits.remaining(trip) == 2


def test_request_body_cannot_choose_the_admin(api, pipeline) -> None:
    assert post(api(), {"admin_id": "someone-else"}).status_code == 422
    assert pipeline["fetch"] == []


def test_quota_response_supplies_retry_time_without_provider_details(
    api, pipeline, monkeypatch
):
    async def fail(*args, **kwargs):
        raise ResearchError("model_quota", "private provider details", retry_after="60")

    monkeypatch.setattr(routes, "generate_checked", fail)
    response = post(api())
    assert response.status_code == 503
    assert response.headers["Retry-After"] == "60"
    suggestion = response.json()["detail"]["suggestions"][0]
    assert suggestion["kind"] == "retry_after"
    assert suggestion["params"]["retry_at"].endswith("+00:00")
    assert "private provider details" not in response.text


@pytest.mark.parametrize(
    ("failure", "status", "text"),
    [
        (GenerationBlocked("budget"), 409, "budget"),
        (ResearchError("model_quota", "x"), 503, "request limit"),
        (ResearchError("search_quota", "x"), 503, "allowance"),
        (ResearchError("model_unavailable", "secret detail"), 503, "temporarily"),
        (GenerationInputsError("not_ready"), 409, "ready"),
        (GenerationInputsError("access_denied"), 403, "permission"),
        (GenerationInputsError("not_configured"), 503, "not set up"),
    ],
)
def test_failures_are_clear_and_always_release_the_lock(
    api, pipeline, monkeypatch, rpc_log, failure, status, text
) -> None:
    async def fail(*args, **kwargs):
        raise failure

    monkeypatch.setattr(routes, "generate_checked", fail)

    response = post(api())

    assert response.status_code == status
    assert text in json.dumps(response.json())
    assert "secret detail" not in response.text
    assert rpc_log[-1] == "rihla_end_proposal_generation"


def test_any_member_can_read_conflicts_and_proposals(api, rpc_log) -> None:
    client = api()
    client.app.state.settings.price_review_minutes = 30

    assert client.get(f"/api/trips/{TRIP}/conflicts").json() == CLEAR
    stored = client.get(f"/api/trips/{TRIP}/proposals").json()
    assert stored["version"] == 1
    assert stored["price_review_minutes"] == 30
    assert rpc_log == ["rihla_get_group_conflicts", "rihla_get_proposals"]


@pytest.mark.parametrize("kind", ["split", "one_way", "different_links", "joint"])
def test_saved_proposals_must_regenerate_unless_the_flight_has_one_booking(
    api, monkeypatch, kind
):
    from tests.proposals.test_flight_refresh import proposal

    item = proposal()
    route = item.flights[0]
    for leg in route.legs:
        leg.booking_url = "https://www.gulfair.com/joint"
    if kind in {"split", "one_way"}:
        route.trip_type = kind
        if kind == "one_way":
            route.legs = route.legs[:1]
            item.budget_status = "includes_unconfirmed"
    elif kind == "different_links":
        route.legs[1].booking_url = "https://www.gulfair.com/return-only"

    async def no_context(*args):
        raise GenerationInputsError("unavailable")

    async def no_images(items, config):
        return items

    monkeypatch.setattr(routes, "fetch_cost_context", no_context)
    monkeypatch.setattr(routes, "with_place_images", no_images)
    client = api(
        rihla_get_proposals=httpx.Response(
            200, json={**STORED, "proposals": [item.model_dump(mode="json")]}
        ),
        rihla_get_activity_costs=httpx.Response(403, json={"code": "42501"}),
    )
    response = client.get(f"/api/trips/{TRIP}/proposals")
    if kind == "different_links":
        # The stored-proposal schema rejects this contradiction before rendering.
        assert response.status_code == 503
        return
    assert response.status_code == 200
    body = response.json()
    assert body["needs_regeneration"] is (kind != "joint")
    assert body["proposals"][0]["flights"][0]["trip_type"] == route.trip_type


def test_non_member_cannot_read_proposals(api) -> None:
    denied = httpx.Response(403, json={"code": "42501"})

    assert (
        api(rihla_get_proposals=denied).get(f"/api/trips/{TRIP}/proposals").status_code
        == 403
    )


def test_no_flights_returns_the_reason_and_suggested_changes(
    api, pipeline, monkeypatch, rpc_log
) -> None:
    from app.services.generation_errors import no_flights_error

    async def fail(*args, **kwargs):
        raise no_flights_error(INPUT, ["Doha"], INPUT.shared_start, 3, 4)

    monkeypatch.setattr(routes, "generate_checked", fail)

    response = post(api())

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["code"] == "no_flights" and "Doha" in detail["message"]
    assert {item["action"] for item in detail["suggestions"]} >= {
        "edit_dates",
        "edit_preferences",
        "retry",
        "open_link",
    }
    google = next(
        item
        for item in detail["suggestions"]
        if item["kind"] == "search_google_flights"
    )
    assert google["params"]["url"].startswith(
        "https://www.google.com/travel/flights?q="
    )
    assert "Doha" in google["params"]["url"]
    assert "4000" not in response.text and "Riyadh" not in response.text
    assert rpc_log[-1] == "rihla_end_proposal_generation"


def test_progress_is_for_members_and_shows_the_last_step(api, pipeline) -> None:
    client = api()
    assert client.get(f"/api/trips/{TRIP}/proposals/progress").json() is None

    assert post(client).status_code == 200
    state = client.get(f"/api/trips/{TRIP}/proposals/progress").json()
    assert state["stage"] == "done"

    denied = httpx.Response(403, json={"code": "42501"})
    outsider = api(rihla_get_group_conflicts=denied)
    assert outsider.get(f"/api/trips/{TRIP}/proposals/progress").status_code == 403


def test_progress_requires_authentication(client) -> None:
    assert client.get(f"/api/trips/{TRIP}/proposals/progress").status_code == 401


def test_older_essential_places_alone_no_longer_block() -> None:
    from app.schemas.conflicts import GroupConflicts

    found = GroupConflicts.model_validate(
        {
            "conflicts": ["destinations"],
            "own_review": ["destinations"],
            "can_generate": False,
        }
    )

    assert (found.conflicts, found.own_review, found.can_generate) == ([], [], True)


APPROVED = {
    "approved_proposal_id": "11111111-1111-4111-8111-111111111111",
    "approved_at": "2026-11-29T10:00:00Z",
}


def test_approved_trip_refuses_generation_before_any_work(api) -> None:
    client = api(rihla_get_trip_approval=httpx.Response(200, json=APPROVED))
    response = client.post(f"/api/trips/{TRIP}/proposals")
    assert response.status_code == 409
    assert "approved" in response.json()["detail"]


def test_approved_trip_is_shown_on_the_proposals(api) -> None:
    client = api(rihla_get_trip_approval=httpx.Response(200, json=APPROVED))
    body = client.get(f"/api/trips/{TRIP}/proposals").json()
    assert body["approved_proposal_id"] == APPROVED["approved_proposal_id"]


@pytest.mark.parametrize(
    ("failure", "status"),
    [
        (GenerationInputsError("trip_approved"), 409),
        (GenerationInputsError("stale"), 409),
        (GenerationInputsError("access_denied"), 403),
    ],
)
def test_finalize_refusals_are_clear(api, monkeypatch, failure, status) -> None:
    from app.services import final_plan

    async def refuse(*args):
        raise failure

    monkeypatch.setattr(final_plan, "build_snapshot", refuse)
    response = api().post(
        f"/api/trips/{TRIP}/approval",
        json={"proposal_id": APPROVED["approved_proposal_id"]},
    )
    assert response.status_code == status


def test_finalize_lists_what_the_proposal_is_missing(api, monkeypatch) -> None:
    from app.services import final_plan

    async def incomplete(*args):
        raise final_plan.IncompletePlan(["accommodation", "activities"])

    monkeypatch.setattr(final_plan, "build_snapshot", incomplete)
    response = api().post(
        f"/api/trips/{TRIP}/approval",
        json={"proposal_id": APPROVED["approved_proposal_id"]},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["missing"] == ["accommodation", "activities"]


def test_finalize_saves_the_snapshot_for_the_verified_admin(api, monkeypatch) -> None:
    from app.services import final_plan

    saved = {}

    async def snapshot(trip, proposal, admin, settings):
        saved["admin"] = str(admin)
        return {"proposal": {}}

    async def finalize(trip, proposal, admin, data, settings):
        saved["data"] = data
        return APPROVED

    monkeypatch.setattr(final_plan, "build_snapshot", snapshot)
    monkeypatch.setattr(final_plan, "finalize", finalize)
    response = api().post(
        f"/api/trips/{TRIP}/approval",
        json={"proposal_id": APPROVED["approved_proposal_id"]},
    )
    assert response.status_code == 200
    assert saved == {"admin": USER, "data": {"proposal": {}}}


def test_final_plan_is_404_until_finalized(api) -> None:
    client = api(
        rihla_get_final_plan=httpx.Response(
            400, json={"code": "P0001", "message": "final_plan_not_found"}
        )
    )
    assert client.get(f"/api/trips/{TRIP}/final-plan").status_code == 404


def test_final_check_lists_what_is_missing_once(api, monkeypatch) -> None:
    from app.services import final_plan

    async def missing(trip, proposal, admin, settings):
        assert str(admin) == USER
        return ["activities"]

    monkeypatch.setattr(final_plan, "check", missing)
    body = api().get(f"/api/trips/{TRIP}/proposals/{TRIP}/final-check").json()
    assert body["missing"] == ["activities"]
    assert "Activities" in body["details"][0]


@pytest.mark.parametrize(
    ("code", "stage"),
    [
        ("flight_source_unavailable", "flights"),
        ("search_quota", "research"),
        ("model_invalid_output", "planner"),
        ("no_proposals", "validation"),
        ("regeneration_limit", None),
    ],
)
def test_every_generation_failure_names_its_stage(code, stage) -> None:
    from app.services.generation_errors import failure_stage

    assert failure_stage(code) == stage


def test_a_failed_revision_says_where_it_stopped_and_that_nothing_changed() -> None:
    from app.api.routes.proposals import _revision_failure

    detail = _revision_failure("search_quota", "research", "Today's allowance ran out.")
    assert detail == {
        "code": "search_quota",
        "stage": "research",
        "unchanged": True,
        "message": "Today's allowance ran out.",
    }

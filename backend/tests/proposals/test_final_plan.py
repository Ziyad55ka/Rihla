"""US-23: the final plan is checked and built on the server before finalizing."""

import asyncio
import json
from uuid import UUID

import httpx2 as httpx
import pytest

from app.core.config import Settings
from app.schemas.proposals import Proposal
from app.services import final_plan
from tests.proposals.test_proposals_schema import mock_data

TRIP = UUID("44444444-4444-4444-8444-444444444444")
ADMIN = UUID("11111111-1111-4111-8111-111111111111")
MEMBER = UUID("22222222-2222-4222-8222-222222222222")


@pytest.fixture(autouse=True)
def before_the_trip(monkeypatch):
    from datetime import date

    monkeypatch.setattr(final_plan, "today", lambda: date(2026, 1, 1))


def proposal(**changes) -> Proposal:
    base = Proposal.model_validate(mock_data()["proposals"][0])
    flights = [
        route.model_copy(update={"schedule_confirmed": True}) for route in base.flights
    ]
    return base.model_copy(
        update={"activity_research_status": "ready", "flights": flights, **changes}
    )


def member(user: UUID, city: str, ids=()) -> final_plan.FinalMember:
    return final_plan.FinalMember(
        user_id=user,
        display_name=str(user)[:4],
        administrator=user == ADMIN,
        departure_city=city,
        activity_ids=list(ids),
    )


def test_a_complete_proposal_has_nothing_missing() -> None:
    assert final_plan.missing_parts(proposal(), [member(ADMIN, "Riyadh")]) == []


def test_each_required_part_is_named_when_missing() -> None:
    item = proposal(activity_research_status="not_requested", compatibility=[])
    stay = item.cities[0]
    item = item.model_copy(
        update={
            "cities": [
                stay.model_copy(
                    update={
                        "hotel_name": stay.hotel_name.model_copy(
                            update={"value": None}
                        ),
                        "hotel_price_per_night": stay.hotel_price_per_night.model_copy(
                            update={"amount_sar": None, "status": "Not available"}
                        ),
                    }
                )
            ]
        }
    )
    assert final_plan.missing_parts(item, [member(ADMIN, "Riyadh")]) == [
        "accommodation",
        "activities",
        "compatibility",
    ]


def test_a_member_without_a_flight_from_their_city_blocks_finalizing() -> None:
    members = [member(ADMIN, "Riyadh"), member(MEMBER, "Dammam")]
    assert final_plan.missing_parts(proposal(), members) == ["member_flights"]


def test_snapshot_keeps_each_members_own_costs_and_choices(monkeypatch) -> None:
    item = proposal()
    members = [member(ADMIN, "Riyadh", [MEMBER]), member(MEMBER, "riyadh ")]

    async def rpc(name, args, settings, transport):
        assert name == "rihla_final_plan_inputs"
        assert args["p_admin_id"] == str(ADMIN)
        body = {
            "proposal": item.model_dump(mode="json"),
            "members": [m.model_dump(mode="json") for m in members],
        }
        return httpx.Response(200, content=json.dumps(body))

    asked = []

    async def context(trip, user, settings):
        asked.append(user)
        return None

    monkeypatch.setattr(final_plan, "_secret_rpc", rpc)
    monkeypatch.setattr(final_plan, "fetch_cost_context", context)
    snapshot = asyncio.run(
        final_plan.build_snapshot(TRIP, item.id, ADMIN, Settings(_env_file=None))
    )
    assert asked == [ADMIN, MEMBER]
    assert set(snapshot["member_costs"]) == {str(ADMIN), str(MEMBER)}
    assert snapshot["members"][0]["activity_ids"] == [str(MEMBER)]
    assert snapshot["proposal"]["id"] == str(item.id)


def test_an_incomplete_proposal_is_never_saved(monkeypatch) -> None:
    item = proposal(activity_research_status="not_requested")

    async def rpc(name, args, settings, transport):
        body = {
            "proposal": item.model_dump(mode="json"),
            "members": [member(ADMIN, "Riyadh").model_dump(mode="json")],
        }
        return httpx.Response(200, content=json.dumps(body))

    monkeypatch.setattr(final_plan, "_secret_rpc", rpc)
    with pytest.raises(final_plan.IncompletePlan) as missing:
        asyncio.run(
            final_plan.build_snapshot(TRIP, item.id, ADMIN, Settings(_env_file=None))
        )
    assert missing.value.missing == ["activities"]


def test_past_dates_and_unconfirmed_flights_block_finalizing(monkeypatch) -> None:
    from datetime import date

    members = [member(ADMIN, "Riyadh")]
    item = proposal()
    unconfirmed = item.model_copy(
        update={
            "flights": [
                route.model_copy(
                    update={
                        "schedule_confirmed": False,
                        "group_availability": "unknown",
                    }
                )
                for route in item.flights
            ]
        }
    )
    assert final_plan.missing_parts(unconfirmed, members) == ["flight_dates"]
    not_found = item.model_copy(
        update={
            "flights": [
                route.model_copy(update={"group_availability": "not_found"})
                for route in item.flights
            ]
        }
    )
    assert final_plan.missing_parts(not_found, members) == ["flight_dates"]
    monkeypatch.setattr(final_plan, "today", lambda: date(2030, 1, 1))
    assert final_plan.missing_parts(item, members) == ["dates_passed"]

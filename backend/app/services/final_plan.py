"""US-23: build and check the frozen final plan before the administrator finalizes.

The snapshot holds every member's own flights, costs and activity choices; the
database returns each member only their own part (rihla_get_final_plan).
"""

from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel

from app.core.config import Settings
from app.schemas.proposals import Proposal
from app.services.generation_inputs import _secret_rpc, fetch_cost_context
from app.services.proposal_costs import proposal_costs


def today():
    """Today's date in UTC; a function so tests can fix it."""
    return datetime.now(UTC).date()


class FinalMember(BaseModel):
    user_id: UUID
    display_name: str
    administrator: bool
    departure_city: str
    activity_ids: list[UUID]


class FinalInputs(BaseModel):
    proposal: Proposal
    members: list[FinalMember]


class IncompletePlan(Exception):
    def __init__(self, missing: list[str]) -> None:
        super().__init__(", ".join(missing))
        self.missing = missing


def missing_parts(proposal: Proposal, members: list[FinalMember]) -> list[str]:
    """What a final plan must have. Codes, so the page can explain each one."""
    missing = []
    if proposal.start_date < today():
        # Nothing can be booked for dates that have passed; members update their
        # dates and the proposals are generated again.
        missing.append("dates_passed")
    cities = {route.origin.casefold().strip() for route in proposal.flights}
    if not proposal.flights or any(
        route.price_per_person.amount_sar is None for route in proposal.flights
    ):
        missing.append("flights")
    elif any(m.departure_city.casefold().strip() not in cities for m in members):
        missing.append("member_flights")
    elif any(
        not route.legs
        or route.group_availability == "not_found"
        or not (route.schedule_confirmed or route.group_availability == "available")
        for route in proposal.flights
    ):
        # The flights must be found for these exact dates, not only priced.
        missing.append("flight_dates")
    if any(
        not stay.hotel_name.value and stay.hotel_price_per_night.amount_sar is None
        for stay in proposal.cities
    ):
        missing.append("accommodation")
    if proposal.activity_research_status != "ready":
        missing.append("activities")
    if not proposal.compatibility and proposal.fit is None:
        missing.append("compatibility")
    return missing


def _own_flights(proposal: Proposal, city: str) -> Proposal:
    key = city.casefold().strip()
    return proposal.model_copy(
        update={
            "flights": [
                r for r in proposal.flights if r.origin.casefold().strip() == key
            ]
        }
    )


async def _inputs(
    trip_id: UUID, proposal_id: UUID, admin_id: UUID, settings: Settings
) -> FinalInputs:
    response = await _secret_rpc(
        "rihla_final_plan_inputs",
        {
            "p_trip_id": str(trip_id),
            "p_proposal_id": str(proposal_id),
            "p_admin_id": str(admin_id),
        },
        settings,
        None,
    )
    return FinalInputs.model_validate_json(response.content)


async def check(
    trip_id: UUID, proposal_id: UUID, admin_id: UUID, settings: Settings
) -> list[str]:
    """What is still missing, shown once before the administrator finalizes."""
    inputs = await _inputs(trip_id, proposal_id, admin_id, settings)
    return missing_parts(inputs.proposal, inputs.members)


async def build_snapshot(
    trip_id: UUID, proposal_id: UUID, admin_id: UUID, settings: Settings
) -> dict:
    from app.services.place_images import with_place_images

    inputs = await _inputs(trip_id, proposal_id, admin_id, settings)
    missing = missing_parts(inputs.proposal, inputs.members)
    if missing:
        raise IncompletePlan(missing)
    # Photos of the city and the hotel are kept with the plan, so the final
    # plan shows them without looking anything up again.
    pictured = (await with_place_images([inputs.proposal], settings))[0]
    inputs = inputs.model_copy(update={"proposal": pictured})
    costs = {}
    for member in inputs.members:
        context = await fetch_cost_context(trip_id, member.user_id, settings)
        costs[str(member.user_id)] = proposal_costs(
            _own_flights(inputs.proposal, member.departure_city),
            settings.meals_per_day_sar,
            context,
            member.activity_ids,
        ).model_dump(mode="json")
    return {
        "proposal": inputs.proposal.model_dump(mode="json"),
        "members": [m.model_dump(mode="json") for m in inputs.members],
        "member_costs": costs,
    }


async def finalize(
    trip_id: UUID, proposal_id: UUID, admin_id: UUID, snapshot: dict, settings
) -> dict:
    response = await _secret_rpc(
        "rihla_finalize_trip",
        {
            "p_trip_id": str(trip_id),
            "p_proposal_id": str(proposal_id),
            "p_admin_id": str(admin_id),
            "p_snapshot": snapshot,
        },
        settings,
        None,
    )
    return response.json()

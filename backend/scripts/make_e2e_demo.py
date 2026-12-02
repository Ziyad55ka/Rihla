"""Build the E2E demo proposals: the app's demo proposals, made complete enough to
finalize (flights confirmed for the dates, activities suggested), with no live calls.

Run: uv run python -m scripts.make_e2e_demo
"""

import json
from pathlib import Path
from uuid import UUID, uuid5

from app.schemas.proposals import Activity, ActivityPrice, InfoField, ProposalSet

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "app" / "data" / "demo_proposals.json"
TARGET = ROOT / "tests" / "fixtures" / "e2e_demo_proposals.json"
NAMESPACE = UUID("6f1d0c51-6a4b-4e1e-9d0e-6a1f5d8e2c11")


def info(value: str) -> InfoField:
    return InfoField(value=value, status="Unconfirmed", evidence=[])


def activity(city: str, name: str, category: str, price: int) -> Activity:
    return Activity(
        id=uuid5(NAMESPACE, f"{city}:{name}"),
        category=category,
        name=info(name),
        name_en=name,
        name_ar=name,
        price_per_person=ActivityPrice(
            amount_sar=price, status="Unconfirmed", evidence=[]
        ),
    )


def main() -> None:
    saved = ProposalSet.model_validate_json(SOURCE.read_text(encoding="utf-8"))
    proposals = []
    for proposal in saved.proposals:
        cities = [
            stay.model_copy(
                update={
                    "activities": [
                        activity(
                            stay.city, f"{stay.city} old town walk", "attraction", 0
                        ),
                        activity(
                            stay.city, f"{stay.city} food market", "restaurant", 60
                        ),
                    ]
                }
            )
            for stay in proposal.cities
        ]
        flights = [
            route.model_copy(
                update={"schedule_confirmed": True, "group_availability": "available"}
            )
            for route in proposal.flights
        ]
        proposals.append(
            proposal.model_copy(
                update={
                    "cities": cities,
                    "flights": flights,
                    "activity_research_status": "ready",
                }
            )
        )
    result = saved.model_copy(update={"proposals": proposals})
    ProposalSet.model_validate(result.model_dump())
    TARGET.write_text(
        json.dumps(result.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

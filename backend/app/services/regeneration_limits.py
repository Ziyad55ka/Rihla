"""How often a trip's proposals can be regenerated: twice a day at most.

Each regeneration costs live flight, hotel and AI searches. After the limit the
administrator waits until a day has passed since the earliest counted one. Only
regenerations that made new proposals count; a failed or reused run does not.
Stores the trip id and times only.
"""

import sqlite3
import time
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException

DAY = 24 * 60 * 60


class RegenerationLimits:
    def __init__(self, path: Path, per_day: int = 2, clock=time.time) -> None:
        self.path = path
        self.per_day = per_day
        self.clock = clock

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=2)
        connection.execute(
            "create table if not exists regenerations (trip_id text not null, "
            "at real not null)"
        )
        return connection

    def _recent(self, db: sqlite3.Connection, trip_id: UUID, now: float) -> list:
        db.execute("delete from regenerations where at <= ?", (now - DAY,))
        return [
            row[0]
            for row in db.execute(
                "select at from regenerations where trip_id = ? order by at",
                (str(trip_id),),
            )
        ]

    def remaining(self, trip_id: UUID) -> int:
        now = self.clock()
        try:
            with self._connect() as db:
                return max(0, self.per_day - len(self._recent(db, trip_id, now)))
        except sqlite3.Error:
            return self.per_day

    def check(self, trip_id: UUID) -> None:
        """Stops a regeneration once the day's limit is used."""
        now = self.clock()
        try:
            with self._connect() as db:
                recent = self._recent(db, trip_id, now)
        except sqlite3.Error:
            # A broken counter file must not stop planning altogether.
            return
        if len(recent) < self.per_day:
            return
        free_at = recent[-self.per_day] + DAY
        retry_at = datetime.fromtimestamp(free_at, UTC).isoformat()
        raise HTTPException(
            429,
            {
                "code": "regeneration_limit",
                "message": (
                    f"Proposals can be regenerated {self.per_day} times a day. "
                    "Try again tomorrow."
                ),
                "suggestions": [
                    {
                        "action": "retry",
                        "kind": "retry_after",
                        "text": "Try again tomorrow.",
                        "params": {"retry_at": retry_at},
                    }
                ],
            },
            headers={"Retry-After": str(max(1, int(free_at - now)))},
        )

    def record(self, trip_id: UUID) -> None:
        try:
            with self._connect() as db:
                db.execute(
                    "insert into regenerations values (?, ?)",
                    (str(trip_id), self.clock()),
                )
        except sqlite3.Error:
            return

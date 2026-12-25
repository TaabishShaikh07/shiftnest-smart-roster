from __future__ import annotations

from datetime import date, datetime

from app.schemas.common import ApiModel, InputModel, Name, PatchModel


class HolidayCreate(InputModel):
    """A company-wide public holiday.

    Whether a brand process closes on it depends on that process's calendar:
    ALL_DAYS processes keep working, the other calendars close.
    """

    holiday_date: date
    name: Name


class HolidayUpdate(PatchModel):
    holiday_date: date | None = None
    name: Name | None = None


class Holiday(ApiModel):
    id: int
    holiday_date: date
    name: str
    # 0 = Sunday ... 6 = Saturday
    day_of_week: int
    created_at: datetime

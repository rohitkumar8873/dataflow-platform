"""A pipeline schedule as the UI sends it. Only simple, readable patterns: every N hours, daily, or weekly."""
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

Frequency = Literal["hourly", "daily", "weekly"]
Day = Literal["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
EVERY_HOURS = (1, 2, 3, 4, 6, 8, 12)  # divide the day evenly, so runs land at the same times every day
# Old names some browsers still report, mapped to the current ones every system knows
TIMEZONE_ALIASES = {
    "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Saigon": "Asia/Ho_Chi_Minh",
    "Asia/Rangoon": "Asia/Yangon", "Europe/Kiev": "Europe/Kyiv", "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
}


class ScheduleRequest(BaseModel):
    frequency: Frequency = "daily"
    every_hours: int = 1  # hourly only
    hour: int = Field(6, ge=0, le=23)  # daily and weekly
    minute: int = Field(0, ge=0, le=59)
    days: list[Day] = Field(default_factory=lambda: ["MON"], max_length=7)  # weekly only
    timezone: str = Field("UTC", min_length=1, max_length=64)
    paused: bool = False

    @field_validator("every_hours")
    @classmethod
    def check_every(cls, value: int) -> int:
        if value not in EVERY_HOURS:
            raise ValueError(f"every_hours must be one of {', '.join(map(str, EVERY_HOURS))}.")
        return value

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

        value = TIMEZONE_ALIASES.get(value, value)
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"Unknown time zone '{value}'. Use a name like Asia/Kolkata or UTC.") from exc
        return value

    @model_validator(mode="after")
    def check_days(self):
        if self.frequency == "weekly" and not self.days:
            raise ValueError("Pick at least one day for a weekly schedule.")
        return self


class PauseRequest(BaseModel):
    paused: bool

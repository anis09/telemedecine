import { describe, expect, it } from "vitest";
import {
  defaultSchedule,
  slotsForDate,
  validateSchedule,
} from "@/lib/schedule";

describe("Doctor availability schedule", () => {
  it("generates slots only inside working ranges", () => {
    const schedule = defaultSchedule();
    const monday = "2026-11-23";
    expect(slotsForDate(schedule, monday)).toContain("09:00");
    expect(slotsForDate(schedule, monday)).toContain("16:30");
    expect(slotsForDate(schedule, monday)).not.toContain("13:00");
  });

  it("returns no slots on a day off", () => {
    const schedule = defaultSchedule();
    schedule.daysOff = ["2026-11-23"];
    expect(slotsForDate(schedule, "2026-11-23")).toEqual([]);
  });

  it("validates and preserves a custom schedule", () => {
    const schedule = defaultSchedule();
    schedule.days[1] = {
      enabled: true,
      ranges: [{ start: "08:00", end: "12:00" }],
    };
    schedule.slotMinutes = 15;
    expect(validateSchedule(schedule)).toEqual({ schedule });
  });
});

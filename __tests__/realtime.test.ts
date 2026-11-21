import { describe, expect, it } from "vitest";
import { PresenceRegistry } from "@/lib/realtime/presence";

describe("authenticated socket presence", () => {
  it("keeps a user online until their last socket disconnects", () => {
    const presence = new PresenceRegistry();

    expect(presence.connect("patient-1", "tab-1")).toBe(true);
    expect(presence.connect("patient-1", "tab-2")).toBe(false);
    expect(presence.isOnline("patient-1")).toBe(true);

    expect(presence.disconnect("patient-1", "tab-1")).toBe(false);
    expect(presence.isOnline("patient-1")).toBe(true);
    expect(presence.disconnect("patient-1", "tab-2")).toBe(true);
    expect(presence.isOnline("patient-1")).toBe(false);
  });

  it("isolates separate user identities and ignores duplicate disconnects", () => {
    const presence = new PresenceRegistry();
    presence.connect("patient-1", "socket-1");
    presence.connect("doctor-1", "socket-2");

    expect(presence.isOnline("patient-1")).toBe(true);
    expect(presence.isOnline("doctor-1")).toBe(true);
    expect(presence.disconnect("patient-1", "unknown-socket")).toBe(false);
    expect(presence.isOnline("patient-1")).toBe(true);
    expect(presence.disconnect("patient-1", "socket-1")).toBe(true);
    expect(presence.isOnline("doctor-1")).toBe(true);
  });
});

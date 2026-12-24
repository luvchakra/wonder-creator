import { describe, expect, it } from "vitest";
import { cannotAskAgain, formatElapsed, participantLine, viewState, wasRemoved } from "./lifecycle";

describe("viewState", () => {
  it("never shows a dissolved huddle as live", () => {
    expect(viewState({ status: "dissolved", myParticipantStatus: "joined", myPendingRequest: false })).toBe("dissolved");
    expect(viewState({ status: null, myParticipantStatus: null, myPendingRequest: true })).toBe("dissolved");
  });
  it("walks the join flow", () => {
    expect(viewState({ status: "live", myParticipantStatus: null, myPendingRequest: false })).toBe("live");
    expect(viewState({ status: "live", myParticipantStatus: null, myPendingRequest: true })).toBe("join_request_pending");
    expect(viewState({ status: "live", myParticipantStatus: "joining", myPendingRequest: false })).toBe("approved");
    expect(viewState({ status: "live", myParticipantStatus: "joined", myPendingRequest: false })).toBe("joined");
    expect(viewState({ status: "live", myParticipantStatus: "joined", myPendingRequest: false, leaving: true })).toBe("leaving");
    expect(viewState({ status: "dissolving", myParticipantStatus: "joined", myPendingRequest: false })).toBe("dissolving");
  });
});

describe("wasRemoved", () => {
  const last_seen_at = "2026-12-24T12:00:00Z";
  it("tells a removal from leaving, going quiet and being let back in", () => {
    expect(wasRemoved({ status: "left", left_at: "2026-12-23T12:00:20Z", last_seen_at })).toBe(true);
    expect(wasRemoved({ status: "left", left_at: "2026-12-24T12:00:20Z", last_seen_at })).toBe(false);
    expect(wasRemoved({ status: "left", left_at: last_seen_at, last_seen_at })).toBe(false);
    expect(wasRemoved({ status: "joining", left_at: null, last_seen_at })).toBe(false);
    expect(wasRemoved({ status: "joined", left_at: null, last_seen_at })).toBe(false);
  });
});

describe("cannotAskAgain", () => {
  const removed = { status: "left", left_at: "2026-12-23T12:00:20Z", last_seen_at: "2026-12-24T12:00:00Z" };
  it("only after the host declined a request made since the removal", () => {
    expect(cannotAskAgain(removed, null)).toBe(false);
    expect(cannotAskAgain(removed, { status: "pending", resolved_at: null })).toBe(false);
    expect(cannotAskAgain(removed, { status: "declined", resolved_at: "2026-12-24T11:00:00Z" })).toBe(false);
    expect(cannotAskAgain(removed, { status: "declined", resolved_at: "2026-12-24T12:05:00Z" })).toBe(true);
    expect(cannotAskAgain({ ...removed, left_at: "2026-12-24T12:00:20Z" }, { status: "declined", resolved_at: "2026-12-24T12:05:00Z" })).toBe(false);
  });
});

describe("formatting", () => {
  it("formats elapsed time", () => {
    const now = new Date("2026-09-26T12:24:18Z");
    expect(formatElapsed("2026-09-26T12:00:00Z", now)).toBe("24:18");
    expect(formatElapsed("2026-09-26T10:00:00Z", now)).toBe("2:24:18");
  });
  it("builds the participant line", () => {
    expect(participantLine(["Maya Sen", "Arjun Mehta", "Sofia Rao"], 3)).toBe("Maya · Arjun · Sofia");
    expect(participantLine(["Maya Sen", "Arjun Mehta", "Sofia Rao", "Daniel"], 5)).toBe("Maya · Arjun · Sofia + 2");
  });
});

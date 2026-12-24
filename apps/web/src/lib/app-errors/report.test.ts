import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const sendMail = vi.fn();
vi.mock("../supabase/service", () => ({ serviceConfigured: () => true, serviceClient: () => ({ rpc }) }));
vi.mock("../platform-connections", () => ({ platformEnv: async () => ENV }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
const ENV = { WONDERCREATOR_PLATFORM_ADMIN_EMAILS: "admin@example.com", SMTP_HOST: "mail.example.com", SMTP_USER: "box@example.com", SMTP_PASS: "p" };

import { DomainError, log, setErrorSink } from "@wonder/core";
import { alertRecipients, reportLogged, reportRequestError, timesToCount } from "./report";
import { raiseTestAlert } from "./service";

const page = { routePath: "/(studio)/books/[id]", routeType: "render" };
let n = 0;
/** A message of its own each time, so the ten-second hold never joins two tests. */
const fresh = () => `broke ${"abcdefghij"[n++]}`;

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: [{ tell: true, seen: 1 }], error: null });
  sendMail.mockReset().mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  setErrorSink(null);
  vi.restoreAllMocks();
});

describe("reporting", () => {
  it("hears an error log line, counts it and emails the administrators", async () => {
    setErrorSink(reportLogged);
    log("error", "api.unhandled", { route: "/api/v1/books", error: fresh(), requestId: "r1" });
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledWith("app_error_record", expect.objectContaining({ p_event: "api.unhandled", p_route: "/api/v1/books", p_ref: "r1", p_times: 1 }));
    expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: ["admin@example.com"], subject: "[Wonder Creator] Something a creator did failed: /api/v1/books" });
  });

  it("sends an administrator's test the same way, after settling the last one", async () => {
    setErrorSink(reportLogged);
    const steps: string[] = [];
    rpc.mockImplementation(async (name: string) => {
      steps.push(name);
      return { data: name === "app_error_resolve" ? true : [{ tell: true, seen: 2 }], error: null };
    });
    const last = { select: () => last, eq: () => last, is: () => last, limit: async () => ({ data: [{ id: "old" }], error: null }) };
    await raiseTestAlert({ rpc, from: () => last } as never, "admin", "r2");
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce());
    expect(steps).toEqual(["app_error_resolve", "app_error_record"]);
    expect(sendMail.mock.calls[0]![0].subject).toBe("[Wonder Creator] Test alert, nothing is broken");
    expect(sendMail.mock.calls[0]![0].text).toContain("Nobody was affected");
  });

  it("counts without emailing when the team already knows", async () => {
    rpc.mockResolvedValue({ data: [{ tell: false, seen: 9 }], error: null });
    await reportRequestError(new Error(fresh()), page);
    expect(rpc).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("leaves alone what isn't a failure", async () => {
    await reportRequestError(Object.assign(new Error("x"), { digest: "NEXT_REDIRECT;replace;/" }), page);
    await reportRequestError(new DomainError("not_found", "x"), page);
    await reportRequestError(new DomainError("provider_unavailable", "x"), page);
    await reportRequestError(Object.assign(new Error("x"), { name: "AbortError" }), page);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps a database error's code, never its message", async () => {
    await reportRequestError(new DomainError("internal", "Something went wrong.", { cause: { code: "42703", message: "my poem" } }), page);
    expect(rpc.mock.calls[0]![1].p_detail).toMatch(/^internal: /);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("poem");
  });

  it("never throws, and never reports its own trouble", async () => {
    setErrorSink(reportLogged);
    rpc.mockRejectedValueOnce(new Error("database is down"));
    await reportRequestError(new Error(fresh()), page);
    sendMail.mockRejectedValueOnce(new Error("mailbox is down"));
    await reportRequestError(new Error(fresh()), page);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("holds repeats for ten seconds, then counts them together", () => {
    expect([timesToCount("k", 0), timesToCount("k", 1_000), timesToCount("k", 9_000), timesToCount("k", 10_000), timesToCount("k", 30_000)]).toEqual([1, 0, 0, 3, 1]);
  });

  it("falls back to the Contact inbox when no administrator is named", () => {
    expect(alertRecipients({ WONDERCREATOR_CONTACT_EMAIL: "mailto:hi@example.com" })).toEqual(["hi@example.com"]);
  });
});

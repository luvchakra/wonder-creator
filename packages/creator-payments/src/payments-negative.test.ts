import { DomainError } from "@wonder/core";
import type { Db } from "@wonder/db";
import { describe, expect, it } from "vitest";
import { fromMinor, toMinor } from "./money";
import { RazorpayProvider } from "./providers/razorpay";
import { hmacHex, sameHex } from "./providers/signature";
import { STRIPE_TOLERANCE_SECONDS, StripeProvider } from "./providers/stripe";
import { paymentsConfigFromEnv } from "./router";
import { applyWebhook, openCheckout, refundSchema, requestRefund, type PaymentDeps } from "./service";

const NOW = new Date("2026-12-23T10:00:00Z");
const t0 = NOW.getTime() / 1000;
const stripe = new StripeProvider("sk", "whsec");
const event = (type: string, object: Record<string, unknown>) => JSON.stringify({ id: "evt_1", type, data: { object } });
const signed = (body: string, t: number | string = t0, extra = "") => new Headers({ "stripe-signature": `t=${t},v1=${hmacHex("whsec", `${t}.${body}`)}${extra}` });
const paid = event("checkout.session.completed", { id: "cs_1", payment_status: "paid", amount_total: 100, currency: "usd", payment_intent: "pi_1" });

describe("money", () => {
  it("rounds at the smallest unit even where floating point falls short", () => {
    expect([toMinor(1.005, "USD"), toMinor(8.165, "USD"), toMinor(1.0005, "KWD"), toMinor(0.5, "JPY"), toMinor(19.99, "INR")]).toEqual([101, 817, 1001, 1, 1999]);
    expect([toMinor(0, "USD"), toMinor(0.001, "USD"), toMinor(-1.005, "USD")]).toEqual([0, 0, -101]);
  });
  it("what isn't a number doesn't become an amount", () => {
    for (const bad of [Number.NaN, Number("12,50"), Number("abc")]) expect(refundSchema.safeParse({ amountMinor: toMinor(bad, "USD"), reason: "Changed" }).success).toBe(false);
  });
  it("every whole amount survives the round trip in every kind of currency", () => {
    for (const c of ["INR", "JPY", "KWD"]) for (let m = 1; m < 100_000; m += 997) expect(toMinor(fromMinor(m, c), c)).toBe(m);
  });
});

describe("Stripe signatures", () => {
  it("the replay window is honoured on both sides, to the second", () => {
    for (const dt of [-STRIPE_TOLERANCE_SECONDS, STRIPE_TOLERANCE_SECONDS]) expect(stripe.parseWebhook(signed(paid, t0 + dt), paid, NOW).kind).toBe("paid");
    for (const dt of [-STRIPE_TOLERANCE_SECONDS - 1, STRIPE_TOLERANCE_SECONDS + 1]) expect(() => stripe.parseWebhook(signed(paid, t0 + dt), paid, NOW)).toThrow("Stale signature");
  });
  it("an old event can't be given a new time", () => {
    const old = hmacHex("whsec", `${t0 - 9999}.${paid}`);
    expect(() => stripe.parseWebhook(new Headers({ "stripe-signature": `t=${t0},v1=${old}` }), paid, NOW)).toThrow("Bad signature");
  });
  it("during a secret rotation any one good signature will do; the retired v0 scheme never does", () => {
    expect(stripe.parseWebhook(signed(paid, t0, `,v1=${"0".repeat(64)}`), paid, NOW).kind).toBe("paid");
    const v0 = new Headers({ "stripe-signature": `t=${t0},v0=${hmacHex("whsec", `${t0}.${paid}`)}` });
    expect(() => stripe.parseWebhook(v0, paid, NOW)).toThrow("Missing signature");
  });
  it.each(["", "t=", "t=abc,v1=00", "v1=00", "t=1", ",,,", "=,=", "t=Infinity,v1=00", `t=${t0}`, `t=${t0},v1=`, `t=${t0},v1=zz`])("a header of %j is refused, not a crash", (h) => {
    expect(() => stripe.parseWebhook(new Headers({ "stripe-signature": h }), paid, NOW)).toThrow(DomainError);
  });
  it("comparing digests: odd lengths, other alphabets and nothing at all are never equal", () => {
    for (const [a, b] of [["", ""], ["ab", "abc"], ["zz", "zz"], ["ab", "ab "], ["ab", "ac"]] as const) expect(sameHex(a, b)).toBe(false);
    expect(sameHex("AB", "ab")).toBe(true);
  });
});

describe("what an event may do", () => {
  it.each([
    ["checkout.session.completed", { payment_status: "unpaid" }],
    ["checkout.session.completed", { payment_status: "no_payment_required" }],
    ["checkout.session.completed", {}],
    ["refund.updated", { status: "pending" }],
    ["refund.updated", { status: "requires_action" }],
    ["charge.succeeded", { amount: 100 }],
    ["", {}],
  ])("%s %j moves no money", (type, object) => {
    const body = event(type, object);
    expect(stripe.parseWebhook(signed(body), body, NOW).kind).toBe("ignored");
  });
  it("amounts sent as text are dropped, so they can't settle an order", () => {
    const body = event("checkout.session.completed", { id: "cs", payment_status: "paid", amount_total: "100", currency: 5 });
    expect(stripe.parseWebhook(signed(body), body, NOW)).toMatchObject({ amountMinor: undefined, currency: undefined });
  });
  it("Razorpay: one changed byte breaks it, and a missing event id falls back to the same id every time", () => {
    const rzp = new RazorpayProvider("id", "s", "wh");
    const body = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { id: "r1", payment_id: "p1", amount: 5, currency: "INR" } } } });
    const headers = new Headers({ "x-razorpay-signature": hmacHex("wh", body) });
    expect(() => rzp.parseWebhook(headers, `${body} `)).toThrow("Bad signature");
    expect(rzp.parseWebhook(headers, body).eventId).toBe(rzp.parseWebhook(headers, body).eventId);
  });
});

describe("half-connected providers", () => {
  it("blank keys don't count as connected", () => {
    expect(paymentsConfigFromEnv({ STRIPE_SECRET_KEY: "  ", STRIPE_WEBHOOK_SECRET: "x", RAZORPAY_KEY_ID: "a", RAZORPAY_KEY_SECRET: "b", RAZORPAY_WEBHOOK_SECRET: "" })).toEqual({ stripe: undefined, razorpay: undefined });
  });
  it("an event for a provider that isn't connected never reaches the database", async () => {
    const db = { rpc: () => expect.unreachable("no event may be applied") } as unknown as Db;
    await expect(applyWebhook(db, {}, "stripe", signed(paid), paid, NOW)).rejects.toMatchObject({ code: "provider_unavailable" });
    await expect(applyWebhook(db, { stripe: { secretKey: "sk", webhookSecret: "other" } }, "stripe", signed(paid), paid, NOW)).rejects.toMatchObject({ code: "security_rejected" });
  });
});

describe("when the provider fails", () => {
  const config = { stripe: { secretKey: "sk_live_secret", webhookSecret: "wh" } };
  type Call = { fn: string; args: Record<string, unknown> };
  function deps(fetchImpl: () => Promise<Response>, rows: { order?: unknown; attach?: unknown } = {}) {
    const calls: Call[] = [];
    const rpc = (result: (fn: string) => unknown) => async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, args }), { data: result(fn), error: null });
    const order = { id: "o1", status: "created", provider: null, checkout_url: null, expires_at: new Date(Date.now() + 3_600_000).toISOString(), amount_minor: 500, currency: "USD", description: "x", ...(rows.order as object) };
    const db = {
      rpc: rpc((fn) => (fn === "payment_order_open" ? order : { id: "refund-1" })),
      from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { provider: "stripe", provider_payment_ref: "pi_1" } }) }) }) }),
    };
    const service = { rpc: rpc(() => rows.attach ?? {}) };
    return { calls, deps: { db, service, config, appOrigin: "https://app", fetchImpl } as unknown as PaymentDeps };
  }

  it.each([
    ["is unreachable", async () => Promise.reject(new Error("ETIMEDOUT"))],
    ["answers an error page", async () => new Response("<html>502</html>", { status: 502 })],
    ["refuses", async () => new Response(JSON.stringify({ error: { message: "Invalid API Key: sk_live_secret", code: "x" } }), { status: 401 })],
  ])("checkout: a provider that %s records nothing and leaks nothing", async (_what, fetchImpl) => {
    const d = deps(fetchImpl as () => Promise<Response>);
    const e = (await openCheckout(d.deps, "lic").catch((x: unknown) => x)) as DomainError;
    expect(e.code).toBe("provider_failed");
    expect(e.message).not.toContain("sk_live");
    expect(d.calls.map((c) => c.fn)).toEqual(["payment_order_open"]);
  });

  it("checkout: a live order is reused without asking the provider; one about to expire isn't", async () => {
    const live = { status: "open", provider: "stripe", checkout_url: "https://pay/1" };
    const never = deps(async () => expect.unreachable("the provider must not be asked"), { order: live });
    expect((await openCheckout(never.deps, "lic")).checkoutUrl).toBe("https://pay/1");
    const stale = deps(async () => new Response(JSON.stringify({ id: "cs_2", url: "https://pay/2", expires_at: t0 })), { order: { ...live, expires_at: new Date(Date.now() + 60_000).toISOString() } });
    expect((await openCheckout(stale.deps, "lic")).checkoutUrl).toBe("https://pay/2");
  });

  it("refund: a refusal releases the held amount and still reports the failure", async () => {
    const d = deps(async () => new Response("{}", { status: 400 }));
    await expect(requestRefund(d.deps, "o1", { amountMinor: 100, reason: "Not used" })).rejects.toMatchObject({ code: "provider_failed" });
    expect(d.calls.at(-1)).toMatchObject({ fn: "payment_refund_attach", args: { p_refund: "refund-1", p_failed: true } });
  });

  it("refund: when the webhook got there first, the refund it recorded is the one returned", async () => {
    const d = deps(async () => new Response(JSON.stringify({ id: "re_1", status: "succeeded" })), { attach: { id: "from-webhook" } });
    expect((await requestRefund(d.deps, "o1", { amountMinor: 100, reason: "Not used" })).refundId).toBe("from-webhook");
  });

  it.each([{ amountMinor: 0, reason: "abc" }, { amountMinor: -5, reason: "abc" }, { amountMinor: 1.5, reason: "abc" }, { amountMinor: "100", reason: "abc" }, { amountMinor: 5, reason: "  a " }, { amountMinor: 5, reason: "x".repeat(501) }, {}, null])(
    "refund of %j is refused before anything is recorded",
    async (raw) => {
      const d = deps(async () => new Response("{}"));
      await expect(requestRefund(d.deps, "o1", raw)).rejects.toThrow();
      expect(d.calls).toEqual([]);
    },
  );
});

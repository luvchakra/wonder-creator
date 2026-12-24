import { listPayments, paymentsConfigFromEnv, paymentsReadiness } from "@wonder/creator-payments";
import { withApi } from "@/lib/api";

/**
 * GET /api/v1/payments[?licenseId=] — payments the creator received or made (RLS: payee or payer only), and which
 * providers are connected, so a payment or refund is only offered when it can work.
 */
export const GET = withApi(async ({ db, req }) => {
  const licenseId = req.nextUrl.searchParams.get("licenseId") ?? undefined;
  const { stripe, razorpay } = paymentsReadiness(paymentsConfigFromEnv());
  return { connected: { stripe, razorpay }, payments: await listPayments(db, { licenseId: licenseId && /^[0-9a-f-]{36}$/i.test(licenseId) ? licenseId : undefined }) };
});

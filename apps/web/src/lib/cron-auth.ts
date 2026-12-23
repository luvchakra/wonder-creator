import { timingSafeEqual } from "node:crypto";

/** Whether a background-job call carries CRON_SECRET. Compared as bytes: a header can hold characters longer than one. */
export function cronAuthorized(req: { headers: Headers }): boolean {
  const secret = Buffer.from(process.env.CRON_SECRET ?? "");
  const got = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  return secret.length > 0 && got.length === secret.length && timingSafeEqual(got, secret);
}

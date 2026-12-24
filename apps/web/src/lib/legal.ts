/**
 * Who operates Wonder Creator, as the legal pages name it (docs/compliance/privacy.md). The registered name and address
 * come from configuration and are never made up: until they are set, the pages name WonderApps, the operator its own
 * site already states, and leave the address out.
 */
export const OPERATOR_BRAND = "WonderApps";

export type Operator = { name: string; address: string | null };

export function operator(env: Record<string, string | undefined> = process.env): Operator {
  return { name: env.WONDERCREATOR_LEGAL_NAME?.trim() || OPERATOR_BRAND, address: env.WONDERCREATOR_LEGAL_ADDRESS?.trim() || null };
}

/** NOTICE_VERSION (YYYY-MM-DD) as people write a date: "24 December 2026". */
export function noticeDate(version: string): string {
  return new Date(`${version}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Who operates Wonder Creator, as the legal pages name it (docs/compliance/privacy.md). The registered name and address
 * come from configuration and are never made up: until they are set, the pages say "WonderApps, based in India" (owner,
 * 24 Dec 2026), with no street address and no personal name.
 */
export const OPERATOR_BRAND = "WonderApps";
export const OPERATOR_PLACE = "based in India";

export type Operator = { name: string; where: string };

export function operator(env: Record<string, string | undefined> = process.env): Operator {
  return { name: env.WONDERCREATOR_LEGAL_NAME?.trim() || OPERATOR_BRAND, where: env.WONDERCREATOR_LEGAL_ADDRESS?.trim() || OPERATOR_PLACE };
}

/** NOTICE_VERSION (YYYY-MM-DD) as people write a date: "24 December 2026". */
export function noticeDate(version: string): string {
  return new Date(`${version}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

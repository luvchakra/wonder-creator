/**
 * The lasting test site (docs/test-site.md) runs the same code as the live one against its own database of made-up data.
 * `WONDERCREATOR_TEST_SITE=on` is set only there: every page says so, and search engines are asked to stay away.
 */
export const isTestSite = (env: { WONDERCREATOR_TEST_SITE?: string } = process.env as { WONDERCREATOR_TEST_SITE?: string }) =>
  env.WONDERCREATOR_TEST_SITE?.trim().toLowerCase() === "on";

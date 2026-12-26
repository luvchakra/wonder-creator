#!/usr/bin/env node
// Keeps the lasting test site up to date (docs/test-site.md).
//
//   npm run test-site -- update [branch|commit]   new migrations, then build that code (default: main)
//   npm run test-site -- migrate | deploy [ref]   one half of it
//   npm run test-site -- settings                 sign-in rules and Vercel settings (after changing them in code)
//   npm run test-site -- seed [password]          made-up people; on a later run, only a new password
//   npm run test-site -- admin <email>            a real person's administrator account; then deploy
//                                                 (its password, when there is one: TEST_SITE_PASSWORD)
import { keys, management, migrate, SITE } from "./test-site/supabase.mjs";
import { PEOPLE, ensureUser, seed } from "./test-site/seed.mjs";
import { addAdmin, configure, deploy } from "./test-site/vercel.mjs";

/** Like live, except: accounts are confirmed at once, because the test site sends no email. */
const signInSettings = () =>
  management("/config/auth", {
    method: "PATCH",
    body: { site_url: SITE, uri_allow_list: `${SITE}/auth/callback**`, mailer_autoconfirm: true, mailer_otp_length: 8, security_update_password_require_current_password: true, mailer_secure_email_change_enabled: true },
  });

const [command, arg] = process.argv.slice(2);
const commands = {
  update: async () => {
    await migrate();
    await deploy(arg);
  },
  migrate,
  deploy: () => deploy(arg),
  settings: async () => {
    await signInSettings();
    await configure(PEOPLE.admin.email);
  },
  seed: () => seed(arg),
  admin: async () => {
    const email = arg?.trim().toLowerCase();
    if (!/^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(email ?? "")) throw new Error("Which email? npm run test-site -- admin <email>");
    const password = process.env.TEST_SITE_PASSWORD;
    await ensureUser({ email }, password, (await keys()).secret);
    await addAdmin(email);
    console.log(`Account and administrator access saved${password ? ", with its password" : ". No password was set"}. Deploy to apply the access.`);
  },
};
if (!commands[command]) {
  console.error(`usage: npm run test-site -- ${Object.keys(commands).join(" | ")}`);
  process.exit(1);
}
await commands[command]();

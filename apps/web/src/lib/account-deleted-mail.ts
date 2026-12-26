import "server-only";
import { mailFailed, sendAppMail } from "./admin-mail";
import { isLogoTrial, sendLogoTrial } from "./logo-trial";
import { platformEnv } from "./platform-connections";

/** Tells someone their account is gone, at the address it used (docs/security.md). Without a connected mailbox nothing is sent. Never throws. */
export async function mailAccountDeleted(email: string): Promise<void> {
  try {
    const env = await platformEnv();
    await sendAppMail(
      env,
      [email],
      "Your account has been deleted",
      {
        title: "Your account has been deleted",
        lines: ["Your Wonder Creator account is gone, along with your profile, Materials, Creations and files. This can’t be undone.", "You can sign up again with this address whenever you like."],
        footer: { text: "You’re getting this because an account with this address was deleted. If that wasn’t you,", link: { label: "tell us", path: "/contact" } },
      },
      mailFailed,
    );
    if (isLogoTrial(email)) await sendLogoTrial(email, env); // temporary: logo-trial.ts
  } catch (e) {
    mailFailed(e instanceof Error ? e.message.slice(0, 200) : "unknown");
  }
}

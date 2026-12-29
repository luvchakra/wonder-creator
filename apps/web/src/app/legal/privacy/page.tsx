import { AppName } from "@wonder/ui";
import Link from "@/components/link";
import { contactLink } from "@/components/public/site-chrome";
import { grievanceOfficer, operator } from "@/lib/legal";
import { freshPlatformEnv } from "@/lib/platform-connections";
import { NOTICE_VERSION } from "@wonder/creator-identity/privacy-options";
import { LegalDocument, type LegalSection } from "../legal-document";
import { brandText } from "@/lib/branding";

export const metadata = { title: "Privacy notice" };

/** Read on each visit, so a Grievance Officer saved in Platform admin shows without a new deployment. */
export const dynamic = "force-dynamic";

/**
 * Privacy notice (GDPR Arts. 13–14; India DPDP Act 2023 §5). Plain language first. Material changes bump
 * NOTICE_VERSION, which asks every creator to agree again. Wording is reviewed by counsel (docs/compliance/privacy.md).
 */
export default async function PrivacyNoticePage() {
  const rename = await brandText();
  const { name, where } = operator();
  const privacy = contactLink(process.env.WONDERCREATOR_PRIVACY_CONTACT);
  const grievance = grievanceOfficer(await freshPlatformEnv());

  const sections: LegalSection[] = [
    {
      id: "who-we-are",
      title: "Who we are",
      body: (
        <>
            <p>
              <AppName /> is operated by {name}, {where} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). We are the controller (GDPR) and Data Fiduciary (DPDP) for the personal data described here.
              {privacy ? <> Write to us about privacy at <a href={privacy.href} className="underline">{privacy.label}</a>.</> : " You can reach us about privacy from Settings › Privacy & Security › Make a privacy request."}
            </p>
        </>
      ),
    },
    {
      id: "what-we-process-and-why",
      title: "What we process and why",
      body: (
        <>
            <div role="region" aria-label="What we process and why, as a table" tabIndex={0} className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Purpose</th>
                    <th scope="col">Legal basis</th>
                  </tr>
                </thead>
                <tbody className="text-[14px]">
                  <tr><td>Email, password (hashed), name, handle — or, if you continue with Google, the name and email address your Google account shares</td><td>Your account and signing in</td><td>Contract (GDPR 6(1)(b)); consent / legitimate use (DPDP §§6–7)</td></tr>
                  <tr><td>Profile, Materials, Creations, notes, voice, uploads</td><td>Providing the studio you asked for</td><td>Contract; your consent</td></tr>
                  <tr><td>Material you ask CreativeMind to work on</td><td>AI assistance, only when you use it</td><td>Contract; your consent</td></tr>
                  <tr><td>Huddle audio/video, messages</td><td>Live sessions — dissolved when everyone leaves; only what you choose to keep is stored</td><td>Contract</td></tr>
                  <tr><td>Payment records (amount, status, provider reference)</td><td>Licences, payouts, refunds, tax and accounting</td><td>Contract; legal obligation (GDPR 6(1)(c); DPDP §7(c))</td></tr>
                  <tr><td>Sign-in history, IP address, device, audit trail</td><td>Security, fraud prevention, accountability</td><td>Legitimate interests (GDPR 6(1)(f)); DPDP §7(i)</td></tr>
                  <tr><td>Usage measures (counts and timings, never content)</td><td>Improving the product — only if you turn it on</td><td>Consent (GDPR 6(1)(a); DPDP §6)</td></tr>
                  <tr><td>Your email address, and which message or invitation we last emailed you about</td><td>Telling you when someone writes to you, invites you, or asks for or answers a licence. The email names the person, never what they wrote; you can turn these off in Settings or from the email</td><td>Legitimate interests (GDPR 6(1)(f)); DPDP §7(a)</td></tr>
                  <tr><td>What kind of place you came from when you joined, the name of the link, and the first page you opened</td><td>Seeing which of our posts and pages help people find us</td><td>Legitimate interests (GDPR 6(1)(f)); consent (DPDP §6)</td></tr>
                  <tr><td>Product emails</td><td>News about features — only if you turn it on</td><td>Consent</td></tr>
                  <tr><td>A message you send us from the Contact page: your name, email address, what it&rsquo;s about, your words, and the page and browser you sent it from</td><td>Answering you</td><td>Legitimate interests (GDPR 6(1)(f)); DPDP §7(i)</td></tr>
                  <tr><td>Your email address, if you join the waitlist before you can create an account</td><td>Telling you when it opens, and nothing else</td><td>Consent (GDPR 6(1)(a); DPDP §6)</td></tr>
                  <tr><td>If you join by an invite link before we open: your email address and which link it was</td><td>Letting you in, and knowing who is trying the app early</td><td>Contract; consent</td></tr>
                  <tr><td>Feedback you send from inside the app, and reports you make about content or people, which our administrators read together with the item reported</td><td>Improving the product; keeping people safe</td><td>Legitimate interests; DPDP §7(i)</td></tr>
                  <tr><td>What a source you connect lets us read (see &ldquo;Connected accounts and Google data&rdquo;)</td><td>Suggesting what you could bring in</td><td>Consent</td></tr>
                  <tr><td>Books you add, your place in them, and your Kindle address if you give one</td><td>Your private shelf, reader and sending to Kindle</td><td>Contract</td></tr>
                  <tr><td>A job application you send from our Careers pages</td><td>Passed to WonderWorks, which runs hiring for us; this app keeps no copy</td><td>Steps you ask for before a contract; consent</td></tr>
                </tbody>
              </table>
            </div>
            <p>We don&rsquo;t sell personal data, don&rsquo;t show third-party advertising, don&rsquo;t track you across other sites, and never use your material to train AI models.</p>

            <p>Most of this comes from you. Some comes from others: Google when you sign in with it or connect it, people who mention, credit or invite you, and payment providers, which tell us whether a payment went through.</p>
            <p>
              When you create an account, we save what kind of place you came from (such as a search engine, a social network or one of our own links), the name of that link and the first page you opened. We use this only to see which of our posts and pages help people find us. Until you join, it stays in
              your browser tab. We don&rsquo;t use a cookie for it, we don&rsquo;t save your IP address with it, and it is deleted with your account.
            </p>
            <p>Public pages are counted by day only. We don&rsquo;t record who visited.</p>
        </>
      ),
    },
    {
      id: "connected-accounts-and-google-data",
      title: "Connected accounts and Google data",
      body: (
        <>
            <p>Connecting Gmail or Google Calendar is optional, separate from signing in, and read-only. We never send, change or delete anything there.</p>
            <ul>
              <li><strong>What we read</strong>: from Gmail, the subject, date and short preview of recent messages; from Calendar, the title, date and town of events. We fetch a whole message only when you choose to bring it in.</li>
              <li><strong>What we do with it</strong>: suggest things you could turn into Creations, and nothing else. Where AI writes a suggestion, it receives only shortened titles and previews with details such as links, phone numbers and email addresses taken out.</li>
              <li><strong>How long</strong>: what we found expires after 30 days. Disconnecting deletes it at once and removes our access. What you brought in stays yours until you delete it.</li>
            </ul>
            <p>
              <AppName />&rsquo;s use and transfer of information received from Google APIs adheres to the{" "}
              <a href="https://developers.google.com/terms/api-services-user-data-policy" className="underline">Google API Services User Data Policy</a>, including its Limited Use requirements. We don&rsquo;t use it for advertising, sell it, or use it
              to train AI models, and people don&rsquo;t read it unless you ask us to, or security or the law requires it.
            </p>
            <p>
              Features that look up YouTube videos use YouTube API Services; the <a href="https://policies.google.com/privacy" className="underline">Google Privacy Policy</a> covers what Google does with that. You can remove <AppName />&rsquo;s access to
              your Google account at any time in your <a href="https://myaccount.google.com/connections" className="underline">Google account&rsquo;s connections</a>.
            </p>
        </>
      ),
    },
    {
      id: "who-receives-your-data",
      title: "Who receives your data",
      body: (
        <>
            <p>
              A small set of providers process data for us under contract — hosting, database, email, AI, live media and payments. They&rsquo;re listed, with what they receive and where, on our{" "}
              <Link href="/legal/subprocessors" className="underline">subprocessors page</Link>. Card and bank details are entered on the payment provider&rsquo;s own pages and never reach our servers.
            </p>
            <p>Our team sees your account details, such as your name, email address and when you last used the app, in the WonderApps dashboard, to run the app and look after accounts.</p>
            <p>
              Feedback and complaints: we read what you send us there. Your words, without your name or contact details added, also go into the ticket system of WonderApps, which runs <AppName />. They are stored in India, seen only by its administrators, and removed
              after 12 months, or sooner if you delete your account or ask us to. An AI tool may read them to help fix the problem.
            </p>
            <p>Some features reach other services when you use them, and send only what the feature needs:</p>
            <ul>
              <li>links you paste are fetched to show a preview, and videos play from YouTube&rsquo;s privacy-enhanced player;</li>
              <li>searches for books, pictures and videos, and a word you look up, go to the library or dictionary that answers them, without your name or account;</li>
              <li>pictures from outside libraries may load straight from them, so they see your IP address, as with any website;</li>
              <li>a book you send to Kindle goes by email to Amazon;</li>
              <li>if you connect your own AI key, the material you choose goes to that provider under your agreement with it.</li>
            </ul>
            <p>
              Other people see what you share with them or make public. We may also disclose data where the law requires it, to protect people or our rights, or to a new operator if <AppName /> changes hands. We&rsquo;d tell you before that happened, and the new operator would have to honour this notice.
            </p>
        </>
      ),
    },
    {
      id: "international-transfers",
      title: "International transfers",
      body: (
        <>
            <p>Our app is hosted in India (Mumbai). Some providers process data in other countries. For data from the EU/UK we rely on adequacy decisions or Standard Contractual Clauses; under the DPDP Act we transfer only to countries the Government hasn&rsquo;t restricted.</p>
        </>
      ),
    },
    {
      id: "how-long-we-keep-it",
      title: "How long we keep it",
      body: (
        <>
            <ul>
              <li>Your account and work: until you delete them or your account. Deleting your account erases them; backups roll off within 30 days. Spaces you share with others are handed to someone you choose, or deleted, as you decide.</li>
              <li>Something you delete that a page you published still shows: you choose whether it comes off the page too. If you keep it there, it stays until you update the page or take it down.</li>
              <li>Expired share links, deleted replies, finished background jobs: purged 30 days after they stop being needed. Capture receipts: 90 days. AI proposals you didn&rsquo;t act on: 90 days.</li>
              <li>Payment and accounting records: as long as tax and company law require (typically 8 years in India, up to 10 in the EU), then deleted.</li>
              <li>Security and audit records: kept as evidence of what happened and can&rsquo;t be edited; once your account is deleted they no longer link to your name, email or profile.</li>
              <li>Our note of which message or invitation we emailed you about: 30 days.</li>
              <li>Privacy requests: kept for 3 years after they&rsquo;re closed, as proof they were handled.</li>
              <li>Messages you send from the Contact page: 12 months, then deleted. Ask us to delete one sooner and we will.</li>
              <li>An email address on the waitlist: 12 months at most, then deleted. Ask us to take it off sooner and we will.</li>
              <li>Which invite link you joined by: until you delete your account. An address typed on an invite page that never signs in: 30 days.</li>
              <li>What you send from Feedback / complaints, with the page you came from: until you delete your account. Ask us to delete it sooner and we will.</li>
            </ul>
        </>
      ),
    },
    {
      id: "your-rights",
      title: "Your rights",
      body: (
        <>
            <ul>
              <li><strong>Access and portability</strong> — download your data and your files: Settings › Privacy &amp; Security › Export my data. A very large account comes in several parts. A file held back by our safety check is listed but not included; ask us about anything that&rsquo;s missing.</li>
              <li><strong>Correction</strong> — edit your profile directly, or ask us to correct anything else.</li>
              <li><strong>Erasure</strong> — delete individual work at any time, or your whole account from Settings.</li>
              <li><strong>Withdraw consent</strong> — turn usage measures or emails off in Settings, as easily as you turned them on. Withdrawal doesn&rsquo;t affect what happened before it.</li>
              <li><strong>Object or restrict</strong> — to processing based on legitimate interests.</li>
              <li><strong>Nominate</strong> someone to exercise your rights if you die or become unable to (DPDP §14).</li>
              <li><strong>Grievance redressal</strong> — raise a complaint with us first; we answer within 30 days.</li>
            </ul>
            <p>Make any request from Settings › Privacy &amp; Security › Make a privacy request. We track each one and answer within one month (GDPR) / the period DPDP Rules prescribe, whichever is shorter. We don&rsquo;t make decisions about you based solely on automated processing that have legal or similarly significant effects.</p>
        </>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: (
        <>
            <p><AppName /> is for people aged 18 and over. We ask you to confirm your age when you join and don&rsquo;t knowingly process children&rsquo;s data; if we learn an account belongs to a child, we close it and erase its data.</p>
        </>
      ),
    },
    {
      id: "security-and-breaches",
      title: "Security and breaches",
      body: (
        <>
            <p>
              We protect data with encryption in transit, database-level access rules, two-step verification, audit trails and the other measures on our <Link href="/legal/security" className="underline">security page</Link>. If a breach
              affects your data, we&rsquo;ll tell you and the relevant authorities without undue delay — within 72 hours for supervisory authorities where GDPR applies, and as the DPDP Rules require for the Data Protection Board.
            </p>
        </>
      ),
    },
    {
      id: "cookies-and-storage-on-your-device",
      title: "Cookies and storage on your device",
      body: (
        <>
            <p>
              We use only the cookies needed to keep you signed in securely. There are no advertising or cross-site tracking cookies, so there&rsquo;s no cookie banner. We also keep a few things in your browser, such as unsent notes, a recording that hasn&rsquo;t saved yet, your
              reading settings and where you put the player, and, until you join, what kind of place you came from. Clearing your browser&rsquo;s data removes them.
            </p>
        </>
      ),
    },
    {
      id: "grievances-and-complaints",
      title: "Grievances and complaints",
      body: (
        <>
            <p>
              {grievance ? <>Our Grievance Officer: {grievance}. </> : "Raise a grievance with us through a privacy request in Settings. "}
              If you&rsquo;re not satisfied with our answer, you may complain to the Data Protection Board of India, or, in the EU/UK, to your local data-protection authority.
            </p>
        </>
      ),
    },
    {
      id: "changes",
      title: "Changes",
      body: (
        <>
            <p>When this notice changes materially we update the version above and ask you to read and agree again before you continue.</p>
        </>
      ),
    },
  ];

  return (
    <LegalDocument
      title="Privacy notice"
      version={NOTICE_VERSION}
      intro={rename("Wonder Creator is a place to make things. What you make, and what you bring in to make it, belongs to you. This notice explains what personal data we process, why, for how long, who receives it, and the rights you have under the EU/UK General Data Protection Regulation (GDPR) and India’s Digital Personal Data Protection Act, 2023 (DPDP).")}
      changed="This version adds what happens to feedback and complaints: your words, without your name, also go into the WonderApps ticket system for up to 12 months, and an AI tool may read them to help fix the problem. Nothing else has changed."
      sections={sections}
    />
  );
}

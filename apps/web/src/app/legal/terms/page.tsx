import { AppName } from "@wonder/ui";
import Link from "@/components/link";
import { contactLink } from "@/components/public/site-chrome";
import { operator } from "@/lib/legal";
import { TERMS_VERSION } from "@wonder/creator-identity/privacy-options";
import { LegalDocument, type LegalSection } from "../legal-document";
import { brandText } from "@/lib/branding";

export const metadata = { title: "Terms of Service" };

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className="underline">
    {children}
  </a>
);

/** Terms of Service, in plain language. Counsel reviews them before the public launch (docs/compliance/privacy.md). */
export default async function TermsPage() {
  const rename = await brandText();
  const { name, where } = operator();
  const contact = contactLink(process.env.WONDERCREATOR_CONTACT_EMAIL) ?? contactLink(process.env.WONDERCREATOR_PRIVACY_CONTACT);
  const contactPage = (
    <Link href="/contact" className="underline">
      Contact page
    </Link>
  );

  const sections: LegalSection[] = [
    {
      id: "agreement",
      title: "This agreement",
      body: (
        <>
          <p>
            <AppName /> is operated by {name}, {where} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). These terms are the agreement between you and us. By creating an account or using <AppName /> you accept them. If you don&rsquo;t, please
            don&rsquo;t use it.
          </p>
          <p>If you use <AppName /> for a company or another organisation, you confirm that you may accept these terms for it.</p>
        </>
      ),
    },
    {
      id: "account",
      title: "Your account",
      body: (
        <ul>
          <li>You must be 18 or older and give accurate details.</li>
          <li>Keep your password private, and turn on two-step verification if you can.</li>
          <li>You&rsquo;re responsible for what happens under your account. Tell us promptly if you think someone else has used it.</li>
          <li>Don&rsquo;t sell your account, hand it to someone else, or open a new one to get around a suspension.</li>
        </ul>
      ),
    },
    {
      id: "your-work",
      title: "Your work stays yours",
      body: (
        <>
          <ul>
            <li>You keep every right you have in what you create and bring in.</li>
            <li>
              You give us a worldwide, non-exclusive, royalty-free permission to store, copy, process, adapt (for example, resize or convert) and show your work, only so that we can run <AppName /> for you and show the work to
              the people you share it with or publish it to. Our service providers may do this for us, for the same purpose.
            </li>
            <li>That permission ends when you delete the work or your account, except for backups until they expire, copies other people were allowed to keep, and anything the law requires us to keep.</li>
            <li>We never use your material to train AI models, and never sell it.</li>
          </ul>
          <p>
            You&rsquo;re responsible for what you create, bring in and publish. Only bring in material you have the right to use. Rights you record are your own statements: we don&rsquo;t verify them, and we don&rsquo;t grant rights on
            anyone&rsquo;s behalf.
          </p>
        </>
      ),
    },
    {
      id: "together",
      title: "Making things with others",
      body: (
        <ul>
          <li>When you invite people to a Creative Room, a part, a Community or a Huddle, they can see and use what you share there, as its settings allow.</li>
          <li>Each person keeps the rights in what they contribute. Shares, credits and agreements you record are between the people who made them. We keep the record; we&rsquo;re not a party to it.</li>
          <li>Anyone can see work you make public. If you allow downloads or embedding, copies may stay with others after you take the original down.</li>
        </ul>
      ),
    },
    {
      id: "ai",
      title: "CreativeMind and other AI features",
      body: (
        <ul>
          <li>AI suggestions, text, pictures and video can be wrong, incomplete, or similar to what someone else receives. Check them before you rely on them or publish them.</li>
          <li>As between you and us, what AI makes for you here is yours. We can&rsquo;t promise that the law gives it copyright protection, or that it doesn&rsquo;t resemble someone else&rsquo;s work.</li>
          <li>Don&rsquo;t use AI features to deceive people, to imitate a real person without their permission, or to pass off realistic AI-made pictures, sound or video as real. Label them where the law asks for it.</li>
          <li>If you connect your own AI key, your agreement with that provider, and its charges, apply to you directly.</li>
          <li>Rights, commercial and destructive actions always need your explicit approval.</li>
        </ul>
      ),
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      body: (
        <>
          <p>Don&rsquo;t use <AppName /> to:</p>
          <ul>
            <li>break the law, or infringe anyone&rsquo;s copyright, trade mark, privacy or other rights;</li>
            <li>share sexual content involving minors, or intimate images of anyone without their consent;</li>
            <li>threaten, harass or bully people, promote hatred, violence or terrorism, or encourage self-harm;</li>
            <li>impersonate people, mislead or defraud them, or send spam;</li>
            <li>spread malware, break or test our security except as our <Link href="/legal/security" className="underline">security page</Link> allows, or reach other people&rsquo;s data;</li>
            <li>overload the service, or collect data from it by automated means without our written permission.</li>
          </ul>
        </>
      ),
    },
    {
      id: "reports",
      title: "Reports and copyright complaints",
      body: (
        <>
          <p>
            Signed in, you can report a post, a reply or a conversation from its More menu. Anyone can report something on <AppName /> from our {contactPage}
            {contact ? <> or at <A href={contact.href}>{contact.label}</A></> : null}.
          </p>
          <p>If you believe something here infringes your copyright or another right, tell us:</p>
          <ul>
            <li>your name and how to reach you;</li>
            <li>the work or right concerned, and that you own it or may act for the owner;</li>
            <li>the address of the page where the material appears;</li>
            <li>that you believe in good faith the use isn&rsquo;t allowed, and that what you&rsquo;ve told us is accurate.</li>
          </ul>
          <p>We review each report, act within the time the law sets, and tell the person who posted the material unless the law prevents it. They can answer if they think it&rsquo;s a mistake. We close accounts that infringe repeatedly.</p>
        </>
      ),
    },
    {
      id: "payments",
      title: "Licences, payments and refunds",
      body: (
        <ul>
          <li>When you license your work through <AppName />, the licence is between you and the licensee, on the terms you set.</li>
          <li>Payments are processed by Stripe or Razorpay under their own terms; we never see card or bank details.</li>
          <li>Amounts, currencies and any fees are shown before you pay.</li>
          <li>Refunds are issued by the creator who was paid, to the original payment method, and are recorded with the original payment. This doesn&rsquo;t limit any right to a refund the law gives you.</li>
          <li>You&rsquo;re responsible for taxes on income you receive.</li>
        </ul>
      ),
    },
    {
      id: "other-services",
      title: "Other services",
      body: (
        <>
          <p>Some features work with services we don&rsquo;t run, such as Google, Amazon Kindle, book and picture libraries, and payment providers. Their own terms apply to your use of them, and we aren&rsquo;t responsible for them.</p>
          <p>
            Some features use YouTube API Services. By using those features you also agree to the <A href="https://www.youtube.com/t/terms">YouTube Terms of Service</A>.
          </p>
        </>
      ),
    },
    {
      id: "our-service",
      title: "Our service",
      body: (
        <>
          <p>We own <AppName /> itself: its software, design, name and logo. You may use it as these terms allow, but not copy, resell or take apart the software, except where the law lets you.</p>
          <p>We keep improving <AppName />, so features may change or end. If you send us ideas or feedback, we may use them without owing you anything.</p>
        </>
      ),
    },
    {
      id: "ending",
      title: "Suspension and ending",
      body: (
        <ul>
          <li>You can stop at any time and delete your account in Settings. Export your data first if you want a copy. If other people are in a Creative Room or Community you own, you choose who takes it over, or that it&rsquo;s deleted for everyone.</li>
          <li>We may remove content, or suspend or close an account, if it breaks these terms or the law, or puts people or the service at risk. We&rsquo;ll tell you why, and you can ask us to look again, unless the law prevents it.</li>
          <li>If we end <AppName />, we&rsquo;ll give reasonable notice and a chance to export your work.</li>
          <li>Terms that by their nature should continue, such as those on licences already given, liability and disputes, do.</li>
        </ul>
      ),
    },
    {
      id: "disclaimer",
      title: "What we can't promise",
      body: (
        <p>
          We run <AppName /> with reasonable care, but it&rsquo;s provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. As far as the law allows, we give no other warranties: we can&rsquo;t promise that it will always be available, secure or
          free of errors, or that it will suit a particular purpose. Keep your own copies of work that matters to you.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Liability",
      body: (
        <>
          <p>As far as the law allows:</p>
          <ul>
            <li>we aren&rsquo;t liable for indirect losses, or for lost profits, revenue, goodwill or data;</li>
            <li>our total liability to you for everything connected with <AppName /> is limited to the greater of what you paid us in the 12 months before the claim and ₹10,000;</li>
            <li>if someone brings a claim against us because of what you brought in or published, or because you broke these terms, you cover our reasonable losses and costs from it.</li>
          </ul>
          <p>Nothing here limits liability that can&rsquo;t be limited by law, such as for fraud, or the rights you have as a consumer.</p>
        </>
      ),
    },
    {
      id: "law",
      title: "Law and disputes",
      body: (
        <p>
          Please write to us first; most problems can be settled that way. These terms are governed by the laws of India, and the courts of India decide disputes about them. If you&rsquo;re a consumer living elsewhere, you keep the protection of your
          own country&rsquo;s mandatory laws and may bring a claim in its courts where they allow it.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: (
        <p>
          We may update these terms. If a change is material, we&rsquo;ll ask you to read and agree again before you continue. If one part of these terms can&rsquo;t be enforced, the rest still applies.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact and privacy",
      body: (
        <p>
          Reach us through our {contactPage}
          {contact ? <> or at <A href={contact.href}>{contact.label}</A></> : null}. How we handle personal data is in the <Link href="/legal/privacy" className="underline">Privacy notice</Link>.
        </p>
      ),
    },
  ];

  return (
    <LegalDocument
      title="Terms of Service"
      version={TERMS_VERSION}
      intro={rename("These terms say what you can expect from Wonder Creator and what we ask of you. The short version: your work is yours, be fair to other people, and you’re in charge of what you publish.")}
      changed={rename("This version says who runs Wonder Creator and spells out the permission we need to store and show your work, how to report something, what happens if an account is suspended, the limits on our liability, and which law applies.")}
      sections={sections}
    />
  );
}

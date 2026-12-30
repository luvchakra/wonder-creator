/**
 * Who processes personal data on our behalf (GDPR Art. 28; DPDP §8(2)) — shown on /legal/subprocessors and referenced
 * from the Privacy notice and docs/compliance/privacy.md. Named by type of service; the providers
 * themselves are recorded in that document. Keep in step with the providers actually configured.
 */
export const SUBPROCESSORS = [
  { name: "Database and storage provider", purpose: "Database, sign-in and file storage", data: "Account, profile, everything you create and upload", where: "India (Mumbai)" },
  { name: "Hosting provider", purpose: "Hosting and delivery of the app", data: "Request metadata (IP address, browser), logs", where: "India (Mumbai) and global edge" },
  { name: "AI provider (text, images and video)", purpose: "CreativeMind AI, image and video generation, and search, when connected", data: "What you bring in, make and ask for. The text of your Materials and Creations is sent automatically so that search works", where: "United States / global" },
  { name: "AI provider (text)", purpose: "CreativeMind AI, when chosen as provider", data: "What you bring in, make and ask for, when you connect your own key. What you send from Feedback / complaints, when it helps us fix a problem", where: "United States" },
  { name: "Live voice and video provider", purpose: "Huddle voice and video, when connected", data: "Live audio/video streams (not recorded by us), display name", where: "Global" },
  { name: "Payment provider (international)", purpose: "Card and international payments, when connected", data: "Payer name, email, payment details entered on the provider's page", where: "United States / global" },
  { name: "Payment provider (India)", purpose: "Payments in India (UPI, cards, netbanking), when connected", data: "Payer name, email, phone, payment details entered on the provider's page", where: "India" },
  { name: "Email provider", purpose: "The mailbox that receives messages and feedback sent to us, emails you about messages, invitations and licence requests, and sends books to Kindle, when connected", data: "The name, email address and message of whoever writes to us; your email address and the name of the person an email is about; books you send and your Kindle address", where: "Global" },
  { name: "Malware-checking service", purpose: "Malware check of uploads, when connected", data: "A file fingerprint (SHA-256 hash) only — never the file", where: "Global" },
  { name: "WonderWorks", purpose: "Runs hiring for our Careers pages, when connected", data: "What you put in a job application", where: "Set out in its own privacy policy" },
] as const;

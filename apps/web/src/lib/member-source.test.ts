import { describe, expect, it } from "vitest";
import { isInvitation, joinSource, sharedLink } from "./member-source";

const SITE = "https://creator.wonderapps.biz";
const from = (path: string, referrer = "") => joinSource(`${SITE}${path}`, referrer);

describe("where a new member came from", () => {
  it("believes a link's tags before the site it was on", () => {
    expect(from("/?utm_source=youtube&utm_medium=video&utm_campaign=ww-p1", "https://www.google.com/")).toEqual({ source: "youtube", medium: "video", campaign: "ww-p1", landing: "home" });
    expect(from("/?utm_source=ig&utm_medium=social&utm_content=link_in_bio")).toEqual({ source: "instagram", medium: "profile", campaign: "bio", landing: "home" });
    expect(from("/about?utm_source=fb")).toMatchObject({ source: "facebook", landing: "about" });
    expect(from("/?utm_source=newsletter-7")?.source).toBe("other");
    expect(from("/?utm_source=direct")?.source).toBe("other");
  });

  it("saves no tag with capitals, spaces, too many letters or an email address", () => {
    for (const bad of ["YouTube", "you tube", "a".repeat(41), "a".repeat(100), "someone@example.com"]) {
      const q = encodeURIComponent(bad);
      expect(from(`/?utm_source=${q}&utm_medium=${q}&utm_campaign=${q}`)).toEqual({ source: "direct", medium: "", campaign: "", landing: "home" });
    }
  });

  it.each([
    ["https://www.google.co.in/", "google"],
    ["android-app://com.google.android.googlequicksearchbox/", "google"],
    ["https://mail.google.com/", "email"],
    ["android-app://com.google.android.gm/", "email"],
    ["https://gemini.google.com/", "ai"],
    ["https://chatgpt.com/", "ai"],
    ["https://www.bing.com/", "search"],
    ["https://search.brave.com/", "search"],
    ["https://m.youtube.com/", "youtube"],
    ["https://l.instagram.com/", "instagram"],
    ["https://lm.facebook.com/", "facebook"],
    ["https://lnkd.in/", "linkedin"],
    ["https://web.whatsapp.com/", "whatsapp"],
    ["https://t.co/", "x"],
    ["https://old.reddit.com/", "reddit"],
    ["https://works.wonderapps.biz/", "wonderapps"],
    ["https://notgoogle.example/", "other"],
    ["https://creator.wonderapps.biz/about", "direct"],
    ["https://accounts.google.com/", "direct"],
    ["https://abc.supabase.co/", "direct"],
    ["https://checkout.stripe.com/", "direct"],
    ["", "direct"],
    ["nonsense", "direct"],
  ])("%s is %s", (referrer, source) => expect(from("/", referrer)?.source).toBe(source));

  it("reads a link from our own sites by where it was, unless it still has tags", () => {
    for (const site of ["https://wonderapps.biz/", "https://www.wonderapps.biz/tools"]) expect(from("/", site)).toEqual({ source: "wonderapps", medium: "ad", campaign: "", landing: "home" });
    expect(from("/", "https://works.wonderapps.biz/")).toEqual({ source: "wonderapps", medium: "", campaign: "", landing: "home" });
    expect(from("/", "https://wonderapps.biz.evil.example/")).toEqual({ source: "other", medium: "", campaign: "", landing: "home" });
    expect(from("/?utm_source=wonderapps&utm_medium=ad&utm_campaign=home-forms", "https://wonderapps.biz/")).toEqual({ source: "wonderapps", medium: "ad", campaign: "home-forms", landing: "home" });
  });

  it("names the kind of page, never its address", () => {
    expect(from("/p/asha")?.landing).toBe("creator-page");
    expect(from("/p/asha/my-poem")?.landing).toBe("published-work");
    expect(from("/legal/privacy")?.landing).toBe("legal");
    expect(from("/somewhere/else")?.landing).toBe("other");
    expect(from("/s/secret-token")).toEqual({ source: "share", medium: "", campaign: "", landing: "shared-link" });
  });

  it("counts an invitation as shared, whatever the tags say", () => {
    const invited = from(`/sign-in?next=${encodeURIComponent("/rooms/1234?utm_source=youtube")}`, "https://mail.google.com/")!;
    expect(invited).toEqual({ source: "share", medium: "member", campaign: "room", landing: "sign-in" });
    expect(isInvitation(invited)).toBe(true);
    expect(isInvitation(from(`/?${new URL(sharedLink(`${SITE}/`, "creation")).searchParams}`)!)).toBe(false);
  });

  it("finds the tags of a page that sent them to sign in", () => {
    const link = new URL(sharedLink(`${SITE}/creators/asha`, "profile"));
    expect(from(`/sign-in?next=${encodeURIComponent(link.pathname + link.search)}`)).toEqual({ source: "share", medium: "member", campaign: "profile", landing: "sign-in" });
    expect(from("/sign-in?next=//evil.example")?.source).toBe("direct");
  });

  it("never starts from a page opened from an email or half-way through signing in", () => {
    for (const p of ["/auth/confirm?token_hash=x", "/consent", "/onboarding", "/reset-password", "/sign-in/verify"]) expect(from(p, "https://mail.google.com/")).toBeNull();
  });
});

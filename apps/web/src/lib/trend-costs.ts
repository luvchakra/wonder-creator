/**
 * What Trend Kit's paid steps use and roughly cost, said before anyone presses them (docs/trend-kit.md › What costs
 * money). Finding trends is free. Estimates in US dollars from the providers' price lists of 25 Dec 2026; the app
 * charges nobody, so every line says who does pay.
 */

/** Who writes the scripts: the creator's own key, the app's AI, the free offline model (development), or nobody. */
export interface TrendWriter {
  source: "own_key" | "platform" | "offline" | "none";
  provider: "anthropic" | "gemini" | null;
  /** The creator picked a model themselves, so the estimate for the recommended one may be off. */
  chosenModel: boolean;
}

export interface StepCost {
  paid: boolean;
  lines: string[];
}

const SCRIPTS_USD = { anthropic: "usually US$0.10 to US$0.50 a topic", gemini: "usually under US$0.10 a topic" } as const;
const WHO = { anthropic: "Anthropic", gemini: "Google" } as const;
const OUR_COST = "Wonder Creator pays for that; you aren't charged.";

export function scriptsCost(writer: TrendWriter, video: boolean): StepCost {
  const lines: string[] = [];
  if (writer.source === "own_key" && writer.provider) {
    lines.push(`Uses your own ${WHO[writer.provider]} AI key: ${SCRIPTS_USD[writer.provider]}${writer.chosenModel ? ", depending on the model you chose" : ""}. ${WHO[writer.provider]} bills you for it, not Wonder Creator.`);
  } else if (writer.source === "platform") {
    lines.push(`Uses Wonder Creator's own AI: ${SCRIPTS_USD[writer.provider ?? "anthropic"]}. ${OUR_COST}`);
  } else if (writer.source === "offline") {
    lines.push("Uses the free practice model here, so the writing costs nothing.");
  }
  if (video) lines.push(`Reel 1 is made too, on Wonder Creator's account: about US$1.50 to US$12, depending on the video model. ${OUR_COST}`);
  return { paid: video || writer.source === "own_key" || writer.source === "platform", lines };
}

/** The step after the scripts: two Reels and the YouTube video (about two minutes of video), and two thumbnails. */
export function restCost(connected: { video: boolean; thumbnails: boolean }): StepCost {
  const lines: string[] = [];
  if (connected.video) lines.push(`The videos cost about US$6 to US$50 in all, depending on the video model${connected.thumbnails ? ", and the two thumbnails about US$0.15" : ""}. ${OUR_COST}`);
  else if (connected.thumbnails) lines.push(`Two pictures from Wonder Creator's own AI: about US$0.15. ${OUR_COST}`);
  return { paid: connected.video || connected.thumbnails, lines };
}

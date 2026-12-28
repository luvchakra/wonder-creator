import { describe, expect, it } from "vitest";
import { parseChatText, parseInline } from "./chat-text";

const bold = (...children: string[]) => ({ mark: "bold", children });
const italic = (...children: string[]) => ({ mark: "italic", children });

describe("parseInline", () => {
  it("reads bold, italic and code", () => {
    expect(parseInline("**Line underneath** then *soft* and _low_ `x*y*`")).toEqual([bold("Line underneath"), " then ", italic("soft"), " and ", italic("low"), " ", { mark: "code", children: ["x*y*"] }]);
  });
  it("reads one inside the other", () => {
    expect(parseInline("**a *b* c**")).toEqual([{ mark: "bold", children: ["a ", italic("b"), " c"] }]);
    expect(parseInline("*a **b***")).toEqual([{ mark: "italic", children: ["a ", bold("b")] }]);
    expect(parseInline("***both***")).toEqual([{ mark: "bold", children: [italic("both")] }]);
  });
  it("leaves lone marks, snake_case, unfinished marks and escapes alone", () => {
    expect(parseInline("2 * 3 * 4, my_var_name, **open")).toEqual(["2 * 3 * 4, my_var_name, **open"]);
    expect(parseInline("\\*not\\*")).toEqual(["*not*"]);
  });
  it("shows where a link goes instead of making it clickable", () => {
    expect(parseInline("see [this](https://a.example/x)")).toEqual(["see this (https://a.example/x)"]);
  });
});

describe("parseChatText", () => {
  it("keeps the lines of a poem inside a quote", () => {
    expect(parseChatText("**Line underneath**\n> *first line*\n> second line\n\nafter")).toEqual([
      { kind: "text", inline: [bold("Line underneath")] },
      { kind: "quote", blocks: [{ kind: "text", inline: [italic("first line"), "\nsecond line"] }] },
      { kind: "text", inline: ["after"] },
    ]);
  });
  it("reads headings, rules, code and both kinds of list", () => {
    expect(parseChatText("## Idea ##")).toEqual([{ kind: "heading", inline: ["Idea"] }]);
    expect(parseChatText("## Idea\n---\n1. one\n\n2. two\n   more\n   - in\n- a\n* b\n```\n*raw*\n```").map((b) => b.kind)).toEqual(["heading", "rule", "list", "list", "code"]);
    expect(parseChatText("2. one\n\n3. two\n   more")).toEqual([{ kind: "list", ordered: true, start: 2, items: [{ depth: 0, inline: ["one"] }, { depth: 0, inline: ["two\nmore"] }] }]);
  });
  it("copes with an unclosed code block, an empty answer and markup", () => {
    expect(parseChatText("```\nx")).toEqual([{ kind: "code", text: "x" }]);
    expect(parseChatText("  \n")).toEqual([]);
    expect(parseChatText("<b>hi</b>")).toEqual([{ kind: "text", inline: ["<b>hi</b>"] }]);
  });
  it("stays quick on hostile text", () => {
    const t = performance.now();
    parseChatText("*a ".repeat(4000) + "**b ".repeat(4000) + "_c ".repeat(4000));
    parseChatText("[".repeat(20000));
    parseChatText(`# a${" ".repeat(20000)}b`);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

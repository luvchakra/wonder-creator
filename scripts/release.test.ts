import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, shared with the other apps
import { dataChange, founderCheck, jobSuite, readSuite, ticketsIn } from "./release.mjs";

/** scripts/release.mjs is copied from wonder-apps, where it is tested in full; these are the parts Wonder Creator leans on. */
describe("release pipeline", () => {
  it("closes only the tickets a pull request says it fixes", () => {
    expect(ticketsIn("Fixes CREATOR-12, CREATOR-13.\nRefs CREATOR-20.")).toEqual({ tickets: ["creator-12", "creator-13", "creator-20"], fixes: ["creator-12", "creator-13"] });
  });

  it("holds a change only when the founder check has steps", () => {
    expect(founderCheck("Founder check:\n1. Open /about\n2. Read the price\n\nMore")).toBe("1. Open /about\n2. Read the price");
    expect(founderCheck("Founder check: none")).toBe("");
  });

  it("tells a database change that can lose data from one that only adds", () => {
    expect(dataChange("create table a (id int); -- drop table b")).toEqual([]);
    expect(dataChange("alter table a drop column b;")).toHaveLength(1);
  });

  it("reads Vitest's report", () => {
    const suite = readSuite("Unit tests", `<testsuites><testcase name="a &gt; b" time="1.2"/><testcase name="bad" time="0.9"><failure message="1 !== 2">stack</failure></testcase></testsuites>`);
    expect(suite).toMatchObject({ passed: 1, failed: 1, problems: [{ title: "bad", error: "1 !== 2" }] });
  });

  it("waits for a release only after merges that Vercel builds", () => {
    const start = readFileSync(".github/workflows/release-start.yml", "utf8");
    const ignored = JSON.parse(/paths-ignore: (\[.*\])/.exec(start)![1]) as string[];
    const build = readFileSync("apps/web/scripts/vercel-ignore-build.sh", "utf8");
    const skipped = /grep -qvE '\^\((.*)\)\|\\\.md\$'/.exec(build)![1].split("|").map((p) => p.replaceAll("\\", "").replace(/\/$/, "/**").replace(/\$$/, ""));
    expect(ignored).toEqual([...skipped, "**.md"]);
  });

  it("leaves skipped jobs and the reporting jobs out of a pull request's checks", () => {
    expect(jobSuite({ lint: { result: "failure" }, test: { result: "success" }, db: { result: "skipped" }, "report-start": { result: "failure" } })).toMatchObject({ passed: 1, failed: 1 });
  });
});

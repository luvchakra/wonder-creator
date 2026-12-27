import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, run by the release workflow with nothing installed
import { migrationState } from "./await-migrations.mjs";
// @ts-expect-error plain JavaScript, shared with the other apps
import { dataChange, founderCheck, jobSuite, readSuite, skipsBuild, ticketsIn } from "./release.mjs";

/** scripts/release.mjs is copied from wonder-apps, where it is tested in full; these are the parts Wonder Creator leans on. */
describe("release pipeline", () => {
  it("closes only the tickets a pull request says it fixes", () => {
    expect(ticketsIn("Fixes CREATOR-12, CREATOR-13.\nRefs CREATOR-20.")).toEqual({ tickets: ["creator-12", "creator-13", "creator-20"], fixes: ["creator-12", "creator-13"] });
  });

  it("reads the founder check's steps", () => {
    expect(founderCheck("Founder check:\n1. Open /about\n2. Read the price\n\nMore")).toBe("1. Open /about\n2. Read the price");
    expect(founderCheck("Founder check: none")).toBe("");
  });

  it("tells a database change that can lose data from one that only adds", () => {
    expect(dataChange("create table a (id int); -- drop table b")).toEqual([]);
    expect(dataChange("alter table a drop column b;")).toHaveLength(1);
    expect(dataChange("revoke truncate on a from b;")).toEqual([]);
    expect(dataChange("update a set b = 1;")).toHaveLength(1);
    expect(dataChange("insert into a (id, b) values (1, 2) on conflict (id) do update set b = excluded.b;")).toHaveLength(1);
    expect(dataChange("insert into a (id) values (1) on conflict do nothing;")).toEqual([]);
    expect(dataChange("create table a (id int, b int); insert into a values (1, 2) on conflict (id) do update set b = 2;")).toEqual([]);
    expect(dataChange("create table if not exists a (id int, b int); insert into a values (1, 2) on conflict (id) do update set b = 2;")).toHaveLength(1);
    expect(dataChange("alter table a drop b;")).toHaveLength(1);
    expect(dataChange("alter table a rename b to c;")).toHaveLength(1);
    expect(dataChange("alter table a alter b type text;")).toHaveLength(1);
    expect(dataChange("alter table a drop constraint b;")).toEqual([]);
    expect(dataChange("create function f() returns void language sql as $$ delete from a $$;")).toEqual([]);
    expect(dataChange("create function f() returns void language sql as $$ delete from a $$; select f();")).toHaveLength(1);
    const tidy = "create function f(int) returns void language sql as $$ delete from a $$; ";
    expect(dataChange(`${tidy}do $x$ begin execute 'select f(1)'; end $x$;`)).toHaveLength(1);
    expect(dataChange(`${tidy}do $x$ declare n text; begin foreach n in array array['f(int)'] loop execute format('revoke all on function %s from public', n); end loop; end $x$;`)).toEqual([]);
    expect(dataChange("merge into a using c on a.id = c.id when matched then update set b = c.b;")).toHaveLength(1);
  });

  it("keeps a version off the site until the database it needs is ready", () => {
    const run = (status: string, conclusion: string | null = null) => ({ status, conclusion });
    expect(migrationState([])).toBe("waiting"); // the run hasn't started yet
    expect(migrationState([run("in_progress"), run("completed", "failure")])).toBe("waiting");
    expect(migrationState([run("completed", "failure")])).toBe("failed");
    expect(migrationState([run("completed", "success"), run("completed", "failure")])).toBe("applied");
  });

  it("reads Vitest's report", () => {
    const suite = readSuite("Unit tests", `<testsuites><testcase name="a &gt; b" time="1.2"/><testcase name="bad" time="0.9"><failure message="1 !== 2">stack</failure></testcase></testsuites>`);
    expect(suite).toMatchObject({ passed: 1, failed: 1, problems: [{ title: "bad", error: "1 !== 2" }] });
  });

  it("knows which merges Vercel builds nothing for", () => {
    const repo = mkdtempSync(join(tmpdir(), "release-"));
    const app = join(repo, "apps/web");
    mkdirSync(join(app, "scripts"), { recursive: true });
    copyFileSync("apps/web/scripts/vercel-ignore-build.sh", join(app, "scripts/vercel-ignore-build.sh"));
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo });
    const commit = (file: string) => {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      writeFileSync(join(repo, file), "x");
      git("add", "-A");
      git("commit", "-qm", file);
      return skipsBuild(readFileSync("apps/web/vercel.json", "utf8"), app);
    };
    git("init", "-q");
    expect(commit("first.ts")).toBe(false); // nothing to compare with
    expect(commit("docs/releases.md")).toBe(true);
    expect(commit("apps/web/page.tsx")).toBe(false);
  });

  it("leaves skipped jobs and the reporting jobs out of a pull request's checks", () => {
    expect(jobSuite({ lint: { result: "failure" }, test: { result: "success" }, db: { result: "skipped" }, "report-start": { result: "failure" } })).toMatchObject({ passed: 1, failed: 1 });
  });
});

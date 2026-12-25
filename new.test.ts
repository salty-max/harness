// new.ts: a project's repository from a stack's skeleton, then the harness in it (bun test).
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fillStack, parseArgs, readStack, stacks, target, templateFiles } from "./new";
import { useBoardGuard } from "./testing";

useBoardGuard();

const temp = () => realpathSync(mkdtempSync(join(tmpdir(), "new-test-")));
const v = { name: "dark-lantern", prefix: "dl", tools: "harness" };
const has = (cmd: string) => Bun.spawnSync(["sh", "-c", `command -v ${cmd}`]).exitCode === 0;

describe("new: the arguments", () => {
  test("a folder and a stack; the name from the folder, the prefix from the name", () => {
    expect(parseArgs([])).toBe("the project folder first");
    expect(parseArgs(["/x/p"])).toContain("--stack is one of c, ts");
    expect(parseArgs(["/x/p", "--stack", "cobol"])).toContain("no stack cobol (c, ts)");
    expect(parseArgs(["/x/dark-lantern", "--stack", "c"])).toMatchObject({ name: "dark-lantern", prefix: "dark_lantern", tools: "harness" });
    expect(parseArgs(["/x/p", "--stack", "c", "--name", "marrow", "--prefix", "mw"])).toMatchObject({ name: "marrow", prefix: "mw" });
    expect(parseArgs(["/x/2d6", "--stack", "c"])).toMatchObject({ prefix: "_2d6" });
    expect(parseArgs(["/x/My Game", "--stack", "ts"])).toContain("lowercase letters, digits and dashes");
    expect(parseArgs(["/x/p", "--stack", "c", "--prefix", "Mw"])).toContain("is a C identifier, lowercase");
    expect(parseArgs(["/x/p", "/y/q", "--stack", "c"])).toBe("one project folder only");
    expect(parseArgs(["/x/p", "--stack"])).toBe("--stack takes a value");
    // (a prefix CMake keeps for a target of its own would clash with the library's)
    expect(parseArgs(["/x/test", "--stack", "c"])).toContain("CMake keeps test for itself");
  });
});

describe("new: the stacks", () => {
  test("a file lands without its suffix, a leading _ a dot, the placeholders filled in its path and text", () => {
    expect(target("_gitignore.tmpl", v)).toBe(".gitignore");
    expect(target("include/{{PREFIX}}.h.tmpl", v)).toBe("include/dl.h");
    expect(target("src/version.ts.tmpl", v)).toBe("src/version.ts");
    expect(fillStack("{{NAME}} {{PREFIX}}_x {{PREFIX_UPPER}}_X {{TOOLS}}/", v)).toBe("dark-lantern dl_x DL_X harness/");
  });

  test("every stack: a check, one test, inert files only, and no placeholder left once filled", () => {
    expect(stacks()).toEqual(["c", "ts"]);
    for (const s of stacks()) {
      const stack = readStack(s);
      expect(stack.check).not.toBe("");
      const files = templateFiles(s);
      expect(files.every((f) => f.endsWith(".tmpl"))).toBe(true);
      expect(files.map((f) => target(f, v))).toContain(".gitignore");
      expect(files.filter((f) => /^tests\//.test(f))).toHaveLength(1);
      for (const f of files) {
        const text = fillStack(readFileSync(join(import.meta.dir, "templates", "stacks", s, f), "utf8"), v);
        expect(`${target(f, v)}: ${text}`).not.toMatch(/\{\{[A-Z_]+\}\}/);
      }
    }
  });

  test("ts keeps bun's release-age guard, runs lint, format, types and tests in its check, and keeps the vendored tools out of them", () => {
    const read = (f: string) => fillStack(readFileSync(join(import.meta.dir, "templates", "stacks", "ts", f), "utf8"), v);
    expect(read("bunfig.toml.tmpl")).toContain("minimumReleaseAge = 86400");
    const pkg = JSON.parse(read("package.json.tmpl"));
    expect(pkg.scripts.check).toBe("bun run lint && bun run format:check && bun run types && bun test");
    // (exact versions: the release-age guard decides what a range would pick)
    for (const version of Object.values(pkg.devDependencies) as string[]) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(read("_prettierignore.tmpl")).toContain("harness/");
    expect(read("_oxlintrc.json.tmpl")).toContain('"harness/**"');
  });

  test("c builds C17 with warnings as errors and its check formats, builds and runs the tests", () => {
    const read = (f: string) => fillStack(readFileSync(join(import.meta.dir, "templates", "stacks", "c", f), "utf8"), v);
    const cmake = read("CMakeLists.txt.tmpl");
    expect(cmake).toContain("set(CMAKE_C_STANDARD 17)");
    expect(cmake).toContain("-Werror");
    expect(cmake).toContain("/WX");
    expect(cmake).toContain("target_compile_options(dl PRIVATE ${dl_warnings})");
    const check = read("scripts/check.sh.tmpl");
    for (const step of ["clang-format --dry-run -Werror", "cmake --preset dev", "cmake --build --preset dev", "ctest --preset dev"]) expect(check).toContain(step);
    expect(readStack("c").check).toBe("sh scripts/check.sh");
  });
});

describe("new: a repository, end to end", () => {
  const run = (dir: string, ...args: string[]) => Bun.spawnSync(["bun", join(import.meta.dir, "new.ts"), dir, ...args, "--dirty"], { env: { ...process.env, HARNESS_ROOT: undefined, WOW_ADDONS_ROOT: undefined }, stdout: "pipe", stderr: "pipe" });

  test("a dry run writes nothing", () => {
    const dir = join(temp(), "p");
    const p = run(dir, "--stack", "c", "--dry-run");
    expect(p.exitCode).toBe(0);
    expect(p.stdout.toString()).toContain("would write the c skeleton");
    expect(existsSync(dir)).toBe(false);
  });

  test("a file already there is kept, never overwritten", () => {
    const dir = temp();
    mkdirSync(join(dir, "docs"));
    writeFileSync(join(dir, "docs", "DRAFT.md"), "mine\n");
    writeFileSync(join(dir, "CMakeLists.txt"), "# mine\n");
    const p = run(dir, "--stack", "c", "--name", "lamp");
    expect(p.stdout.toString()).toContain("CMakeLists.txt: kept");
    expect(readFileSync(join(dir, "CMakeLists.txt"), "utf8")).toBe("# mine\n");
    expect(readFileSync(join(dir, "docs", "DRAFT.md"), "utf8")).toBe("mine\n");
    expect(existsSync(join(dir, "src", "version.c"))).toBe(true);
  });

  test.skipIf(!["cmake", "ninja", "clang-format", "cc"].every(has))("c: the skeleton, a light harness, and a check that passes and stamps on day one", () => {
    const dir = join(temp(), "lamp");
    const p = run(dir, "--stack", "c");
    expect(p.exitCode).toBe(0);
    expect(readFileSync(join(dir, "harness.toml"), "utf8")).toContain('profile = "light"');
    expect(readFileSync(join(dir, "harness.toml"), "utf8")).toContain('check = "sh scripts/check.sh"');
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toMatch(/build\/[\s\S]*\.harness\//);
    expect(Bun.spawnSync(["git", "-C", dir, "symbolic-ref", "--short", "HEAD"]).stdout.toString().trim()).toBe("main");
    expect(Bun.spawnSync(["git", "-C", dir, "remote"]).stdout.toString().trim()).toBe("");
    const q = Bun.spawnSync(["bun", "harness/q.ts", "check", "--", "sh", "scripts/check.sh"], { cwd: dir, env: { ...process.env, HARNESS_ROOT: dir, WOW_ADDONS_ROOT: undefined }, stdout: "pipe" });
    expect(q.stdout.toString()).toContain("check: ok");
    expect(q.stdout.toString()).toContain("stamped");
  }, 180_000);

  // (bun install reaches the registry, or bun's cache: the versions are exact, so the guard's age is met once and for all)
  test("ts: the skeleton installs, and its check (lint, format, types, tests) passes and stamps on day one", () => {
    const dir = join(temp(), "lamp");
    const p = run(dir, "--stack", "ts");
    expect(p.exitCode).toBe(0);
    expect(existsSync(join(dir, "node_modules", ".bin", "tsc"))).toBe(true);
    const q = Bun.spawnSync(["bun", "harness/q.ts", "check", "--", "bun", "run", "check"], { cwd: dir, env: { ...process.env, HARNESS_ROOT: dir, WOW_ADDONS_ROOT: undefined }, stdout: "pipe" });
    expect(q.stdout.toString()).toContain("check: ok");
    expect(q.stdout.toString()).toContain("stamped");
  }, 120_000);
});

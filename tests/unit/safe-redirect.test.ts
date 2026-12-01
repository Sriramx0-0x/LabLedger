import { describe, expect, it } from "vitest";
import { safeLocalPath } from "@/lib/safe-redirect";

describe("safeLocalPath (open-redirect guard)", () => {
  it("keeps paths inside our site", () => {
    expect(safeLocalPath("/teacher", "/x")).toBe("/teacher");
    expect(safeLocalPath("/teacher/bcs103/1?tab=a", "/x")).toBe("/teacher/bcs103/1?tab=a");
  });

  it.each([
    ["//evil.com", "protocol-relative URL"],
    ["/\\evil.com", "backslash trick"],
    ["https://evil.com", "absolute URL"],
    ["evil.com", "not a path"],
    ["/\t/evil.com", "tab smuggling"],
    ["", "empty"],
  ])("refuses %j (%s)", (target) => {
    expect(safeLocalPath(target, "/fallback")).toBe("/fallback");
  });

  it("refuses non-strings (a missing form field is null)", () => {
    expect(safeLocalPath(null, "/fallback")).toBe("/fallback");
  });
});

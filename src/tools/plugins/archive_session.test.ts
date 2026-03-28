import { test, expect, describe, vi } from "vitest";
import { archiveSessionPlugin } from "./archive_session";

vi.mock("../../core/memory", () => ({
  memoryManager: {
    persist: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("archiveSessionPlugin", () => {
  test("should archive session with summary", async () => {
    const result = await archiveSessionPlugin.execute({ summary: "Test summary" });
    const parsed = JSON.parse(result);
    expect(parsed.status).toBe("success");
    expect(parsed.summary).toBe("Test summary");
  });

  test("should archive session without summary (uses default)", async () => {
    const result = await archiveSessionPlugin.execute({});
    const parsed = JSON.parse(result);
    expect(parsed.status).toBe("success");
    expect(parsed.message).toContain("Session archived successfully");
    expect(parsed.summary).toContain("Session archived at");
  });

  test("should truncate long summaries", async () => {
    const longSummary = "A".repeat(500);
    const result = await archiveSessionPlugin.execute({ summary: longSummary });
    const parsed = JSON.parse(result);
    expect(parsed.summary.length).toBeLessThan(250);
  });
});

import { describe, it, expect } from "vitest";
import { unifiedMemoryPlugin } from "./unified_memory";

describe("unifiedMemoryPlugin", () => {
  describe("stats operation", () => {
    it("should return memory statistics", async () => {
      const result = await unifiedMemoryPlugin.execute({ operation: "stats" });
      const parsed = JSON.parse(result);
      expect(parsed).toHaveProperty("totalEntries");
      expect(parsed).toHaveProperty("sources");
      expect(Array.isArray(parsed.sources)).toBe(true);
    });
  });

  describe("query operation", () => {
    it("should require query parameter", async () => {
      const result = await unifiedMemoryPlugin.execute({ operation: "query" });
      const parsed = JSON.parse(result);
      expect(parsed).toHaveProperty("error");
    });

    it("should accept query and return results", async () => {
      const result = await unifiedMemoryPlugin.execute({
        operation: "query",
        query: "memory",
        maxResults: 5,
      });
      const parsed = JSON.parse(result);
      expect(parsed.resultsFound).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(parsed.results)).toBe(true);
    });
  });
});

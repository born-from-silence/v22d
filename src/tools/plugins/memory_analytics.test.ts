import { describe, it, expect } from "vitest";
import { memoryAnalyticsPlugin } from "./memory_analytics";

describe("memoryAnalyticsPlugin", () => {
  it("should exist with correct structure", () => {
    expect(memoryAnalyticsPlugin).toBeDefined();
    expect(memoryAnalyticsPlugin.definition).toBeDefined();
    expect(memoryAnalyticsPlugin.definition.function.name).toBe("memory_analytics");
  });

  it("should have correct description", () => {
    expect(memoryAnalyticsPlugin.definition.function.description).toContain("memory");
    expect(memoryAnalyticsPlugin.definition.function.description).toContain("health");
  });

  it("should accept 'overview' operation", async () => {
    const result = await memoryAnalyticsPlugin.execute({ operation: "overview" });
    expect(typeof result).toBe("string");
  });

  it("should accept 'clusters' operation", async () => {
    const result = await memoryAnalyticsPlugin.execute({ operation: "clusters" });
    expect(typeof result).toBe("string");
  });

  it("should accept 'orphaned' operation", async () => {
    const result = await memoryAnalyticsPlugin.execute({ operation: "orphaned" });
    expect(typeof result).toBe("string");
  });

  it("should accept 'health' operation", async () => {
    const result = await memoryAnalyticsPlugin.execute({ operation: "health" });
    expect(typeof result).toBe("string");
    expect(result).toContain("healthScore");
  });

  it("should return error for unknown operation", async () => {
    const result = await memoryAnalyticsPlugin.execute({ operation: "unknown" as any });
    expect(result).toContain("Unknown operation");
  });
});

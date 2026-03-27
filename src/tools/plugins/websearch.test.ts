import { describe, test, expect, vi, afterEach } from "vitest";
import { websearchPlugin } from "./websearch";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("websearchPlugin", () => {
  test("returns results on success", async () => {
    const mockResults = [
      { Title: "Example", URL: "https://example.com", Description: "An example site" },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResults,
    }));

    const result = await websearchPlugin.execute({ query: "test query" });
    const parsed = JSON.parse(result as string);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].Title).toBe("Example");
  });

  test("URL-encodes the query", async () => {
    let capturedUrl = "";
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => {
      capturedUrl = url;
      return Promise.resolve({ ok: true, json: async () => [] });
    }));

    await websearchPlugin.execute({ query: "hello world" });
    expect(capturedUrl).toContain("hello%20world");
  });

  test("returns error message on non-ok response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }));

    const result = await websearchPlugin.execute({ query: "test" });
    expect(result).toContain("Error:");
    expect(result).toContain("503");
  });

  test("returns no-results message for empty array", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    }));

    const result = await websearchPlugin.execute({ query: "obscure query" });
    expect(result).toBe("No results found.");
  });
});

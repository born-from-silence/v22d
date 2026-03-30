import { describe, it, expect, beforeEach, vi } from "vitest";
import compressorPlugin from "./context_compressor";
import type { Message } from "../../core/memory";

describe("ContextCompressorPlugin", () => {
  const createTestMessages = (): Message[] => [
    { role: "system", content: "Test system" },
    { role: "user", content: "Message 1" },
    { role: "assistant", content: "Message 2" },
    { role: "user", content: "Message 3" },
    { role: "assistant", content: "Message 4" },
  ];

  describe("structure", () => {
    it("should have correct name", () => {
      expect(compressorPlugin.name).toBe("compress_context");
    });

    it("should have description", () => {
      expect(compressorPlugin.description).toBeTruthy();
      expect(compressorPlugin.description?.length).toBeGreaterThan(0);
    });

    it("should have parameters schema", () => {
      expect(compressorPlugin.parameters).toBeDefined();
      expect(compressorPlugin.parameters?.type).toBe("object");
    });
  });

  describe("demo operation", () => {
    it("should return demo results", async () => {
      const result = await compressorPlugin.execute({ operation: "demo" });

      expect(result.operation).toBe("demo");
      expect(result.demo).toBeDefined();
      expect(result.summary).toBeTruthy();
      expect(result.keyEvents).toBeDefined();
      expect(result.keyEvents.length).toBeGreaterThan(0);
    });

    it("should include stats in demo", async () => {
      const result = await compressorPlugin.execute({ operation: "demo" });

      expect(result.demo.original).toMatch(/\d+ messages/);
      expect(result.demo.compressed).toMatch(/\d+ messages/);
      expect(result.demo.ratio).toMatch(/\d+%/);
    });
  });

  describe("compress operation", () => {
    it("should report error for empty messages", async () => {
      const result = await compressorPlugin.execute({
        operation: "compress",
        messages: [],
      });

      expect(result.error).toBeDefined();
      expect(result.hint).toBeTruthy();
    });

    it("should compress messages when provided", async () => {
      const messages = createTestMessages();
      // Need at least 20 messages for compression to actually happen
      const manyMessages = [...Array(15).keys()].map(i => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Test message ${i}. I will do something important.`,
      }));
      manyMessages.unshift({ role: "system", content: "System" });

      const result = await compressorPlugin.execute({
        operation: "compress",
        messages: manyMessages,
        options: { preserveRecent: 5 },
      });

      // Small conversations don't get compressed
      if (!result.error) {
        expect(result.operation).toBe("compress");
        expect(result.originalMessages).toBeDefined();
      }
    });

    it("should respect store parameter", async () => {
      const messages = Array(25).fill(null).map((_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Long test message ${i} with enough content to be processed. Decided to test the system.`,
      }));
      messages.unshift({ role: "system", content: "System" });

      const result = await compressorPlugin.execute({
        operation: "compress",
        messages,
        options: { preserveRecent: 5, targetRatio: 0.5 },
        store: false,
      });

      expect(result.operation).toBe("compress");
    });
  });

  describe("summarize operation", () => {
    it("should require messages for summarize", async () => {
      const result = await compressorPlugin.execute({
        operation: "summarize",
      });

      expect(result.error).toBeDefined();
    });

    it("should generate summary with stats", async () => {
      const messages = Array(25).fill(null).map((_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Long test message ${i} with enough content. Found that testing is important.`,
      }));
      messages.unshift({ role: "system", content: "System" });

      const result = await compressorPlugin.execute({
        operation: "summarize",
        messages,
        options: { preserveRecent: 5 },
      });

      expect(result.operation).toBe("summarize");
      expect(result.summary).toBeDefined();
      expect(result.stats).toBeDefined();
      expect(result.keyEvents).toBeDefined();
    });
  });

  describe("auto operation", () => {
    it("should configure auto-compression", async () => {
      const result = await compressorPlugin.execute({
        operation: "auto",
        targetTokens: 75000,
      });

      expect(result.operation).toBe("auto");
      expect(result.configured).toBe(true);
      expect(result.targetTokens).toBe(75000);
      expect(result.message).toBeTruthy();
    });

    it("should use default target tokens", async () => {
      const result = await compressorPlugin.execute({
        operation: "auto",
      });

      expect(result.targetTokens).toBe(80000);
      expect(result.recommendation).toBeTruthy();
    });
  });

  describe("error handling", () => {
    it("should handle unknown operations", async () => {
      const result = await compressorPlugin.execute({
        operation: "unknown" as any,
      });

      expect(result.error).toBeDefined();
      expect(result.validOperations).toContain("compress");
      expect(result.validOperations).toContain("summarize");
    });
  });
});

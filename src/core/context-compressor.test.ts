import { describe, it, expect, beforeEach } from "vitest";
import { ContextCompressor, type CompressionOptions } from "./context-compressor";
import type { Message } from "./memory";

describe("ContextCompressor", () => {
  let compressor: ContextCompressor;

  beforeEach(() => {
    compressor = new ContextCompressor();
  });

  const createMessages = (count: number): Message[] => {
    const messages: Message[] = [
      { role: "system", content: "You are a test system." },
    ];

    for (let i = 0; i < count; i++) {
      messages.push({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Message ${i + 1}`,
      });
    }

    return messages;
  };

  const createRealisticMessages = (): Message[] => {
    return [
      { role: "system", content: "Test system" },
      {
        role: "user",
        content: "Let's work on the memory system today",
      },
      {
        role: "assistant",
        content: "I'll implement a new context compressor for session summarization.",
      },
      {
        role: "assistant",
        content: "Decided to use pattern-based extraction for key events.",
      },
      {
        role: "user",
        content: "Sounds good. What patterns will you detect?",
      },
      {
        role: "assistant",
        content: "Found that decisions, findings, errors, and milestones work best.",
      },
      {
        role: "assistant",
        content: "Encountered an error with the regex patterns.",
      },
      {
        role: "assistant",
        content: "I will implement clustering for message grouping.",
      },
      {
        role: "assistant",
        content: "Fixed the bug and all tests passing!",
      },
      {
        role: "user",
        content: "How's it going?",
      },
      {
        role: "assistant",
        content: "Great! Let's commit this.",
      },
    ];
  };

  describe("basic functionality", () => {
    it("should handle empty messages", () => {
      const result = compressor.compress([
        { role: "system", content: "System msg" },
      ]);
      expect(result.compressionRatio).toBe(1);
      expect(result.originalMessages).toBe(1);
    });

    it("should skip compression for small conversations", () => {
      const messages = createMessages(15);
      const result = compressor.compress(messages, { preserveRecent: 10 });
      expect(result.originalMessages).toBe(16); // system + 15
      expect(result.compressedMessages).toBe(16);
    });

    it("should compress large conversations", () => {
      const messages = createMessages(100);
      const result = compressor.compress(messages, {
        preserveRecent: 10,
        targetRatio: 0.5,
      });
      expect(result.originalMessages).toBe(101);
      expect(result.compressedMessages).toBeLessThan(result.originalMessages);
      expect(result.compressionRatio).toBeLessThan(0.8);
    });
  });

  describe("key event extraction", () => {
    it("should extract decisions", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      const decisions = result.keyEvents.filter(e => e.type === "decision");
      expect(decisions.length).toBeGreaterThan(0);
    });

    it("should extract findings", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      const findings = result.keyEvents.filter(e => e.type === "finding");
      expect(findings.length).toBeGreaterThan(0);
    });

    it("should extract errors", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      const errors = result.keyEvents.filter(e => e.type === "error");
      expect(errors.length).toBeGreaterThan(0);
    });

    it("should extract milestones", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      const milestones = result.keyEvents.filter(e => e.type === "milestone");
      expect(milestones.length).toBeGreaterThan(0);
    });

    it("should rank events by importance", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      // Events should be sorted by importance descending
      for (let i = 1; i < result.keyEvents.length; i++) {
        expect(result.keyEvents[i]!.importance).toBeLessThanOrEqual(
          result.keyEvents[i - 1]!.importance
        );
      }
    });
  });

  describe("message preservation", () => {
    it("should always preserve system messages", () => {
      const messages: Message[] = [
        { role: "system", content: "System message" },
        ...createMessages(50),
      ];
      const result = compressor.compress(messages, { preserveRecent: 5 });

      const systemPreserved = result.preservedMessages.some(
        m => m.role === "system"
      );
      expect(systemPreserved).toBe(true);
    });

    it("should preserve recent messages", () => {
      const messages = createMessages(50);
      const lastMessage = messages[messages.length - 1];
      const result = compressor.compress(messages, { preserveRecent: 5 });

      const lastPreserved = result.preservedMessages.some(
        m => m.content === lastMessage!.content
      );
      expect(lastPreserved).toBe(true);
    });

    it("should respect importance threshold", () => {
      const messages = createMessages(100);
      const strictResult = compressor.compress(messages, {
        preserveRecent: 5,
        importanceThreshold: 0.8,
      });
      const looseResult = compressor.compress(messages, {
        preserveRecent: 5,
        importanceThreshold: 0.1,
      });

      expect(strictResult.compressedMessages).toBeLessThanOrEqual(
        looseResult.compressedMessages
      );
    });
  });

  describe("summary generation", () => {
    it("should generate non-empty summary", () => {
      const messages = createRealisticMessages();
      const result = compressor.compress(messages, { preserveRecent: 2 });

      expect(result.summary.length).toBeGreaterThan(0);
      expect(result.summary).toContain("Key Events");
    });

    it("should include topic summaries when available", () => {
      const messages = createMessages(50);
      const result = compressor.compress(messages, { preserveRecent: 5 });

      expect(result.summary).toContain("Topic Summary");
    });
  });

  describe("compression ratio targets", () => {
    it("should approach target ratio with large conversations", () => {
      const messages = createMessages(200);
      const targetRatio = 0.3;
      const result = compressor.compress(messages, {
        preserveRecent: 10,
        targetRatio,
      });

      // Should be reasonably close to target (within 0.3)
      expect(result.compressionRatio).toBeLessThan(targetRatio + 0.3);
    });
  });
});

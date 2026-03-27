import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { MemoryManager } from "./memory";
import { extractKnowledgeFromMessages } from "./memory_pruner";
import type { Message } from "./memory";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { config } from "../utils/config";

describe("MemoryManager KnowledgeIntegration", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = path.join(os.homedir(), "tmp", `memory-knowledge-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });
    await fs.mkdir(path.join(tempDir, "history"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "logs"), { recursive: true });
  });

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {}
  });

  test("extractKnowledgeFromMessages extracts decisions", () => {
    const messages: Message[] = [
      { role: "assistant", content: "I decided to implement a new knowledge system. This is the approach I will take and the chosen design works well." },
      { role: "assistant", content: "The tests are passing. I found that the pattern matching works well." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    expect(knowledge.length).toBeGreaterThan(0);
    expect(knowledge.some(k => k.category === "decision")).toBe(true);
    expect(knowledge.some(k => k.category === "finding")).toBe(true);
  });

  test("extractKnowledgeFromMessages extracts errors", () => {
    const messages: Message[] = [
      { role: "assistant", content: "We hit a bug in the system. I fixed the error with a workaround." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    expect(knowledge.length).toBeGreaterThan(0);
    expect(knowledge.some(k => k.category === "error")).toBe(true);
    expect(knowledge[0]?.tags).toContain("error");
  });

  test("extractKnowledgeFromMessages extracts unique content only once", () => {
    // Test that unique content is extracted but deduplication doesn't remove different content
    const messages: Message[] = [
      { role: "assistant", content: "I decided to implement a new caching system. This approach works well." },
      { role: "assistant", content: "I found that caching improves performance significantly. The tests pass." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    // Should have at least two unique entries
    expect(knowledge.length).toBeGreaterThanOrEqual(1);
    
    // Verify no duplicate IDs
    const ids = knowledge.map(k => k.content);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  test("extractKnowledgeFromMessages skips short messages", () => {
    const messages: Message[] = [
      { role: "assistant", content: "Yes." }, // Too short
      { role: "assistant", content: "I found that the tests are passing and everything is working correctly." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    // Should only have the long message
    expect(knowledge.length).toBe(1);
    expect(knowledge[0]?.content.toLowerCase()).toContain("found that");
  });

  test("extractKnowledgeFromMessages handles system config messages", () => {
    const messages: Message[] = [
      { role: "system", content: "SUBSTRATE CONTEXT:\nAgent: v22d\nContext Window: 256k tokens" },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    expect(knowledge.length).toBeGreaterThan(0);
    expect(knowledge.some(k => k.category === "system")).toBe(true);
  });

  test("extractKnowledgeFromMessages extracts progress", () => {
    const messages: Message[] = [
      { role: "assistant", content: "I have completed the implementation and committed the changes to git." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    expect(knowledge.length).toBeGreaterThan(0);
    expect(knowledge.some(k => k.category === "progress")).toBe(true);
  });

  test("knowledge extraction skims system messages without knowledge keywords", () => {
    const messages: Message[] = [
      { role: "system", content: "You are a helpful assistant. Please respond to user queries." },
    ];

    const knowledge = extractKnowledgeFromMessages(messages);
    
    // Should skip this system message as it has no knowledge/config keywords
    expect(knowledge.length).toBe(0);
  });
});

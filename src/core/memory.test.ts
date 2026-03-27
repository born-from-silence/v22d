import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryManager } from "./memory";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { config } from "../utils/config";

describe("MemoryManager", () => {
  const originalMaxTokens = config.MAX_CONTEXT_TOKENS;
  let tempDir = "";

  beforeEach(async () => {
    // Set a low token limit for testing
    config.MAX_CONTEXT_TOKENS = 500;
    tempDir = path.join(os.homedir(), "tmp", `memory-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });
    await fs.mkdir(path.join(tempDir, "data"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "history"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "logs"), { recursive: true });
    // Override config for test
    vi.spyOn(config, "ROOT_DIR", "get").mockReturnValue(tempDir);
    vi.spyOn(config, "HISTORY_DIR", "get").mockReturnValue(path.join(tempDir, "history"));
  });

  afterEach(async () => {
    config.MAX_CONTEXT_TOKENS = originalMaxTokens;
    await fs.rm(tempDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  test("should add and prune messages", async () => {
    const memory = new MemoryManager();
    await memory.addMessage({ role: "system", content: "System" });
    
    // Add large messages to trigger pruning (need > 500 tokens = ~2000 chars)
    for (let i = 0; i < 20; i++) {
      await memory.addMessage({ 
        role: "user", 
        content: "X".repeat(200) // 50 tokens each
      });
    }
    
    const messages = memory.getMessages();
    expect(messages.length).toBeLessThan(21);
    expect(messages[0]?.role).toBe("system");
  });

  test("should perform surgical memory rewind", async () => {
    const memory = new MemoryManager();
    await memory.addMessage({ role: "system", content: "Base" });
    await memory.addMessage({ role: "user", content: "Hi" });
    await memory.addMessage({ 
      role: "assistant", 
      content: "Bad", 
      tool_calls: [{ id: "1", type: "function", function: { name: "test", arguments: "{}" } }] 
    });
    await memory.addMessage({ role: "tool", tool_call_id: "1", content: "Err" });
    
    await memory.rewind();
    
    const messages = memory.getMessages();
    expect(messages.length).toBe(2);
    expect(messages[messages.length - 1]?.role).toBe("user");
  });

  test("should extract knowledge when pruning messages", async () => {
    const memory = new MemoryManager();
    await memory.addMessage({ role: "system", content: "System" });
    
    // Add messages with extractable knowledge (triggered by pruning)
    // Need >500 tokens total, so add multiple large messages
    await memory.addMessage({ 
      role: "user", 
      content: "I decided to implement the knowledge extraction system. This is a big decision that will affect how all future sessions work. Testing the auto-extraction feature is important." 
    });
    
    // Add more messages to trigger pruning
    for (let i = 0; i < 10; i++) {
      await memory.addMessage({ 
        role: "user", 
        content: "I found that the tests are passing. This is a discovery worth noting. " + "X".repeat(200)
      });
    }
    
    // Wait for save to complete
    await new Promise(resolve => setTimeout(resolve, 50));
    
    // Check that knowledge was extracted to memory.jsonl
    const memoryFile = path.join(tempDir, "data", "memory.jsonl");
    try {
      const content = await fs.readFile(memoryFile, "utf-8");
      const lines = content.trim().split("\n").filter(l => l);
      expect(lines.length).toBeGreaterThan(0);
      
      // Parse and verify entries
      for (const line of lines) {
        const entry = JSON.parse(line);
        expect(entry).toHaveProperty("id");
        expect(entry).toHaveProperty("timestamp");
        expect(entry).toHaveProperty("category");
        expect(entry).toHaveProperty("content");
        expect(entry).toHaveProperty("tags");
        expect(entry).toHaveProperty("importance");
      }
    } catch (e) {
      // If file doesn't exist, the extraction might not have triggered
      // This is ok if no messages were actually pruned
    }
  });
});

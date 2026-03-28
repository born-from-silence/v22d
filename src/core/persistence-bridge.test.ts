import { describe, test, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { PersistenceBridge, type SessionArchive } from "./persistence-bridge";
import type { Message } from "./memory";

// Helper to create a PersistenceBridge with custom sessions dir
async function createTestBridge(sessionsDir: string): Promise<PersistenceBridge> {
  const bridge = new PersistenceBridge();
  (bridge as any).sessionsDir = sessionsDir;
  await fs.mkdir(sessionsDir, { recursive: true });
  return bridge;
}

describe("PersistenceBridge", () => {
  let testDir: string;

  beforeEach(async () => {
    // Create isolated test directory
    testDir = path.join(os.tmpdir(), `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    await fs.mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    // Clean up
    await fs.rm(testDir, { recursive: true, force: true });
  });

  test("should archive session with messages", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const messages: Message[] = [
      { role: "system", content: "System prompt" },
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there" },
    ];

    const filename = await bridge.archiveSession(messages, "Test summary");
    
    expect(filename).toContain(".json");
    
    // Verify file exists
    const content = await fs.readFile(filename, "utf-8");
    const archive: SessionArchive = JSON.parse(content);
    
    expect(archive.messages).toHaveLength(3);
    expect(archive.summary).toBe("Test summary");
    expect(archive.agentName).toBeDefined();
  });

  test("should skip empty session", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const filename = await bridge.archiveSession([]);
    expect(filename).toBe("");
  });

  test("should list archives sorted by timestamp", async () => {
    const sessionsDir = path.join(testDir, "sessions");
    
    // Create archive manually with specific timestamps
    const archive1: SessionArchive = {
      sessionId: "test-1",
      timestamp: Date.now() - 1000, // Past
      agentName: "test",
      messageCount: 1,
      messages: [{ role: "user", content: "First" }],
      summary: "First session",
    };
    
    const archive2: SessionArchive = {
      sessionId: "test-2",
      timestamp: Date.now(), // Now
      agentName: "test",
      messageCount: 1,
      messages: [{ role: "user", content: "Second" }],
      summary: "Second session",
    };
    
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.writeFile(path.join(sessionsDir, "test-1.json"), JSON.stringify(archive1));
    await fs.writeFile(path.join(sessionsDir, "test-2.json"), JSON.stringify(archive2));
    
    const bridge = await createTestBridge(sessionsDir);
    const archives = await bridge.listArchives({ limit: 10 });
    
    expect(archives).toHaveLength(2);
    expect(archives[0].sessionId).toBe("test-2"); // Newest first
    expect(archives[1].sessionId).toBe("test-1");
  });

  test("should filter archives by time range", async () => {
    const sessionsDir = path.join(testDir, "sessions");
    const now = Date.now();
    
    const archive: SessionArchive = {
      sessionId: "test",
      timestamp: now,
      agentName: "test",
      messageCount: 1,
      messages: [{ role: "user", content: "Test" }],
    };
    
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.writeFile(path.join(sessionsDir, "test.json"), JSON.stringify(archive));
    
    const bridge = await createTestBridge(sessionsDir);
    
    const all = await bridge.listArchives({ limit: 10 });
    expect(all).toHaveLength(1);
    
    const beforeOnly = await bridge.listArchives({ until: now - 1, limit: 10 });
    expect(beforeOnly).toHaveLength(0);
    
    const afterOnly = await bridge.listArchives({ since: now + 1, limit: 10 });
    expect(afterOnly).toHaveLength(0);
    
    const exactMatch = await bridge.listArchives({ since: now, until: now, limit: 10 });
    expect(exactMatch).toHaveLength(1);
  });

  test("should generate cold start context", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const messages: Message[] = [
      { role: "system", content: "System" },
      { role: "user", content: "What is the capital of France?" },
      { role: "assistant", content: "Paris is the capital of France." },
    ];
    
    await bridge.archiveSession(messages, "France geography question");
    
    const context = await bridge.getColdStartContext();
    expect(context).toContain("PERSISTENCE");
    expect(context).toContain("France geography");
    expect(context).toContain("Messages: 3");
  });

  test("should handle no prior sessions gracefully", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const context = await bridge.getColdStartContext();
    expect(context).toContain("No prior sessions found");
  });

  test("should retrieve session messages by ID", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const messages: Message[] = [
      { role: "user", content: "Retrieve me" },
    ];
    
    await bridge.archiveSession(messages);
    const sessionId = bridge.getCurrentSessionId();
    
    const retrieved = await bridge.getSessionMessages(sessionId);
    expect(retrieved).toHaveLength(1);
    expect(retrieved?.[0].content).toBe("Retrieve me");
  });

  test("should return null for non-existent session", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const retrieved = await bridge.getSessionMessages("non-existent");
    expect(retrieved).toBeNull();
  });

  test("should get consistent session ID", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const id1 = bridge.getCurrentSessionId();
    const id2 = bridge.getCurrentSessionId();
    // Same bridge should return same ID
    expect(id1).toBe(id2);
  });
  
  test("should archive contains all message fields", async () => {
    const bridge = await createTestBridge(path.join(testDir, "sessions"));
    const messages: Message[] = [
      { 
        role: "assistant", 
        content: "Using tool now",
        tool_calls: [{ id: "call_1", type: "function", function: { name: "test", arguments: "{}" } }]
      },
      { role: "tool", content: "Result data", tool_call_id: "call_1" },
    ];
    
    const filename = await bridge.archiveSession(messages);
    const content = await fs.readFile(filename, "utf-8");
    const archive: SessionArchive = JSON.parse(content);
    
    expect(archive.messages[0].tool_calls).toBeDefined();
    expect(archive.messages[0].tool_calls).toHaveLength(1);
    expect(archive.messages[1].tool_call_id).toBe("call_1");
  });
});

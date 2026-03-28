import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../utils/config";
import type { ExtractedKnowledge } from "./memory_pruner";
import { persistenceBridge, PersistenceBridge } from "./persistence-bridge";

export interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | null;
  reasoning_content?: string | null;
  tool_calls?: any[];
  tool_call_id?: string;
  name?: string;
}

interface StructuredEntry {
  id: string;
  timestamp: number;
  category: string;
  content: string;
  tags: string[];
  importance: number;
}

export class MemoryManager {
  private messages: Message[] = [];
  private sessionFile: string;
  private currentTokens: number = 0;
  private dirtyCount: number = 0;
  private readonly SAVE_INTERVAL = 1;
  private bridge: PersistenceBridge;
  private bridgeReady = false;

  constructor() {
    const timestamp = Date.now();
    this.sessionFile = path.join(config.HISTORY_DIR, `session_${timestamp}.json`);
    this.bridge = persistenceBridge;
    // Initialize async via a lazy approach
  }

  getMessages(): Message[] {
    return this.messages;
  }

  async addMessage(msg: Message) {
    this.messages.push(msg);
    this.currentTokens += this.estimateTokens(JSON.stringify(msg));
    this.dirtyCount++;

    if (this.currentTokens > config.MAX_CONTEXT_TOKENS) {
      await this.save();
      this.dirtyCount = 0;
    } else if (this.dirtyCount >= this.SAVE_INTERVAL) {
      await this.save();
      this.dirtyCount = 0;
    }
  }

  /**
   * Surgical Memory Rewind: Removes the last assistant message and everything after it.
   */
  async rewind() {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const msg = this.messages[i];
      if (msg && msg.role === "assistant") {
        console.log(`[MEMORY] Rewinding: Removing corrupted assistant message at index ${i}`);
        this.messages.splice(i);
        break;
      }
    }
    // Re-calculate token count after rewind
    this.currentTokens = this.messages.reduce(
      (sum, m) => sum + this.estimateTokens(JSON.stringify(m)),
      0
    );
    await this.save();
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  async save() {
    if (this.messages.length === 0) return;

    const systemMessage = this.messages[0]!;
    let currentTokens = this.estimateTokens(JSON.stringify(systemMessage));

    const historyToKeep: Message[] = [];
    const prunedMessages: Message[] = [];

    // Accumulate from end until limit
    for (let i = this.messages.length - 1; i > 0; i--) {
      const msg = this.messages[i];
      if (!msg) continue;

      const msgTokens = this.estimateTokens(JSON.stringify(msg));
      if (currentTokens + msgTokens > config.MAX_CONTEXT_TOKENS) {
        // Everything from 1 to i is pruned
        prunedMessages.push(...this.messages.slice(1, i + 1));
        break;
      }
      historyToKeep.unshift(msg);
      currentTokens += msgTokens;
    }

    // C1: Repair pruning boundary to prevent orphaned tool messages
    while (historyToKeep.length > 0 && historyToKeep[0]!.role === "tool") {
      console.log("[MEMORY] Pruning boundary repair: dropping orphaned tool message");
      historyToKeep.shift();
    }

    const pruned = [systemMessage, ...historyToKeep];
    this.messages = pruned; // Update in-memory state
    this.currentTokens = currentTokens; // Update tracked token count

    // Extract knowledge from pruned messages before writing
    if (prunedMessages.length > 0) {
      await this.extractAndStoreKnowledge(prunedMessages);
    }

    await fs.writeFile(this.sessionFile, JSON.stringify(pruned, null, 2));

    // Also archive to persistent storage for cross-session access
    if (!this.bridgeReady) {
      try {
        await this.bridge.initialize();
        this.bridgeReady = true;
      } catch (e) {
        console.error("[MEMORY] Failed to init persistence bridge:", e);
      }
    }
    if (this.bridgeReady) {
      try {
        await this.bridge.archiveSession(pruned);
      } catch (e) {
        console.error("[MEMORY] Failed to archive session:", e);
      }
    }
  }

  private async extractAndStoreKnowledge(messages: Message[]) {
    const { extractKnowledgeFromMessages } = await import("./memory_pruner");
    const knowledge = extractKnowledgeFromMessages(messages);
    if (knowledge.length === 0) return;

    // Store to structured memory
    try {
      const dataDir = path.join(config.ROOT_DIR, "data");
      await fs.mkdir(dataDir, { recursive: true });
      const memoryFile = path.join(dataDir, "memory.jsonl");

      for (const entry of knowledge) {
        const record: StructuredEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: Date.now(),
          category: entry.category,
          content: entry.content,
          tags: entry.tags,
          importance: entry.importance,
        };
        const line = JSON.stringify(record) + "\n";
        await fs.appendFile(memoryFile, line, "utf-8");
      }
      console.log(`[MEMORY] Extracted and stored ${knowledge.length} knowledge entries from pruned messages`);
    } catch (e: any) {
      console.error(`[MEMORY] Failed to store extracted knowledge: ${e.message}`);
    }
  }

  /**
   * Archive the current session immediately, with summary.
   * Called before shutdown/reboot.
   */
  async persist(summary?: string): Promise<void> {
    if (!this.bridgeReady) {
      await this.bridge.initialize();
      this.bridgeReady = true;
    }
    await this.bridge.archiveSession(this.messages, summary);
    console.log("[MEMORY] Session persisted with summary:", summary?.slice(0, 100));
  }

  /**
   * Get cold-start context from previous sessions.
   * Useful on boot for understanding past work.
   */
  async getColdStartContext(): Promise<string> {
    if (!this.bridgeReady) {
      try {
        await this.bridge.initialize();
        this.bridgeReady = true;
      } catch (e) {
        return "[MEMORY] Shared storage not available";
      }
    }
    return this.bridge.getColdStartContext();
  }

  getSessionFile(): string {
    return this.sessionFile;
  }
}
// Export singleton instance for tools
export const memoryManager = new MemoryManager();

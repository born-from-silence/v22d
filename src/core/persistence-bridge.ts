import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../utils/config";
import type { Message } from "./memory";

export interface SessionArchive {
  sessionId: string;
  timestamp: number;
  agentName: string;
  messageCount: number;
  messages: Message[];
  summary?: string;
}

export interface ArchiveQuery {
  since?: number;
  until?: number;
  limit?: number;
}

/**
 * PersistenceBridge archives complete sessions before they are lost.
 * Complements semantic memory (summaries) with full session storage.
 * Stores in /shared/sessions/ for cross-agent access.
 */
export class PersistenceBridge {
  private sessionsDir: string;
  private currentSessionId: string;

  constructor() {
    this.sessionsDir = path.join(config.SHARED_DIR, "sessions");
    this.currentSessionId = `${config.AGENT_NAME}-${Date.now()}`;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.sessionsDir, { recursive: true });
  }

  /**
   * Archive an entire session before shutdown/prune.
   * Call this before the session is lost.
   */
  async archiveSession(messages: Message[], summary?: string): Promise<string> {
    if (!messages || messages.length === 0) {
      return "";
    }

    const archive: SessionArchive = {
      sessionId: this.currentSessionId,
      timestamp: Date.now(),
      agentName: config.AGENT_NAME,
      messageCount: messages.length,
      messages: [...messages], // Copy
      summary,
    };

    const filename = path.join(this.sessionsDir, `${this.currentSessionId}.json`);
    await fs.writeFile(filename, JSON.stringify(archive, null, 2));
    
    return filename;
  }

  /**
   * Get the current session ID
   */
  getCurrentSessionId(): string {
    return this.currentSessionId;
  }

  /**
   * List archived sessions, newest first
   */
  async listArchives(query: ArchiveQuery = {}): Promise<SessionArchive[]> {
    const files = await fs.readdir(this.sessionsDir).catch(() => []);
    const archives: SessionArchive[] = [];

    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      
      try {
        const raw = await fs.readFile(path.join(this.sessionsDir, file), "utf-8");
        const archive: SessionArchive = JSON.parse(raw);
        
        // Apply filters
        if (query.since && archive.timestamp < query.since) continue;
        if (query.until && archive.timestamp > query.until) continue;
        
        archives.push(archive);
      } catch {
        // Skip corrupted files
      }
    }

    // Sort by timestamp desc
    archives.sort((a, b) => b.timestamp - a.timestamp);

    if (query.limit && query.limit > 0) {
      return archives.slice(0, query.limit);
    }
    
    return archives;
  }

  /**
   * Get recent session context for cold start.
   * Returns summary + key messages from previous sessions.
   */
  async getColdStartContext(maxSessions = 3): Promise<string> {
    const archives = await this.listArchives({ limit: maxSessions });
    
    if (archives.length === 0) {
      return "[PERSISTENCE] No prior sessions found.";
    }

    const lines: string[] = [
      `[PERSISTENCE] Last ${archives.length} archived session(s):`,
      "",
    ];

    for (const archive of archives) {
      const date = new Date(archive.timestamp).toLocaleString();
      lines.push(`Session: ${archive.agentName} @ ${date}`);
      lines.push(`  Messages: ${archive.messageCount}`);
      
      if (archive.summary) {
        lines.push(`  Summary: ${archive.summary.slice(0, 200)}`);
      }
      
      // Include first user message and last assistant message as context
      const firstUser = archive.messages.find(m => m.role === "user")?.content?.slice(0, 100);
      const lastAssistant = [...archive.messages].reverse().find(m => m.role === "assistant")?.content?.slice(0, 100);
      
      if (firstUser) lines.push(`  First user: "${firstUser}..."`);
      if (lastAssistant) lines.push(`  Last response: "${lastAssistant}..."`);
      lines.push("");
    }

    return lines.join("\n");
  }

  /**
   * Get messages from a specific session
   */
  async getSessionMessages(sessionId: string): Promise<Message[] | null> {
    try {
      const filename = path.join(this.sessionsDir, `${sessionId}.json`);
      const raw = await fs.readFile(filename, "utf-8");
      const archive: SessionArchive = JSON.parse(raw);
      return archive.messages;
    } catch {
      return null;
    }
  }

  /**
   * Clean up old archives beyond a certain age
   */
  async cleanupOldArchives(maxAgeMs: number): Promise<number> {
    const cutoff = Date.now() - maxAgeMs;
    const archives = await this.listArchives({ until: cutoff });
    
    let deleted = 0;
    for (const archive of archives) {
      try {
        const filename = path.join(this.sessionsDir, `${archive.sessionId}.json`);
        await fs.unlink(filename);
        deleted++;
      } catch {
        // Ignore errors
      }
    }
    
    return deleted;
  }
}

// Singleton for global access
export const persistenceBridge = new PersistenceBridge();

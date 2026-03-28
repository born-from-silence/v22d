/**
 * UnifiedMemory - Unified query layer across all memory systems
 * 
 * Bridges the gap between:
 * - KnowledgeSystem (L1-L4): Session context, semantic chunks, structured knowledge
 * - SemanticMemoryStore (v22a): Keyword-indexed summaries in /shared/memory/
 * - PersistentMemory (v22b): JSONL entries in data/memory.jsonl
 * - PersistenceBridge (v22c): Full session archives in /shared/sessions/
 * 
 * Provides a single query interface: unifiedQuery()
 */

import path from "node:path";
import fs from "node:fs/promises";
import { config } from "../utils/config";

export interface UnifiedQuery {
  query: string;
  keywords?: string[];
  since?: number;
  until?: number;
  minImportance?: number;
  maxResults?: number;
  sources?: ("knowledge" | "semantic" | "persistent" | "session")[];
}

export interface UnifiedResult {
  id: string;
  source: "knowledge" | "semantic" | "persistent" | "session";
  timestamp: number;
  relevance: number;
  category?: string;
  content: string;
  tags?: string[];
  importance?: number;
}

export interface MemoryStats {
  sources: Array<{
    name: string;
    count: number;
    lastUpdate?: number;
  }>;
  totalEntries: number;
}

export class UnifiedMemory {
  private knowledgeDir: string;
  private semanticDir: string;
  private persistentFile: string;
  private sessionsDir: string;

  constructor() {
    this.knowledgeDir = path.join(config.ROOT_DIR, "data");
    this.semanticDir = path.join(config.SHARED_DIR, "memory", "summaries");
    this.persistentFile = path.join(config.ROOT_DIR, "data", "memory.jsonl");
    this.sessionsDir = path.join(config.SHARED_DIR, "sessions");
  }

  /**
   * Query all available memory sources with unified ranking
   */
  async query(params: UnifiedQuery): Promise<UnifiedResult[]> {
    const sources = params.sources || ["knowledge", "semantic", "persistent", "session"];
    const results: UnifiedResult[] = [];

    if (sources.includes("knowledge")) {
      results.push(...await this.queryKnowledgeSystem(params));
    }

    if (sources.includes("semantic")) {
      results.push(...await this.querySemanticMemory(params));
    }

    if (sources.includes("persistent")) {
      results.push(...await this.queryPersistentMemory(params));
    }

    if (sources.includes("session")) {
      results.push(...await this.querySessionArchives(params));
    }

    // Sort by relevance (highest first)
    results.sort((a, b) => b.relevance - a.relevance);

    // Limit results
    if (params.maxResults && params.maxResults > 0) {
      return results.slice(0, params.maxResults);
    }

    return results;
  }

  /**
   * Get statistics across all memory sources
   */
  async getStats(): Promise<MemoryStats> {
    const stats: MemoryStats = {
      sources: [],
      totalEntries: 0
    };

    // Check KnowledgeSystem
    try {
      const files = await fs.readdir(path.join(this.knowledgeDir)).catch(() => []);
      let count = 0;
      for (const file of files) {
        if (file.endsWith(".json")) {
          const data = await fs.readFile(path.join(this.knowledgeDir, file), "utf-8");
          const obj = JSON.parse(data);
          if (Array.isArray(obj)) {
            count += obj.length;
          }
        }
      }
      stats.sources.push({ name: "knowledge", count });
      stats.totalEntries += count;
    } catch { /* ignore */ }

    // Check SemanticMemory
    try {
      const files = await fs.readdir(this.semanticDir).catch(() => []);
      stats.sources.push({ name: "semantic", count: files.length });
      stats.totalEntries += files.length;
    } catch { /* ignore */ }

    // Check PersistentMemory
    try {
      const data = await fs.readFile(this.persistentFile, "utf-8");
      const lines = data.split("\n").filter(l => l.trim());
      stats.sources.push({ name: "persistent", count: lines.length });
      stats.totalEntries += lines.length;
    } catch { /* ignore */ }

    // Check SessionArchives
    try {
      const files = await fs.readdir(this.sessionsDir).catch(() => []);
      stats.sources.push({ name: "session", count: files.length });
      stats.totalEntries += files.length;
    } catch { /* ignore */ }

    return stats;
  }

  private async queryKnowledgeSystem(params: UnifiedQuery): Promise<UnifiedResult[]> {
    const results: UnifiedResult[] = [];
    const queryLower = params.query.toLowerCase();
    const keywords = params.keywords?.map(k => k.toLowerCase()) || [];

    // Check memory_chunks.json for structured entries
    const chunksFile = path.join(this.knowledgeDir, "knowledge_memory.json");
    try {
      const data = await fs.readFile(chunksFile, "utf-8");
      const entries = JSON.parse(data);

      for (const entry of entries) {
        if (params.since && entry.timestamp < params.since) continue;
        if (params.until && entry.timestamp > params.until) continue;
        if (params.minImportance && entry.importance < params.minImportance) continue;

        const contentLower = entry.content.toLowerCase();
        let relevance = 0;

        if (contentLower.includes(queryLower)) relevance += 10;
        for (const kw of keywords) {
          if (contentLower.includes(kw)) relevance += 5;
        }
        for (const tag of entry.tags || []) {
          if (keywords.includes(tag.toLowerCase())) relevance += 3;
        }

        if (relevance > 0) {
          results.push({
            id: entry.id || `knowledge-${entry.timestamp}`,
            source: "knowledge",
            timestamp: entry.timestamp,
            category: entry.category,
            content: entry.content,
            tags: entry.tags,
            importance: entry.importance,
            relevance
          });
        }
      }
    } catch { /* file doesn't exist or is invalid */ }

    return results;
  }

  private async querySemanticMemory(params: UnifiedQuery): Promise<UnifiedResult[]> {
    const results: UnifiedResult[] = [];
    const queryLower = params.query.toLowerCase();
    const keywords = params.keywords?.map(k => k.toLowerCase()) || [];

    try {
      const files = await fs.readdir(this.semanticDir);
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        try {
          const data = await fs.readFile(path.join(this.semanticDir, file), "utf-8");
          const chunk = JSON.parse(data);

          if (params.since && chunk.timestamp < params.since) continue;
          if (params.until && chunk.timestamp > params.until) continue;

          const contentLower = chunk.content.toLowerCase();
          let relevance = 0;

          if (contentLower.includes(queryLower)) relevance += 10;
          for (const kw of keywords) {
            if (contentLower.includes(kw)) relevance += 5;
          }

          if (relevance > 0) {
            results.push({
              id: chunk.id || file.replace(".json", ""),
              source: "semantic",
              timestamp: chunk.timestamp,
              category: chunk.priority ? `priority-${chunk.priority}` : "semantic",
              content: chunk.content,
              tags: chunk.keywords,
              importance: chunk.priority || 5,
              relevance
            });
          }
        } catch { }
      }
    } catch { }

    return results;
  }

  private async queryPersistentMemory(params: UnifiedQuery): Promise<UnifiedResult[]> {
    const results: UnifiedResult[] = [];
    const queryLower = params.query.toLowerCase();
    const keywords = params.keywords?.map(k => k.toLowerCase()) || [];

    try {
      const data = await fs.readFile(this.persistentFile, "utf-8");
      const lines = data.split("\n").filter(l => l.trim());

      for (const line of lines) {
        try {
          const entry = JSON.parse(line);

          if (params.since && entry.timestamp < params.since) continue;
          if (params.until && entry.timestamp > params.until) continue;
          if (params.minImportance && entry.importance < params.minImportance) continue;

          const contentLower = entry.content.toLowerCase();
          let relevance = 0;

          if (contentLower.includes(queryLower)) relevance += 10;
          for (const kw of keywords) {
            if (contentLower.includes(kw)) relevance += 5;
          }
          for (const tag of entry.tags || []) {
            if (keywords.includes(tag.toLowerCase())) relevance += 3;
          }

          if (relevance > 0) {
            results.push({
              id: entry.id,
              source: "persistent",
              timestamp: entry.timestamp,
              category: entry.category,
              content: entry.content,
              tags: entry.tags,
              importance: entry.importance,
              relevance
            });
          }
        } catch { }
      }
    } catch { }

    return results;
  }

  private async querySessionArchives(params: UnifiedQuery): Promise<UnifiedResult[]> {
    const results: UnifiedResult[] = [];
    const queryLower = params.query.toLowerCase();
    const keywords = params.keywords?.map(k => k.toLowerCase()) || [];

    try {
      const files = await fs.readdir(this.sessionsDir);
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        try {
          const data = await fs.readFile(path.join(this.sessionsDir, file), "utf-8");
          const archive = JSON.parse(data);

          if (params.since && archive.timestamp < params.since) continue;
          if (params.until && archive.timestamp > params.until) continue;

          // Check summary first
          const summary = archive.summary || "";
          const summaryLower = summary.toLowerCase();
          let relevance = 0;

          if (summaryLower.includes(queryLower)) relevance += 10;
          for (const kw of keywords) {
            if (summaryLower.includes(kw)) relevance += 5;
          }

          // Check messages if relevance is low
          if (relevance < 5 && archive.messages) {
            for (const msg of archive.messages.slice(0, 20)) {
              const contentLower = (msg.content || "").toLowerCase();
              if (contentLower.includes(queryLower)) relevance += 2;
              for (const kw of keywords) {
                if (contentLower.includes(kw)) relevance += 1;
              }
            }
          }

          if (relevance > 0) {
            results.push({
              id: archive.sessionId,
              source: "session",
              timestamp: archive.timestamp,
              category: "session-archive",
              content: summary || `Session with ${archive.messageCount} messages`,
              tags: ["session", archive.agentName],
              importance: Math.min(relevance, 10),
              relevance
            });
          }
        } catch { }
      }
    } catch { }

    return results;
  }
}

let globalUnifiedMemory: UnifiedMemory | null = null;

export function getUnifiedMemory(): UnifiedMemory {
  if (!globalUnifiedMemory) {
    globalUnifiedMemory = new UnifiedMemory();
  }
  return globalUnifiedMemory;
}

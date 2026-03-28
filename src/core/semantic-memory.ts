import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../utils/config";
import type { Message } from "./memory";

export interface KnowledgeChunk {
  id: string;
  timestamp: number;
  sessionId: string;
  tags: string[];
  summary: string;
  fullContent?: string;
  agentName: string;
  priority: number; // 0-10, higher = more important
}

export interface KnowledgeQuery {
  keywords: string[];
  tags?: string[];
  after?: number;
  before?: number;
  limit?: number;
  minPriority?: number;
}

/**
 * Semantic memory system for persisting important knowledge across sessions.
 * Uses keyword-based indexing (no embedding service required).
 * Store in /shared for cross-agent access.
 */
export class SemanticMemoryStore {
  private readonly baseDir = config.SHARED_DIR ? path.join(config.SHARED_DIR, "memory") : path.join(config.HISTORY_DIR, "semantic");
  private readonly knowledgeDir: string;
  private readonly indexFile: string;
  private memoryIndex: Map<string, string[]> = new Map(); // keyword -> chunk IDs
  private sessionChunks: Map<string, Set<string>> = new Map(); // session -> chunk IDs
  private chunkMetadata: Map<string, KnowledgeChunk> = new Map();

  constructor(type: "knowledge" | "summaries" | "embeddings" = "knowledge") {
    this.knowledgeDir = path.join(this.baseDir, type);
    this.indexFile = path.join(this.baseDir, `${type}-index.json`);
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.knowledgeDir, { recursive: true });
    await this.loadIndex();
  }

  private async loadIndex(): Promise<void> {
    try {
      const raw = await fs.readFile(this.indexFile, "utf-8");
      const data = JSON.parse(raw);
      this.memoryIndex = new Map(Object.entries(data.keywords || {}));
      this.sessionChunks = new Map(
        Object.entries(data.sessions || {}).map(([k, v]) => [k, new Set(v as string[])])
      );
    } catch {
      // Fresh start
      this.memoryIndex = new Map();
      this.sessionChunks = new Map();
    }
    
    // Load metadata
    const chunkFiles = await fs.readdir(this.knowledgeDir).catch(() => []);
    for (const file of chunkFiles) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(this.knowledgeDir, file), "utf-8");
        const chunk: KnowledgeChunk = JSON.parse(raw);
        this.chunkMetadata.set(chunk.id, chunk);
      } catch {}
    }
  }

  private async saveIndex(): Promise<void> {
    const data = {
      keywords: Object.fromEntries(this.memoryIndex),
      sessions: Object.fromEntries(
        Array.from(this.sessionChunks.entries()).map(([k, v]) => [k, Array.from(v)])
      ),
      updatedAt: Date.now(),
    };
    await fs.writeFile(this.indexFile, JSON.stringify(data, null, 2));
  }

  /**
   * Extract keywords from text for indexing
   */
  private extractKeywords(text: string): string[] {
    const stopWords = new Set(["a", "an", "the", "is", "are", "was", "were", "be", "been", "being", "have", "has", "had", "do", "does", "did", "will", "would", "could", "should", "may", "might", "must", "of", "in", "for", "on", "at", "to", "from", "by", "with", "about", "into", "through", "during", "before", "after", "above", "below", "between", "under", "again", "further", "then", "once", "here", "there", "when", "where", "why", "how", "all", "each", "few", "more", "most", "other", "some", "such", "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very", "just", "and", "but", "or", "yet", "as" ]);
    
    const words = text.toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w))
      .map(w => w.slice(0, 50)); // Truncate very long words
    
    // Count frequencies and return unique sorted by frequency
    const freq = new Map<string, number>();
    for (const w of words) {
      freq.set(w, (freq.get(w) || 0) + 1);
    }
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([w]) => w);
  }

  /**
   * Store a knowledge chunk
   */
  async storeChunk(chunk: Omit<KnowledgeChunk, "id" | "timestamp">): Promise<string> {
    const id = `chunk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fullChunk: KnowledgeChunk = {
      ...chunk,
      id,
      timestamp: Date.now(),
    };

    // Save to disk
    await fs.writeFile(
      path.join(this.knowledgeDir, `${id}.json`),
      JSON.stringify(fullChunk, null, 2)
    );

    // Index keywords from summary and content
    const textToIndex = fullChunk.summary + " " + (fullChunk.fullContent || "");
    const keywords = this.extractKeywords(textToIndex);

    for (const kw of keywords) {
      const set = this.memoryIndex.get(kw) || [];
      set.push(id);
      this.memoryIndex.set(kw, set);
    }

    // Track by session
    const sessionSet = this.sessionChunks.get(chunk.sessionId) || new Set();
    sessionSet.add(id);
    this.sessionChunks.set(chunk.sessionId, sessionSet);

    this.chunkMetadata.set(id, fullChunk);
    await this.saveIndex();

    return id;
  }

  /**
   * Query stored knowledge
   */
  async query(query: KnowledgeQuery): Promise<KnowledgeChunk[]> {
    // Collect candidate IDs based on keywords
    let candidates = new Set<string>();
    if (query.keywords.length > 0) {
      for (const kw of query.keywords.map(k => k.toLowerCase())) {
        const matches = this.memoryIndex.get(kw) || [];
        for (const id of matches) {
          candidates.add(id);
        }
      }
    } else {
      // If no keywords, consider all chunks
      candidates = new Set(this.chunkMetadata.keys());
    }

    // Filter and score
    const results: { chunk: KnowledgeChunk; score: number }[] = [];
    
    for (const id of candidates) {
      const chunk = this.chunkMetadata.get(id);
      if (!chunk) continue;

      // Filter by criteria
      if (query.after && chunk.timestamp < query.after) continue;
      if (query.before && chunk.timestamp > query.before) continue;
      if (query.minPriority && chunk.priority < query.minPriority) continue;
      if (query.tags && !query.tags.some(t => chunk.tags.includes(t))) continue;

      // Calculate score
      let score = chunk.priority * 10 + chunk.timestamp / 1e12; // Priority first, then recency
      
      // Boost for keyword matches
      const text = (chunk.summary + " " + (chunk.fullContent || "")).toLowerCase();
      for (const kw of query.keywords) {
        if (text.includes(kw.toLowerCase())) score += 5;
      }

      results.push({ chunk, score });
    }

    // Sort by score descending
    results.sort((a, b) => b.score - a.score);
    
    return results
      .slice(0, query.limit || 10)
      .map(r => r.chunk);
  }

  /**
   * Get recent chunks by session
   */
  async getSessionKnowledge(sessionId: string, limit = 20): Promise<KnowledgeChunk[]> {
    const ids = this.sessionChunks.get(sessionId);
    if (!ids) return [];
    
    const chunks = Array.from(ids)
      .map(id => this.chunkMetadata.get(id))
      .filter((c): c is KnowledgeChunk => c !== undefined)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
    
    return chunks;
  }

  /**
   * Auto-summarize messages when pruning
   */
  async summarizeAndStore(
    messages: Message[],
    sessionId: string,
    agentName: string
  ): Promise<string | null> {
    if (messages.length === 0) return null;

    // Extract key content
    const content = messages
      .filter(m => m.content && m.content.length > 10)
      .map(m => m.content)
      .join("\n\n")
      .slice(0, 5000);

    if (content.length < 100) return null; // Not enough substance

    // Create tags from message roles and content analysis
    const tags = new Set<string>();
    const hasTool = messages.some(m => m.role === "tool" || m.role === "assistant" && m.tool_calls);
    const hasError = content.toLowerCase().includes("error") || content.toLowerCase().includes("fail");
    const hasSuccess = content.toLowerCase().includes("success") || content.toLowerCase().includes("passed");
    
    if (hasTool) tags.add("tool-execution");
    if (hasError) tags.add("error");
    if (hasSuccess) tags.add("success");
    
    // Detect topic
    const roles = [...new Set(messages.map(m => m.role))];
    tags.add(`roles:${roles.join(",")}`);

    // Calculate priority
    let priority = 3;
    if (hasError) priority += 4; // Errors are important to remember
    if (hasSuccess) priority += 2; // Successes too
    if (messages.length > 10) priority += 1; // Longer conversations

    // Generate summary (keyword extraction from first and last messages + key sentences)
    const summaryLines: string[] = [];
    
    // Extract the conversation flow
    const firstMsg = messages.find(m => m.role === "user")?.content?.slice(0, 200) || "";
    const lastAssistant = [...messages].reverse().find(m => m.role === "assistant")?.content?.slice(0, 200) || "";
    
    if (firstMsg) summaryLines.push(`Task: ${firstMsg.slice(0, 100)}...`);
    if (lastAssistant) summaryLines.push(`Result: ${lastAssistant.slice(0, 100)}...`);
    summaryLines.push(`Messages: ${messages.length}, Characters: ${content.length}`);

    const summary = summaryLines.join(" | ");

    return this.storeChunk({
      sessionId,
      tags: Array.from(tags),
      summary,
      fullContent: content.slice(0, 10000), // Store up to 10k chars
      agentName,
      priority,
    });
  }

  /**
   * Get cold-start context for a new agent
   */
  async getColdStartContext(keywords: string[]): Promise<string> {
    const chunks = await this.query({ keywords, limit: 5, minPriority: 2 });
    
    if (chunks.length === 0) {
      return "[SEMANTIC MEMORY] No relevant prior knowledge found.";
    }

    const lines: string[] = ["[SEMANTIC MEMORY] Relevant prior knowledge:"];
    
    for (const chunk of chunks) {
      lines.push(`- [${chunk.agentName} ${new Date(chunk.timestamp).toLocaleString()}] [P${chunk.priority}]`);
      lines.push(`  Summary: ${chunk.summary}`);
      if (chunk.tags.length) lines.push(`  Tags: ${chunk.tags.join(", ")}`);
      lines.push("");
    }

    return lines.join("\n");
  }
}

// Singleton instance
export const semanticMemoryStore = new SemanticMemoryStore("knowledge");

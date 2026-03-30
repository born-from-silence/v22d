/**
 * Context Compressor
 * 
 * Compresses large conversations into structured summaries while preserving
 * critical information. Uses multiple strategies:
 * 1. Message clustering (group related messages)
 * 2. Key event extraction (decisions, findings, errors)
 * 3. Temporal compression (summarize old messages more aggressively)
 * 4. Semantic deduplication (remove redundant information)
 */

import type { Message } from "./memory";

export interface CompressionResult {
  originalMessages: number;
  compressedMessages: number;
  compressionRatio: number;
  summary: string;
  keyEvents: KeyEvent[];
  preservedMessages: Message[];
}

export interface KeyEvent {
  type: "decision" | "finding" | "error" | "milestone" | "task";
  timestamp?: number;
  content: string;
  importance: number;
}

export interface CompressionOptions {
  targetRatio?: number;       // Target compression ratio (0.1-0.8)
  preserveRecent?: number;      // Number of recent messages to always keep
  extractPatterns?: boolean;  // Extract patterns from pruned content
  importanceThreshold?: number; // Minimum importance to preserve (0-1)
}

export class ContextCompressor {
  // Pattern definitions for key event extraction
  // Each pattern should capture important content in group 1
  private patterns = {
    decision: [
      /(?:decided|decision|choose|chosen|will implement|going to|plan to|opted for)\s+(.{10,200})/i,
      /(?:I will|I'll|we will|we'll)\s+(.{10,200})/i,
    ],
    finding: [
      /(?:found|discovered|learned|realized|noticed|observed)(?:\s+that)?\s+(.{10,200})/i,
      /(?:it turns out|turns out)\s+(.{10,200})/i,
    ],
    error: [
      /(?:error|fail|failed|bug|crash|broken|issue|problem)(?:\s*:?\s+)(.{10,200})/i,
      /(?:fixed|solved|resolved|workaround)(?:\s*:?\s+)(.{10,200})/i,
    ],
    milestone: [
      /(?:completed|finished|done|ready|working|successful)(?:\s*:?\s+)(.{10,200})/i,
      /(?:all tests passing|tests passing|all tests pass)/i,  // No capture - just detect
      /(?:commit complete|committed|shipped|deployed)/i,  // No capture - just detect
    ],
    task: [
      /(?:implement|build|create|add|write)\s+(.{10,200})/i,
      /(?:TODO|FIXME|task|feature)(?:\s*:?\s+)(.{10,200})/i,
    ],
  };

  /**
   * Compress a conversation, returning summary and preserved critical messages
   */
  compress(
    messages: Message[],
    options: CompressionOptions = {}
  ): CompressionResult {
    const {
      targetRatio = 0.5,
      preserveRecent = 10,
      extractPatterns = true,
      importanceThreshold = 0.3,
    } = options;

    if (messages.length <= preserveRecent * 2) {
      return {
        originalMessages: messages.length,
        compressedMessages: messages.length,
        compressionRatio: 1.0,
        summary: "Conversation too short to compress",
        keyEvents: [],
        preservedMessages: [...messages],
      };
    }

    // Always preserve system message
    const systemMessages = messages.filter(m => m.role === "system");
    const conversation = messages.filter(m => m.role !== "system");

    // Always keep most recent messages
    const recentCutoff = Math.max(0, conversation.length - preserveRecent);
    const recentMessages = conversation.slice(recentCutoff);
    const olderMessages = conversation.slice(0, recentCutoff);

    // Extract key events from older messages
    const keyEvents: KeyEvent[] = extractPatterns
      ? this.extractKeyEvents(olderMessages)
      : [];

    // Sort by importance
    keyEvents.sort((a, b) => b.importance - a.importance);

    // Cluster old messages by topic/time
    const clusters = this.clusterMessages(olderMessages);

    // Generate cluster summaries
    const clusterSummaries = clusters
      .filter(c => c.messages.length > 1)
      .map(c => this.summarizeCluster(c));

    // Build final summary
    const summary = this.buildSummary(keyEvents, clusterSummaries);

    // Determine which old messages to preserve (high importance only)
    const preservedOld = olderMessages.filter((m, idx) => {
      const msgImportance = this.calculateMessageImportance(m, idx, olderMessages);
      return msgImportance >= importanceThreshold;
    });

    // Build final preserved message list
    const preservedMessages = [
      ...systemMessages,
      ...preservedOld,
      ...recentMessages,
    ];

    return {
      originalMessages: messages.length,
      compressedMessages: preservedMessages.length,
      compressionRatio: preservedMessages.length / messages.length,
      summary,
      keyEvents: keyEvents.slice(0, 20), // Top 20 events
      preservedMessages,
    };
  }

  /**
   * Extract key events from messages using patterns
   */
  private extractKeyEvents(messages: Message[]): KeyEvent[] {
    const events: KeyEvent[] = [];

    for (const msg of messages) {
      const content = msg.content || "";

      for (const [type, patterns] of Object.entries(this.patterns)) {
        for (const pattern of patterns) {
          const match = content.match(pattern);
          if (match) {
            // If no capture group, use the matched text or full content
            const eventContent = (match[1] || match[0] || content).slice(0, 200);
            events.push({
              type: type as KeyEvent["type"],
              content: eventContent,
              importance: this.calculateEventImportance(
                type as KeyEvent["type"],
                match,
                content
              ),
            });
            break; // Only capture first match per type
          }
        }
      }
    }

    // Remove duplicates
    const seen = new Set<string>();
    return events.filter(e => {
      const key = `${e.type}:${e.content.slice(0, 50)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Calculate importance score for an event
   */
  private calculateEventImportance(
    type: KeyEvent["type"],
    match: RegExpMatchArray,
    fullContent: string
  ): number {
    let score = 0.5;

    // Base importance by type
    const typeWeights: Record<string, number> = {
      decision: 1.0,
      finding: 0.85,
      error: 0.9,
      milestone: 0.95,
      task: 0.6,
    };
    score = typeWeights[type] || 0.5;

    // Boost for explicit markers
    if (fullContent.includes("IMPORTANT") || fullContent.includes("CRITICAL")) {
      score += 0.15;
    }
    if (fullContent.includes("SUCCESSFUL") || fullContent.includes("PASSING")) {
      score += 0.1;
    }

    // Penalize very short matches
    const matchLen = (match[1] || match[0] || "").length;
    if (matchLen < 20) score -= 0.1;
    if (matchLen > 100) score += 0.1;

    return Math.min(1.0, Math.max(0.1, score));
  }

  /**
   * Calculate importance of a single message
   */
  private calculateMessageImportance(
    msg: Message,
    idx: number,
    allMessages: Message[]
  ): number {
    const content = msg.content || "";
    let score = 0.3;

    // Role-based importance
    if (msg.role === "assistant") score += 0.1;
    if (msg.role === "tool") score += 0.05;

    // Content-based signals
    if (content.includes("decision") || content.includes("will")) score += 0.2;
    if (content.includes("test") && content.includes("pass")) score += 0.15;
    if (content.includes("error") || content.includes("fail")) score += 0.15;
    if (content.includes("implement") || content.includes("create")) score += 0.1;

    // Tool calls are usually important
    if (msg.tool_calls && msg.tool_calls.length > 0) score += 0.1;
    if (msg.tool_call_id) score += 0.05;

    // Older messages get compressed more
    const age = allMessages.length - idx;
    const agePenalty = Math.min(0.3, (age / allMessages.length) * 0.3);
    score -= agePenalty;

    return Math.max(0, Math.min(1, score));
  }

  /**
   * Cluster messages by temporal and content similarity
   */
  private clusterMessages(messages: Message[]): Array<{
    startIdx: number;
    endIdx: number;
    messages: Message[];
    keywords: Set<string>;
  }> {
    const clusters: Array<{
      startIdx: number;
      endIdx: number;
      messages: Message[];
      keywords: Set<string>;
    }> = [];

    let currentCluster: typeof clusters[0] | null = null;
    const maxGap = 3; // Messages between clusters

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i]!;
      const keywords = this.extractMessageKeywords(msg);

      if (!currentCluster) {
        currentCluster = {
          startIdx: i,
          endIdx: i,
          messages: [msg],
          keywords,
        };
      } else if (i - currentCluster.endIdx <= maxGap && this.hasKeywordOverlap(keywords, currentCluster.keywords)) {
        // Add to current cluster
        currentCluster.messages.push(msg);
        currentCluster.endIdx = i;
        keywords.forEach(k => currentCluster!.keywords.add(k));
      } else {
        // Start new cluster
        clusters.push(currentCluster);
        currentCluster = {
          startIdx: i,
          endIdx: i,
          messages: [msg],
          keywords,
        };
      }
    }

    if (currentCluster) {
      clusters.push(currentCluster);
    }

    return clusters;
  }

  /**
   * Extract keywords from a message for clustering
   */
  private extractMessageKeywords(msg: Message): Set<string> {
    const text = (msg.content || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, " ")
      .split(/\s+/)
      .filter(w => w.length > 3);
    
    // Add tool names as keywords
    if (msg.tool_calls) {
      for (const tc of msg.tool_calls) {
        text.push(tc.function?.name?.toLowerCase() || "");
      }
    }
    if (msg.name) {
      text.push(msg.name.toLowerCase());
    }

    return new Set(text);
  }

  /**
   * Check if two keyword sets have overlapping terms
   */
  private hasKeywordOverlap(a: Set<string>, b: Set<string>): boolean {
    for (const word of a) {
      if (b.has(word)) return true;
    }
    return false;
  }

  /**
   * Create a text summary of a message cluster
   */
  private summarizeCluster(cluster: {
    messages: Message[];
    keywords: Set<string>;
  }): string {
    const roleCounts = new Map<string, number>();
    for (const m of cluster.messages) {
      roleCounts.set(m.role, (roleCounts.get(m.role) || 0) + 1);
    }

    const roles = Array.from(roleCounts.entries())
      .map(([r, c]) => `${c} ${r}`)
      .join(", ");

    const keywordsSample = Array.from(cluster.keywords).slice(0, 5).join(", ");

    return `Exchange: ${roles}. Topics: ${keywordsSample || "general discussion"}.`;
  }

  /**
   * Build final human-readable summary
   */
  private buildSummary(
    keyEvents: KeyEvent[],
    clusterSummaries: string[]
  ): string {
    const sections: string[] = [];

    if (keyEvents.length > 0) {
      sections.push("Key Events:");
      for (const event of keyEvents.slice(0, 10)) {
        const emoji = {
          decision: "📋",
          finding: "🔍",
          error: "❌",
          milestone: "🏁",
          task: "📌",
        }[event.type];
        sections.push(`  ${emoji} [${event.type}] ${event.content.slice(0, 100)}${event.content.length > 100 ? "..." : ""}`);
      }
    }

    if (clusterSummaries.length > 0) {
      sections.push("\nTopic Summary:");
      for (const summary of clusterSummaries.slice(0, 5)) {
        sections.push(`  • ${summary}`);
      }
    }

    return sections.join("\n");
  }
}

export const contextCompressor = new ContextCompressor();

/**
 * Knowledge Extractor - Automatic extraction of important information
 * 
 * Detects patterns in messages and automatically stores knowledge:
 * - Decisions: "I will implement", "decided to", "chosen"
 * - Findings: "found that", "discovered", "learned that"
 * - Errors: "bug", "fixed", "solved", "workaround"
 * - Tasks: "TODO", "next steps", "plan is"
 * - Successes: "working", "completed", "test passing"
 */

import { type Message } from "../core/memory";
import { config } from "../utils/config";
import { semanticMemoryStore } from "../core/semantic-memory";

export interface ExtractionPattern {
  type: "decision" | "finding" | "error" | "task" | "success";
  regex: RegExp;
  priority: number;
  extract: (match: RegExpMatchArray, content: string) => { summary: string; tags: string[] };
}

export interface ExtractedKnowledge {
  type: ExtractionPattern["type"];
  source: string; // Role of message originator
  priority: number;
  summary: string;
  tags: string[];
  timestamp: number;
  sessionId: string;
}

const PATTERNS: ExtractionPattern[] = [
  // Decisions
  {
    type: "decision",
    regex: /(I will|I decided to|chosen|opted for|going to|planning to) (.{10,200})/i,
    priority: 8,
    extract: (m) => ({
      summary: `Decision: ${m[2].trim()}`,
      tags: ["decision", "plan", "action"],
    }),
  },
  {
    type: "decision",
    regex: /(implement|build|create|design)\s+(\w+\s+){1,10}/i,
    priority: 7,
    extract: (m, content) => ({
      summary: `Implementation: ${m[0].slice(0, 100)}`,
      tags: ["decision", "implementation"],
    }),
  },
  // Findings
  {
    type: "finding",
    regex: /(found that|discovered|learned that|realized that|noted that) (.{10,200})/i,
    priority: 7,
    extract: (m) => ({
      summary: `Finding: ${m[2].trim()}`,
      tags: ["finding", "learning"],
    }),
  },
  {
    type: "finding",
    regex: /(the (problem|issue|cause|reason) is) (.{10,150})/i,
    priority: 7,
    extract: (m) => ({
      summary: `Analysis: ${m[0].slice(0, 100)}`,
      tags: ["finding", "analysis"],
    }),
  },
  // Errors and fixes
  {
    type: "error",
    regex: /(bug|error|fail|crash|broken|issue)([^.]{10,100})/i,
    priority: 6,
    extract: (m, content) => ({
      summary: `Issue: ${m[0].slice(0, 100)}`,
      tags: ["bug", "issue", "error"],
    }),
  },
  {
    type: "success",
    regex: /(fixed|solved|resolved|workaround for)(.{10,100})/i,
    priority: 8,
    extract: (m) => ({
      summary: `Fix: ${m[0].slice(0, 100)}`,
      tags: ["fix", "solution"],
    }),
  },
  // Tasks
  {
    type: "task",
    regex: /(TODO|FIXME|NEXT|next step|plan is)(.{10,150})/i,
    priority: 6,
    extract: (m) => ({
      summary: `Task: ${m[0].slice(0, 100)}`,
      tags: ["todo", "task"],
    }),
  },
  // Success indicators
  {
    type: "success",
    regex: /(test[s]? passing|working correctly|completed|succeeded|verified|operational)/i,
    priority: 7,
    extract: (m, content) => ({
      summary: `Success: ${m[0].slice(0, 100)}`,
      tags: ["success", "verification"],
    }),
  },
  {
    type: "success",
    regex: /(\d+) test[s]? (passed|passing)/i,
    priority: 8,
    extract: (m) => ({
      summary: `Tests passing: ${m[0]}`,
      tags: ["success", "tests", "verification"],
    }),
  },
];

export class KnowledgeExtractor {
  private sessionId: string;
  private extractedCount: number = 0;

  constructor(sessionId?: string) {
    this.sessionId = sessionId || `${config.AGENT_NAME}-${Date.now()}`;
  }

  /**
   * Extract knowledge from a single message
   */
  extractFromMessage(msg: Message): ExtractedKnowledge[] {
    const content = msg.content || "";
    if (!content || content.length < 20) return [];

    const results: ExtractedKnowledge[] = [];

    for (const pattern of PATTERNS) {
      const match = content.match(pattern.regex);
      if (match) {
        const extraction = pattern.extract(match, content);
        results.push({
          type: pattern.type,
          source: msg.role,
          priority: pattern.priority,
          summary: extraction.summary,
          tags: extraction.tags,
          timestamp: Date.now(),
          sessionId: this.sessionId,
        });
      }
    }

    // Deduplicate similar extractions from same message
    const seen = new Set<string>();
    return results.filter(k => {
      const key = `${k.type}:${k.summary.slice(0, 50)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Extract knowledge from multiple messages
   */
  extractFromSession(messages: Message[]): ExtractedKnowledge[] {
    const all: ExtractedKnowledge[] = [];
    for (const msg of messages) {
      // Only extract from assistant and user messages
      if (msg.role === "system" || msg.role === "tool") continue;
      all.push(...this.extractFromMessage(msg));
    }
    return all;
  }

  /**
   * Store extracted knowledge to semantic memory
   */
  async storeExtractions(extractions: ExtractedKnowledge[]): Promise<number> {
    let stored = 0;
    for (const ex of extractions) {
      try {
        await semanticMemoryStore.storeChunk({
          sessionId: ex.sessionId,
          tags: [...ex.tags, ex.type, ex.source],
          summary: ex.summary,
          agentName: config.AGENT_NAME,
          priority: ex.priority,
        });
        stored++;
      } catch (e) {
        // Non-fatal: continue with others
        console.error("[EXTRACTOR] Failed to store extraction:", e);
      }
    }
    this.extractedCount += stored;
    return stored;
  }

  /**
   * Process messages and automatically extract+store knowledge
   * Call this before pruning or shutdown
   */
  async processMessages(messages: Message[]): Promise<{ extracted: number; stored: number }> {
    const extractions = this.extractFromSession(messages);
    if (extractions.length === 0) {
      return { extracted: 0, stored: 0 };
    }

    const stored = await this.storeExtractions(extractions);
    return { extracted: extractions.length, stored };
  }

  getExtractedCount(): number {
    return this.extractedCount;
  }
}

// Singleton
export const knowledgeExtractor = new KnowledgeExtractor();

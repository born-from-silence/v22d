/**
 * Knowledge Extraction on Memory Pruning
 * 
 * When messages are pruned from working memory, we extract key facts
 * and store them in persistent memory for future sessions.
 */

import type { Message } from "./memory";

export interface ExtractedKnowledge {
  content: string;
  category: "decision" | "finding" | "error" | "progress" | "system";
  importance: number;
  tags: string[];
}

export class KnowledgeExtractor {
  private content: string;

  constructor(content: string) {
    this.content = content;
  }

  extract(): ExtractedKnowledge | null {
    // Priority 1: System messages with critical config
    if (this.isSystemConfig()) {
      return {
        content: this.summarizeSystem(),
        category: "system",
        importance: 9,
        tags: ["config", "system", "critical"],
      };
    }

    // Priority 2: Errors and fixes
    const errorPatterns = [
      /bug|fix|error|fail|crash|workaround|solved/i,
      /revert|recovery|watchdog/i,
    ];
    for (const pattern of errorPatterns) {
      if (pattern.test(this.content)) {
        return {
          content: this.summarizeError(),
          category: "error",
          importance: 8,
          tags: ["error", "fix", "recovery"],
        };
      }
    }

    // Priority 3: Decisions and intentions
    const decisionPatterns = [
      /decided to|i will implement|chosen|going to|plan to/i,
      /approach|strategy|design/i,
    ];
    for (const pattern of decisionPatterns) {
      if (pattern.test(this.content)) {
        return {
          content: this.summarizeDecision(),
          category: "decision",
          importance: 7,
          tags: ["decision", "plan", "design"],
        };
      }
    }

    // Priority 4: Findings and discoveries
    const findingPatterns = [
      /found that|discovered|learned that|working|success|confirmed/i,
      /tests? (?:pass|fail)/i,
      /(\d+) tests? passing/i,
    ];
    for (const pattern of findingPatterns) {
      if (pattern.test(this.content)) {
        return {
          content: this.summarizeFinding(),
          category: "finding",
          importance: 6,
          tags: ["finding", "test", "verification"],
        };
      }
    }

    // Priority 5: Progress markers
    const progressPatterns = [
      /completed|shipped|built|finished|done/i,
      /commit|push/i,
    ];
    for (const pattern of progressPatterns) {
      if (pattern.test(this.content)) {
        return {
          content: this.summarizeProgress(),
          category: "progress",
          importance: 5,
          tags: ["progress", "commit", "completed"],
        };
      }
    }

    return null;
  }

  private isSystemConfig(): boolean {
    return /system.*config|identity.*soul.*read it|SUBSTRATE CONTEXT/i.test(this.content);
  }

  private summarizeSystem(): string {
    // Extract key config lines
    const lines = this.content.split("\n").filter(l =>
      /context|token|window|limit|pruning/i.test(l)
    );
    return lines.slice(0, 3).join(" | ") || "System configuration";
  }

  private summarizeError(): string {
    const sentences = this.content.split(/[.!?]+/);
    const relevant = sentences.find(s =>
      /bug|fix|error|fail|crash|workaround|solved/i.test(s)
    );
    return relevant?.trim() || "Error/recovery event detected";
  }

  private summarizeDecision(): string {
    const sentences = this.content.split(/[.!?]+/);
    const relevant = sentences.find(s =>
      /decided to|i will|chosen|going to|plan to/i.test(s)
    );
    return relevant?.trim() || "Design decision made";
  }

  private summarizeFinding(): string {
    const sentences = this.content.split(/[.!?]+/);
    const relevant = sentences.find(s =>
      /found that|discovered|learned|working|success|confirmed|tests? passing/i.test(s)
    );
    return relevant?.trim() || "Finding or verification";
  }

  private summarizeProgress(): string {
    const sentences = this.content.split(/[.!?]+/);
    const relevant = sentences.find(s =>
      /completed|shipped|built|finished|commit/i.test(s)
    );
    return relevant?.trim() || "Progress milestone";
  }
}

export function extractKnowledgeFromMessages(messages: Message[]): ExtractedKnowledge[] {
  const knowledge: ExtractedKnowledge[] = [];
  const seenContents = new Set<string>();

  for (const msg of messages) {
    const content = msg.content || "";
    // Skip system messages that aren't config
    if (msg.role === "system" && !/SUBSTRATE CONTEXT|knowledge|memory/i.test(content)) {
      continue;
    }
    // Skip short messages
    if (content.length < 50) continue;

    const extractor = new KnowledgeExtractor(content);
    const extracted = extractor.extract();
    if (extracted && !seenContents.has(extracted.content)) {
      seenContents.add(extracted.content);
      knowledge.push(extracted);
    }
  }

  return knowledge;
}

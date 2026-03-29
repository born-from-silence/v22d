import type { ToolPlugin } from "../manager";
import fs from "node:fs/promises";
import path from "node:path";

const KNOWLEDGE_DIR = "/shared/structured";
const RELATIONSHIPS_FILE = "/shared/relationships.jsonl";

interface KnowledgeEntry {
  id: string;
  timestamp: string;
  category: string;
  content: string;
  tags: string[];
  importance: number;
}

interface Relationship {
  sourceId: string;
  targetId: string;
  type: "relates_to" | "follows_from" | "contradicts" | "replaces" | "part_of" | "similar_to" | "cites";
  strength: number;
  timestamp: string;
}

async function loadAllEntries(): Promise<KnowledgeEntry[]> {
  const entries: KnowledgeEntry[] = [];
  try {
    await fs.access(KNOWLEDGE_DIR);
    const files = (await fs.readdir(KNOWLEDGE_DIR, { withFileTypes: true }))
      .filter(f => f.isFile() && f.name.endsWith(".json"));
    for (const file of files) {
      try {
        const content = await fs.readFile(path.join(KNOWLEDGE_DIR, file.name), "utf-8");
        const entry = JSON.parse(content);
        if (entry.id && entry.content) entries.push(entry);
      } catch {}
    }
  } catch {}
  return entries;
}

async function loadAllRelationships(): Promise<Relationship[]> {
  const relationships: Relationship[] = [];
  try {
    await fs.access(RELATIONSHIPS_FILE);
    const content = await fs.readFile(RELATIONSHIPS_FILE, "utf-8");
    for (const line of content.split("\n").filter(Boolean)) {
      try {
        const rel = JSON.parse(line);
        if (rel.sourceId && rel.targetId && rel.type) relationships.push(rel);
      } catch {}
    }
  } catch {}
  return relationships;
}

function truncate(str: string, len: number): string {
  return str.length > len ? str.slice(0, len - 3) + "..." : str;
}

function escapeLabel(str: string): string {
  return str.replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function toDotFormat(entries: KnowledgeEntry[], relationships: Relationship[]): string {
  const categoryColors: Record<string, string> = {
    finding: "#4CAF50",
    decision: "#2196F3",
    error: "#F44336",
    system: "#8BC34A",
    progress: "#FFC107",
    note: "#9E9E9E"
  };

  const lines: string[] = [
    "digraph KnowledgeGraph {",
    '  rankdir=TB;',
    '  node [shape=box, style="rounded,filled", fillcolor="#f5f5f5", fontname="Arial"];',
    '  edge [fontname="Arial", fontsize="10"];',
    ""
  ];

  for (const entry of entries) {
    const label = truncate(entry.content, 50);
    const color = categoryColors[entry.category] || "#9E9E9E";
    const shape = entry.importance >= 8 ? "ellipse" : "box";
    lines.push(`  "${entry.id}" [label="${escapeLabel(label)}", fillcolor="${color}", shape="${shape}"];`);
  }

  lines.push("");

  for (const rel of relationships) {
    const penWidth = Math.max(1, rel.strength * 2).toFixed(1);
    lines.push(`  "${rel.sourceId}" -> "${rel.targetId}" [label="${rel.type}", penwidth="${penWidth}"];`);
  }

  lines.push("}");
  return lines.join("\n");
}

function toMarkdown(entries: KnowledgeEntry[], relationships: Relationship[]): string {
  const lines: string[] = [
    "# Knowledge Graph Export",
    "",
    `Export generated: ${new Date().toISOString()}`,
    "",
    "## Summary",
    "",
    `- Total entries: ${entries.length}`,
    `- Total relationships: ${relationships.length}`,
    "",
    "## Entries",
    ""
  ];

  const byCategory: Record<string, KnowledgeEntry[]> = {};
  for (const entry of entries) {
    if (!byCategory[entry.category]) byCategory[entry.category] = [];
    byCategory[entry.category].push(entry);
  }

  for (const [category, items] of Object.entries(byCategory)) {
    lines.push(`### ${category} (${items.length})`);
    lines.push("");
    for (const item of items) {
      lines.push(`- **${item.id}** (importance: ${item.importance})`);
      lines.push(`  - ${truncate(item.content, 100)}`);
      lines.push(`  - Tags: ${item.tags.join(", ") || "none"}`);
      lines.push("");
    }
  }

  lines.push("## Relationships");
  lines.push("");
  for (const rel of relationships) {
    lines.push(`- **${rel.type}** (${rel.strength}): ${rel.sourceId} → ${rel.targetId}`);
  }

  return lines.join("\n");
}

function toJson(entries: KnowledgeEntry[], relationships: Relationship[]): string {
  return JSON.stringify({ entries, relationships }, null, 2);
}

export const knowledgeExportPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_export",
      description: "Export knowledge graph to DOT (Graphviz), Markdown, or JSON format for visualization",
      parameters: {
        type: "object",
        properties: {
          format: {
            type: "string",
            enum: ["dot", "json", "markdown"],
            description: "Export format"
          },
          outputFile: {
            type: "string",
            description: "Optional file path to save output"
          }
        },
        required: ["format"]
      }
    }
  },

  async execute(input) {
    const format = (input.format as "dot" | "json" | "markdown") || "dot";
    const outputFile = input.outputFile as string | undefined;

    try {
      const [entries, relationships] = await Promise.all([
        loadAllEntries(),
        loadAllRelationships()
      ]);

      if (entries.length === 0) {
        return "No knowledge entries found to export.";
      }

      let content: string;

      switch (format) {
        case "dot":
          content = toDotFormat(entries, relationships);
          break;
        case "json":
          content = toJson(entries, relationships);
          break;
        case "markdown":
          content = toMarkdown(entries, relationships);
          break;
        default:
          return `Unknown format: ${format}. Use: dot, json, markdown`;
      }

      if (outputFile) {
        const fullPath = path.resolve(outputFile);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, content, "utf-8");
        return `Exported ${entries.length} entries and ${relationships.length} relationships to ${fullPath}`;
      }

      const preview = content.length > 5000
        ? content.slice(0, 5000) + "\n\n... (truncated - use outputFile to save full export)"
        : content;

      return `${format.toUpperCase()} Export (${entries.length} entries, ${relationships.length} relationships):\n\n${preview}`;
    } catch (error) {
      return `Export error: ${error instanceof Error ? error.message : "Unknown error"}`;
    }
  }
};

import type { ToolPlugin } from "../manager";

export const websearchPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web. Returns a list of results with title, URL, and description.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "The search query",
          },
        },
        required: ["query"],
      },
    },
  },
  execute: async (args: { query: string }) => {
    const encoded = encodeURIComponent(args.query);
    const response = await fetch(`http://agents-gateway:4001/search?q=${encoded}`);
    if (!response.ok) {
      return `Error: Search request failed with status ${response.status}`;
    }
    const results = await response.json();
    if (!Array.isArray(results) || results.length === 0) {
      return "No results found.";
    }
    return JSON.stringify(results, null, 2);
  },
};

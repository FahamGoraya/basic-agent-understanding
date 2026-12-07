// Minimal agent with tools (OpenAI, TypeScript).
// Setup: npm i openai ; npm i -D tsx typescript @types/node
// Run:   set OPENAI_API_KEY ; npx tsx agent_openai.ts
import OpenAI from "openai";

const client = new OpenAI();
const MODEL = "gpt-4o"; // any tool-capable chat model

// ---- 1. Implementations (plain functions) ----
function calculate({ expression }: { expression: string }): string {
  if (!/^[0-9+\-*/(). ]+$/.test(expression)) {
    return "Error: only numbers and + - * / ( ) are allowed";
  }
  try {
    return String(Function(`"use strict"; return (${expression})`)());
  } catch (e) {
    return `Error: ${(e as Error).message}`;
  }
}

function getTime(_args: { timezone_note?: string }): string {
  return new Date().toISOString() + " (server time, UTC)";
}

// ---- 2. Registry: name -> function ----
const TOOL_FUNCTIONS: Record<string, (args: any) => string> = {
  calculate,
  get_time: getTime,
};

// ---- 3. Definitions the model sees ----
const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "calculate",
      description:
        "Evaluate an arithmetic expression. Use for any math instead of computing in your head.",
      parameters: {
        type: "object",
        properties: {
          expression: { type: "string", description: "e.g. '(12 + 3) * 4'" },
        },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_time",
      description:
        "Get the current date and time. Use when the user asks what time or date it is.",
      parameters: {
        type: "object",
        properties: {
          timezone_note: { type: "string", description: "Optional, ignored for now" },
        },
      },
    },
  },
];

// ---- 4. The agent loop ----
async function runAgent(userInput: string): Promise<string> {
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "user", content: userInput },
  ];

  while (true) {
    const response = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools: TOOLS,
    });
    const msg = response.choices[0].message;

    // Done: no tool calls means a final answer
    if (!msg.tool_calls?.length) return msg.content ?? "";

    // Otherwise: keep the assistant message, then run each requested tool
    messages.push(msg);
    for (const call of msg.tool_calls) {
      if (call.type !== "function") continue;
      const args = JSON.parse(call.function.arguments); // arrives as a JSON string
      console.log(`  [tool] ${call.function.name}(${JSON.stringify(args)})`);
      let output: string;
      try {
        output = TOOL_FUNCTIONS[call.function.name](args);
      } catch (e) {
        output = `Error: ${(e as Error).message}`;
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: output });
    }
  }
}

runAgent("What's 1234 * 5678, and what time is it right now?").then(console.log);

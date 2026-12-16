import { NextResponse } from "next/server";
import { runSimulation } from "@/lib/costEngine";
import { simulateQuery, type ParsedQueryIntent } from "@/lib/querySimulator";
import type { SchemaModel, WorkloadProfile } from "@/types/schema";

interface AnalyzeQueryRequest {
  prompt: string;
  schema: SchemaModel;
  baseRowScale: number;
  workload: WorkloadProfile;
  appliedFixIds: string[];
}

async function tryLlmIntentExtraction(
  prompt: string,
  schema: SchemaModel
): Promise<ParsedQueryIntent | null> {
  const schemaSummary = schema.tables
    .map((t) => `${t.name}(${t.columns.map((c) => c.name).join(", ")})`)
    .join("; ");

  const systemPrompt = `You translate a natural-language database query into JSON for PostgreSQL plan simulation.
Schema: ${schemaSummary}
Return ONLY valid JSON with keys:
{
  "sql": "SELECT ...;",
  "tables": ["table_name"],
  "filterColumns": ["column_name"],
  "sortColumn": "created_at_or_null",
  "limit": 50
}`;

  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\nQuery: ${prompt}` }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0 },
          }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) return null;
      return JSON.parse(rawText) as ParsedQueryIntent;
    }

    if (openAiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = data.choices?.[0]?.message?.content;
      if (!rawText) return null;
      return JSON.parse(rawText) as ParsedQueryIntent;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AnalyzeQueryRequest;
    if (!body?.prompt || !body?.schema || !Array.isArray(body.schema.tables)) {
      return NextResponse.json(
        { error: "Missing prompt or schema payload." },
        { status: 400 }
      );
    }

    const simulation = runSimulation(
      body.schema,
      body.baseRowScale || 1_000_000,
      body.workload || "balanced",
      new Set(body.appliedFixIds ?? [])
    );

    const llmIntent = await tryLlmIntentExtraction(body.prompt, body.schema);
    const result = simulateQuery(
      body.prompt,
      body.schema,
      simulation,
      llmIntent ?? undefined,
      llmIntent ? "llm" : "deterministic"
    );

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to analyze query." },
      { status: 500 }
    );
  }
}

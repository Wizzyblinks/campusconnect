import assert from "node:assert/strict";
import test from "node:test";
import { createStudyAIService, StudyAIError } from "../src/services/studyAiService.js";

const collect = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
};

test("study assistant streams provider text with prior conversation and system instructions", async () => {
  let request;
  const service = createStudyAIService({
    getApiKey: () => "test-key",
    createClient: () => ({
      models: {
        generateContentStream: async (params) => {
          request = params;
          return (async function* () {
            yield { text: "First " };
            yield { text: "answer." };
          })();
        },
      },
    }),
  });

  assert.deepEqual(await collect(service.stream({
    message: "Explain cell division.",
    mode: "explain",
    history: [
      { role: "user", content: "What is a cell?" },
      { role: "assistant", content: "The basic unit of life." },
      { role: "assistant", content: "failed", status: "failed" },
    ],
  })), ["First ", "answer."]);
  assert.equal(request.model, "gemini-3.5-flash-lite");
  assert.deepEqual(request.contents.map((item) => item.role), ["user", "model", "user"]);
  assert.match(request.config.systemInstruction, /step by step/);
  assert.match(request.contents.at(-1).parts[0].text, /Explain cell division/);
});

test("study assistant reports missing credentials instead of fabricating a response", async () => {
  const service = createStudyAIService({ getApiKey: () => "" });
  await assert.rejects(
    collect(service.stream({ message: "Help me study", mode: "ask" })),
    (error) => error instanceof StudyAIError &&
      error.statusCode === 503 &&
      /GEMINI_API_KEY/.test(error.message),
  );
});

test("study assistant maps provider throttling to a safe retry message", async () => {
  const service = createStudyAIService({
    getApiKey: () => "test-key",
    createClient: () => ({
      models: {
        generateContentStream: async () => {
          throw Object.assign(new Error("provider details"), { status: 429 });
        },
      },
    }),
  });
  await assert.rejects(
    collect(service.stream({ message: "Help me study", mode: "ask" })),
    (error) => error.statusCode === 429 && !/provider details/.test(error.message),
  );
});

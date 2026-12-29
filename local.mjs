import { SimpleChatModel } from "@langchain/core/language_models/chat_models"
import { getLlama, LlamaChatSession } from "node-llama-cpp"

const llama = await getLlama({ gpu: false })
const model = await llama.loadModel({ modelPath: process.env.MODEL_PATH || ".local/qwen.gguf" })
const grammar = await llama.createGrammarForJsonSchema({
  type: "object",
  properties: {
    problem: { type: ["string", "null"] },
    landmark: { type: ["string", "null"] },
    slot: { enum: ["09", "11", "14", "16", null] },
    flag: { enum: ["ok", "unclear", "urgent", "conflict", "optout"] },
  },
})
export class LocalChat extends SimpleChatModel {
  _llmType() {
    return "qwen-local"
  }
  async _call(messages) {
    const context = await model.createContext({ contextSize: 2048 })
    try {
      const session = new LlamaChatSession({
        contextSequence: context.getSequence(),
        systemPrompt: messages[0].content,
      })
      const source = messages[0].content.split("Source: ")[1]
      // Limit the local generator to the approved sentence for an unambiguous hit.
      const allowed = source ? await llama.createGrammarForJsonSchema({ const: source }) : grammar
      const response = await session.prompt(messages.at(-1).content, {
        grammar: allowed,
        temperature: 0,
        maxTokens: 120,
      })
      return source ? JSON.parse(response) : response
    } finally {
      await context.dispose()
    }
  }
}
export const dispose = () => llama.dispose()

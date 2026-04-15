import fs from 'node:fs'
import path from 'node:path'
import { model, streamOptions, TRANSCRIPT_DIR } from './config.js'
import { complete, type Message, type TextContent } from '@mariozechner/pi-ai'

/**
 * 粗略估算 token 数量：将消息序列化为 JSON 后按 4 字符/token 估算
 */
export function estimateTokens(messages: Message[]): number {
  return Math.floor(
    JSON.stringify(messages, (_k, v) => (typeof v === 'bigint' ? String(v) : v)).length / 4,
  )
}

/**
 * 微量压缩：清除较早的工具调用结果中过长的内容
 * 保留最近 3 条工具结果不动，更早的超过 100 字符的内容替换为 [cleared]
 */
export function microcompact(messages: Message[]): void {
  // 收集所有工具调用结果 part（按出现顺序）
  const toolResultParts: TextContent[] = []

  for (const msg of messages) {
    if (msg.role === 'toolResult' && Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part.type === 'text') {
          toolResultParts.push(part)
        }
      }
    }
  }

  // 少于等于 3 条无需清除
  if (toolResultParts.length <= 3) return

  // 清除除最后 3 条之外的过长内容
  for (const part of toolResultParts.slice(0, -3)) {
    if (typeof part.text === 'string' && part.text.length > 100) {
      part.text = '[cleared]'
    }
  }
}

/**
 * 自动压缩：
 * 1. 将完整对话转储到 .transcripts/ 目录
 * 2. 调用 LLM 生成摘要
 * 3. 返回只含一条摘要消息的新消息列表
 */
export async function autoCompact(messages: Message[]): Promise<Message[]> {
  // 确保转录目录存在
  fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true })

  const transcriptPath = path.join(TRANSCRIPT_DIR, `transcript_${Date.now()}.jsonl`)
  const lines = messages.map((m) =>
    JSON.stringify(m, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
  )
  fs.writeFileSync(transcriptPath, lines.join('\n'), 'utf-8')

  // 取末尾 80000 字符作为摘要上下文（避免超过模型限制）
  const convText = JSON.stringify(messages, (_k, v) =>
    typeof v === 'bigint' ? String(v) : v,
  ).slice(-80_000)

  const resp = await complete(
    model,
    {
      messages: [
        { role: 'user', content: `Summarize for continuity:\n${convText}`, timestamp: Date.now() },
      ],
    },
    {
      ...streamOptions,
      maxTokens: 2000,
    },
  )

  const summary = resp.content
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')

  return [
    {
      role: 'user',
      content: `[Compressed. Transcript: ${transcriptPath}]\n${summary}`,
      timestamp: Date.now(),
    },
  ]
}

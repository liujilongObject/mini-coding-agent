import fs from 'node:fs'
import path from 'node:path'
import { INBOX_DIR } from './config.js'

/** 消息类型（部分） */
export type InboxMessageType =
  | 'message'
  | 'broadcast'
  | 'shutdown_request'
  | 'shutdown_response'
  | 'plan_approval_response'

/** 消息结构 */
export interface InboxMessage {
  type: InboxMessageType
  from: string
  content: string
  timestamp: number
  [key: string]: unknown // 允许额外字段
}

/** 确保 inbox 目录存在 */
function ensureInboxDir() {
  fs.mkdirSync(INBOX_DIR, { recursive: true })
}

/** inbox 文件路径 */
function inboxPath(name: string): string {
  return path.join(INBOX_DIR, `${name}.jsonl`)
}

/**
 * 发送消息到指定收件人 inbox
 * @returns 发送结果描述
 */
export function sendMessage(
  sender: string,
  to: string,
  content: string,
  msgType: InboxMessageType = 'message',
  extra: Record<string, unknown> = {},
): string {
  ensureInboxDir()
  const msg: InboxMessage = {
    type: msgType,
    from: sender,
    content,
    timestamp: Date.now() / 1000, // 秒级时间戳
    ...extra,
  }

  const p = inboxPath(to)
  fs.appendFileSync(p, JSON.stringify(msg) + '\n', 'utf-8')
  return `Sent ${msgType} to ${to}`
}

/**
 * 读取并清空指定收件人的 inbox
 * @returns 消息列表（已清空文件）
 */
export function readInbox(name: string): InboxMessage[] {
  ensureInboxDir()
  const p = inboxPath(name)
  if (!fs.existsSync(p)) return []

  const data = fs.readFileSync(p, 'utf-8').trim()
  fs.writeFileSync(p, '', 'utf-8') // 清空 inbox

  if (!data) return []
  return data
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as InboxMessage)
}

/**
 * 广播消息给多个收件人（排除发送者）
 * @returns 广播结果描述
 */
export function broadcastMessage(sender: string, content: string, recipients: string[]): string {
  let count = 0
  for (const name of recipients) {
    if (name !== sender) {
      sendMessage(sender, name, content, 'broadcast')
      count++
    }
  }
  return `Broadcast to ${count} teammates`
}

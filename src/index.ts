#!/usr/bin/env node

import readline from 'node:readline'
import fs from 'node:fs'
import path from 'node:path'
import { agentLoop } from './agent.js'
import { autoCompact } from './compression.js'
import { listTasks } from './taskManager.js'
import { listTeammates } from './teammate.js'
import { readInbox } from './messageBus.js'
import { __dirname } from './config.js'
import { type Message } from '@mariozechner/pi-ai'

const HELP_PATH = path.resolve(__dirname, '../commands/help.md')

// 创建 readline 接口用于 REPL
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: '\x1b[36mprompt >> \x1b[0m', // 青色提示符
})

// 消息历史记录
const history: Message[] = []

console.log("Mini Coding Agent REPL. Type /help for Introduction. Type 'q' or 'exit' to quit.")

rl.prompt()

rl.on('line', async (line) => {
  const query = line.trim()

  // 退出命令
  if (query.toLowerCase() === 'q' || query.toLowerCase() === 'exit' || query === '') {
    rl.close()
    return
  }

  // 内置命令处理
  if (query === '/help') {
    try {
      const helpText = fs.readFileSync(HELP_PATH, 'utf-8')
      console.log(helpText)
    } catch (e) {
      console.error('[help] Failed to read help file:', e)
    }
    rl.prompt()
    return
  }

  if (query === '/compact') {
    if (history.length === 0) {
      console.log('[compact] Nothing to compact.')
    } else {
      console.log('[compact] Compressing conversation history...')
      try {
        const compacted = await autoCompact(history)
        history.splice(0, history.length, ...compacted)
        console.log('[compact] Done. History compressed to summary.')
      } catch (e) {
        console.error('[compact] Error:', e)
      }
    }
    rl.prompt()
    return
  }

  if (query === '/tasks') {
    try {
      console.log(listTasks())
    } catch (e) {
      console.error('[tasks] Error:', e)
    }
    rl.prompt()
    return
  }

  if (query === '/team') {
    try {
      console.log(listTeammates())
    } catch (e) {
      console.error('[team] Error:', e)
    }
    rl.prompt()
    return
  }

  if (query === '/inbox') {
    try {
      const messages = readInbox('lead')
      if (messages.length === 0) {
        console.log('[inbox] No messages.')
      } else {
        console.log(`[inbox] ${messages.length} message(s):`)
        for (const msg of messages) {
          const ts = new Date(msg.timestamp * 1000).toLocaleTimeString()
          console.log(`  [${ts}] from=${msg.from} type=${msg.type}: ${msg.content}`)
        }
      }
    } catch (e) {
      console.error('[inbox] Error:', e)
    }
    rl.prompt()
    return
  }

  // 添加用户消息到历史
  history.push({ role: 'user', content: query, timestamp: Date.now() })

  // 运行主代理循环
  try {
    await agentLoop(history)

    // 输出最终回复（如果是文本）
    const lastMessage = history[history.length - 1]
    if (lastMessage.role === 'assistant') {
      if (typeof lastMessage.content === 'string') {
        console.log(lastMessage.content)
      } else if (Array.isArray(lastMessage.content)) {
        // 提取文本块
        const texts = lastMessage.content
          .filter((b: any) => b.type === 'text')
          .map((b: any) => b.text)
        if (texts.length > 0) {
          console.log(texts.join(''))
        }
      }
    }
  } catch (e) {
    console.error('Agent loop error:', e)
  }

  rl.prompt()
}).on('close', () => {
  console.log('\nExiting REPL. Goodbye!')
  process.exit(0)
})

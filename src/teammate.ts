import fs from 'node:fs'
import path from 'node:path'
import { model, streamOptions, TEAM_DIR, IDLE_TIMEOUT, POLL_INTERVAL, WORKDIR } from './config.js'
import { runBash, runRead, runWrite, runEdit, getToolSchema } from './tools.js'
import { claimTask } from './taskManager.js'
import { sendMessage, readInbox } from './messageBus.js'
import { type Tool, complete, type Message } from '@mariozechner/pi-ai'

/** 队友状态 */
type TeammateStatus = 'working' | 'idle' | 'shutdown'

/** 队友信息 */
interface Teammate {
  name: string
  role: string
  status: TeammateStatus
}

/** 队友配置文件结构 */
interface TeamConfig {
  team_name: string
  members: Teammate[]
}

/** 全局队友注册表（模拟类属性） */
const teammates: Map<string, { role: string; status: TeammateStatus }> = new Map()

/**
 * 保存队友信息到配置文件
 */
function saveTeammateConfig(config: TeamConfig): void {
  fs.mkdirSync(TEAM_DIR, { recursive: true })
  const configPath = path.join(TEAM_DIR, 'config.json')
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8')
}

/**
 * 加载队友配置
 */
function loadTeammateConfig(): TeamConfig {
  const configPath = path.join(TEAM_DIR, 'config.json')
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as TeamConfig
  }
  return { team_name: 'default', members: [] }
}

/**
 * 启动一个持久化的队友代理
 * @returns 启动结果描述
 */
export function spawnTeammate(name: string, role: string, prompt: string): string {
  const config = loadTeammateConfig()
  const existing = config.members.find((m) => m.name === name)

  // 检查是否已存在且正在运行
  if (existing) {
    if (existing.status !== 'idle' && existing.status !== 'shutdown') {
      return `Error: '${name}' is currently ${existing.status}`
    }
    existing.status = 'working'
    existing.role = role
  } else {
    config.members.push({ name, role, status: 'working' })
  }

  saveTeammateConfig(config)
  teammates.set(name, { role, status: 'working' })

  // 启动异步循环（在实际应用中应使用 Worker 或子进程）
  setImmediate(() => runTeammateLoop(name, role, prompt, config.team_name))
  return `Spawned '${name}' (role: ${role})`
}

/**
 * 列出所有队友及其状态
 */
export function listTeammates(): string {
  const config = loadTeammateConfig()
  if (config.members.length === 0) return 'No teammates.'

  const lines = [`Team: ${config.team_name}`]
  for (const m of config.members) {
    lines.push(`  ${m.name} (${m.role}): ${m.status}`)
  }
  return lines.join('\n')
}

/**
 * 获取所有队友名称列表
 */
export function memberNames(): string[] {
  const config = loadTeammateConfig()
  return config.members.map((m) => m.name)
}

/**
 * 队友的主循环逻辑（工作->空闲->自动认领任务）
 */
async function runTeammateLoop(
  name: string,
  role: string,
  initialPrompt: string,
  teamName: string,
): Promise<void> {
  const sysPrompt = `You are '${name}', role: ${role}, team: ${teamName}, at ${WORKDIR}. Use idle when done with current work. You may auto-claim tasks.`
  const messages: Message[] = [{ role: 'user', content: initialPrompt, timestamp: Date.now() }]

  // 队友可用的工具定义
  const tools: Tool[] = getToolSchema([
    'bash',
    'read_file',
    'write_file',
    'edit_file',
    'send_message',
    'idle',
    'claim_task',
  ]) as Tool[]

  // 工具处理函数
  const toolHandlers: Record<string, (input: Record<string, unknown>) => Promise<string> | string> =
    {
      bash: async (input) => runBash(input['command'] as string),
      read_file: (input) => runRead(input['path'] as string),
      write_file: (input) => runWrite(input['path'] as string, input['content'] as string),
      edit_file: (input) =>
        runEdit(input['path'] as string, input['old_text'] as string, input['new_text'] as string),
      send_message: async (input) =>
        sendMessage(name, input['to'] as string, input['content'] as string),
      idle: () => {
        updateTeammateStatus(name, 'idle')
        return 'Entering idle phase.'
      },
      claim_task: async (input) => claimTask(input['task_id'] as number, name),
    }

  while (true) {
    // === 工作阶段 ===
    for (let i = 0; i < 50; i++) {
      // 检查 inbox 消息
      const inbox = readInbox(name)
      for (const msg of inbox) {
        if (msg.type === 'shutdown_request') {
          updateTeammateStatus(name, 'shutdown')
          return
        }
        messages.push({ role: 'user', content: JSON.stringify(msg), timestamp: Date.now() })
      }

      // 调用 LLM
      let response: Message
      try {
        response = await complete(
          model,
          {
            systemPrompt: sysPrompt,
            messages,
            tools,
          },
          streamOptions,
        )
      } catch (e) {
        updateTeammateStatus(name, 'shutdown')
        return
      }

      messages.push(response)

      // 如果没有工具调用，结束本轮工作
      if (response.stopReason !== 'toolUse') {
        return
      }

      // 执行所有工具调用
      const toolCallResults: Message[] = []
      let idleRequested = false

      for (const block of response.content) {
        if (block.type === 'toolCall') {
          if (block.name === 'idle') {
            idleRequested = true
          }
          const handler = toolHandlers[block.name]
          if (handler) {
            try {
              const output = await handler(block.arguments)
              console.log(`  [${name}] ${block.name}: ${String(output).slice(0, 120)}`)
              toolCallResults.push({
                role: 'toolResult',
                toolCallId: block.id,
                toolName: block.name,
                content: [{ type: 'text', text: String(output) }],
                timestamp: Date.now(),
                isError: false,
              })
            } catch (e) {
              toolCallResults.push({
                role: 'toolResult',
                toolCallId: block.id,
                toolName: block.name,
                content: [{ type: 'text', text: `Error: ${(e as Error).message}` }],
                timestamp: Date.now(),
                isError: true,
              })
            }
          } else {
            toolCallResults.push({
              role: 'toolResult',
              toolCallId: block.id,
              toolName: block.name,
              content: [{ type: 'text', text: 'Unknown tool' }],
              timestamp: Date.now(),
              isError: true,
            })
          }
        }
      }

      toolCallResults.forEach((t) => messages.push(t))

      if (idleRequested) {
        break
      }
    }

    // === 空闲阶段：轮询消息和未认领任务 ===
    updateTeammateStatus(name, 'idle')

    let shouldResume = false
    const polls = Math.ceil(IDLE_TIMEOUT / Math.max(POLL_INTERVAL, 1))

    for (let i = 0; i < polls; i++) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL))

      // 检查 inbox
      const inbox = readInbox(name)
      if (inbox.length > 0) {
        for (const msg of inbox) {
          if (msg.type === 'shutdown_request') {
            updateTeammateStatus(name, 'shutdown')
            return
          }
          messages.push({ role: 'user', content: JSON.stringify(msg), timestamp: Date.now() })
        }
        shouldResume = true
        break
      }

      // 检查未认领任务（简单实现，实际可扩展）
      // 这里仅作示意，实际应查询 TaskManager
      // const unclaimed = getUnclaimedTasks();
      // if (unclaimed.length > 0) {
      //   const task = unclaimed[0];
      //   claimTask(task.id, name);
      //   messages.push({ role: "user", content: `<auto-claimed>Task #${task.id}: ${task.subject}</auto-claimed>` });
      //   shouldResume = true;
      //   break;
      // }
    }

    if (!shouldResume) {
      updateTeammateStatus(name, 'shutdown')
      return
    }

    updateTeammateStatus(name, 'working')
  }
}

/**
 * 更新队友状态（内存和配置文件）
 */
function updateTeammateStatus(name: string, status: TeammateStatus): void {
  teammates.set(name, { ...teammates.get(name)!, status })
  const config = loadTeammateConfig()
  const member = config.members.find((m) => m.name === name)
  if (member) {
    member.status = status
    saveTeammateConfig(config)
  }
}

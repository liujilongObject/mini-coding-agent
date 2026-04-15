import { model, streamOptions, WORKDIR, TOKEN_THRESHOLD } from './config.js'
import { createTodoManager } from './todo.js'
import { loadSkills, getSkillDescriptions, loadSkill } from './skills.js'
import { runBackground, checkBackground, drainNotifications } from './background.js'
import { sendMessage, readInbox, broadcastMessage } from './messageBus.js'
import { createTask, getTask, updateTask, listTasks, claimTask } from './taskManager.js'
import { spawnTeammate, listTeammates, memberNames } from './teammate.js'
import { runSubagent } from './subagent.js'
import { runBash, runRead, runWrite, runEdit, TOOLS } from './tools.js'
import { microcompact, estimateTokens, autoCompact } from './compression.js'
import { complete, type Message, type TextContent } from '@mariozechner/pi-ai'

/** 全局单例 */
export const TODO = createTodoManager()
export const SKILLS = loadSkills()

/** 系统 Prompt */
export const SYSTEM = `You are a coding agent at ${WORKDIR}. Use tools to solve tasks.
Prefer task_create/task_update/task_list for multi-step work. Use TodoWrite for short checklists.
Use task for subagent delegation. Use load_skill for specialized knowledge.
Skills: ${getSkillDescriptions(SKILLS)}`

/**
 * 工具处理函数集合
 */
const TOOL_HANDLERS: Record<string, (input: Record<string, unknown>) => Promise<string> | string> =
  {
    // 基础文件/命令工具
    bash: (input) => runBash(input['command'] as string),
    read_file: (input) => runRead(input['path'] as string, input['limit'] as number | undefined),
    write_file: (input) => runWrite(input['path'] as string, input['content'] as string),
    edit_file: (input) =>
      runEdit(input['path'] as string, input['old_text'] as string, input['new_text'] as string),

    // 待办事项
    TodoWrite: (input) => TODO.update(input['items'] as unknown[]),

    // 子代理
    task: async (input) =>
      await runSubagent(
        input['prompt'] as string,
        input['agent_type'] as 'Explore' | 'general-purpose' | undefined,
      ),

    // 技能
    load_skill: (input) => loadSkill(SKILLS, input['name'] as string),

    // 压缩
    compress: () => 'Compressing...', // placeholder, select会触发 autoCompact

    // 后台任务
    background_run: (input) =>
      runBackground(input['command'] as string, input['timeout'] as number | undefined),
    check_background: (input) => checkBackground(input['task_id'] as string | undefined),

    // 任务管理
    task_create: (input) =>
      createTask(input['subject'] as string, input['description'] as string | undefined),
    task_get: (input) => getTask(input['task_id'] as number),
    task_update: (input) =>
      updateTask(
        input['task_id'] as number,
        input['status'] as 'pending' | 'in_progress' | 'completed' | 'deleted' | undefined,
        input['add_blocked_by'] as number[] | undefined,
        input['remove_blocked_by'] as number[] | undefined,
      ),
    task_list: () => listTasks(),

    // 队友管理
    spawn_teammate: (input) =>
      spawnTeammate(input['name'] as string, input['role'] as string, input['prompt'] as string),
    list_teammates: () => listTeammates(),

    // 消息通信
    send_message: (input) => sendMessage('lead', input['to'] as string, input['content'] as string),
    read_inbox: () => JSON.stringify(readInbox('lead'), null, 2),
    broadcast: (input) => broadcastMessage('lead', input['content'] as string, memberNames()),

    // 关机与计划审批（占位）
    shutdown_request: (input) => 'Not implemented',
    plan_approval: () => 'Not implemented',
    idle: () => 'Lead does not idle.',
    claim_task: (input) => claimTask(input['task_id'] as number, 'lead'),
  }

/**
 * 主代理循环：接收消息历史，与 LLM 持续交互直至返回非 tool_use
 * @param messages 用户消息历史（可变，会被修改）
 */
export async function agentLoop(messages: Message[]): Promise<void> {
  let roundsWithoutTodo = 0

  while (true) {
    // === 压缩管道 ===
    microcompact(messages)
    if (estimateTokens(messages) > TOKEN_THRESHOLD) {
      console.log('[auto-compact triggered]')
      messages.splice(0, messages.length, ...(await autoCompact(messages)))
    }

    // === 后台通知 ===
    const notifs = drainNotifications()
    if (notifs.length > 0) {
      const txt = notifs.map((n: any) => `[bg:${n.taskId}] ${n.status}: ${n.result}`).join('\n')
      messages.push({
        role: 'user',
        content: `<background-results>\n${txt}\n</background-results>`,
        timestamp: Date.now(),
      })
    }

    // === 收件箱 ===
    const inbox = readInbox('lead')
    if (inbox.length > 0) {
      messages.push({
        role: 'user',
        content: `<inbox>${JSON.stringify(inbox, null, 2)}</inbox>`,
        timestamp: Date.now(),
      })
    }

    // === LLM 调用 ===
    // const response = await anthropic.messages.create({
    //   model: MODEL,
    //   system: SYSTEM,
    //   messages: messages as any[],
    //   tools: TOOLS as any[],
    //   max_tokens: 8000,
    // })

    const response = await complete(
      model,
      {
        systemPrompt: SYSTEM,
        messages: messages,
        tools: TOOLS,
      },
      streamOptions,
    )

    messages.push(response)

    // === Token 用量输出 ===
    const { input, output, totalTokens } = response.usage
    const fmt = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
    console.log(`[tokens] in=${fmt(input)} out=${fmt(output)} total=${fmt(totalTokens)}`)

    // 如果没有工具调用请求，结束循环
    // 该方式有概率在模型正常返回工具调用文本时，stopReason 不为 toolUse
    // if (response.stopReason !== 'toolUse') {
    //   return
    // }
    if (!response?.content?.some(c => c.type === 'toolCall')) {
      return
    }

    // === 工具执行 ===
    const toolCallResults: Message[] = []
    let usedTodo = false
    let manualCompress = false

    for (const block of response.content) {
      if (block.type === 'toolCall') {
        let isError = false
        if (block.name === 'compress') {
          manualCompress = true
        }

        const handler = TOOL_HANDLERS[block.name]
        let output: string
        try {
          output = handler
            ? String(await handler(block.arguments as Record<string, unknown>))
            : `Unknown tool: ${block.name}`
        } catch (e) {
          output = `Error: ${(e as Error).message}`
          isError = true
        }

        console.log(`> ${block.name}:`)
        console.log(String(output).slice(0, 200))

        toolCallResults.push({
          role: 'toolResult',
          toolCallId: block.id,
          toolName: block.name,
          content: [{ type: 'text', text: output }],
          timestamp: Date.now(),
          isError,
        })
        if (block.name === 'TodoWrite') usedTodo = true
      }
    }

    if (toolCallResults.length) {
      toolCallResults.forEach((r) => {
        messages.push(r)
      })
    }

    // === nag 提醒（当 TODO 存在且连续 3 轮未更新时） ===
    const reminderMessage: TextContent[] = []
    roundsWithoutTodo = usedTodo ? 0 : roundsWithoutTodo + 1
    if (TODO.hasOpenItems() && roundsWithoutTodo >= 3) {
      reminderMessage.push({ type: 'text', text: '<reminder>Update your todos.</reminder>' })
    }

    if (reminderMessage.length) {
      messages.push({ role: 'user', content: reminderMessage, timestamp: Date.now() })
    }

    // === 手动压缩 ===
    if (manualCompress) {
      console.log('[manual compact]')
      messages.splice(0, messages.length, ...(await autoCompact(messages)))
      return
    }
  }
}

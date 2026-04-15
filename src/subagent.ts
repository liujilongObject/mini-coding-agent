import { model, streamOptions } from './config.js'
import { runBash, runRead, runWrite, runEdit, getToolSchema } from './tools.js'
import { complete, type Message, type Tool, Type } from '@mariozechner/pi-ai'

/** 子代理支持的工具类型 */
type SubagentToolName = 'bash' | 'read_file' | 'write_file' | 'edit_file'

/** 工具定义结构 */
interface SubagentTool {
  name: SubagentToolName
  description: string
  input_schema: Record<string, unknown>
}

/** 工具处理函数映射 */
type ToolHandler = (input: Record<string, unknown>) => Promise<string> | string

/**
 * 运行一个隔离的子代理，用于探索或执行特定任务
 * @param prompt 子代理的初始指令
 * @param agentType 代理类型（默认 Explore）
 * @returns 子代理执行的总结文本
 */
export async function runSubagent(
  prompt: string,
  agentType: 'Explore' | 'general-purpose' = 'Explore',
): Promise<string> {
  // 定义子代理可用的工具
  const subTools: Tool[] = getToolSchema(['bash', 'read_file']) as Tool[]

  // Explore 类型不支持写操作（更安全）
  if (agentType !== 'Explore') {
    subTools.push(...(getToolSchema(['write_file', 'edit_file']) as Tool[]))
  }

  // 工具处理函数映射
  const subHandlers: Record<SubagentToolName, ToolHandler> = {
    bash: async (input) => runBash(input['command'] as string),
    read_file: (input) => runRead(input['path'] as string),
    write_file: (input) => runWrite(input['path'] as string, input['content'] as string),
    edit_file: (input) =>
      runEdit(input['path'] as string, input['old_text'] as string, input['new_text'] as string),
  }

  // 子代理消息历史
  const subMessages: Message[] = [{ role: 'user', content: prompt, timestamp: Date.now() }]

  let resp: Message | undefined = undefined

  // 最多执行 30 轮工具调用（防止无限循环）
  for (let i = 0; i < 30; i++) {
    resp = await complete(
      model,
      {
        messages: subMessages,
        tools: subTools,
      },
      streamOptions,
    )

    subMessages.push(resp)

    // 如果没有工具调用请求，结束循环
    if (resp.stopReason !== 'toolUse') {
      break
    }

    // 执行所有请求的工具
    const toolCallResults: Message[] = []
    for (const block of resp.content) {
      if (block.type === 'toolCall') {
        const handler = subHandlers[block.name as SubagentToolName] || (() => 'Unknown tool')
        try {
          const output = await handler(block.arguments)
          toolCallResults.push({
            role: 'toolResult',
            toolCallId: block.id,
            toolName: block.name,
            content: [{ type: 'text', text: String(output).slice(0, 50_000) }],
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
      }
    }

    // 将工具执行结果添加到消息历史
    toolCallResults.forEach((r) => subMessages.push(r))
  }

  // 提取最终的文本回复作为总结
  if (resp) {
    const texts = resp.content.filter((b: any) => b.type === 'text').map((b: any) => b.text)
    return texts.length > 0 ? texts.join('') : '(no summary)'
  }

  return '(subagent failed)'
}

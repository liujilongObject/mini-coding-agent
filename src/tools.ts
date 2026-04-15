import path from 'node:path'
import fs from 'node:fs'
import { execa } from 'execa'
import { WORKDIR } from './config.js'
import { type Tool, Type, StringEnum } from '@mariozechner/pi-ai'

/**
 * 安全路径校验：确保访问路径不会逃逸出工作区
 */
export function safePath(p: string): string {
  const resolved = path.resolve(WORKDIR, p)
  if (!resolved.startsWith(path.resolve(WORKDIR))) {
    throw new Error(`Path escapes workspace: ${p}`)
  }
  return resolved
}

/**
 * 执行 shell 命令，超时 120s，输出最多 50000 字符
 */
export async function runBash(command: string): Promise<string> {
  // 危险命令黑名单
  const dangerous = ['rm -rf /', 'sudo', 'shutdown', 'reboot', '> /dev/']
  if (dangerous.some((d) => command.includes(d))) {
    return 'Error: Dangerous command blocked'
  }
  try {
    const result = await execa(command, {
      shell: true,
      cwd: WORKDIR,
      timeout: 120_000,
      all: true, // 合并 stdout + stderr
      reject: false, // 不在非零退出时抛出
    })
    const out = (result.all ?? '').trim()
    return out ? out.slice(0, 50_000) : '(no output)'
  } catch (e: unknown) {
    const err = e as { timedOut?: boolean; message?: string }
    if (err.timedOut) return 'Error: Timeout (120s)'
    return `Error: ${err.message ?? e}`
  }
}

/**
 * 读取文件内容，可选 limit 行数
 */
export function runRead(filePath: string, limit?: number): string {
  try {
    const fp = safePath(filePath)
    const lines = fs.readFileSync(fp, 'utf-8').split('\n')
    const trimmed =
      limit !== undefined && limit < lines.length
        ? [...lines.slice(0, limit), `... (${lines.length - limit} more)`]
        : lines
    return trimmed.join('\n').slice(0, 50_000)
  } catch (e: unknown) {
    return `Error: ${(e as Error).message}`
  }
}

/**
 * 写入文件，自动创建父目录
 */
export function runWrite(filePath: string, content: string): string {
  try {
    const fp = safePath(filePath)
    fs.mkdirSync(path.dirname(fp), { recursive: true })
    fs.writeFileSync(fp, content, 'utf-8')
    return `Wrote ${content.length} bytes to ${filePath}`
  } catch (e: unknown) {
    return `Error: ${(e as Error).message}`
  }
}

/**
 * 替换文件中第一处匹配的文本（精确替换）
 */
export function runEdit(filePath: string, oldText: string, newText: string): string {
  try {
    const fp = safePath(filePath)
    const content = fs.readFileSync(fp, 'utf-8')
    if (!content.includes(oldText)) {
      return `Error: Text not found in ${filePath}`
    }
    fs.writeFileSync(fp, content.replace(oldText, newText), 'utf-8')
    return `Edited ${filePath}`
  } catch (e: unknown) {
    return `Error: ${(e as Error).message}`
  }
}

/** 工具定义 */
export const TOOLS: Tool[] = [
  {
    name: 'bash',
    description: 'Run a shell command.',
    // input_schema: {
    //   type: 'object' as const,
    //   properties: { command: { type: 'string' as const } },
    //   required: ['command'] as const,
    // },
    parameters: Type.Object({
      command: Type.String({ description: 'a shell command' }),
    }),
  },
  {
    name: 'read_file',
    description: 'Read file contents.',
    parameters: Type.Object({
      path: Type.String({ description: 'file path' }),
      limit: Type.Optional(
        Type.Number({
          description: 'Optional limit the number of lines of file content to be read.',
        }),
      ),
    }),
  },
  {
    name: 'write_file',
    description: 'Write content to file.',
    parameters: Type.Object({
      path: Type.String({ description: 'The file path' }),
      content: Type.String(),
    }),
  },
  {
    name: 'edit_file',
    description: 'Replace exact text in file.',
    parameters: Type.Object({
      path: Type.String({ description: 'The file path' }),
      old_text: Type.String({ description: 'The old text to be replaced' }),
      new_text: Type.String(),
    }),
  },
  {
    name: 'TodoWrite',
    description: 'Update task tracking list.',
    // input_schema: {
    //   type: 'object' as const,
    //   properties: {
    //     items: {
    //       type: 'array' as const,
    //       items: {
    //         type: 'object' as const,
    //         properties: {
    //           content: { type: 'string' as const },
    //           status: {
    //             type: 'string' as const,
    //             enum: ['pending' as const, 'in_progress' as const, 'completed' as const],
    //           },
    //           activeForm: { type: 'string' as const },
    //         },
    //         required: ['content' as const, 'status' as const, 'activeForm' as const],
    //       },
    //     },
    //   },
    //   required: ['items' as const],
    // },
    parameters: Type.Object({
      items: Type.Array(
        Type.Object({
          content: Type.String({ description: 'The task content' }),
          status: StringEnum(['pending', 'in_progress', 'completed'], {
            default: 'pending',
            description: 'The task status',
          }),
          activeForm: Type.String(),
        }),
      ),
    }),
  },
  {
    name: 'task',
    description: 'Spawn a subagent for isolated exploration or work.',
    parameters: Type.Object({
      prompt: Type.String({ description: 'Initial instructions for subagent' }),
      agent_type: Type.Optional(
        StringEnum(['Explore', 'general-purpose'], { description: 'Type of subagent' }),
      ),
    }),
  },
  {
    name: 'load_skill',
    description: 'Load specialized knowledge by name.',
    parameters: Type.Object({
      name: Type.String({ description: 'The name of skill' }),
    }),
  },
  {
    name: 'compress',
    description: 'Manually compress conversation context.',
    parameters: Type.Object({}),
  },
  {
    name: 'background_run',
    description: 'Run command in background thread.',
    parameters: Type.Object({
      command: Type.String(),
      timeout: Type.Optional(Type.Number({ description: 'Timeout duration, in milliseconds' })),
    }),
  },
  {
    name: 'check_background',
    description: 'Check background task status.',
    parameters: Type.Object({
      task_id: Type.String({ description: 'task ID' }),
    }),
  },
  {
    name: 'task_create',
    description: 'Create a persistent file task.',
    parameters: Type.Object({
      subject: Type.String({ description: 'The subject of task' }),
      description: Type.Optional(Type.String()),
    }),
  },
  {
    name: 'task_get',
    description: 'Get task details by ID.',
    parameters: Type.Object({
      task_id: Type.Number(),
    }),
  },
  {
    name: 'task_update',
    description: 'Update task status or dependencies.',
    parameters: Type.Object({
      task_id: Type.Number({ description: 'task ID' }),
      status: Type.Optional(StringEnum(['pending', 'in_progress', 'completed', 'deleted'])),
      add_blocked_by: Type.Optional(
        Type.Array(Type.Number(), {
          description: 'Append the IDs of other tasks that the current task depends on',
        }),
      ),
      remove_blocked_by: Type.Optional(
        Type.Array(Type.Number(), {
          description: 'Remove the IDs of other tasks that the current task depends on',
        }),
      ),
    }),
  },
  {
    name: 'task_list',
    description: 'List all tasks.',
    parameters: Type.Object({}),
  },
  {
    name: 'spawn_teammate',
    description: 'Spawn a persistent autonomous teammate.',
    parameters: Type.Object({
      name: Type.String({ description: 'The name of teammate' }),
      role: Type.String({ description: 'The role of teammate' }),
      prompt: Type.String({ description: 'The Initial instructions for teammate' }),
    }),
  },
  {
    name: 'list_teammates',
    description: 'List all teammates.',
    parameters: Type.Object({}),
  },
  {
    name: 'send_message',
    description: 'Send a message to a teammate.',
    parameters: Type.Object({
      to: Type.String(),
      content: Type.String(),
    }),
  },
  {
    name: 'read_inbox',
    description: "Read and drain the lead's inbox.",
    parameters: Type.Object({}),
  },
  {
    name: 'broadcast',
    description: 'Send message to all teammates.',
    parameters: Type.Object({
      content: Type.String(),
    }),
  },
  {
    name: 'shutdown_request',
    description: 'Request a teammate to shut down.',
    parameters: Type.Object({
      teammate: Type.String(),
    }),
  },
  {
    name: 'plan_approval',
    description: "Approve or reject a teammate's plan.",
    parameters: Type.Object({
      request_id: Type.String(),
      approve: Type.Boolean(),
      feedback: Type.Optional(Type.String()),
    }),
  },
  {
    name: 'idle',
    description: 'Enter idle state.',
    parameters: Type.Object({}),
  },
  {
    name: 'claim_task',
    description: 'Claim a task from the board.',
    parameters: Type.Object({
      task_id: Type.Number(),
    }),
  },
]

export function getToolSchema(toolName: string | string[]): Tool | Tool[] | undefined {
  if (typeof toolName === 'string') {
    return TOOLS.find((t) => t.name === toolName)
  }

  if (Array.isArray(toolName)) {
    return TOOLS.filter((t) => toolName.includes(t.name))
  }
}

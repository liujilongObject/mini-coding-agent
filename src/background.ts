import { spawn } from 'node:child_process'
import { WORKDIR } from './config.js'

/** 后台任务的状态 */
type BgStatus = 'running' | 'completed' | 'error'

/** 后台任务记录 */
interface BgTask {
  id: string
  status: BgStatus
  command: string
  result: string | null
}

/** 全局后台任务注册表 */
const bgTasks: Map<string, BgTask> = new Map()
const bgNotifications: Array<{ taskId: string; status: BgStatus; result: string }> = []

/**
 * 异步执行命令，不阻塞主线程
 * @returns 后台任务 ID
 */
export function runBackground(command: string, timeoutMs: number = 120_000): string {
  const taskId = Math.random().toString(36).substring(2, 10) // 简化 ID 生成
  bgTasks.set(taskId, { id: taskId, status: 'running', command, result: null })

  const proc = spawn(command, {
    shell: true,
    cwd: WORKDIR,
  })

  let stdout = ''
  let stderr = ''

  proc.stdout.on('data', (data) => {
    stdout += data.toString()
  })

  proc.stderr.on('data', (data) => {
    stderr += data.toString()
  })

  const timeout = setTimeout(() => {
    proc.kill()
    const task = bgTasks.get(taskId)
    if (task) {
      task.status = 'error'
      task.result = 'Error: Timeout (120s)'
      bgTasks.set(taskId, task)
      bgNotifications.push({
        taskId,
        status: 'error',
        result: 'Error: Timeout (120s)',
      })
    }
  }, timeoutMs)

  proc.on('close', (code) => {
    clearTimeout(timeout)
    const task = bgTasks.get(taskId)
    if (task) {
      const output = (stdout + stderr).trim()
      task.status = code === 0 ? 'completed' : 'error'
      task.result = output ? output.slice(0, 50_000) : '(no output)'
      bgTasks.set(taskId, task)

      bgNotifications.push({
        taskId,
        status: task.status,
        result: task.result.slice(0, 500), // 通知只保留前 500 字符
      })
    }
  })

  proc.on('error', (err) => {
    clearTimeout(timeout)
    const task = bgTasks.get(taskId)
    if (task) {
      task.status = 'error'
      task.result = `Error: ${err.message}`
      bgTasks.set(taskId, task)

      bgNotifications.push({
        taskId,
        status: 'error',
        result: err.message,
      })
    }
  })

  return `Background task ${taskId} started: ${command.slice(0, 80)}`
}

/**
 * 检查后台任务状态
 * @param taskId 任务 ID，若不提供则列出所有任务摘要
 */
export function checkBackground(taskId?: string): string {
  if (taskId) {
    const task = bgTasks.get(taskId)
    if (!task) return `Unknown: ${taskId}`
    return `[${task.status}] ${task.result || '(running)'}`
  }

  if (bgTasks.size === 0) return 'No bg tasks.'

  return [...bgTasks.values()]
    .map((t) => `${t.id}: [${t.status}] ${t.command.slice(0, 60)}`)
    .join('\n')
}

/**
 * 清空并返回所有已完成的通知
 */
export function drainNotifications(): Array<{ taskId: string; status: string; result: string }> {
  const notifs = [...bgNotifications]
  bgNotifications.length = 0 // 清空数组
  return notifs
}

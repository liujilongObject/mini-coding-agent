import fs from 'node:fs'
import path from 'node:path'
import { TASKS_DIR } from './config.js'

/** 任务状态 */
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'deleted'

/** 任务数据结构 */
export interface Task {
  id: number
  subject: string
  description: string
  status: TaskStatus
  owner: string | null
  blockedBy: number[]
}

/** 确保任务目录存在 */
function ensureDir() {
  fs.mkdirSync(TASKS_DIR, { recursive: true })
}

/** 获取下一个任务 ID（读取现有文件中最大 ID + 1） */
function nextId(): number {
  const files = fs.existsSync(TASKS_DIR)
    ? fs.readdirSync(TASKS_DIR).filter((f) => /^task_\d+\.json$/.test(f))
    : []
  const ids = files.map((f) => parseInt(f.replace('task_', '').replace('.json', ''), 10))
  return (ids.length > 0 ? Math.max(...ids) : 0) + 1
}

/** 任务文件路径 */
function taskPath(id: number): string {
  return path.join(TASKS_DIR, `task_${id}.json`)
}

/** 读取单个任务，不存在则抛出 */
function loadTask(id: number): Task {
  const p = taskPath(id)
  if (!fs.existsSync(p)) throw new Error(`Task ${id} not found`)
  return JSON.parse(fs.readFileSync(p, 'utf-8')) as Task
}

/** 保存任务到文件 */
function saveTask(task: Task): void {
  fs.writeFileSync(taskPath(task.id), JSON.stringify(task, null, 2), 'utf-8')
}

/**
 * 创建新任务，返回 JSON 字符串
 */
export function createTask(subject: string, description = ''): string {
  ensureDir()
  const task: Task = {
    id: nextId(),
    subject,
    description,
    status: 'pending',
    owner: null,
    blockedBy: [],
  }
  saveTask(task)
  return JSON.stringify(task, null, 2)
}

/**
 * 获取任务详情，返回 JSON 字符串
 */
export function getTask(id: number): string {
  ensureDir()
  return JSON.stringify(loadTask(id), null, 2)
}

/**
 * 更新任务状态或依赖关系
 * - status: 新状态；若为 "deleted" 则删除文件
 * - addBlockedBy: 追加阻塞依赖
 * - removeBlockedBy: 移除阻塞依赖
 * - 当 status 变为 "completed" 时，自动从其他任务的 blockedBy 中移除当前 ID
 */
export function updateTask(
  id: number,
  status?: TaskStatus,
  addBlockedBy?: number[],
  removeBlockedBy?: number[],
): string {
  ensureDir()
  const task = loadTask(id)

  if (status) {
    task.status = status

    // 任务完成后，自动解除其他任务对该 ID 的依赖
    if (status === 'completed') {
      const allFiles = fs.readdirSync(TASKS_DIR).filter((f) => /^task_\d+\.json$/.test(f))
      for (const file of allFiles) {
        const other = JSON.parse(fs.readFileSync(path.join(TASKS_DIR, file), 'utf-8')) as Task
        if (other.blockedBy.includes(id)) {
          other.blockedBy = other.blockedBy.filter((bid) => bid !== id)
          saveTask(other)
        }
      }
    }

    // 删除任务：从文件系统移除
    if (status === 'deleted') {
      const p = taskPath(id)
      if (fs.existsSync(p)) fs.unlinkSync(p)
      return `Task ${id} deleted`
    }
  }

  if (addBlockedBy) {
    task.blockedBy = [...new Set([...task.blockedBy, ...addBlockedBy])]
  }
  if (removeBlockedBy) {
    task.blockedBy = task.blockedBy.filter((bid) => !removeBlockedBy.includes(bid))
  }

  saveTask(task)
  return JSON.stringify(task, null, 2)
}

/**
 * 列出所有任务，返回格式化字符串
 */
export function listTasks(): string {
  ensureDir()
  const files = fs
    .readdirSync(TASKS_DIR)
    .filter((f) => /^task_\d+\.json$/.test(f))
    .sort()
  if (files.length === 0) return 'No tasks.'

  const lines = files.map((file) => {
    const t = JSON.parse(fs.readFileSync(path.join(TASKS_DIR, file), 'utf-8')) as Task
    const statusMark: Record<TaskStatus, string> = {
      pending: '[ ]',
      in_progress: '[>]',
      completed: '[x]',
      deleted: '[?]',
    }
    const mark = statusMark[t.status]
    const owner = t.owner ? ` @${t.owner}` : ''
    const blocked = t.blockedBy.length > 0 ? ` (blocked by: ${JSON.stringify(t.blockedBy)})` : ''
    return `${mark} #${t.id}: ${t.subject}${owner}${blocked}`
  })
  return lines.join('\n')
}

/**
 * 认领任务：设置 owner 并将状态改为 in_progress
 */
export function claimTask(id: number, owner: string): string {
  ensureDir()
  const task = loadTask(id)
  task.owner = owner
  task.status = 'in_progress'
  saveTask(task)
  return `Claimed task #${id} for ${owner}`
}

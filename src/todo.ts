/** 待办事项的状态枚举 */
export type TodoStatus = 'pending' | 'in_progress' | 'completed'

/** 单条待办事项结构 */
export interface TodoItem {
  content: string
  status: TodoStatus
  /** 进行中时的动态描述，e.g. "正在写测试" */
  activeForm: string
}

/** TodoManager 的状态与方法集合 */
export interface TodoManager {
  items: TodoItem[]
  update: (items: unknown[]) => string
  render: () => string
  hasOpenItems: () => boolean
}

/**
 * 创建一个 TodoManager 实例
 * 最多 20 条，最多 1 条 in_progress
 */
export function createTodoManager(): TodoManager {
  let items: TodoItem[] = []

  /**
   * 校验并更新 TODO 列表，返回渲染字符串
   */
  function update(rawItems: unknown[]): string {
    const validated: TodoItem[] = []
    let inProgressCount = 0

    rawItems.forEach((item, i) => {
      const obj = item as Record<string, unknown>
      const content = String(obj['content'] ?? '').trim()
      const status = String(obj['status'] ?? 'pending').toLowerCase() as TodoStatus
      const activeForm = String(obj['activeForm'] ?? '').trim()

      if (!content) throw new Error(`Item ${i}: content required`)
      if (!['pending', 'in_progress', 'completed'].includes(status)) {
        throw new Error(`Item ${i}: invalid status '${status}'`)
      }
      if (!activeForm) throw new Error(`Item ${i}: activeForm required`)
      if (status === 'in_progress') inProgressCount++

      validated.push({ content, status, activeForm })
    })

    if (validated.length > 20) throw new Error('Max 20 todos')
    if (inProgressCount > 1) throw new Error('Only one in_progress allowed')

    items = validated
    return render()
  }

  /** 渲染 TODO 列表为字符串 */
  function render(): string {
    if (items.length === 0) return 'No todos.'

    const statusMark: Record<TodoStatus, string> = {
      completed: '[x]',
      in_progress: '[>]',
      pending: '[ ]',
    }

    const lines = items.map((item) => {
      const mark = statusMark[item.status] ?? '[?]'
      const suffix = item.status === 'in_progress' ? ` <- ${item.activeForm}` : ''
      return `${mark} ${item.content}${suffix}`
    })

    const done = items.filter((t) => t.status === 'completed').length
    lines.push(`\n(${done}/${items.length} completed)`)
    return lines.join('\n')
  }

  /** 是否存在未完成的待办 */
  function hasOpenItems(): boolean {
    return items.some((item) => item.status !== 'completed')
  }

  return {
    get items() {
      return items
    },
    update,
    render,
    hasOpenItems,
  }
}

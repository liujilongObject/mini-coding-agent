import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { createTask, getTask, updateTask, listTasks, claimTask } from '../src/taskManager.js'
import { TASKS_DIR } from '../src/config.js'

// Mock fs module
vi.mock('fs')

describe('TaskManager', () => {
  const taskPath = (id: number) => path.join(TASKS_DIR, `task_${id}.json`)

  beforeEach(() => {
    vi.resetAllMocks()
    // Mock ensureDir behavior
    vi.mocked(fs.mkdirSync).mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('createTask', () => {
    it('should create a new task with correct initial values', () => {
      // Mock nextId to return 1
      vi.mocked(fs.readdirSync).mockReturnValue([] as any)
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)

      const result = createTask('Test task', 'Test description')

      const task = JSON.parse(result)
      expect(task).toEqual({
        id: 1,
        subject: 'Test task',
        description: 'Test description',
        status: 'pending',
        owner: null,
        blockedBy: []
      })
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        taskPath(1),
        JSON.stringify(task, null, 2),
        'utf-8'
      )
    })

    it('should create a task with empty description if not provided', () => {
      vi.mocked(fs.readdirSync).mockReturnValue([] as any)
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)

      const result = createTask('Task without description')

      const task = JSON.parse(result)
      expect(task.description).toBe('')
    })
  })

  describe('getTask', () => {
    it('should return task details when task exists', () => {
      const mockTask = {
        id: 1,
        subject: 'Test task',
        description: 'Test description',
        status: 'pending',
        owner: null,
        blockedBy: []
      }
      vi.mocked(fs.existsSync).mockReturnValue(true)
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify(mockTask))

      const result = getTask(1)

      expect(JSON.parse(result)).toEqual(mockTask)
    })

    it('should throw error when task does not exist', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false)

      expect(() => getTask(999)).toThrow('Task 999 not found')
    })
  })

  describe('updateTask', () => {
    const mockTask = {
      id: 1,
      subject: 'Test task',
      description: 'Test description',
      status: 'pending',
      owner: null,
      blockedBy: []
    }

    beforeEach(() => {
      vi.mocked(fs.existsSync).mockReturnValue(true)
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify(mockTask))
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)
    })

    it('should update task status', () => {
      const result = updateTask(1, 'in_progress')

      const updatedTask = JSON.parse(result)
      expect(updatedTask.status).toBe('in_progress')
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        taskPath(1),
        JSON.stringify(updatedTask, null, 2),
        'utf-8'
      )
    })

    it('should add blockedBy dependencies', () => {
      const result = updateTask(1, undefined, [2, 3])

      const updatedTask = JSON.parse(result)
      expect(updatedTask.blockedBy).toEqual([2, 3])
    })

    it('should remove blockedBy dependencies', () => {
      const taskWithBlocked = { ...mockTask, blockedBy: [2, 3, 4] }
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify(taskWithBlocked))

      const result = updateTask(1, undefined, undefined, [3])

      const updatedTask = JSON.parse(result)
      expect(updatedTask.blockedBy).toEqual([2, 4])
    })

    it('should delete task when status is deleted', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true)

      const result = updateTask(1, 'deleted')

      expect(result).toBe('Task 1 deleted')
      expect(fs.unlinkSync).toHaveBeenCalledWith(taskPath(1))
    })

    it('should automatically unblock other tasks when status is completed', () => {
      const taskWithBlocked = { ...mockTask, blockedBy: [2, 3] }
      vi.mocked(fs.readFileSync).mockReturnValueOnce(JSON.stringify(taskWithBlocked))

      // Mock other tasks that are blocked by this task
      vi.mocked(fs.readdirSync).mockReturnValue(['task_2.json', 'task_3.json'] as any)
      const otherTask1 = { id: 2, subject: 'Other task 1', description: '', status: 'pending', owner: null, blockedBy: [1, 4] }
      const otherTask2 = { id: 3, subject: 'Other task 2', description: '', status: 'pending', owner: null, blockedBy: [1, 5] }
      vi.mocked(fs.readFileSync).mockImplementation((path) => {
        if (path === taskPath(1)) return JSON.stringify(taskWithBlocked)
        if (path === taskPath(2)) return JSON.stringify(otherTask1)
        if (path === taskPath(3)) return JSON.stringify(otherTask2)
        return '{}'
      })

      const result = updateTask(1, 'completed')

      const updatedTask = JSON.parse(result)
      expect(updatedTask.status).toBe('completed')

      // Check that other tasks were updated to remove the dependency
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        taskPath(2),
        JSON.stringify({...otherTask1, blockedBy: [4]}, null, 2),
        'utf-8'
      )
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        taskPath(3),
        JSON.stringify({...otherTask2, blockedBy: [5]}, null, 2),
        'utf-8'
      )
    })
  })

  describe('listTasks', () => {
    it('should return "No tasks" when no tasks exist', () => {
      vi.mocked(fs.readdirSync).mockReturnValue([])

      const result = listTasks()

      expect(result).toBe('No tasks.')
    })

    it('should list tasks with correct formatting', () => {
      const tasks = [
        { id: 1, subject: 'Pending task', description: '', status: 'pending', owner: null, blockedBy: [] },
        { id: 2, subject: 'In progress task', description: '', status: 'in_progress', owner: 'user1', blockedBy: [] },
        { id: 3, subject: 'Completed task', description: '', status: 'completed', owner: null, blockedBy: [] }
      ]

      vi.mocked(fs.readdirSync).mockReturnValue(['task_1.json', 'task_2.json', 'task_3.json'] as any)
      vi.mocked(fs.readFileSync).mockImplementation((path) => {
        const taskId = parseInt(path.toString().match(/task_(\d+)\.json/)?.[1] || '0')
        const task = tasks.find(t => t.id === taskId)
        return task ? JSON.stringify(task) : '{}'
      })

      const result = listTasks()

      expect(result).toContain('[ ] #1: Pending task')
      expect(result).toContain('[>] #2: In progress task @user1')
      expect(result).toContain('[x] #3: Completed task')
    })

    it('should show blockedBy information', () => {
      const tasks = [
        { id: 1, subject: 'Blocked task', description: '', status: 'pending', owner: null, blockedBy: [2, 3] }
      ]

      vi.mocked(fs.readdirSync).mockReturnValue(['task_1.json'] as any)
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify(tasks[0]))

      const result = listTasks()

      expect(result).toContain('[ ] #1: Blocked task (blocked by: [2,3])')
    })
  })

  describe('claimTask', () => {
    it('should claim a task and update owner and status', () => {
      const mockTask = {
        id: 1,
        subject: 'Test task',
        description: 'Test description',
        status: 'pending',
        owner: null,
        blockedBy: []
      }
      vi.mocked(fs.existsSync).mockReturnValue(true)
      vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify(mockTask))
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)

      const result = claimTask(1, 'user1')

      expect(result).toBe('Claimed task #1 for user1')

      const expectedTask = { ...mockTask, owner: 'user1', status: 'in_progress' }
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        taskPath(1),
        JSON.stringify(expectedTask, null, 2),
        'utf-8'
      )
    })
  })
})
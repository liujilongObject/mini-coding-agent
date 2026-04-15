import { describe, it, expect } from 'vitest'
import { createTodoManager } from '../src/todo.js'

describe('TodoManager', () => {
  it('should initialize with no items', () => {
    const todo = createTodoManager()
    expect(todo.items).toEqual([])
    expect(todo.render()).toBe('No todos.')
  })

  it('should update and render items', () => {
    const todo = createTodoManager()
    const items = [
      {
        content: 'Write tests',
        status: 'in_progress',
        activeForm: 'writing tests',
      },
      {
        content: 'Document code',
        status: 'pending',
        activeForm: 'documenting',
      },
    ]
    const output = todo.update(items)
    expect(output).toContain('[>] Write tests <- writing tests')
    expect(output).toContain('[ ] Document code')
    expect(output).toContain('(0/2 completed)')
  })

  it('should reject invalid status', () => {
    const todo = createTodoManager()
    expect(() =>
      todo.update([
        {
          content: 'Test',
          status: 'invalid',
          activeForm: '',
        },
      ]),
    ).toThrow('invalid status')
  })

  it('should reject more than one in_progress', () => {
    const todo = createTodoManager()
    expect(() =>
      todo.update([
        {
          content: 'Test 1',
          status: 'in_progress',
          activeForm: 'testing',
        },
        {
          content: 'Test 2',
          status: 'in_progress',
          activeForm: 'testing',
        },
      ]),
    ).toThrow('Only one in_progress allowed')
  })

  it('should detect open items', () => {
    const todo = createTodoManager()
    todo.update([
      {
        content: 'Pending task',
        status: 'pending',
        activeForm: 'working on it',
      },
    ])
    expect(todo.hasOpenItems()).toBe(true)

    todo.update([
      {
        content: 'Completed task',
        status: 'completed',
        activeForm: 'done',
      },
    ])
    expect(todo.hasOpenItems()).toBe(false)
  })
})

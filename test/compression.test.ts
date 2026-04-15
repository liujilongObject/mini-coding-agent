import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import { microcompact, estimateTokens } from '../src/compression.js'
import { Message } from '@mariozechner/pi-ai'

describe('Compression', () => {
  describe('estimateTokens', () => {
    it('should estimate tokens based on JSON length', () => {
      const messages: Message[] = [
        { role: 'user', content: 'hello', timestamp: Date.now() },
        { role: 'assistant', content: [{ type: 'text', text: 'world' }], timestamp: Date.now() } as Message,
      ]
      // JSON length will vary, so we just check it's a number
      const tokens = estimateTokens(messages)
      expect(typeof tokens).toBe('number')
      expect(tokens).toBeGreaterThan(0)
    })
  })

  describe('microcompact', () => {
    it('should not compact if <= 3 tool results', () => {
      const messages: Message[] = [
        {
          role: 'user',
          content: [
            { type: 'tool_result', content: 'short' },
            { type: 'tool_result', content: 'short' },
          ],
        },
      ]
      microcompact(messages)
      expect(
        (messages[0].content as Array<{ content: string }>).every(
          (part) => part.content === 'short',
        ),
      ).toBe(true)
    })

    it('should compact older tool results', () => {
      const longContent = 'a'.repeat(150)
      const messages: Message[] = [
        {
          role: 'user',
          content: [
            { type: 'tool_result', content: longContent }, // 会被清除
            { type: 'tool_result', content: longContent }, // 会被清除
            { type: 'tool_result', content: 'short' }, // 保留
            { type: 'tool_result', content: longContent }, // 最新的3个之一，保留
            { type: 'tool_result', content: longContent }, // 最新的3个之一，保留
            { type: 'tool_result', content: longContent }, // 最新的3个之一，保留
          ],
        },
      ]
      microcompact(messages)
      const contents = messages[0].content as Array<{ content: string }>
      expect(contents[0].content).toBe('[cleared]')
      expect(contents[1].content).toBe('[cleared]')
      expect(contents[2].content).toBe('short')
      expect(contents[3].content).toBe(longContent)
      expect(contents[4].content).toBe(longContent)
      expect(contents[5].content).toBe(longContent)
    })
  })
})

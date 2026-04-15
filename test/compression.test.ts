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
          role: 'toolResult',
          content: [
            { type: 'text', text: 'short' },
            { type: 'text', text: 'short' },
          ],
          toolCallId: 'test',
          toolName: 'test',
          timestamp: Date.now(),
          isError: false,
        },
      ]
      microcompact(messages)
      expect(
        (messages[0].content as Array<{ text: string }>).every(
          (part) => part.text === 'short',
        ),
      ).toBe(true)
    })

    it('should compact older tool results', () => {
      const longContent = 'a'.repeat(150)
      const shortContent = 'short'
      const messages: Message[] = [
        {
          role: 'toolResult',
          content: [
            { type: 'text', text: longContent }, // 会被清除
            { type: 'text', text: longContent }, // 会被清除
            { type: 'text', text: shortContent }, // 保留
            { type: 'text', text: longContent }, // 最新的3个之一，保留
            { type: 'text', text: longContent }, // 最新的3个之一，保留
            { type: 'text', text: longContent }, // 最新的3个之一，保留
          ],
          toolCallId: 'test',
          toolName: 'test',
          timestamp: Date.now(),
          isError: false,
        },
      ]
      microcompact(messages)
      const contents = messages[0].content as Array<{ text: string }>
      expect(contents[0].text).toBe('[cleared]')
      expect(contents[1].text).toBe('[cleared]')
      expect(contents[2].text).toBe(shortContent)
      expect(contents[3].text).toBe(longContent)
      expect(contents[4].text).toBe(longContent)
      expect(contents[5].text).toBe(longContent)
    })
  })
})

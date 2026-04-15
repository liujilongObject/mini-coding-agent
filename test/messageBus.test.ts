import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { sendMessage, readInbox, broadcastMessage } from '../src/messageBus.js'
import { INBOX_DIR } from '../src/config.js'

// Mock fs module
vi.mock('fs')

describe('MessageBus', () => {
  const testInbox = 'test_user'
  const testInboxPath = path.join(INBOX_DIR, `${testInbox}.jsonl`)

  beforeEach(() => {
    vi.resetAllMocks()
    // Create the INBOX_DIR in the mock
    vi.mocked(fs.mkdirSync).mockImplementation(() => undefined)
    vi.mocked(fs.existsSync).mockImplementation(() => true)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('sendMessage', () => {
    it('should send a message to inbox', () => {
      vi.mocked(fs.appendFileSync).mockImplementation(() => undefined)

      const result = sendMessage('sender', testInbox, 'test content')

      expect(result).toBe(`Sent message to ${testInbox}`)
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"type":"message"'),
        'utf-8'
      )
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"from":"sender"'),
        'utf-8'
      )
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"content":"test content"'),
        'utf-8'
      )
    })

    it('should send a broadcast message', () => {
      vi.mocked(fs.appendFileSync).mockImplementation(() => undefined)

      const result = sendMessage('sender', testInbox, 'broadcast content', 'broadcast')

      expect(result).toBe(`Sent broadcast to ${testInbox}`)
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"type":"broadcast"'),
        'utf-8'
      )
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"from":"sender"'),
        'utf-8'
      )
      expect(fs.appendFileSync).toHaveBeenCalledWith(
        testInboxPath,
        expect.stringContaining('"content":"broadcast content"'),
        'utf-8'
      )
    })
  })

  describe('readInbox', () => {
    it('should return empty array for non-existent inbox', () => {
      vi.mocked(fs.existsSync).mockImplementation(() => false)

      const result = readInbox(testInbox)

      expect(result).toEqual([])
    })

    it('should read and parse messages from inbox', () => {
      const messages = [
        { type: 'message', from: 'user1', content: 'hello', timestamp: 123456 },
        { type: 'broadcast', from: 'user2', content: 'world', timestamp: 123457 }
      ]
      vi.mocked(fs.existsSync).mockImplementation(() => true)
      vi.mocked(fs.readFileSync).mockReturnValue(messages.map(m => JSON.stringify(m)).join('\n'))
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)

      const result = readInbox(testInbox)

      expect(result).toEqual(messages)
      expect(fs.writeFileSync).toHaveBeenCalledWith(testInboxPath, '', 'utf-8')
    })

    it('should handle empty inbox file', () => {
      vi.mocked(fs.existsSync).mockImplementation(() => true)
      vi.mocked(fs.readFileSync).mockReturnValue('')
      vi.mocked(fs.writeFileSync).mockImplementation(() => undefined)

      const result = readInbox(testInbox)

      expect(result).toEqual([])
    })
  })

  describe('broadcastMessage', () => {
    it('should broadcast message to all recipients except sender', () => {
      vi.mocked(fs.appendFileSync).mockImplementation(() => undefined)

      const result = broadcastMessage('sender', 'broadcast content', ['sender', 'user1', 'user2'])

      expect(result).toBe('Broadcast to 2 teammates')
      expect(fs.appendFileSync).toHaveBeenCalledTimes(2)
    })

    it('should handle empty recipients list', () => {
      const result = broadcastMessage('sender', 'content', [])

      expect(result).toBe('Broadcast to 0 teammates')
      expect(fs.appendFileSync).not.toHaveBeenCalled()
    })
  })
})
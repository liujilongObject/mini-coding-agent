import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { safePath, runRead, runWrite, runEdit } from '../src/tools.js'
import { WORKDIR } from '../src/config.js'

// Mock fs module
vi.mock('fs')

describe('Tools', () => {
  describe('safePath', () => {
    it('should resolve path within WORKDIR', () => {
      const result = safePath('test.txt')
      expect(result).toBe(path.resolve(WORKDIR, 'test.txt'))
    })

    it('should throw for path escaping WORKDIR', () => {
      expect(() => safePath('../outside.txt')).toThrow('Path escapes workspace')
    })
  })

  describe('runRead', () => {
    beforeEach(() => {
      vi.resetAllMocks()
    })

    it('should read file content', () => {
      vi.spyOn(fs, 'readFileSync').mockReturnValue('hello world')
      const result = runRead('test.txt')
      expect(result).toBe('hello world')
      expect(fs.readFileSync).toHaveBeenCalledWith(path.resolve(WORKDIR, 'test.txt'), 'utf-8')
    })

    it('should handle read errors', () => {
      vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
        throw new Error('File not found')
      })
      const result = runRead('nonexistent.txt')
      expect(result).toBe('Error: File not found')
    })

    it('should limit lines when specified', () => {
      vi.spyOn(fs, 'readFileSync').mockReturnValue('1\n2\n3\n4\n5')
      const result = runRead('test.txt', 3)
      expect(result).toBe('1\n2\n3\n... (2 more)')
    })
  })

  describe('runWrite', () => {
    beforeEach(() => {
      vi.resetAllMocks()
    })

    it('should write file content', () => {
      const mockWrite = vi.spyOn(fs, 'writeFileSync').mockReturnValue()
      const mockMkdir = vi.spyOn(fs, 'mkdirSync').mockReturnValue(undefined)

      const result = runWrite('test.txt', 'hello world')

      expect(mockMkdir).toHaveBeenCalledWith(path.dirname(path.resolve(WORKDIR, 'test.txt')), {
        recursive: true,
      })
      expect(mockWrite).toHaveBeenCalledWith(
        path.resolve(WORKDIR, 'test.txt'),
        'hello world',
        'utf-8',
      )
      expect(result).toBe('Wrote 11 bytes to test.txt')
    })

    it('should handle write errors', () => {
      vi.spyOn(fs, 'mkdirSync').mockReturnValue(undefined)
      vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
        throw new Error('Path escapes workspace: /root/test.txt')
      })

      const result = runWrite('/root/test.txt', 'hello')
      expect(result).toBe('Error: Path escapes workspace: /root/test.txt')
    })
  })

  describe('runEdit', () => {
    beforeEach(() => {
      vi.resetAllMocks()
    })

    it('should replace text in file', () => {
      vi.spyOn(fs, 'readFileSync').mockReturnValue('hello world\nhello universe')
      const mockWrite = vi.spyOn(fs, 'writeFileSync').mockReturnValue()

      const result = runEdit('test.txt', 'hello world', 'goodbye world')

      expect(mockWrite).toHaveBeenCalledWith(
        path.resolve(WORKDIR, 'test.txt'),
        'goodbye world\nhello universe',
        'utf-8',
      )
      expect(result).toBe('Edited test.txt')
    })

    it('should return error if text not found', () => {
      vi.spyOn(fs, 'readFileSync').mockReturnValue('hello world')
      const result = runEdit('test.txt', 'goodbye', 'farewell')
      expect(result).toBe('Error: Text not found in test.txt')
    })

    it('should handle read errors', () => {
      vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
        throw new Error('File not found')
      })
      const result = runEdit('nonexistent.txt', 'test', 'replacement')
      expect(result).toBe('Error: File not found')
    })
  })
})

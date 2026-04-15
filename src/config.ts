import { config } from 'dotenv'
import { getModel, type ProviderStreamOptions } from '@mariozechner/pi-ai'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// 加载环境变量
config({ override: true })

// 当前文件所在目录
export const __dirname = path.dirname(fileURLToPath(import.meta.url))

// 模型 ID
export const MODEL_ID = process.env['MODEL_ID'] ?? 'claude-sonnet-4-5'

// 模型提供商
const MODEL_PROVIDER = process.env['MODEL_PROVIDER'] ?? 'openrouter'

export const model = {
  ...getModel(MODEL_PROVIDER as any, MODEL_ID),
  baseUrl: process.env['MODEL_BASE_URL'] ?? '',
}

export const streamOptions: ProviderStreamOptions = {
  apiKey: process.env['MODEL_API_KEY'],
  maxTokens: 8000,
}

// agent 运行时的工作目录，固定为当前进程工作目录
export const WORKDIR = process.cwd()

// 各子目录路径
export const TEAM_DIR = path.join(WORKDIR, '.team')
export const INBOX_DIR = path.join(TEAM_DIR, 'inbox')
export const TASKS_DIR = path.join(WORKDIR, '.tasks')
export const SKILLS_DIR = path.join(WORKDIR, 'skills')
export const TRANSCRIPT_DIR = path.join(WORKDIR, '.transcripts')

// 各种阈值与超时常量
export const TOKEN_THRESHOLD = 100_000 // 触发自动压缩的 token 数量阈值
export const POLL_INTERVAL = 5_000 // 队友轮询消息的间隔（毫秒）
export const IDLE_TIMEOUT = 60_000 // 队友空闲超时时长（毫秒）

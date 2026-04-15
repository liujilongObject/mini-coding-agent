import fs from 'node:fs'
import path from 'node:path'
import { SKILLS_DIR } from './config.js'

/** 单个技能的结构 */
interface Skill {
  meta: Record<string, string>
  body: string
}

/** 技能注册表：技能名 -> 技能内容 */
type SkillMap = Map<string, Skill>

/**
 * 解析 SKILL.md 文件，提取 frontmatter 和正文
 * frontmatter 格式：
 * ---
 * key: value
 * ---
 * body...
 */
function parseSkillFile(text: string): { meta: Record<string, string>; body: string } {
  const match = text.match(/^---\n(.*?)\n---\n(.*)/s)
  if (!match) {
    return { meta: {}, body: text }
  }
  const meta: Record<string, string> = {}
  for (const line of match[1].trim().split('\n')) {
    const colonIdx = line.indexOf(':')
    if (colonIdx !== -1) {
      const k = line.slice(0, colonIdx).trim()
      const v = line.slice(colonIdx + 1).trim()
      meta[k] = v
    }
  }
  return { meta, body: match[2].trim() }
}

/**
 * 从 skills 目录递归加载所有 SKILL.md 文件，返回技能注册表
 */
export function loadSkills(skillsDir: string = SKILLS_DIR): SkillMap {
  const skills: SkillMap = new Map()
  if (!fs.existsSync(skillsDir)) return skills

  // 递归查找所有 SKILL.md
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile() && entry.name === 'SKILL.md') {
        const text = fs.readFileSync(full, 'utf-8')
        const { meta, body } = parseSkillFile(text)
        // 技能名优先取 frontmatter 的 name 字段，否则取父目录名
        const name = meta['name'] ?? path.basename(path.dirname(full))
        skills.set(name, { meta, body })
      }
    }
  }
  walk(skillsDir)
  return skills
}

/**
 * 获取所有技能的简要描述列表（用于 system prompt）
 */
export function getSkillDescriptions(skills: SkillMap): string {
  if (skills.size === 0) return '(no skills)'
  return [...skills.entries()]
    .map(([name, skill]) => `  - ${name}: ${skill.meta['description'] ?? '-'}`)
    .join('\n')
}

/**
 * 加载指定技能的完整内容，返回 XML 包裹的技能文本
 */
export function loadSkill(skills: SkillMap, name: string): string {
  const skill = skills.get(name)
  if (!skill) {
    const available = [...skills.keys()].join(', ')
    return `Error: Unknown skill '${name}'. Available: ${available}`
  }
  return `<skill name="${name}">\n${skill.body}\n</skill>`
}

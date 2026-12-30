import type { ReactNode } from 'react'
import type { Row } from '../../../packages/shared'

export const palette = {
  blue: '#3366dd',
  purple: '#7952d4',
  teal: '#07829a',
  green: '#07865e',
  gray: '#687689',
  orange: '#c36b0e',
  red: '#d43d50',
  slate: '#506b97',
}
type Tone = keyof typeof palette
const tones: Record<string, Tone> = {
  PENDING: 'orange',
  IN_PROGRESS: 'blue',
  DONE: 'green',
  NORMAL: 'green',
  DECLINED: 'red',
  DUPLICATE: 'purple',
  CANCELLED: 'gray',
  UNNECESSARY: 'slate',
  P0: 'red',
  P1: 'orange',
  P2: 'blue',
  P3: 'gray',
  HIGH: 'red',
  MEDIUM: 'orange',
  NONE: 'green',
  启用: 'green',
  停用: 'gray',
  正常: 'green',
  已过期: 'red',
  即将过期: 'orange',
  已分析: 'green',
  排队中: 'slate',
  分析中: 'blue',
  部分完成: 'orange',
  分析失败: 'red',
  内容已更新: 'orange',
  待分析: 'gray',
  已采纳: 'green',
  overdue: 'red',
  missing: 'orange',
  today: 'blue',
  soon: 'orange',
  stale: 'orange',
  claim: 'blue',
  hold: 'orange',
  GET: 'blue',
  POST: 'green',
  PATCH: 'orange',
  PUT: 'orange',
  DELETE: 'red',
}
export const scopeLabels: Record<string, string> = {
  read: '读取需求',
  create: '创建需求',
  analyze: '分析回写',
  link: '关联工单',
  attach: '添加附件',
  export: '导出数据',
}
export const colorFor = (code: string, custom?: string) =>
  custom && /^#[a-f\d]{6}$/i.test(custom) ? custom : palette[tones[code] ?? 'gray']

// 保留用户选择的原色作为圆点，仅在低对比度时加深文字。
export function badgeStyle(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((s) => parseInt(s, 16))
  const bg = rgb.map((c) => Math.round(255 * 0.91 + c * 0.09))
  const lum = (channels: number[]) =>
    channels.reduce((s, c, i) => {
      const v = c / 255
      return s + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  const limit = (lum(bg) + 0.05) / 4.5 - 0.05
  let fg = rgb
  while (lum(fg) > limit) fg = fg.map((v) => Math.floor(v * 0.9))
  return { color: 'rgb(' + fg.join(',') + ')', backgroundColor: 'rgb(' + bg.join(',') + ')' }
}
export function StatusBadge({
  code,
  children,
  color,
  dot = true,
}: {
  code: string
  children?: ReactNode
  color?: string
  dot?: boolean
}) {
  const accent = colorFor(code, color)
  return (
    <span className="rs-status" style={badgeStyle(accent)}>
      {dot && <i aria-hidden style={{ backgroundColor: accent }} />}
      <span>{children ?? code}</span>
    </span>
  )
}
export function RoleTag({ role, roles = [] }: { role: string; roles?: Row[] }) {
  const item = roles.find((r) => r.code === role)
  return (
    <StatusBadge code={role} color={item?.color ?? undefined} dot={false}>
      {item?.name ?? role}
    </StatusBadge>
  )
}
export function tokenState(r: Row, now = Date.now()) {
  if (!r.active) return '停用'
  const remaining = Date.parse(r.expiresAt) - now
  if (remaining <= 0) return '已过期'
  return remaining <= 7 * 86400000 ? '即将过期' : '正常'
}
export function httpColor(status: number) {
  return (
    [palette.gray, palette.gray, palette.green, palette.blue, palette.orange, palette.red][
      Math.floor(status / 100)
    ] ?? palette.gray
  )
}
export const durationColor = (ms: number) =>
  ms >= 1500 ? palette.red : ms >= 500 ? palette.orange : palette.gray

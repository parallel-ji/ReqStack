import { useState, type ReactNode } from 'react'
import { Avatar, Button, Checkbox, Grid, Pagination, Popover, Table, Tooltip, Typography } from 'antd'
import {
  Boxes,
  Sparkles,
  Check,
  Copy,
  Globe2,
  History,
  KeyRound,
  LogIn,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Tags,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Row } from '../../../packages/shared'
import { useApp } from './common'
import { scopeLabels } from './status'
import './admin.css'

const pages: Record<string, [LucideIcon, string]> = {
  users: [Users, '管理成员账号、角色和可访问的业务板块。'],
  roles: [ShieldCheck, '配置角色名称、颜色、权限组合与启停状态。'],
  login: [LogIn, '配置本地账号登录与 OAuth2 / OIDC 企业统一登录。'],
  domains: [Boxes, '维护需求归属板块，停用后将无法在新需求中选择。'],
  dict: [Tags, '维护需求分类与标签，统一状态和优先级的显示样式。'],
  tokens: [KeyRound, '管理外部系统和智能体的访问权限与密钥有效期。'],
  ai: [Sparkles, '管理 Pi Agent 的模型、工具与场景授权，追踪每次需求分析。'],
  logs: [History, '查看接口请求与响应，复制追踪编号定位异常。'],
  trash: [Trash2, '已删除的需求保留操作历史与附件，恢复后返回原状态。'],
  workflow: [Settings2, '设置跟进、办结与挂起规则。保存后对后续操作生效。'],
  config: [Settings2, '按上海时区的自然日计算，保存后应用到工作台。'],
}
export function PageHeader({ page, title, children }: { page: string; title: string; children?: ReactNode }) {
  const [Icon, desc] = pages[page]
  return (
    <div className="admin-heading">
      <span className="admin-symbol">
        <Icon size={23} />
      </span>
      <div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {children}
    </div>
  )
}
export function Refresh({ busy, run }: { busy: boolean; run: () => void }) {
  return (
    <Tooltip title="刷新">
      <Button aria-label="刷新" loading={busy} icon={<RefreshCw size={15} />} onClick={run} />
    </Tooltip>
  )
}
export function CopyableText({ text, short = false }: { text: string; short?: boolean }) {
  return (
    <Typography.Text
      className="copy-text"
      copyable={{
        text,
        icon: [<Copy key="copy" size={14} />, <Check key="done" size={14} />],
        tooltips: ['复制', '已复制'],
      }}
    >
      {short ? (
        <Tooltip title={text}>
          <code>
            {text.slice(0, 8)}…{text.slice(-4)}
          </code>
        </Tooltip>
      ) : (
        text
      )}
    </Typography.Text>
  )
}
export function ScopeTags({ row, permissions = false }: { row: Row; permissions?: boolean }) {
  const m = useApp()
  const roleMeta = (m.roles || []).filter((r: Row) => row.roles?.includes(r.code))
  const hasAdmin = roleMeta.some((r: Row) => r.permissions?.includes('admin'))
  const hasViewAll = roleMeta.some((r: Row) => r.permissions?.includes('view_all'))
  if (!permissions && (row.global || hasAdmin))
    return (
      <span className="scope-global">
        <Globe2 size={14} />
        全部板块
      </span>
    )
  if (!permissions && hasViewAll)
    return (
      <span className="scope-global">
        <Globe2 size={14} />
        全需求池
      </span>
    )
  const names: string[] = permissions
    ? row.scopes.map((k: string) => scopeLabels[k] || k)
    : row.domains.map((id: string) => m.domains.find((d: Row) => d.id === id)?.name || id)
  if (!names.length) return <span className="muted">未授权</span>
  const tags = names.map((name, i) => (
    <span className="scope-chip" key={i}>
      {name}
    </span>
  ))
  return (
    <div className="cell-group">
      {tags.slice(0, 2)}
      {names.length > 2 && (
        <Popover
          trigger={['click', 'hover']}
          title={permissions ? '接口权限' : '授权板块'}
          content={<div className="cell-group scope-more">{tags}</div>}
        >
          <button aria-label="查看全部授权" className="scope-chip more">
            +{names.length - 2}
          </button>
        </Popover>
      )}
    </div>
  )
}
export function Identity({ row }: { row: Row }) {
  const m = useApp()
  const colors = ['#315cc6', '#087c77', '#7452b9', '#ac5a16', '#a5446b']
  const color = colors[(Number(row.id) - 1) % colors.length]
  return (
    <div className="cell-group identity">
      <Avatar size={35} style={{ color, background: color + '17' }}>
        {Array.from(String(row.name))[0]}
      </Avatar>
      <div>
        <strong>{row.name}</strong>
        {row.id === m.me.id && <span className="self-marker">当前用户</span>}
        <small>{row.username}</small>
      </div>
    </div>
  )
}
export function actorName(users: Row[], key?: string) {
  if (!key) return '—'
  const [kind, id] = key.split(':')
  return kind === 'user' ? users.find((u) => u.id === id)?.name || '账号 #' + id : key
}

export type AdminColumn = { title: string; render: (row: Row) => ReactNode; width?: number; action?: boolean }
export type AdminSelection = {
  selected: Set<string>
  onChange: (next: Set<string>) => void
  disabled?: (row: Row) => boolean
}
type Props = {
  page: string
  rows: Row[]
  columns: AdminColumn[]
  empty: string
  emptyAction?: ReactNode
  minWidth?: number
  pagination?: { current: number; pageSize: number; total: number; onChange: (p: number) => void }
  selection?: AdminSelection
}
const rowKey = (row: Row) => String(row.id ?? row.code ?? row.name)
export function AdminTable({
  page,
  rows,
  columns,
  empty,
  emptyAction,
  minWidth = 710,
  pagination,
  selection,
}: Props) {
  const { md } = Grid.useBreakpoint()
  const [index, setIndex] = useState(1)
  const pager = pagination ?? {
    current: Math.min(index, Math.max(Math.ceil(rows.length / 10), 1)),
    total: rows.length,
    pageSize: 10,
    onChange: setIndex,
  }
  const offset = (pager.current - 1) * pager.pageSize
  const items = pagination ? rows : rows.slice(offset, offset + pager.pageSize)
  const Icon = pages[page][0]
  const toggle = (row: Row, checked: boolean) => {
    if (!selection) return
    const next = new Set(selection.selected),
      key = rowKey(row)
    if (checked) next.add(key)
    else next.delete(key)
    selection.onChange(next)
  }
  if (!items.length && pager.current === 1)
    return (
      <div className="admin-empty">
        <Icon size={30} strokeWidth={1.6} />
        <p>{empty}</p>
        {emptyAction}
      </div>
    )
  return (
    <>
      {md ? (
        <Table<Row>
          className="admin-grid"
          rowKey={rowKey}
          tableLayout="fixed"
          scroll={{ x: minWidth }}
          pagination={false}
          dataSource={items}
          rowSelection={
            selection
              ? {
                  columnWidth: 46,
                  selectedRowKeys: [...selection.selected],
                  preserveSelectedRowKeys: true,
                  getCheckboxProps: (row) => ({ disabled: selection.disabled?.(row) }),
                  onSelect: (row, checked) => toggle(row, checked),
                  onSelectAll: (checked, _rows, changeRows) => {
                    const next = new Set(selection.selected)
                    for (const row of changeRows) {
                      if (selection.disabled?.(row)) continue
                      const key = rowKey(row)
                      if (checked) next.add(key)
                      else next.delete(key)
                    }
                    selection.onChange(next)
                  },
                }
              : undefined
          }
          columns={columns.map((c) => ({
            key: c.title,
            title: c.title,
            width: c.width,
            fixed: c.action ? 'right' : undefined,
            align: c.action ? 'center' : 'left',
            render: (_, row) => c.render(row),
          }))}
        />
      ) : (
        <div className="mobile-admin">
          {items.map((row) => {
            const key = rowKey(row)
            return (
              <article
                key={key}
                className={
                  selection
                    ? 'selectable' + (selection.selected.has(key) ? ' selected' : '')
                    : undefined
                }
              >
                {selection && (
                  <div className="mobile-check">
                    <Checkbox
                      checked={selection.selected.has(key)}
                      disabled={selection.disabled?.(row)}
                      aria-label={'选择 ' + (row.name || row.code || key)}
                      onChange={(e) => toggle(row, e.target.checked)}
                    />
                  </div>
                )}
                <div className="mobile-card-body">
                  {columns.map((c, i) => (
                    <div
                      key={c.title}
                      className={i === 0 ? 'mobile-primary' : c.action ? 'mobile-actions' : 'mobile-field'}
                    >
                      {!!i && !c.action && <span>{c.title}</span>}
                      <div>{c.render(row)}</div>
                    </div>
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      )}
      <div className="admin-footer">
        <span>共 {pager.total} 条</span>
        <Pagination {...pager} showSizeChanger={false} size="small" simple={!md} hideOnSinglePage />
      </div>
    </>
  )
}

import { App, Button, Popconfirm, Tooltip } from 'antd'
import { Ban, Boxes, KeyRound, PenLine, RotateCw, Tag, Trash2 } from 'lucide-react'
import type { Row } from '../../../packages/shared'
import { call, fmt, refresh, useApp } from './common'
import { nouns } from './admin-forms'
import { colorFor, durationColor, httpColor, RoleTag, StatusBadge, tokenState } from './status'
import { actorName, AdminColumn, CopyableText, Identity, ScopeTags } from './admin-ui'

export function logColumns(users: Row[]): AdminColumn[] {
  return [
    {
      title: '请求时间',
      width: 182,
      render: (r) => (
        <span className="numeric">
          {fmt(r.createdAt)}:{new Date(r.createdAt).toISOString().slice(17, 19)}
        </span>
      ),
    },
    {
      title: '调用方',
      width: 126,
      render: (r) => (
        <Tooltip title={r.actor}>
          <span>{actorName(users, r.actor)}</span>
        </Tooltip>
      ),
    },
    { title: '方法', width: 106, render: (r) => <StatusBadge code={r.method} dot={false} /> },
    {
      title: '接口路径',
      render: (r) => (
        <Tooltip title={r.path}>
          <code className="log-path">{r.path}</code>
        </Tooltip>
      ),
    },
    {
      title: '状态码',
      width: 92,
      render: (r) => <StatusBadge code={String(r.status)} color={httpColor(r.status)} />,
    },
    {
      title: '耗时',
      width: 115,
      render: (r) => (
        <StatusBadge code="耗时" color={durationColor(r.duration)} dot={false}>
          {r.duration} ms
        </StatusBadge>
      ),
    },
    { title: '追踪编号', width: 168, render: (r) => <CopyableText text={r.requestId} short /> },
  ]
}
function TokenActions({ r, save }: { r: Row; save: (v: Row) => Promise<void> }) {
  return (
    <div className="row-actions">
      <Popconfirm
        title="确认轮换密钥？"
        description={
          Date.parse(r.expiresAt) <= Date.now()
            ? '此密钥已过期，轮换不会延长有效期。请新增密钥以恢复访问。'
            : r.active
              ? '旧密钥将立即失效，有效期保持不变。'
              : '轮换会重新启用此密钥，旧密钥将失效。'
        }
        onConfirm={() => save({ id: r.id, rotate: true })}
      >
        <Button size="small" icon={<RotateCw size={14} />} type="link">
          轮换
        </Button>
      </Popconfirm>
      <Popconfirm
        title="确认停用密钥？"
        description="使用此密钥的调用方将无法继续访问。"
        onConfirm={() => save({ id: r.id })}
        okButtonProps={{ danger: true }}
      >
        <Button size="small" icon={<Ban size={14} />} danger type="link" disabled={!r.active}>
          停用
        </Button>
      </Popconfirm>
    </div>
  )
}
function DeleteEntry({ kind, row }: { kind: string; row: Row }) {
  const { message } = App.useApp()
  const resource = ['type', 'completion'].includes(kind) ? 'dict' : kind
  const label = kind === 'users' ? `${row.name}（${row.username}）` : row.name
  const remove = async () => {
    try {
      await call('admin/' + resource + '/' + row.id, undefined, 'DELETE')
      message.success(nouns[kind] + '已删除')
    } catch {
      // 接口客户端已显示具体的引用或权限提示。
    }
    await refresh()
  }
  return (
    <Popconfirm
      title={'确认删除' + nouns[kind] + '？'}
      description={
        <div style={{ maxWidth: 245, overflowWrap: 'anywhere' }}>
          将永久删除「{label}」，此操作无法撤销。
          {kind === 'users' && '其个人筛选、站内信、登录绑定与私人报告将一并清除。'}
        </div>
      }
      okText="确认删除"
      cancelText="取消"
      okButtonProps={{ danger: true }}
      onConfirm={remove}
    >
      <Button size="small" type="link" danger icon={<Trash2 size={14} />}>
        删除
      </Button>
    </Popconfirm>
  )
}
function UserRoles({ roles }: { roles: string[] }) {
  const m = useApp()
  return (
    <div className="cell-group">
      {roles.map((role: string) => (
        <RoleTag key={role} role={role} roles={m.roles} />
      ))}
    </div>
  )
}
export function resourceColumns(
  kind: string,
  me: string,
  edit: (r: Row) => void,
  save: (v: Row) => Promise<void>,
  now: number,
): AdminColumn[] {
  const enabled: AdminColumn = {
    title: '状态',
    width: 125,
    render: (r) => <StatusBadge code={r.active ? '启用' : '停用'} />,
  }
  const deletable = ['domains', 'tags', 'type', 'completion', 'users'].includes(kind)
  const action: AdminColumn = {
    title: '操作',
    action: true,
    width: deletable ? 174 : 106,
    render: (r) => (
      <div className="row-actions">
        <Button
          size="small"
          type="link"
          disabled={kind === 'users' && me === r.id}
          icon={<PenLine size={14} />}
          onClick={() => edit(r)}
        >
          编辑
        </Button>
        {kind === 'users' ? (
          me === r.id ? null : r.active ? (
            <Tooltip title="请先停用该账号后再删除">
              <span>
                <Button size="small" type="link" danger icon={<Trash2 size={14} />} disabled>
                  删除
                </Button>
              </span>
            </Tooltip>
          ) : (
            <DeleteEntry kind={kind} row={r} />
          )
        ) : (
          deletable &&
          (kind === 'completion' && r.used ? (
            <span className="muted">已使用</span>
          ) : (
            <DeleteEntry kind={kind} row={r} />
          ))
        )}
      </div>
    ),
  }
  const domains: AdminColumn = { title: '板块范围', render: (r) => <ScopeTags row={r} /> }
  if (kind === 'users')
    return [
      { title: '用户 / 账号', render: (r) => <Identity row={r} /> },
      {
        title: '角色',
        render: (r) => <UserRoles roles={r.roles} />,
      },
      domains,
      enabled,
      action,
    ]
  if (kind === 'tokens')
    return [
      {
        title: '密钥名称',
        render: (r) => (
          <div className="record-name">
            <KeyRound size={16} />
            {r.name}
          </div>
        ),
      },
      { title: '接口权限', render: (r) => <ScopeTags row={r} permissions /> },
      domains,
      { title: '过期时间', width: 158, render: (r) => <span className="numeric">{fmt(r.expiresAt)}</span> },
      { title: '状态', width: 120, render: (r) => <StatusBadge code={tokenState(r, now)} /> },
      { title: '操作', width: 170, action: true, render: (r) => <TokenActions r={r} save={save} /> },
    ]
  if (kind === 'domains' || kind === 'tags') {
    const Icon = kind === 'domains' ? Boxes : Tag
    return [
      {
        title: kind === 'domains' ? '板块名称' : '标签名称',
        render: (r) => (
          <div className="record-name">
            <Icon size={16} />
            {r.name}
          </div>
        ),
      },
      { ...enabled, width: 148 },
      action,
    ]
  }
  return [
    {
      title: '显示效果',
      render: (r) => (
        <StatusBadge code={r.code} color={r.color} dot={kind !== 'priority'}>
          {kind === 'priority' ? r.code + ' ' : ''}
          {r.name}
        </StatusBadge>
      ),
    },
    ...(kind === 'completion' ? [{ title: '计入交付', render: (r: Row) => (r.delivery ? '是' : '否') }] : []),
    { title: '编码', render: (r) => <code className="dict-code">{r.code}</code> },
    {
      title: '显示颜色',
      width: 176,
      render: (r) => (
        <span className="swatch-value">
          <i style={{ backgroundColor: colorFor(r.code, r.color) }} />
          {colorFor(r.code, r.color).toUpperCase()} {!r.color && <small>默认</small>}
        </span>
      ),
    },
    { title: '排序', width: 90, render: (r) => r.sort },
    ...(['type', 'completion'].includes(kind) ? [enabled] : []),
    action,
  ]
}

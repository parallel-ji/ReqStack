import React, { createContext, useContext, useEffect, useState } from 'react'
import { App as AntApp, Button, Form, Input, InputNumber, Modal, Select, Switch, Empty, Spin, Result } from 'antd'
import { useQuery, QueryClient } from '@tanstack/react-query'
import { StatusBadge, scopeLabels } from './status'
import { ReqClient } from '../../../packages/api-client'
import { Row, risks, states, priorities } from '../../../packages/shared'
export const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})
export function logout(url?: string) {
  sessionStorage.removeItem('token')
  location.replace(url || '/')
}
let reportError = (msg: string) => {
  console.error(msg)
}
export function ApiErrorNotifier() {
  const { message } = AntApp.useApp()
  useEffect(() => {
    reportError = (msg: string) => message.error(msg)
  }, [message])
  return null
}
export const api = new ReqClient(
  () => sessionStorage.token || '',
  (msg, status) => {
    reportError(msg)
    if (status === 401 && sessionStorage.token) logout()
  },
)
export const call = api.request.bind(api)

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 浏览器可能在权限被拒绝或用户激活过期时拒绝写入，继续尝试选区复制。
  }

  const previous = document.activeElement
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0'
  document.body.appendChild(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    return document.activeElement === field && document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
  }
}

export const qs = (q: Row) =>
  new URLSearchParams(
    Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v != null)),
  ).toString()
export const useData = (path: string, interval?: number) =>
  useQuery({
    queryKey: [path],
    queryFn: () => call(path),
    refetchInterval:
      interval ??
      ((query) => {
        const d = query.state.data as Row | undefined
        const active = (r?: Row) => ['QUEUED', 'RUNNING'].includes(r?.aiState)
        return active(d) || d?.items?.some(active) ? 2500 : false
      }),
  })
export const refresh = () => client.invalidateQueries()
export const fmt = (v: string) =>
  v ? new Date(v).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 16) : '—'
export const Context = createContext<Row>({})
export const useApp = () => useContext(Context)
export function Async({ query, children }: { query: any; children: (data: any) => React.ReactNode }) {
  return query.isError ? (
    <Result status="warning" title="加载失败" extra={<Button onClick={() => query.refetch()}>重试</Button>} />
  ) : query.data ? (
    children(query.data)
  ) : (
    <div className="p-12 text-center">
      <Spin />
    </div>
  )
}
export const labels: Row = {
  title: '需求标题',
  businessFeedback: '业务反馈',
  feedbackAt: '发布时间',
  sourceVersion: '分析版本',
  description: '整理描述',
  originalContent: '需求原文',
  goal: '业务目标',
  expectedOnlineDate: '期望上线日期',
  plannedOnlineDate: '计划上线日期',
  nextFollowUpAt: '下次跟进',
  status: '状态',
  priority: '优先级',
  risk: '风险',
  riskDesc: '风险说明',
  workload: '工作量（人天）',
  evaluationSummary: '评估结论',
  remark: '备注',
  submitterId: '提报账号',
  submitterName: '需求提出人',
  domainId: '业务板块',
  ownerId: '负责人',
  type: '需求类型',
  collaboratorIds: '协同人',
  stakeholderIds: '干系人',
  tagIds: '标签',
  tagId: '标签',
  reason: '完成说明',
  holdReason: '挂起原因',
  isHeld: '挂起情况',
  planned: '排期情况',
  completionName: '完成类型',
  completionType: '完成类型',
  countsAsDelivery: '计入交付',
  content: '内容',
  conclusion: '跟进结论',
  nextStep: '下一步',
  ownerAt: '当时负责人',
  domainAt: '当时板块',
  entryId: '关联进展',
  ticket: '工单编号',
  url: '工单地址',
  name: '名称',
  username: '账号',
  password: '密码（12 至 64 位）',
  roles: '角色',
  domains: '授权板块',
  global: '全部板块及未分类',
  active: '启用',
  scopes: '接口权限',
  expiresAt: '过期日期',
  from: '创建起日',
  to: '创建止日',
  version: '版本',
  sort: '排序',
  color: '显示颜色',
  soon: '临期天数',
  stale: '未跟进天数',
  old: '当前密码',
  q: '关键词',
  updatedAt: '更新时间',
  lastFollowUpAt: '最近跟进',
  createdAt: '创建时间',
  creatorName: '录入人',
  deliveredAt: '交付时间',
  closedAt: '完成时间',
  tags: '标签',
  participants: '参与人',
  source: '来源',
  todo: '待办分类',
}
export function options(m: Row, k: string): { label: string; value: string }[] | undefined {
  const live = (xs: Row[]) => xs.filter((i) => i.active).map((i) => ({ label: i.name, value: i.id }))
  if (k === 'roles')
    return (m.roles || []).filter((r: Row) => r.active).map((r: Row) => ({ label: r.name, value: r.code }))
  if (['ownerId', 'submitterId', 'collaboratorIds', 'stakeholderIds'].includes(k))
    return live(m.users.filter((u: Row) => (k === 'ownerId' ? u.canOwn : true)))
  if (['domains', 'domainId'].includes(k)) return live(m.domains)
  if (['tagId', 'tagIds'].includes(k)) return live(m.tags)
  if (k === 'completionType')
    return m.dict
      .filter((d: Row) => d.kind === 'completion' && d.active)
      .map((d: Row) => ({ value: d.code, label: d.name }))
  if (k === 'isHeld' || k === 'planned')
    return [
      { value: 'true', label: k === 'planned' ? '已排期' : '已挂起' },
      { value: 'false', label: k === 'planned' ? '未排期' : '未挂起' },
    ]
  if (['type', 'status', 'priority'].includes(k))
    return m.dict
      .filter((v: Row) => v.active && v.kind === k)
      .map((v: Row) => ({ value: v.code, label: (k === 'priority' ? v.code + ' · ' : '') + v.name }))
  const values: Row = {
    risk: risks,
    scopes: scopeLabels,
  }
  return values[k] ? Object.keys(values[k]).map((value) => ({ value, label: values[k][value] })) : undefined
}
export function submitterAccount(m: Row, id?: string) {
  if (!id) return '未关联账号'
  const user = m.users.find((u: Row) => u.id === id)
  return user ? `${user.name}（${user.username || '#' + id}）` : `账号 #${id}`
}
export function display(m: Row, k: string, v: any): string {
  if (v == null || v === '') return '—'
  if (Array.isArray(v))
    return v.map((x) => x.name ?? (x.userId ? display(m, 'ownerId', x.userId) : String(x))).join('、') || '—'
  if (k === 'submitterId') return submitterAccount(m, v)
  if (['ownerId', 'domainId'].includes(k))
    return (k === 'domainId' ? m.domains : m.users).find((a: Row) => a.id === v)?.name || '—'
  if (['status', 'priority', 'type'].includes(k))
    return m.dict.find((d: Row) => d.kind === k && d.code === v)?.name || states[v] || priorities[v] || v
  if (k === 'completionType')
    return m.dict.find((d: Row) => d.kind === 'completion' && d.code === v)?.name || v
  if (typeof v === 'boolean') return v ? '是' : '否'
  if (k === 'risk') return risks[v] || v
  if (k.endsWith('At') && String(v).includes('T')) return fmt(v)
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}
export function Badge({ r, k = 'status' }: { r: Row; k?: string }) {
  const m = useApp(),
    v = r[k]
  const color = m.dict.find((d: Row) => d.kind === k && d.code === v)?.color
  if (k === 'risk' && !v) return <StatusBadge code="未评估" />
  if (!v) return <>—</>
  return (
    <StatusBadge code={v} color={color} dot={k !== 'priority'}>
      {k === 'priority' ? v + ' ' : ''}
      {display(m, k, v)}
    </StatusBadge>
  )
}
export function Control({ k, ...props }: { k: string; [key: string]: any }) {
  const m = useApp(),
    opts = options(m, k)
  if (opts)
    return (
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        mode={
          ['roles', 'domains', 'scopes', 'tagIds', 'collaboratorIds', 'stakeholderIds'].includes(k)
            ? 'multiple'
            : undefined
        }
        placeholder={labels[k]}
        options={opts}
        optionRender={
          ['status', 'priority', 'risk'].includes(k)
            ? (opt) => <Badge k={k} r={{ [k]: opt.value }} />
            : undefined
        }
        {...props}
      />
    )
  if (['global', 'active'].includes(k)) return <Switch {...props} />
  if (['stale', 'soon', 'workload', 'sort'].includes(k))
    return <InputNumber min={0} style={{ width: '100%' }} {...props} />
  if (k === 'password' || k === 'old') return <Input.Password autoComplete="new-password" {...props} />
  if (
    [
      'originalContent',
      'description',
      'goal',
      'reason',
      'holdReason',
      'evaluationSummary',
      'content',
      'remark',
      'riskDesc',
    ].includes(k)
  )
    return (
      <Input.TextArea
        autoSize={{ minRows: k === 'originalContent' ? 6 : 3, maxRows: 12 }}
        placeholder={k === 'originalContent' ? '粘贴聊天记录或输入需求，供 AI 整理…' : undefined}
        {...props}
      />
    )
  return (
    <Input
      allowClear
      placeholder={labels[k]}
      type={
        ['from', 'to', 'expiresAt', 'nextFollowUpAt', 'expectedOnlineDate', 'plannedOnlineDate'].includes(k)
          ? 'date'
          : k === 'color'
            ? 'color'
            : 'text'
      }
      {...props}
    />
  )
}
export function Fields({ keys }: { keys: string[] }) {
  return (
    <div className="fields">
      {keys.map((key) => {
        const k = key.replace('*', ''),
          wide = [
            'originalContent',
            'title',
            'description',
            'content',
            'evaluationSummary',
            'reason',
            'holdReason',
            'goal',
            'remark',
            'url',
          ].includes(k)
        return (
          <Form.Item
            key={k}
            name={k}
            label={labels[k]}
            rules={[{ required: key.endsWith('*'), message: '请填写' + labels[k] }]}
            valuePropName={['active', 'global'].includes(k) ? 'checked' : 'value'}
            className={wide ? 'wide' : ''}
          >
            <Control k={k} />
          </Form.Item>
        )
      })}
    </div>
  )
}
export type Dialog = {
  title: string
  keys: string[]
  initial?: Row
  extra?: React.ReactNode
  submit: (v: Row) => Promise<unknown>
}
export function FormDialog({ d, close }: { d: Dialog; close: () => void }) {
  const [form] = Form.useForm(),
    [busy, set] = useState(false)
  return (
    <Modal
      open
      title={d.title}
      onCancel={close}
      confirmLoading={busy}
      onOk={() => form.submit()}
      width={580}
      className="rs-modal"
    >
      <Form
        className="mt-5"
        form={form}
        layout="vertical"
        initialValues={d.initial}
        onFinish={async (v) => {
          set(true)
          try {
            await d.submit(v)
            close()
            await refresh()
          } catch {
          } finally {
            set(false)
          }
        }}
      >
        {d.extra}
        <Fields keys={d.keys} />
      </Form>
    </Modal>
  )
}
export async function download(path: string, name: string, preview = false) {
  const blob = await api.request<Blob>(path, undefined, 'GET', true)
  const url = URL.createObjectURL(blob)
  if (preview && /^(image\/(png|gif|jpeg|webp)|application\/pdf|text\/plain)/.test(blob.type))
    window.open(url, '_blank', 'noopener')
  else {
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function NoRows() {
  return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无记录" />
}

export function FlowMarks({ r }: { r: Row }) {
  const m = useApp()
  const kind = m.dict.find((d: Row) => d.kind === 'completion' && d.code === r.completionType)
  if (r.status === 'DONE')
    return r.completionName ? (
      <StatusBadge code={r.completionType} color={kind?.color}>
        {r.completionName}
      </StatusBadge>
    ) : null
  return (
    <>
      {r.isHeld && <StatusBadge code="hold">已挂起</StatusBadge>}
      {r.plannedOnlineDate && (
        <StatusBadge code="planned" color="#07829a">
          已排期
        </StatusBadge>
      )}
    </>
  )
}

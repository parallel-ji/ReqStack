import { Center } from './pi-center'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, App, Button, Form, Input, Modal, Popconfirm, Select, Space, Switch, Tooltip } from 'antd'
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Sparkles,
} from 'lucide-react'
import { AiProgress as AiProgressData, Row } from '../../../packages/shared'
import { api, Async, call, fmt, refresh, useApp, useData } from './common'
import { PageHeader } from './admin-ui'
import { StatusBadge } from './status'
import './ai.css'

const states: Record<string, string> = {
  IDLE: '待分析',
  QUEUED: '排队中',
  RUNNING: '分析中',
  PARTIAL: '部分完成',
  SUCCESS: '已分析',
  FAILED: '分析失败',
  STALE: '内容已更新',
}
export function AiState({ r }: { r: Row }) {
  const state = states[r.aiState] ?? (r._count?.results ? '已分析' : '待分析')
  const badge = (
    <StatusBadge code={state}>
      {state}
      {state === '已分析' && r._count?.results > 1 ? ' · ' + r._count.results : ''}
    </StatusBadge>
  )
  return state === '部分完成' ? (
    <Tooltip title="业务分析已完成，结果可以使用；内部评估未完成">
      <span className="ai-state-tip">{badge}</span>
    </Tooltip>
  ) : (
    badge
  )
}

const BAILIAN_DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'

function ProviderModal({ provider, types, close }: { provider?: Row; types: Row[]; close: () => void }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const type = Form.useWatch('type', form) ?? provider?.type ?? types[0]?.type ?? 'OPENAI'
  const meta = types.find((t) => t.type === type)
  const c = provider?.config || {}
  const initialValues = {
    type,
    name: provider?.name || '',
    enabled: provider?.enabled ?? false,
    baseUrl: c.baseUrl || (type === 'BAILIAN' ? BAILIAN_DEFAULT_BASE_URL : ''),
    jsonMode: c.jsonMode !== false,
    secret: '',
    clearSecret: false,
  }
  async function submit(values: Row) {
    setBusy(true)
    try {
      const payload: Row = {
        id: provider?.id,
        updatedAt: provider?.updatedAt,
        type: values.type,
        name: values.name,
        enabled: !!values.enabled,
        config: { baseUrl: values.baseUrl.trim(), jsonMode: values.jsonMode !== false },
      }
      if (values.secret?.trim()) payload.secret = values.secret.trim()
      if (provider && values.clearSecret) payload.clearSecret = true
      await call('ai/providers', payload)
      message.success('保存成功')
      await refresh()
      close()
    } catch {
    } finally {
      setBusy(false)
    }
  }
  const secretRequired = !!meta?.requiresSecret && !(provider && provider.secretConfigured)
  return (
    <Modal
      open
      width={620}
      className="admin-modal"
      title={provider ? '编辑模型服务商' : '新增模型服务商'}
      onCancel={close}
      onOk={() => form.submit()}
      okText={provider ? '保存修改' : '确认新增'}
      confirmLoading={busy}
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={initialValues}
        onFinish={submit}
        onValuesChange={(changed) => {
          if (!provider && changed.type) {
            const label = types.find((t) => t.type === changed.type)?.label || changed.type
            if (!form.getFieldValue('name')) form.setFieldValue('name', label)
            if (changed.type === 'BAILIAN' && !form.getFieldValue('baseUrl'))
              form.setFieldValue('baseUrl', BAILIAN_DEFAULT_BASE_URL)
            if (changed.type === 'OPENAI' && form.getFieldValue('baseUrl') === BAILIAN_DEFAULT_BASE_URL)
              form.setFieldValue('baseUrl', '')
          }
        }}
      >
        <div className="admin-pair">
          <Form.Item name="type" label="接口协议" rules={[{ required: true, message: '请选择接口协议' }]}>
            <Select
              disabled={!!provider}
              options={types.map((t) => ({ value: t.type, label: t.label || t.type }))}
            />
          </Form.Item>
          <Form.Item
            name="name"
            label="服务商名称"
            rules={[{ required: true, whitespace: true, message: '请填写服务商名称' }]}
          >
            <Input maxLength={100} placeholder="例如：企业模型网关" />
          </Form.Item>
        </div>
        <h4>连接配置</h4>
        <Form.Item
          label="服务地址"
          name="baseUrl"
          rules={[
            { required: true, whitespace: true, message: '请填写服务地址' },
            { pattern: /^https?:\/\//, message: '请填写 http(s) 服务地址' },
          ]}
          extra={
            type === 'BAILIAN'
              ? '阿里云百炼 OpenAI 兼容地址，可按业务空间改为专属域名。'
              : 'OpenAI 兼容的 Chat Completions 服务，例如 https://api.example.com/v1。'
          }
        >
          <Input placeholder={type === 'BAILIAN' ? BAILIAN_DEFAULT_BASE_URL : 'https://api.example.com/v1'} />
        </Form.Item>
        <div className="switch-line">
          <label htmlFor="jsonMode">启用 JSON 输出模式（response_format）</label>
          <Form.Item name="jsonMode" valuePropName="checked" noStyle>
            <Switch id="jsonMode" />
          </Form.Item>
        </div>
        <h4>凭据</h4>
        <Form.Item
          label={meta?.requiresSecret ? 'API Key' : 'API Key（可选）'}
          name="secret"
          rules={secretRequired ? [{ required: true, whitespace: true, message: '请填写 API Key' }] : []}
          extra={
            provider?.secretConfigured
              ? '已加密保存，留空保持不变。'
              : meta?.requiresSecret
                ? '必填。通过 SECRETS_KEY 加密后保存在数据库，不会回显。'
                : '可选。留空表示不发送 Authorization 请求头。'
          }
        >
          <Input.Password autoComplete="new-password" placeholder="输入 API Key" />
        </Form.Item>
        {provider?.secretConfigured && (
          <div className="switch-line">
            <label htmlFor="clearProviderSecret">清除已保存的密钥</label>
            <Form.Item name="clearSecret" valuePropName="checked" noStyle>
              <Switch id="clearProviderSecret" />
            </Form.Item>
          </div>
        )}
        <div className="switch-line">
          <label htmlFor="providerEnabled">启用此服务商</label>
          <Form.Item name="enabled" valuePropName="checked" noStyle>
            <Switch id="providerEnabled" checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  )
}

function ProviderCard({ provider, types, onEdit }: { provider: Row; types: Row[]; onEdit: () => void }) {
  const { message } = App.useApp()
  const [saving, setSaving] = useState(false)
  const label = types.find((t) => t.type === provider.type)?.label || provider.type
  async function toggle(enabled: boolean) {
    setSaving(true)
    try {
      await call('ai/providers', {
        id: provider.id,
        updatedAt: provider.updatedAt,
        type: provider.type,
        name: provider.name,
        enabled,
        config: provider.config,
      })
      message.success(enabled ? '已启用' : '已停用')
      await refresh()
    } catch {
    } finally {
      setSaving(false)
    }
  }
  return (
    <article className="login-provider-card">
      <div className="login-provider-head">
        <div>
          <strong>{provider.name}</strong>
          <span className="status-pill">{label}</span>
          <small>{provider.enabled ? '已启用' : '未启用'}</small>
        </div>
        <div className="login-provider-actions">
          <Switch
            aria-label={'启用 ' + provider.name}
            checked={provider.enabled}
            loading={saving}
            onChange={toggle}
          />
          <Button icon={<Pencil size={15} />} onClick={onEdit}>
            编辑
          </Button>
        </div>
      </div>
      <dl className="login-provider-meta">
        <div className="wide">
          <dt>服务地址</dt>
          <dd>{provider.config.baseUrl}</dd>
        </div>
        <div>
          <dt>JSON 模式</dt>
          <dd>{provider.config.jsonMode ? '开启' : '关闭'}</dd>
        </div>
        <div>
          <dt>服务密钥</dt>
          <dd>{provider.secretConfigured ? '已配置（加密保存）' : '未配置'}</dd>
        </div>
      </dl>
    </article>
  )
}

function Settings({ data }: { data: Row }) {
  const [editing, edit] = useState<Row | null>(null)
  const providers: Row[] = data.providers || [],
    types: Row[] = data.types || []
  return (
    <Center data={data}>
      <div className="panel ai-config ai-providers-panel">
        <section>
          <div className="ai-provider-heading">
            <h3>
              <Sparkles size={18} />
              模型服务商
            </h3>
            <Button icon={<Plus size={15} />} type="primary" onClick={() => edit({})}>
              新增服务商
            </Button>
          </div>
          {providers.length > 0 && !data.models?.length && (
            <p className="muted">
              请在下方「模型目录」新增模型。启用服务商和模型后，可测试模型并一键初始化智能体。
            </p>
          )}
          {!data.secretsReady && (
            <p className="login-note">服务端尚未配置 SECRETS_KEY，暂时无法加密保存服务密钥。</p>
          )}
          {providers.length ? (
            <div className="login-provider-list">
              {providers.map((p) => (
                <ProviderCard key={p.id} provider={p} types={types} onEdit={() => edit(p)} />
              ))}
            </div>
          ) : (
            <p className="muted">尚未配置模型服务商。可新增 OpenAI 兼容或阿里云百炼服务。</p>
          )}
        </section>
      </div>
      {editing !== null && (
        <ProviderModal
          key={editing.id || 'new'}
          provider={editing.id ? editing : undefined}
          types={types}
          close={() => edit(null)}
        />
      )}
    </Center>
  )
}
export function AiSettings() {
  const query = useData('ai/settings')
  return (
    <>
      <PageHeader page="ai" title="AI 智能体配置" />
      <Async query={query}>{(data) => <Settings data={data} />}</Async>
    </>
  )
}

export function AiControls({ r }: { r: Row }) {
  const { message } = App.useApp()
  const m = useApp(),
    [busy, setBusy] = useState(false)
  const active = ['QUEUED', 'RUNNING'].includes(r.aiState)
  const disabled = m.ai?.disabledReason
  return (
    <>
      <div className="ai-toolbar">
        <Space>
          <Sparkles size={17} /> <b>需求分析</b>
          <AiState r={r} />
        </Space>
        {r.canManage && r.status !== 'DONE' && (
          <Button
            disabled={active || !!disabled}
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await api.analyze(r.id, r.version)
                message.success('已提交分析')
                await refresh()
              } catch {
              } finally {
                setBusy(false)
              }
            }}
          >
            {r.results.length ? '重新分析' : '开始分析'}
          </Button>
        )}
      </div>
      {r.canManage && r.aiError && <Alert type="warning" showIcon message={r.aiError} />}
      {disabled && r.canManage && <p className="muted">{disabled}。需求可正常保存。</p>}
    </>
  )
}

const sceneNames: Record<string, string> = {
  business: '业务分析',
  internal: '内部评估',
  report: '周期总结',
}
const taskStateNames: Record<string, string> = {
  QUEUED: '排队中',
  RUNNING: '分析中',
  SUCCESS: '已完成',
  PARTIAL: '部分完成',
  FAILED: '分析失败',
}
const callStateNames: Record<string, string> = {
  RUNNING: '执行中',
  SUCCESS: '已完成',
  PROPOSED: '待确认',
  FAILED: '失败',
}
const activeStates = ['QUEUED', 'RUNNING']

function fmtMs(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return '—'
  const value = Math.max(0, ms)
  if (value < 10000) return (value / 1000).toFixed(1) + ' 秒'
  const total = Math.round(value / 1000)
  if (total < 60) return total + ' 秒'
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes < 60) return minutes + ' 分 ' + String(seconds).padStart(2, '0') + ' 秒'
  const hours = Math.floor(minutes / 60)
  return hours + ' 小时 ' + (minutes % 60) + ' 分'
}

function RunIcon({ run }: { run: Row }) {
  if (run.state === 'RUNNING') return <Loader2 size={16} className="ai-progress-spin" />
  if (run.state === 'FAILED') return <AlertCircle size={16} />
  return <CheckCircle2 size={16} />
}

function CallIcon({ call }: { call: Row }) {
  if (call.state === 'RUNNING') return <Loader2 size={14} className="ai-progress-spin" />
  if (call.state === 'FAILED') return <AlertCircle size={14} />
  if (call.state === 'PROPOSED') return <Clock size={14} />
  return <CheckCircle2 size={14} />
}

export function AiProgress({ r }: { r: Row }) {
  const { message } = App.useApp()
  const [open, setOpen] = useState<boolean | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const previous = useRef<{ id: string; state: string } | null>(null)
  const query = useQuery({
    queryKey: ['ai-progress', r.id],
    queryFn: () => api.aiProgress(r.id),
    enabled: !!r.canManage,
    retry: false,
    refetchInterval: (q) => {
      const data = q.state.data as AiProgressData | undefined
      const state = data?.task?.state
      const status = (q.state.error as { status?: number } | null)?.status
      if (state ? !activeStates.includes(state) : !activeStates.includes(r.aiState)) return false
      if (status === 403 || status === 404) return false
      return q.state.status === 'error' ? 5000 : 1500
    },
  })
  const data = query.data
  const task = data?.task
  const active = !!task && activeStates.includes(task.state)
  const drift = active && query.dataUpdatedAt ? Math.max(0, now - query.dataUpdatedAt) : 0

  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active, query.dataUpdatedAt])

  useEffect(() => {
    if (!task) return
    const last = previous.current
    const isNew = !last || last.id !== task.id
    previous.current = { id: task.id, state: task.state }
    if (isNew) {
      setOpen(
        activeStates.includes(task.state) || (task.current && ['PARTIAL', 'FAILED'].includes(task.state)),
      )
      return
    }
    if (last.state === task.state) return
    if (activeStates.includes(last.state) && ['SUCCESS', 'PARTIAL', 'FAILED'].includes(task.state)) {
      setOpen(task.state !== 'SUCCESS')
      void refresh()
      if (task.state === 'SUCCESS') message.success('分析完成')
      else if (task.state === 'PARTIAL') message.warning('分析完成部分内容：业务结果可用，内部评估未完成')
      else message.error(task.error || '分析失败，请稍后重试')
    }
  }, [task?.id, task?.state])

  if (!r.canManage) return null
  const errorStatus = (query.error as { status?: number } | null)?.status
  if (errorStatus === 403 || errorStatus === 404) return null
  if (!task) return null

  const expanded = open ?? (active || (task.current && ['PARTIAL', 'FAILED'].includes(task.state)))
  const previousTask = data?.aiState === 'STALE' || (!task.current && !active)
  const title = previousTask ? '上次分析过程' : '执行过程'
  const stateText = taskStateNames[task.state] || task.state
  const elapsed = active && task.elapsedMs != null ? task.elapsedMs + drift : null
  const totalDuration = !active ? task.durationMs : null
  const runningRun = [...task.runs].reverse().find((run) => run.state === 'RUNNING')
  const runningCall = runningRun?.calls.find((call) => call.state === 'RUNNING')
  const activeText =
    task.state === 'QUEUED'
      ? '等待可用执行名额，提交后会自动开始。'
      : runningCall
        ? `${runningCall.effect === 'WRITE' ? '生成写入建议' : '调用工具'}：${runningCall.name}`
        : runningRun
          ? `${sceneNames[runningRun.scene] || '分析'}中，模型正在${
              runningRun.calls.length ? '整理结果' : runningRun.scene === 'internal' ? '评估需求' : '分析需求'
            }…`
          : '正在准备执行…'
  const failedRun = task.runs.some((run) => run.state === 'FAILED')
  const failedInternal = task.runs.some((run) => run.scene === 'internal' && run.state === 'FAILED')
  const queuedWait =
    active && task.state === 'QUEUED' && task.elapsedMs != null ? task.elapsedMs + drift : null

  return (
    <section className="ai-progress" aria-label="分析执行过程">
      <div className="ai-progress-head">
        <div className="ai-progress-title">
          <Sparkles size={15} />
          <b>{title}</b>
          <span className={'ai-progress-state ai-progress-' + task.state.toLowerCase()}>
            {task.state === 'QUEUED' && <Clock size={13} />}
            {task.state === 'RUNNING' && <Loader2 size={13} className="ai-progress-spin" />}
            {stateText}
          </span>
          <span className="muted ai-progress-time">
            {active && elapsed != null ? '已用时 ' + fmtMs(elapsed) : '总用时 ' + fmtMs(totalDuration)}
          </span>
        </div>
        <Button
          type="text"
          size="small"
          className="ai-progress-toggle"
          aria-expanded={expanded}
          aria-label={expanded ? '收起执行过程' : '展开执行过程'}
          onClick={() => setOpen(!expanded)}
        >
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          {expanded ? '收起' : '查看过程'}
        </Button>
      </div>
      {active && (
        <div className="ai-progress-current">
          <Loader2 size={14} className="ai-progress-spin" />
          <span>{activeText}</span>
          {queuedWait != null && <span className="muted">已等待 {fmtMs(queuedWait)}</span>}
        </div>
      )}
      {!active && task.state === 'PARTIAL' && (
        <p className="ai-progress-summary">业务分析已完成，业务结果可用；内部评估未完成。</p>
      )}
      {!active && task.state === 'FAILED' && !failedRun && (
        <p className="ai-progress-error">{task.error || '分析失败，请稍后重试'}</p>
      )}
      {expanded && (
        <ol className="ai-progress-steps">
          <li className={'ai-progress-step ' + (task.state === 'QUEUED' ? 'running' : 'done')}>
            <span className="ai-progress-dot">
              <Clock size={16} />
            </span>
            <div className="ai-progress-body">
              <div className="ai-progress-line">
                <b>已创建分析任务</b>
                <span className="muted">{fmt(task.createdAt)}</span>
              </div>
            </div>
          </li>
          {task.runs.map((run) => {
            const runActive = run.state === 'RUNNING'
            const runFailed = run.state === 'FAILED'
            const runElapsed = runActive && run.elapsedMs != null ? run.elapsedMs + drift : null
            const calls = run.calls || []
            const hasRunningCall = calls.some((call) => call.state === 'RUNNING')
            return (
              <li
                key={run.scene}
                className={'ai-progress-step ' + (runActive ? 'running' : runFailed ? 'failed' : 'done')}
              >
                <span className="ai-progress-dot">
                  <RunIcon run={run} />
                </span>
                <div className="ai-progress-body">
                  <div className="ai-progress-line">
                    <b>{sceneNames[run.scene] || run.scene}</b>
                    <span className={'ai-progress-state ai-progress-' + run.state.toLowerCase()}>
                      {runActive ? '分析中' : runFailed ? '未完成' : '已完成'}
                    </span>
                    <span className="muted">
                      {runActive && runElapsed != null
                        ? '已用时 ' + fmtMs(runElapsed)
                        : fmtMs(run.durationMs)}
                    </span>
                  </div>
                  {(run.agentName || run.modelName) && (
                    <small>{[run.agentName, run.modelName].filter(Boolean).join(' · ')}</small>
                  )}
                  {!!calls.length && (
                    <ul className="ai-progress-calls">
                      {calls.map((call) => {
                        const callActive = call.state === 'RUNNING'
                        const callFailed = call.state === 'FAILED'
                        const callElapsed =
                          callActive && call.elapsedMs != null ? call.elapsedMs + drift : null
                        return (
                          <li
                            key={call.id}
                            className={
                              'ai-progress-call ' + (callActive ? 'running' : callFailed ? 'failed' : 'done')
                            }
                          >
                            <span className="ai-progress-call-mark">
                              <CallIcon call={call} />
                            </span>
                            <span className="ai-progress-call-name">
                              {call.effect === 'WRITE' ? '写入建议' : '调用工具'}：{call.name}
                            </span>
                            <span className={'ai-progress-state ai-progress-' + call.state.toLowerCase()}>
                              {callStateNames[call.state] || call.state}
                            </span>
                            <span className="muted ai-progress-call-time">
                              {callActive && callElapsed != null
                                ? '已用时 ' + fmtMs(callElapsed)
                                : fmtMs(call.durationMs)}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {runActive && !hasRunningCall && (
                    <div className="ai-progress-wait">
                      <Loader2 size={13} className="ai-progress-spin" />
                      <span>{`模型正在${calls.length ? '整理分析结果' : run.scene === 'internal' ? '评估需求' : '分析需求'}…`}</span>
                    </div>
                  )}
                  {!runActive && !runFailed && !calls.length && <small>模型输出已通过校验</small>}
                  {runFailed && <p className="ai-progress-error">{run.error || '该环节未完成'}</p>}
                </div>
              </li>
            )
          })}
          {!active && task.state === 'PARTIAL' && !failedInternal && (
            <li className="ai-progress-step failed">
              <span className="ai-progress-dot">
                <AlertCircle size={16} />
              </span>
              <div className="ai-progress-body">
                <div className="ai-progress-line">
                  <b>内部评估未完成</b>
                </div>
                {task.error && <p className="ai-progress-error">{task.error}</p>}
              </div>
            </li>
          )}
          {!active && task.state === 'FAILED' && !failedRun && (
            <li className="ai-progress-step failed">
              <span className="ai-progress-dot">
                <AlertCircle size={16} />
              </span>
              <div className="ai-progress-body">
                <div className="ai-progress-line">
                  <b>分析未完成</b>
                </div>
                {task.error && <p className="ai-progress-error">{task.error}</p>}
              </div>
            </li>
          )}
        </ol>
      )}
    </section>
  )
}
export function Business({ data }: { data: Row }) {
  return (
    <div className="ai-report">
      <h4>
        <BookOpenCheck size={16} />
        业务分析
      </h4>
      {data.suggestedTitle && <strong>{data.suggestedTitle}</strong>}
      <p>{data.summary}</p>
      {!!data.goals?.length && <p>业务目标　{data.goals.join('、')}</p>}
      {!!data.questions?.length && (
        <>
          <b>待确认问题</b>
          <ol>
            {data.questions.map((q: string, i: number) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
        </>
      )}
      {data.tags?.length > 0 && <p>建议标签　{data.tags.join(' · ')}</p>}
    </div>
  )
}
export function Feedback({ r }: { r: Row }) {
  const { message } = App.useApp()
  const [content, setContent] = useState(r.businessFeedback ?? ''),
    [busy, setBusy] = useState(false)
  return (
    <div className="ai-feedback">
      <h4>
        <MessageSquareText size={16} />
        业务反馈
      </h4>
      {r.businessFeedback ? (
        <>
          <p>{r.businessFeedback}</p>
          <span className="muted">已发布 · {fmt(r.feedbackAt)}</span>
        </>
      ) : (
        <p className="muted">暂无已发布的反馈</p>
      )}
      {r.canManage && r.status !== 'DONE' && (
        <div className="mt-3">
          <Input.TextArea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
            maxLength={12000}
            placeholder="填写可向提报人公开的结论或下一步安排"
          />
          <div className="ai-toolbar">
            <small>仅发布此段文字，请勿包含内部评估信息。</small>
            <Popconfirm
              title="确认将这段反馈发布给需求查看者？"
              onConfirm={async () => {
                setBusy(true)
                try {
                  await api.publishFeedback(r.id, r.version, content)
                  message.success('业务反馈已发布')
                  await refresh()
                } catch {
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Button
                type="primary"
                loading={busy}
                disabled={!content.trim() || content.trim() === r.businessFeedback}
              >
                发布反馈
              </Button>
            </Popconfirm>
          </div>
        </div>
      )}
    </div>
  )
}

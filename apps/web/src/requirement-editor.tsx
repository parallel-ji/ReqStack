import { useRef, useState } from 'react'
import { newUuid } from './uuid'
import dayjs, { type Dayjs } from 'dayjs'
import { App, Button, DatePicker, Form, Input, Modal, Upload, type UploadFile, Alert, Tooltip } from 'antd'
import { Business } from './ai'
import {
  Bell,
  ChevronDown,
  FilePlus2,
  NotebookPen,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { day, Row, shift } from '../../../packages/shared'
import { api, call, Control, Fields, labels, refresh, useApp } from './common'

function NewRequirementTitle() {
  return (
    <Form.Item
      name="title"
      label={labels.title}
      rules={[
        { required: true, whitespace: true, message: '请填写需求标题' },
        { max: 180, message: '需求标题不超过 180 字' },
      ]}
    >
      <Control k="title" placeholder="简要描述需求" maxLength={180} />
    </Form.Item>
  )
}

function NewRequirementBasics() {
  const { me, users } = useApp()
  const form = Form.useFormInstance()
  const selectedId = Form.useWatch('submitterId', form)
  const account = me.manager ? users.find((u: Row) => u.id === selectedId) : me
  const name = Form.useWatch('submitterName', form)
  return (
    <div className="fields">
      {me.manager ? (
        <Form.Item name="submitterId" label={labels.submitterId}>
          <Control k="submitterId" placeholder="选择提报账号" />
        </Form.Item>
      ) : (
        <Form.Item label={labels.submitterId} htmlFor="submitterId">
          <Input id="submitterId" readOnly value={me.username} />
        </Form.Item>
      )}
      <Form.Item name="submitterName" label={labels.submitterName}>
        <Input
          allowClear
          maxLength={180}
          placeholder={account ? `留空时使用${account.name}` : '填写实际提出人的姓名'}
        />
      </Form.Item>
      <p className="wide submitter-hint" aria-live="polite">
        {account
          ? '代录时可直接修改需求提出人，提报账号保持不变。'
          : name?.trim()
            ? '仅记录需求提出人，不关联账号。'
            : `未指定提报账号和需求提出人，保存时将以本人（${me.name}）提报。`}
      </p>
      <Form.Item className="wide" name="domainId" label="所属业务板块">
        <Control k="domainId" placeholder="选择业务板块" />
      </Form.Item>
    </div>
  )
}

function IntakeDate({
  name,
  label,
  disabledDate,
  allowClear = true,
}: {
  name: string
  label?: string
  disabledDate?: (current: Dayjs) => boolean
  allowClear?: boolean
}) {
  return (
    <Form.Item
      name={name}
      label={label}
      getValueProps={(value) => ({ value: value ? dayjs(value) : null })}
      normalize={(value: Dayjs | null) => value?.format('YYYY-MM-DD')}
    >
      <DatePicker placeholder="选择日期" disabledDate={disabledDate} allowClear={allowClear} />
    </Form.Item>
  )
}

function IntakeField({ name }: { name: string }) {
  if (name === 'expectedOnlineDate' || name === 'nextFollowUpAt')
    return <IntakeDate name={name} label={labels[name]} />
  return (
    <Form.Item name={name} label={name === 'risk' ? '风险等级' : labels[name]}>
      <Control k={name} />
    </Form.Item>
  )
}

const intakeFillKeys = ['title', 'description', 'goal', 'domainId', 'type', 'tagIds']
function NewRequirementOriginal({ expanded }: { expanded: boolean }) {
  const m = useApp(),
    { message } = App.useApp(),
    form = Form.useFormInstance(),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<Row | null>(null),
    lastFill = useRef<Row>({})
  const original = Form.useWatch('originalContent', form)
  const aiDisabled = m.ai?.disabledReason
  const reason = aiDisabled || (String(original ?? '').trim() ? '' : '请先粘贴需求原文')
  async function analyze() {
    const values = form.getFieldsValue([
      'originalContent',
      'title',
      'description',
      'goal',
      'domainId',
      'type',
      'expectedOnlineDate',
      'tagIds',
    ])
    const content = String(values.originalContent ?? '').trim()
    if (!content || aiDisabled) return
    const payload: Row = { originalContent: content }
    for (const k of ['title', 'description', 'goal', 'type', 'expectedOnlineDate']) {
      const v = typeof values[k] === 'string' ? values[k].trim() : ''
      if (v) payload[k] = v
    }
    if (values.domainId) payload.domainId = values.domainId
    if (Array.isArray(values.tagIds) && values.tagIds.length) payload.tagIds = values.tagIds
    setBusy(true)
    try {
      const res = await call('requirements/intake-analysis', payload, 'POST', false, undefined, true)
      setResult(res.analysis ?? null)
      const fields: Row = res.fields ?? {}
      const current = form.getFieldsValue(intakeFillKeys)
      const patch: Row = {}
      const filled: string[] = []
      let candidate = false
      for (const k of intakeFillKeys) {
        const next = fields[k]
        const hasNext = Array.isArray(next) ? next.length > 0 : next != null && next !== ''
        if (!hasNext) continue
        candidate = true
        const cur = current[k]
        const empty = Array.isArray(cur) ? !cur?.length : !(typeof cur === 'string' ? cur.trim() : cur)
        const untouched =
          lastFill.current[k] !== undefined &&
          JSON.stringify(cur ?? null) === JSON.stringify(lastFill.current[k] ?? null)
        if (!empty && !untouched) continue
        if (JSON.stringify(cur ?? null) === JSON.stringify(next)) continue
        patch[k] = next
        filled.push(k)
      }
      if (filled.length) {
        form.setFieldsValue(patch)
        lastFill.current = { ...lastFill.current, ...patch }
        message.success('已填充：' + filled.map((k) => labels[k] || k).join('、'))
      } else if (candidate) message.info('已保留当前填写内容，请查看解析结果')
      else message.info('未识别到可回填字段，请查看解析结果')
    } catch (error) {
      message.error((error as Error).message || 'AI 解析失败，请稍后重试')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div id="intake-original" className="intake-panel" hidden={!expanded}>
      <Form.Item name="originalContent" label={labels.originalContent}>
        <Control k="originalContent" autoSize={{ minRows: 5, maxRows: 10 }} />
      </Form.Item>
      <div className="intake-ai-bar">
        <Tooltip title={reason}>
          <span>
            <Button
              icon={<Sparkles size={15} />}
              disabled={!!reason || busy}
              loading={busy}
              onClick={analyze}
            >
              开始AI解析
            </Button>
          </span>
        </Tooltip>
        <span className="muted intake-ai-hint">解析后自动填入空白字段，不覆盖已填内容</span>
      </div>
      {result && <Business data={result} />}
    </div>
  )
}

function NewRequirementProgress({ expanded }: { expanded: boolean }) {
  return (
    <div id="intake-progress" className="intake-panel" hidden={!expanded}>
      <div role="group" aria-labelledby="intake-progress-title">
        <h3 id="intake-progress-title">已有进展</h3>
        <div className="fields">
          <IntakeDate
            name="initialProgressDate"
            label="进展日期"
            allowClear={false}
            disabledDate={(current) => current.startOf('day').isAfter(dayjs(), 'day')}
          />
        </div>
        <Form.Item name="initialProgressContent" label="进展内容">
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={12000}
            placeholder="已确认的结论或成果，填写后进入跟进中"
          />
        </Form.Item>
      </div>
    </div>
  )
}

function NewRequirementReminder({ expanded }: { expanded: boolean }) {
  const form = Form.useFormInstance()
  const quick = [
    ['今天', day()],
    ['明天', shift(1)],
    [
      '下周一',
      dayjs()
        .add((8 - dayjs().day()) % 7 || 7, 'day')
        .format('YYYY-MM-DD'),
    ],
  ]
  return (
    <div id="intake-reminder" className="intake-panel" hidden={!expanded}>
      <div role="group" aria-labelledby="intake-reminder-title">
        <h3 id="intake-reminder-title">提醒我</h3>
        <Form.Item name="nextStep" label="下一步内容">
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={12000}
            placeholder="下一步行动（选填）"
          />
        </Form.Item>
        <IntakeDate name="nextFollowUpAt" label="下次跟进时间" />
        <div className="intake-quick" role="group" aria-label="快捷下次跟进时间">
          {quick.map(([text, value]) => (
            <Button key={text} size="small" onClick={() => form.setFieldValue('nextFollowUpAt', value)}>
              {text}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}

function NewRequirementDetails({ expanded }: { expanded: boolean }) {
  const { me } = useApp()
  // 折叠时保持字段挂载，保存时仍能提交已填写的选填项。
  return (
    <div id="intake-details" className="intake-panel" hidden={!expanded}>
      <div role="group" aria-labelledby="intake-info">
        <h3 id="intake-info">需求信息</h3>
        <div className="fields">
          {['type', 'priority', 'expectedOnlineDate', 'tagIds'].map((name) => (
            <IntakeField key={name} name={name} />
          ))}
        </div>
      </div>
      {me.manager && (
        <div role="group" aria-labelledby="intake-plan">
          <h3 id="intake-plan">跟进安排</h3>
          <div className="fields">
            {['ownerId', 'collaboratorIds', 'risk'].map((name) => (
              <IntakeField key={name} name={name} />
            ))}
          </div>
          <Form.Item name="riskDesc" label={labels.riskDesc}>
            <Control
              k="riskDesc"
              placeholder="说明可能影响推进的因素"
              autoSize={{ minRows: 2, maxRows: 8 }}
            />
          </Form.Item>
        </div>
      )}
      <div role="group" aria-labelledby="intake-notes">
        <h3 id="intake-notes">补充说明</h3>
        <Fields keys={['description', 'goal', 'remark']} />
      </div>
    </div>
  )
}

function EditRequirementFields({ r }: { r: Row }) {
  const keys = [
    'title*',
    ...(r.canManage || !r.domainId ? ['domainId'] : []),
    'type',
    'priority',
    'expectedOnlineDate',
    ...(r.canManage ? ['submitterId'] : []),
    'submitterName',
    ...(r.canManage
      ? [
          'ownerId',
          ...(r.canPlan ? ['nextFollowUpAt', 'collaboratorIds'] : []),
          'stakeholderIds',
          'risk',
          'workload',
          'riskDesc',
          'evaluationSummary',
        ]
      : []),
    'tagIds',
    'description',
    'goal',
    'remark',
  ]
  return (
    <>
      {r.canManage && [r.risk, r.workload, r.evaluationSummary, r.riskDesc].some((v) => v != null) && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          message="变更板块将把现有内部评估归入历史，新板块需重新评估。"
        />
      )}
      <p className="muted">修改需求提出人不影响提报账号和已同步的进展。</p>
      <Fields keys={keys} />
    </>
  )
}

type IntakePanel = 'original' | 'progress' | 'reminder' | 'details'
export function Editor({ r, close }: { r: Row; close: () => void }) {
  const m = useApp(),
    { message } = App.useApp(),
    [form] = Form.useForm(),
    [panels, setPanels] = useState<Record<IntakePanel, boolean>>({
      original: false,
      progress: false,
      reminder: false,
      details: false,
    }),
    [busy, wait] = useState(false),
    [files, setFiles] = useState<UploadFile[]>([])
  const [key] = useState(newUuid)
  const initial: Row = r.id
    ? {
        ...r,
        tagIds: r.tags?.map((t: Row) => t.id),
        collaboratorIds: r.participants
          ?.filter((p: Row) => p.kind === 'collaborator')
          .map((p: Row) => p.userId),
        stakeholderIds: r.participants
          ?.filter((p: Row) => p.kind === 'stakeholder')
          .map((p: Row) => p.userId),
      }
    : {
        priority: 'P2',
        submitterName: m.me.name,
        initialProgressDate: day(),
        ...(m.me.manager ? { submitterId: m.me.id } : {}),
      }
  const togglePanel = (panel: IntakePanel) => setPanels((open) => ({ ...open, [panel]: !open[panel] }))
  const slot = (panel: IntakePanel, label: string, Icon: typeof Sparkles) => (
    <button
      key={panel}
      type="button"
      className="intake-slot"
      aria-expanded={panels[panel]}
      aria-controls={'intake-' + panel}
      onClick={() => togglePanel(panel)}
    >
      <Icon size={16} aria-hidden />
      {label}
      <span>选填</span>
      <ChevronDown size={16} aria-hidden />
    </button>
  )
  async function save(values: Row) {
    wait(true)
    try {
      const data: Row = {}
      for (const [k, v] of Object.entries(values)) {
        if (!r.id && (k === 'initialProgressContent' || k === 'initialProgressDate')) continue
        if (r.id && JSON.stringify(initial[k]) === JSON.stringify(v)) continue
        if (!r.id && (v == null || v === '')) continue
        if (!r.id && typeof v === 'string' && (k === 'originalContent' || k === 'nextStep') && !v.trim())
          continue
        data[k] = v == null || v === '' ? (k.endsWith('Ids') ? [] : null) : v
      }
      if (!r.id) {
        const content = String(values.initialProgressContent ?? '').trim()
        if (content)
          data.initialProgress = {
            content,
            ...(values.initialProgressDate ? { occurredOn: values.initialProgressDate } : {}),
          }
      }
      if (data.submitterId !== undefined || data.submitterName !== undefined)
        data.submitterName = values.submitterName?.trim() || (r.id ? null : undefined)
      if (r.id && !Object.keys(data).length) {
        close()
        return
      }
      const saved = r.id ? await api.update(r.id, r.version, data) : await api.create(data as any, key)
      close()
      let failed = 0
      for (const f of files) {
        try {
          if (!f.originFileObj) throw new Error('无法读取附件')
          await api.upload(saved.id, saved.version, f.originFileObj)
          saved.version++
        } catch {
          failed++
        }
      }
      if (failed) message.warning('需求已保存，有 ' + failed + ' 个附件请在详情中重新上传')
      else if (!r.id && saved.analysisSkipped && m.ai?.disabledReason !== 'AI 分析未启用')
        message.info('已入池，已跳过分析 · ' + saved.analysisSkipped)
      else message.success(r.id ? '已保存修改' : '已入池 · ' + saved.reqNo)
      await refresh()
      if (!r.id) m.open(saved.id)
    } catch (error) {
      if (!r.id && error instanceof Error && error.message.includes('负责人')) {
        setPanels((open) => ({ ...open, details: true }))
        form.setFields([{ name: 'ownerId', errors: [error.message] }])
        requestAnimationFrame(() => form.scrollToField('ownerId', { block: 'center' }))
      }
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      open
      title={
        r.id ? (
          '编辑需求'
        ) : (
          <span className="intake-title">
            <FilePlus2 size={19} aria-hidden />
            新增需求
          </span>
        )
      }
      width={r.id ? 700 : 780}
      centered={!r.id}
      className={r.id ? 'rs-modal' : 'intake-modal rs-modal'}
      confirmLoading={busy}
      onCancel={close}
      okText={r.id ? '保存修改' : '保存入池'}
      onOk={() => form.submit()}
      footer={
        r.id
          ? undefined
          : (_, { CancelBtn, OkBtn }) => (
              <div className="intake-actions">
                <Upload
                  multiple
                  disabled={busy}
                  beforeUpload={() => false}
                  fileList={files}
                  onChange={(v) => setFiles(v.fileList)}
                >
                  <Button icon={<Paperclip size={15} />} disabled={busy}>
                    添加附件
                  </Button>
                </Upload>
                <div>
                  <CancelBtn />
                  <OkBtn />
                </div>
              </div>
            )
      }
    >
      <Form
        form={form}
        layout="vertical"
        className={r.id ? 'mt-4' : undefined}
        initialValues={initial}
        onValuesChange={(changed) => {
          if ('submitterId' in changed)
            form.setFieldValue(
              'submitterName',
              m.users.find((u: Row) => u.id === changed.submitterId)?.name ?? '',
            )
        }}
        onFinish={save}
        scrollToFirstError
      >
        {r.id ? (
          <EditRequirementFields r={r} />
        ) : (
          <>
            <div className="intake-top">
              <div className="intake-slots intake-ai">{slot('original', 'AI整理', Sparkles)}</div>
              <NewRequirementOriginal expanded={panels.original} />
            </div>
            <NewRequirementTitle />
            <NewRequirementBasics />
            <div className="intake-slots intake-rest">
              {slot('progress', '已有进展', NotebookPen)}
              {slot('reminder', '提醒我', Bell)}
              {slot('details', '更多信息', SlidersHorizontal)}
            </div>
            <NewRequirementProgress expanded={panels.progress} />
            <NewRequirementReminder expanded={panels.reminder} />
            <NewRequirementDetails expanded={panels.details} />
          </>
        )}
      </Form>
    </Modal>
  )
}

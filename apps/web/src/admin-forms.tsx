import { useState } from 'react'
import { App, Button, ColorPicker, Form, Input, InputNumber, Modal, Popconfirm, Radio, Select, Switch } from 'antd'
import { CalendarClock, History, Link2, RotateCcw, ShieldCheck, Save } from 'lucide-react'
import type { Row } from '../../../packages/shared'
import { call, Control, options, refresh, useApp, useData } from './common'
import { colorFor, palette, StatusBadge } from './status'
import { CopyableText } from './admin-ui'

export const nouns: Record<string, string> = {
  users: '用户',
  tokens: '密钥',
  domains: '业务板块',
  tags: '标签',
  status: '状态',
  completion: '完成类型',
  type: '需求类型',
  priority: '优先级',
}

export function useAdminSave() {
  const { modal, message } = App.useApp()
  return async (resource: string, data: Row) => {
    const result = await call('admin/' + resource, data)
    if (result.token)
      modal.info({
        title: '密钥已生成',
        icon: <ShieldCheck className="key-icon" size={24} />,
        okText: '我已妥善保存',
        width: 550,
        content: (
          <>
            <p>离开后无法再次查看完整密钥，请立即复制并安全保存。</p>
            <div className="key-result">
              <CopyableText text={result.token} />
            </div>
          </>
        ),
      })
    else message.success('保存成功')
    await refresh()
  }
}
export function ColorPreview({
  code,
  name,
  value,
  onChange,
}: {
  code: string
  name: string
  value?: string | null
  onChange?: (hex: string | null) => void
}) {
  const hex = colorFor(code, value ?? undefined)
  return (
    <div className="color-tools">
      <ColorPicker
        value={hex}
        disabledAlpha
        format="hex"
        showText
        presets={[{ label: '常用颜色', colors: Object.values(palette) }]}
        onChange={(color) => onChange?.(color.toHexString())}
      />
      <Button type="link" size="small" disabled={!value} onClick={() => onChange?.(null)}>
        恢复默认
      </Button>
      <div className="color-sample">
        预览{' '}
        <StatusBadge code={code} color={hex} dot={!/^P[0-3]$/.test(code)}>
          {/^P[0-3]$/.test(code) ? code + ' ' : ''}
          {name || '未命名'}
        </StatusBadge>
      </div>
    </div>
  )
}
function Authorization({ token }: { token: boolean }) {
  const m = useApp()
  const global = Form.useWatch('global')
  const roles = Form.useWatch('roles')
  const adminSelected =
    !token &&
    (roles || []).some((code: string) =>
      (m.roles || []).find((r: Row) => r.code === code)?.permissions?.includes('admin'),
    )
  const all = global || adminSelected
  return (
    <>
      <h4>权限配置</h4>
      {token ? (
        <Form.Item name="scopes" label="接口权限" rules={[{ required: true, message: '请选择接口权限' }]}>
          <Control k="scopes" />
        </Form.Item>
      ) : (
        <Form.Item name="roles" label="角色" rules={[{ required: true, message: '请选择角色' }]}>
          <Control k="roles" />
        </Form.Item>
      )}
      <div className="switch-line">
        <label htmlFor="global">全部板块及未分类</label>
        {adminSelected ? (
          <span className="muted">所选角色包含系统管理权限，默认拥有全部板块权限</span>
        ) : (
          <Form.Item name="global" valuePropName="checked" noStyle>
            <Switch />
          </Form.Item>
        )}
      </div>
      {!all && (
        <Form.Item
          label="授权板块"
          name="domains"
          rules={[{ required: token, message: '请选择板块或开启全部板块权限' }]}
        >
          <Control k="domains" />
        </Form.Item>
      )}
    </>
  )
}
function IdentityBindings({ row }: { row: Row }) {
  const { message } = App.useApp()
  const [items, setItems] = useState<Row[]>(row.identities || [])
  const [providerId, setProviderId] = useState<string>()
  const [subject, setSubject] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const providers = useData('admin/auth-providers')
  const list: Row[] = providers.data?.providers || []
  const nameOf = (id: string) => list.find((p) => p.id === id)?.name || '登录方式 #' + id
  async function bind() {
    if (!providerId || !subject.trim()) return
    setBusy(true)
    try {
      await call('admin/auth-identity', {
        userId: row.id,
        providerId,
        subject: subject.trim(),
        email: email.trim() || undefined,
      })
      const next = {
        id: providerId,
        providerId,
        subject: subject.trim(),
        email: email.trim() || null,
      }
      setItems((old) => [...old.filter((i) => i.providerId !== providerId), next])
      setSubject('')
      setEmail('')
      message.success('已保存外部身份绑定')
      await refresh()
    } catch {
    } finally {
      setBusy(false)
    }
  }
  async function unbind(id: string) {
    setBusy(true)
    try {
      await call('admin/auth-identity', { userId: row.id, providerId: id, remove: true })
      setItems((old) => old.filter((i) => i.providerId !== id))
      message.success('已解除绑定')
      await refresh()
    } catch {
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="identity-bind">
      <h4>
        <Link2 size={15} />
        外部身份绑定
      </h4>
      <p className="muted">预先绑定后，该用户可通过对应外部登录方式进入系统。</p>
      {items.length ? (
        <div className="identity-list">
          {items.map((i) => (
            <div className="identity-row" key={i.providerId}>
              <div>
                <strong>{nameOf(i.providerId)}</strong>
                <small>
                  {i.subject}
                  {i.email ? ' · ' + i.email : ''}
                </small>
              </div>
              <Popconfirm title="确认解除该外部身份绑定？" onConfirm={() => unbind(i.providerId)}>
                <Button size="small" type="text" danger disabled={busy}>
                  解绑
                </Button>
              </Popconfirm>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">尚未绑定外部身份</p>
      )}
      <div className="identity-add">
        <Select
          placeholder="登录方式"
          value={providerId}
          onChange={setProviderId}
          disabled={!list.length}
          options={list.map((p) => ({ value: p.id, label: p.name }))}
          notFoundContent={providers.isError ? '加载登录方式失败' : '请先在「登录方式」中配置'}
        />
        <Input
          placeholder="外部用户唯一标识（sub）"
          value={subject}
          maxLength={191}
          onChange={(e) => setSubject(e.target.value)}
        />
        <Input
          placeholder="邮箱（可选）"
          value={email}
          maxLength={191}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="primary" loading={busy} disabled={!providerId || !subject.trim()} onClick={bind}>
          绑定
        </Button>
      </div>
    </div>
  )
}
type BatchOperation = 'add' | 'remove' | 'replace'
const batchHints: Record<BatchOperation, string> = {
  add: '在选中用户现有角色基础上增加所选角色，不改变原有角色。',
  remove: '从选中用户现有角色中移除所选角色，至少保留一个角色。',
  replace: '将选中用户的现有角色整体替换为所选角色。',
}
export function BatchRoles({
  rows,
  close,
  done,
}: {
  rows: Row[]
  close: () => void
  done: () => void
}) {
  const m = useApp(),
    { message } = App.useApp()
  const [operation, setOperation] = useState<BatchOperation>('add'),
    [roles, setRoles] = useState<string[]>([]),
    [busy, setBusy] = useState(false)
  const currentCodes = new Set(
    rows.flatMap((row) => [...(row.roles || []), ...(row.inactiveRoles || [])]),
  )
  const roleOptions =
    operation === 'remove'
      ? (m.roles || [])
          .filter((role: Row) => currentCodes.has(role.code))
          .map((role: Row) => ({
            value: role.code,
            label: role.name + (role.active ? '' : '（已停用）'),
          }))
      : options(m, 'roles') || []
  const submit = async () => {
    if (!roles.length || !rows.length || busy) return
    setBusy(true)
    try {
      const result = await call('admin/users/batch-roles', {
        ids: rows.map((row) => String(row.id)),
        operation,
        roles,
      })
      message.success(`已调整 ${result.updated} 人，${result.skipped} 人无需变更`)
      await refresh()
      done()
    } catch {
      // 接口层已提示具体错误，保留弹窗与选择供重试。
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      width={520}
      className="admin-modal"
      title="批量调整角色"
      onCancel={close}
      onOk={submit}
      okText="确认调整"
      cancelText="取消"
      confirmLoading={busy}
      okButtonProps={{ disabled: !roles.length || !rows.length }}
      cancelButtonProps={{ disabled: busy }}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy}
    >
      <div className="batch-roles">
        <p className="batch-summary">
          已选择 <b>{rows.length}</b> 位用户
        </p>
        <div className="batch-field">
          <span className="batch-label">调整方式</span>
          <Radio.Group
            aria-label="调整方式"
            optionType="button"
            buttonStyle="solid"
            value={operation}
            onChange={(e) => {
              setOperation(e.target.value as BatchOperation)
              setRoles([])
            }}
            options={[
              { label: '追加', value: 'add' },
              { label: '移除', value: 'remove' },
              { label: '替换', value: 'replace' },
            ]}
          />
          <p className="batch-hint">{batchHints[operation]}</p>
        </div>
        <div className="batch-field">
          <span className="batch-label">选择角色</span>
          <Select
            mode="multiple"
            aria-label="选择角色"
            showSearch
            optionFilterProp="label"
            placeholder={operation === 'remove' ? '选择要移除的角色' : '选择角色'}
            value={roles}
            onChange={setRoles}
            options={roleOptions}
            notFoundContent={operation === 'remove' && !roleOptions.length ? '所选用户暂无角色' : '暂无可选角色'}
          />
          <p className="batch-tip">
            调整后每个用户至少保留一个角色。
            {operation === 'remove' ? '已停用的角色也可以移除。' : '仅可选择启用中的角色。'}
          </p>
        </div>
      </div>
    </Modal>
  )
}
export function AdminEditor({ kind, row, close }: { kind: string; row: Row; close: () => void }) {
  const [form] = Form.useForm(),
    [busy, setBusy] = useState(false)
  const m = useApp()
  const name = Form.useWatch('name', form)
  const editing = !!row.id,
    user = kind === 'users',
    token = kind === 'tokens',
    dict = ['priority', 'status', 'type', 'completion'].includes(kind)
  const defaultRole =
    (m.roles || []).find((r: Row) => r.active && r.code === 'SUBMITTER') ||
    (m.roles || []).find((r: Row) => r.active && !r.permissions?.includes('admin')) ||
    (m.roles || []).find((r: Row) => r.active)
  const save = useAdminSave()
  const submit = async (values: Row) => {
    setBusy(true)
    try {
      // 全局权限下隐藏的字段仍保留原授权，便于取消全局权限后恢复。
      if (user || token) {
        values.domains = form.getFieldValue('domains') ?? []
        values.global = !!form.getFieldValue('global')
      }
      await save(dict ? 'dict' : kind, { ...values, id: row.id, ...(kind === 'completion' ? { kind } : {}) })
      close()
    } catch {
      // 接口层已提示具体错误，保留表单供修正。
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      width={user ? 680 : 560}
      className="admin-modal"
      title={(editing ? '编辑' : '新增') + nouns[kind]}
      onCancel={close}
      onOk={() => form.submit()}
      okText={editing ? '保存修改' : '确认新增'}
      confirmLoading={busy}
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={{
          active: true,
          roles: defaultRole ? [defaultRole.code] : [],
          sort: 0,
          ...row,
          ...(user ? { email: row.email || '' } : {}),
        }}
        onFinish={submit}
      >
        {(user || token) && <h4>基础信息</h4>}
        <div className={user || token || dict ? 'admin-pair' : ''}>
          <Form.Item
            name="name"
            label={user ? '姓名' : nouns[kind] + '名称'}
            rules={[{ required: true, whitespace: true, message: '请填写名称' }]}
          >
            <Input maxLength={180} placeholder={user ? '请输入姓名' : '请输入' + nouns[kind] + '名称'} />
          </Form.Item>
          {user && (
            <Form.Item
              name="username"
              label="登录账号"
              rules={[{ required: true, whitespace: true, message: '请填写账号' }]}
            >
              <Input maxLength={180} autoComplete="off" disabled={editing} placeholder="请输入登录账号" />
            </Form.Item>
          )}
          {token && (
            <Form.Item
              name="expiresAt"
              label="过期日期"
              rules={[
                { required: true, message: '请选择过期日期' },
                {
                  validator: (_, v) =>
                    !v || Date.parse(v) > Date.now()
                      ? Promise.resolve()
                      : Promise.reject(new Error('请选择未来日期')),
                },
              ]}
            >
              <Input type="date" />
            </Form.Item>
          )}
          {dict && (
            <Form.Item
              name="sort"
              label="排序"
              rules={[
                { required: true, message: '请输入排序' },
                { type: 'integer', message: '请输入整数' },
              ]}
            >
              <InputNumber min={0} className="w-full" />
            </Form.Item>
          )}
        </div>
        {user && (
          <>
            <Form.Item
              name="email"
              label="邮箱"
              rules={[{ type: 'email', message: '请输入正确的邮箱地址' }]}
              extra="用于外部登录按已验证邮箱匹配账号，可留空。"
            >
              <Input maxLength={191} autoComplete="off" placeholder="name@example.com" />
            </Form.Item>
            <Form.Item
              name="password"
              label={editing ? '重置密码' : '初始密码'}
              rules={[{ required: !editing, min: 12, max: 64, message: '请输入 12 至 64 位密码' }]}
            >
              <Input.Password
                autoComplete="new-password"
                placeholder={
                  editing
                    ? row.hasPassword === false
                      ? '留空保持无本地密码'
                      : '留空保留原密码'
                    : '请输入 12 至 64 位密码'
                }
              />
            </Form.Item>
            {editing && <IdentityBindings row={row} />}
          </>
        )}
        {(user || token) && <Authorization token={token} />}
        {dict && (
          <Form.Item name="color" label="显示颜色">
            <ColorPreview code={row.code || 'type'} name={name} />
          </Form.Item>
        )}
        {kind === 'completion' && (
          <div className="switch-line">
            <label htmlFor="delivery">计入实际交付</label>
            <Form.Item name="delivery" valuePropName="checked" noStyle>
              <Switch />
            </Form.Item>
          </div>
        )}
        {!token && !['priority', 'status'].includes(kind) && (
          <div className="switch-line">
            <label htmlFor="active">启用{nouns[kind]}</label>
            <Form.Item name="active" valuePropName="checked" noStyle>
              <Switch checkedChildren="启用" unCheckedChildren="停用" />
            </Form.Item>
          </div>
        )}
      </Form>
    </Modal>
  )
}

const settings = [
  {
    key: 'soon',
    title: '即将到期提醒',
    Icon: CalendarClock,
    hint: '优先使用计划上线日期，尚未排期时使用期望上线日期。',
    preview: (n: number) => '距离交付日期不超过 ' + n + ' 天（含当天）时，列入「即将到期」。',
  },
  {
    key: 'stale',
    title: '长期未跟进提醒',
    Icon: History,
    hint: '从创建日期或最近一次人工跟进开始计算，Agent 回写不重置时间。',
    preview: (n: number) => '连续 ' + n + ' 天没有人工跟进时，列入「长期未跟进」。',
  },
]
export function ReminderSettings() {
  const { config } = useApp(),
    [form] = Form.useForm(),
    [busy, set] = useState(false),
    save = useAdminSave()
  const values = Form.useWatch([], form) ?? config
  const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 365
  const changed = settings.some(({ key }) => config[key] !== values[key])
  return (
    <Form
      className="panel reminder-settings"
      form={form}
      initialValues={config}
      onFinish={async (v) => {
        set(true)
        try {
          await save('config', v)
        } catch {
        } finally {
          set(false)
        }
      }}
    >
      {settings.map(({ key, title, Icon, hint, preview }) => (
        <div className="setting" key={key}>
          <div className="admin-symbol">
            <Icon size={19} />
          </div>
          <div>
            <h3>{title}</h3>
            <p>{hint}</p>
            <div className="rule-preview" aria-live="polite">
              {valid(values[key]) ? preview(values[key]) : '请输入 1 至 365 的整数。'}
            </div>
          </div>
          <Form.Item
            name={key}
            rules={[{ required: true, type: 'integer', min: 1, max: 365, message: '请输入 1 至 365 的整数' }]}
          >
            <InputNumber aria-label={title} addonAfter="天" min={1} max={365} />
          </Form.Item>
        </div>
      ))}
      <div className="settings-actions">
        <Button icon={<RotateCcw size={15} />} onClick={() => form.setFieldsValue({ soon: 3, stale: 7 })}>
          恢复默认值
        </Button>
        <Button
          type="primary"
          htmlType="submit"
          icon={<Save size={15} />}
          loading={busy}
          disabled={!changed || !settings.every(({ key }) => valid(values[key]))}
        >
          保存设置
        </Button>
      </div>
    </Form>
  )
}

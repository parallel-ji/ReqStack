import { useState } from 'react'
import { App, Button, Form, Input, InputNumber, Modal, Select, Switch } from 'antd'
import { LogIn, Pencil, Plus, PlugZap, ShieldCheck } from 'lucide-react'
import type { Row } from '../../../packages/shared'
import { Async, call, refresh, useApp, useData } from './common'
import { CopyableText, PageHeader } from './admin-ui'
import './ai.css'
import './admin.css'

const splitList = (v: unknown) =>
  typeof v === 'string'
    ? v
        .split(/[\s,，]+/)
        .map((x) => x.trim())
        .filter(Boolean)
    : Array.isArray(v)
      ? v
      : []

function buildConfig(type: string, v: Row, fallbackRole?: string) {
  const config: Row = {
    clientId: String(v.clientId || '').trim(),
    scopes: splitList(v.scopes),
    clientAuth: v.clientAuth || 'basic',
    claimMapping: {
      subject: String(v.claimSubject || 'sub').trim(),
      name: String(v.claimName || 'name').trim(),
      email: String(v.claimEmail || 'email').trim(),
      username: String(v.claimUsername || 'preferred_username').trim(),
    },
    provisioning: {
      mode: v.mode || 'bind',
      defaultRoles: v.defaultRoles?.length ? v.defaultRoles : fallbackRole ? [fallbackRole] : [],
      defaultDomains: v.defaultDomains || [],
      allowedEmailDomains: splitList(v.allowedEmailDomains),
      allowUnverifiedEmail: !!v.allowUnverifiedEmail,
    },
  }
  if (v.buttonLabel?.trim()) config.buttonLabel = v.buttonLabel.trim()
  const put = (key: string) => {
    if (v[key]?.trim()) config[key] = v[key].trim()
  }
  if (type === 'OIDC') {
    put('issuer')
    put('authorizationEndpoint')
    put('tokenEndpoint')
    put('jwksUri')
    put('userinfoEndpoint')
    put('endSessionEndpoint')
  } else {
    config.userinfoAuth = v.userinfoAuth || 'bearer'
    put('authorizationEndpoint')
    put('tokenEndpoint')
    put('userinfoEndpoint')
  }
  return config
}

function ProviderModal({ provider, types, close }: { provider?: Row; types: string[]; close: () => void }) {
  const { message } = App.useApp()
  const m = useApp()
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const typeOf = (p?: Row) => p?.type || 'OIDC'
  const type = Form.useWatch('type', form) ?? typeOf(provider)
  const mode = Form.useWatch('mode', form) ?? provider?.config?.provisioning?.mode ?? 'bind'
  const c = provider?.config || {}
  const roleOptions = (m.roles || [])
    .filter((r: Row) => r.active && !r.permissions?.includes('admin'))
    .map((r: Row) => ({ value: r.code, label: r.name }))
  const defaultRole =
    roleOptions.find((r: { value: string }) => r.value === 'SUBMITTER')?.value ||
    roleOptions[0]?.value
  const initialValues = {
    type: typeOf(provider),
    name: provider?.name || '',
    enabled: provider?.enabled ?? true,
    sort: provider?.sort ?? 0,
    buttonLabel: c.buttonLabel || '',
    clientId: c.clientId || '',
    clientAuth: c.clientAuth || 'basic',
    userinfoAuth: c.userinfoAuth || 'bearer',
    scopes: (c.scopes || []).join(' '),
    issuer: c.issuer || '',
    authorizationEndpoint: c.authorizationEndpoint || '',
    tokenEndpoint: c.tokenEndpoint || '',
    jwksUri: c.jwksUri || '',
    userinfoEndpoint: c.userinfoEndpoint || '',
    endSessionEndpoint: c.endSessionEndpoint || '',
    claimSubject: c.claimMapping?.subject || 'sub',
    claimName: c.claimMapping?.name || 'name',
    claimEmail: c.claimMapping?.email || 'email',
    claimUsername: c.claimMapping?.username || 'preferred_username',
    mode: c.provisioning?.mode || 'bind',
    defaultRoles: c.provisioning?.defaultRoles?.length
      ? c.provisioning.defaultRoles
      : defaultRole
        ? [defaultRole]
        : [],
    defaultDomains: c.provisioning?.defaultDomains || [],
    allowedEmailDomains: (c.provisioning?.allowedEmailDomains || []).join(', '),
    allowUnverifiedEmail: c.provisioning?.allowUnverifiedEmail || false,
    secret: '',
    clearSecret: false,
  }
  async function submit(values: Row) {
    setBusy(true)
    try {
      const payload: Row = {
        id: provider?.id,
        type: values.type,
        name: values.name,
        enabled: !!values.enabled,
        sort: values.sort ?? 0,
        config: buildConfig(values.type, values, defaultRole),
      }
      if (values.secret?.trim()) payload.secret = values.secret.trim()
      if (provider && values.clearSecret) payload.clearSecret = true
      await call('admin/auth-providers', payload)
      message.success('保存成功')
      await refresh()
      close()
    } catch {
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      width={680}
      className="admin-modal"
      title={provider ? '编辑登录方式' : '新增登录方式'}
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
          if (provider) return
          if (changed.type && !form.getFieldValue('name')) {
            form.setFieldValue('name', changed.type === 'OIDC' ? '企业 OIDC' : '企业 OAuth2')
          }
        }}
      >
        <div className="admin-pair">
          <Form.Item
            name="type"
            label="登录方式类型"
            rules={[{ required: true, message: '请选择登录方式类型' }]}
          >
            <Select
              disabled={!!provider}
              options={types.map((t) => ({
                value: t,
                label: t === 'OIDC' ? 'OIDC 标准登录' : 'OAuth2 标准登录',
              }))}
            />
          </Form.Item>
          <Form.Item
            name="name"
            label="显示名称"
            rules={[{ required: true, whitespace: true, message: '请填写显示名称' }]}
          >
            <Input maxLength={100} placeholder="例如：企业统一登录" />
          </Form.Item>
        </div>
        <div className="admin-pair">
          <Form.Item name="buttonLabel" label="登录按钮文字">
            <Input maxLength={40} placeholder="留空使用显示名称" />
          </Form.Item>
          <Form.Item name="sort" label="排序">
            <InputNumber style={{ width: '100%' }} min={-1000} max={1000} />
          </Form.Item>
        </div>
        <Form.Item
          name="clientId"
          label="Client ID"
          rules={[{ required: true, whitespace: true, message: '请填写 Client ID' }]}
        >
          <Input maxLength={191} placeholder="身份提供方分配的应用标识" />
        </Form.Item>
        <div className="admin-pair">
          <Form.Item name="clientAuth" label="客户端认证方式">
            <Select
              options={[
                { value: 'basic', label: 'client_secret_basic' },
                { value: 'post', label: 'client_secret_post' },
              ]}
            />
          </Form.Item>
          <Form.Item
            label="Client Secret"
            name="secret"
            extra={provider?.secretConfigured ? '已保存密钥，留空保持不变。' : '公开客户端可留空。'}
          >
            <Input.Password autoComplete="new-password" placeholder="输入客户端密钥" />
          </Form.Item>
        </div>
        {provider?.secretConfigured && (
          <div className="switch-line">
            <label htmlFor="clearSecret">清除已保存的客户端密钥</label>
            <Form.Item name="clearSecret" valuePropName="checked" noStyle>
              <Switch id="clearSecret" />
            </Form.Item>
          </div>
        )}
        <h4>端点与协议</h4>
        {type === 'OIDC' ? (
          <>
            <Form.Item
              name="issuer"
              label="Issuer"
              rules={[{ required: true, whitespace: true, message: '请填写 Issuer' }]}
              extra="未填写手工端点时自动从 Issuer 发现元数据。"
            >
              <Input placeholder="https://idp.example.com" />
            </Form.Item>
            <div className="admin-pair">
              <Form.Item name="authorizationEndpoint" label="授权端点（可选）">
                <Input placeholder="https://idp.example.com/authorize" />
              </Form.Item>
              <Form.Item name="tokenEndpoint" label="Token 端点（可选）">
                <Input placeholder="https://idp.example.com/token" />
              </Form.Item>
            </div>
            <div className="admin-pair">
              <Form.Item name="jwksUri" label="JWKS 地址（可选）">
                <Input placeholder="https://idp.example.com/jwks" />
              </Form.Item>
              <Form.Item name="userinfoEndpoint" label="用户信息端点（可选）">
                <Input placeholder="https://idp.example.com/userinfo" />
              </Form.Item>
            </div>
            <Form.Item name="endSessionEndpoint" label="注销端点（可选）">
              <Input placeholder="https://idp.example.com/logout" />
            </Form.Item>
          </>
        ) : (
          <>
            <Form.Item
              name="authorizationEndpoint"
              label="授权端点"
              rules={[{ required: true, whitespace: true, message: '请填写授权端点' }]}
            >
              <Input placeholder="https://idp.example.com/authorize" />
            </Form.Item>
            <div className="admin-pair">
              <Form.Item
                name="tokenEndpoint"
                label="Token 端点"
                rules={[{ required: true, whitespace: true, message: '请填写 Token 端点' }]}
              >
                <Input placeholder="https://idp.example.com/token" />
              </Form.Item>
              <Form.Item
                name="userinfoEndpoint"
                label="用户信息端点"
                rules={[{ required: true, whitespace: true, message: '请填写用户信息端点' }]}
              >
                <Input placeholder="https://idp.example.com/userinfo" />
              </Form.Item>
            </div>
            <Form.Item
              name="userinfoAuth"
              label="用户信息认证方式"
              extra="标准 OAuth2 使用 Authorization: Bearer；部分自建 SSO 使用 x-auth-token 请求头。"
            >
              <Select
                options={[
                  { value: 'bearer', label: 'Bearer Token（标准）' },
                  { value: 'x-auth-token', label: 'x-auth-token 请求头' },
                ]}
              />
            </Form.Item>
          </>
        )}
        <Form.Item
          name="scopes"
          label="Scopes"
          extra="以空格或逗号分隔；OIDC 留空时默认 openid profile email。"
        >
          <Input placeholder={type === 'OIDC' ? 'openid profile email' : 'profile email'} />
        </Form.Item>
        <h4>身份字段映射</h4>
        <p className="muted">支持点路径；用户信息在 dataMap 内时填写 dataMap.id 等。</p>
        <div className="admin-pair">
          <Form.Item name="claimSubject" label="用户唯一标识字段" rules={[{ required: true }]}>
            <Input placeholder="sub" />
          </Form.Item>
          <Form.Item name="claimName" label="姓名字段" rules={[{ required: true }]}>
            <Input placeholder="name" />
          </Form.Item>
        </div>
        <div className="admin-pair">
          <Form.Item name="claimEmail" label="邮箱字段" rules={[{ required: true }]}>
            <Input placeholder="email" />
          </Form.Item>
          <Form.Item name="claimUsername" label="用户名字段" rules={[{ required: true }]}>
            <Input placeholder="preferred_username" />
          </Form.Item>
        </div>
        <h4>账号绑定与开通</h4>
        <Form.Item name="mode" label="未绑定账号的处理方式">
          <Select
            options={[
              { value: 'bind', label: '仅允许已绑定账号登录（推荐）' },
              { value: 'auto', label: '自动创建新账号' },
            ]}
          />
        </Form.Item>
        <Form.Item name="allowedEmailDomains" label="允许登录的邮箱域" extra="逗号分隔，留空不限制。">
          <Input placeholder="example.com, corp.example.com" />
        </Form.Item>
        <div className="switch-line">
          <label htmlFor="allowUnverifiedEmail">允许未验证邮箱匹配本地账号</label>
          <Form.Item name="allowUnverifiedEmail" valuePropName="checked" noStyle>
            <Switch id="allowUnverifiedEmail" />
          </Form.Item>
        </div>
        {mode === 'auto' && (
          <>
            <Form.Item
              name="defaultRoles"
              label="自动开通的默认角色"
              rules={[{ required: mode === 'auto', message: '请选择默认角色' }]}
              extra={
                roleOptions.length
                  ? '仅可分配启用且不含系统管理权限的角色。'
                  : '暂无可选角色，请先在「角色管理」中启用不含系统管理权限的角色。'
              }
            >
              <Select
                mode="multiple"
                options={roleOptions}
                placeholder={roleOptions.length ? '选择默认角色' : '暂无可选角色'}
              />
            </Form.Item>
            <Form.Item name="defaultDomains" label="自动开通的默认业务板块">
              <Select
                mode="multiple"
                allowClear
                placeholder="选择业务板块"
                options={m.domains
                  .filter((d: Row) => d.active)
                  .map((d: Row) => ({ value: d.id, label: d.name }))}
              />
            </Form.Item>
          </>
        )}
        <div className="switch-line">
          <label htmlFor="enabled">启用此登录方式</label>
          <Form.Item name="enabled" valuePropName="checked" noStyle>
            <Switch id="enabled" checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  )
}

function ProviderCard({ provider, onEdit }: { provider: Row; onEdit: () => void }) {
  const { message } = App.useApp()
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  async function toggle(enabled: boolean) {
    setSaving(true)
    try {
      await call('admin/auth-providers', {
        id: provider.id,
        type: provider.type,
        name: provider.name,
        enabled,
        sort: provider.sort ?? 0,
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
          <span className="status-pill">{provider.type === 'OIDC' ? 'OIDC' : 'OAuth2'}</span>
          <small>{provider.enabled ? '已启用' : '未启用'}</small>
        </div>
        <div className="login-provider-actions">
          <Switch
            aria-label={'启用 ' + provider.name}
            checked={provider.enabled}
            loading={saving}
            onChange={toggle}
          />
          <Button
            icon={<PlugZap size={15} />}
            loading={checking}
            onClick={async () => {
              setChecking(true)
              try {
                const result = await call('admin/auth-providers/' + provider.id + '/check', {})
                message.success(result.message || '连接检查通过')
              } catch {
              } finally {
                setChecking(false)
              }
            }}
          >
            检查
          </Button>
          <Button icon={<Pencil size={15} />} onClick={onEdit}>
            编辑
          </Button>
        </div>
      </div>
      <dl className="login-provider-meta">
        <div>
          <dt>按钮文字</dt>
          <dd>{provider.config?.buttonLabel || provider.name}</dd>
        </div>
        <div>
          <dt>Client ID</dt>
          <dd>{provider.config?.clientId || '—'}</dd>
        </div>
        <div>
          <dt>客户端密钥</dt>
          <dd>{provider.secretConfigured ? '已配置（加密保存）' : '未配置'}</dd>
        </div>
        <div>
          <dt>排序</dt>
          <dd>{provider.sort ?? 0}</dd>
        </div>
        <div className="wide">
          <dt>回调地址</dt>
          <dd>{provider.callbackUrl ? <CopyableText text={provider.callbackUrl} /> : '—'}</dd>
        </div>
      </dl>
    </article>
  )
}

function Config({ data }: { data: Row }) {
  const { message } = App.useApp()
  const settings = useData('admin/auth-settings')
  const [editing, edit] = useState<Row | null>(null)
  const [savingLocal, setLocalSaving] = useState(false)
  const providers: Row[] = data.providers || []
  const types: string[] = data.types || []
  const hasEnabled = providers.some((p) => p.enabled)
  return (
    <>
      <PageHeader page="login" title="登录方式">
        <Button icon={<Plus size={16} />} type="primary" onClick={() => edit({})}>
          新增登录方式
        </Button>
      </PageHeader>
      <div className="login-config">
        <div className="panel ai-config">
          <section>
            <h3>
              <ShieldCheck size={18} />
              本地账号登录
            </h3>
            <Async query={settings}>
              {(s) => (
                <>
                  <p className="muted">
                    系统内置账号与管理体系。默认启用；关闭前须至少启用一种外部登录方式。
                  </p>
                  <div className="ai-toggle">
                    <div>
                      <strong>允许账号密码登录</strong>
                      <small>
                        {hasEnabled ? '管理员仍可使用本地账号登录。' : '尚未启用外部登录方式，暂不能关闭。'}
                      </small>
                    </div>
                    <Switch
                      aria-label="允许账号密码登录"
                      checked={s.localEnabled !== false}
                      loading={savingLocal}
                      disabled={!hasEnabled && s.localEnabled !== false}
                      onChange={async (checked) => {
                        setLocalSaving(true)
                        try {
                          await call('admin/auth-settings', { localEnabled: checked })
                          message.success('已保存登录设置')
                          await refresh()
                        } catch {
                        } finally {
                          setLocalSaving(false)
                        }
                      }}
                    />
                  </div>
                </>
              )}
            </Async>
          </section>
        </div>
        <div className="panel ai-config">
          <section>
            <h3>
              <LogIn size={18} />
              外部登录方式
            </h3>
            {!data.secretsReady && (
              <p className="login-note">
                服务端尚未配置 SECRETS_KEY，暂时无法加密保存客户端密钥。公开客户端可正常使用。
              </p>
            )}
            {providers.length ? (
              <div className="login-provider-list">
                {providers.map((p) => (
                  <ProviderCard key={p.id} provider={p} onEdit={() => edit(p)} />
                ))}
              </div>
            ) : (
              <p className="muted">尚未配置 OAuth2 或 OIDC 外部登录方式。</p>
            )}
            <p className="muted">
              所有外部登录均使用授权码流程与 PKCE。OIDC 会校验 ID Token 签名、Issuer、Nonce 与 State。
            </p>
          </section>
        </div>
      </div>
      {editing !== null && (
        <ProviderModal
          key={editing.id || 'new'}
          provider={editing.id ? editing : undefined}
          types={types}
          close={() => edit(null)}
        />
      )}
    </>
  )
}

export function LoginSettings() {
  const query = useData('admin/auth-providers')
  return <Async query={query}>{(data) => <Config data={data} />}</Async>
}

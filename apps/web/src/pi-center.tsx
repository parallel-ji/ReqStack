import { ModelFields } from './model-fields'
import { InitializeAgents } from './initialize-agents'
import { useState, type ReactNode } from 'react'
import {
  App,
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import { Box, Bot, Boxes, History, Workflow, Plus, Play, RefreshCw, ShieldCheck } from 'lucide-react'
import type { Row } from '../../../packages/shared'
import { call, refresh, fmt, useApp, useData, Async, labels, qs } from './common'
import './pi-center.css'

const titles: Row = {
  models: '模型',
  'mcp-servers': 'MCP 服务',
  tools: '工具授权',
  agents: '智能体',
  scenes: '场景绑定',
  test: '智能体试运行',
}
const scenes: Row = { business: '业务分析', internal: '内部评估', report: '周期工作总结' }
const auditNames: Row = {
  '保存 agents': '保存智能体',
  '保存 scenes': '保存场景绑定',
  '保存 tools': '保存工具授权',
  '保存 mcp-servers': '保存 MCP 服务',
  '保存 models': '保存模型',
}
const statuses: Row = {
  PENDING: ['待确认', 'orange'],
  SUCCESS: ['成功', 'green'],
  FAILED: ['失败', 'red'],
  UNKNOWN: ['待核实', 'orange'],
  EXECUTING: ['执行中', 'blue'],
  RUNNING: ['分析中', 'blue'],
  REJECTED: ['已拒绝', 'default'],
  STALE: ['已失效', 'default'],
  PROPOSED: ['已提议', 'purple'],
}
const effects: Row = { READ: '只读', WRITE: '写入需确认', UNKNOWN: '待审核' }
const auth: Row = {
  NONE: '无认证',
  BEARER: 'Bearer Token',
  API_KEY: 'API Key（X-API-Key）',
  HEADER: '自定义请求头',
}
const options = (d: Row) => Object.entries(d).map(([value, label]) => ({ value, label }))
const choices = (rows: Row[] = []) => rows.map((x) => ({ label: x.name, value: x.id }))
const byId = (rows: Row[], id: string) => rows?.find((x) => x.id === id)
function badge(state: string) {
  const [name, color] = statuses[state] || [state, 'default']
  return <Tag color={color}>{name}</Tag>
}
const required = [{ required: true, message: '请填写或选择此项' }]
function Editor({ kind, item, data, close }: { kind: string; item: Row; data: Row; close: () => void }) {
  const [form] = Form.useForm(),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<Row>()
  const { message } = App.useApp()
  const { domains } = useApp()
  const authType = Form.useWatch('authType', form)
  const effect = Form.useWatch('effect', form)
  const modelId = Form.useWatch('modelId', form)
  const tools: Row[] = data.tools ?? []
  const model = byId(data.models, modelId)
  const initial = {
    enabled: true,
    maxTurns: 6,
    maxCalls: 8,
    supportsTools: false,
    authType: 'BEARER',
    toolIds: [],
    scene: 'business',
    ...item,
    effect: item.effect === 'UNKNOWN' ? undefined : item.effect,
  }
  const test = kind === 'test'
  const affected = (data.agents || []).filter((a: Row) =>
    kind === 'models'
      ? a.modelId === item.id
      : kind === 'tools'
        ? a.toolIds.includes(item.id)
        : kind === 'mcp-servers'
          ? a.toolIds.some((id: string) => byId(tools, id)?.serverId === item.id)
          : a.id === item.id,
  )
  const used = (data.scenes || [])
    .filter((b: Row) => affected.some((a: Row) => a.id === b.agentId))
    .map((b: Row) => scenes[b.scene])
  const submit = async (values: Row) => {
    setBusy(true)
    try {
      if (test) {
        setResult(await call('ai/agents/' + item.id + '/test', values))
        return
      }
      await call('ai/' + kind, { id: item.id, revision: item.revision, scene: item.scene, ...values })
      message.success({ key: 'pi-saved', content: '配置已保存' })
      close()
      await refresh()
    } catch {
    } finally {
      setBusy(false)
    }
  }
  const select = (name: string, label: string, opts: any[], multiple = false) => (
    <Form.Item name={name} label={label} rules={required}>
      <Select
        placeholder="请选择"
        options={opts}
        mode={multiple ? 'multiple' : undefined}
        showSearch
        optionFilterProp="label"
      />
    </Form.Item>
  )
  const input = (name: string, label: string, placeholder?: string) => (
    <Form.Item name={name} label={label} rules={required}>
      <Input placeholder={placeholder} maxLength={name === 'endpoint' ? 512 : 180} />
    </Form.Item>
  )
  const toggle = (name: string, label: string) => (
    <Form.Item name={name} label={label} valuePropName="checked">
      <Switch />
    </Form.Item>
  )
  return (
    <Drawer
      title={(test || item.scene || kind === 'tools' ? '' : item.id ? '编辑' : '新增') + titles[kind]}
      width={530}
      open
      onClose={close}
      className="pi-editor"
      footer={
        <Space>
          <Button type="primary" onClick={() => form.submit()} loading={busy}>
            {test ? '开始试运行' : '保存配置'}
          </Button>
          <Button onClick={close}>关闭</Button>
        </Space>
      }
    >
      <Form initialValues={initial} form={form} layout="vertical" onFinish={submit}>
        {!test && item.id && used.length > 0 && (
          <Alert
            showIcon
            type="warning"
            message={'修改将影响' + used.join('、') + '，旧任务与提案将失效。'}
          />
        )}
        {['agents', 'mcp-servers'].includes(kind) && input('name', '名称')}
        {kind === 'models' && (
          <>
            <ModelFields providers={data.providers ?? []} models={data.models ?? []} item={item} />
            {toggle('supportsTools', '支持工具调用')}
            <Alert type="info" showIcon message="请先确认该模型支持工具调用。连接测试只验证基础响应。" />
          </>
        )}
        {kind === 'mcp-servers' && (
          <>
            {input('endpoint', 'Streamable HTTP 地址', 'https://mcp.example.com/mcp')}
            {select('authType', '服务级认证', options(auth))}
            {authType === 'HEADER' && input('authHeader', '请求头名称')}
            {authType !== 'NONE' && (
              <Form.Item
                name="secret"
                label="访问凭证"
                extra={
                  item.secretConfigured
                    ? '留空沿用已加密的凭证。切换地址或认证方式时请重新填写。'
                    : '凭证加密保存，不会回显。'
                }
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            )}
            <Alert
              showIcon
              type="info"
              message="服务地址须列入 MCP_ALLOWED_ENDPOINTS。更换地址或凭证后需重新同步并授权。"
            />
          </>
        )}
        {kind === 'tools' && (
          <>
            <h3>{item.name}</h3>
            <p>{item.description}</p>
            <details>
              <summary>查看参数定义</summary>
              <pre>{JSON.stringify(item.inputSchema, null, 2)}</pre>
            </details>
            {item.serverId ? (
              <>
                {select('effect', '操作性质', options({ READ: effects.READ, WRITE: effects.WRITE }))}
                {effect === 'WRITE' &&
                  select(
                    'permission',
                    '对应业务字段',
                    options({ description: '整理描述', priority: '优先级', nextFollowUpAt: '下次跟进日期' }),
                  )}
                {select('domains', '允许调用的业务板块', choices(domains), true)}
              </>
            ) : (
              <Tag color="blue">{effects[item.effect]}</Tag>
            )}
            {select(
              'scenes',
              '开放场景',
              options(scenes).filter((x) => x.value !== 'report'),
              true,
            )}
            {item.serverId && (
              <Form.Item
                name="reviewed"
                valuePropName="checked"
                rules={[
                  {
                    validator: (_, v) =>
                      v ? Promise.resolve() : Promise.reject(new Error('请确认工具权限')),
                  },
                ]}
              >
                <Checkbox>已核对工具读写性质，服务账号只能访问所选场景和板块允许的数据</Checkbox>
              </Form.Item>
            )}
          </>
        )}
        {kind === 'agents' && (
          <>
            {select(
              'modelId',
              '使用模型',
              (data.models as Row[]).map((x) => ({
                label: x.name + ' · ' + byId(data.providers, x.providerId)?.name,
                value: x.id,
                disabled: !x.enabled,
              })),
            )}
            <Form.Item
              name="instruction"
              label="补充系统提示词"
              extra="系统固定输出结构和数据权限。请勿填写密钥或内部敏感材料。"
            >
              <Input.TextArea rows={5} maxLength={8000} showCount />
            </Form.Item>
            <Form.Item
              name="toolIds"
              label="授权工具"
              extra={
                model && !model.supportsTools
                  ? '模型未启用工具能力，请先在模型目录中核对。'
                  : '不选择工具时仅使用场景上下文。写入均需人工确认。'
              }
            >
              <Select
                allowClear
                mode="multiple"
                placeholder="选择已审核工具"
                options={tools.map((t) => ({
                  label:
                    (byId(data.servers, t.serverId)?.name || '内置') +
                    ' / ' +
                    t.name +
                    ' · ' +
                    effects[t.effect],
                  value: t.id,
                  disabled: !model?.supportsTools || !t.enabled || !t.available,
                }))}
              />
            </Form.Item>
            <div className="ai-pair">
              <Form.Item name="maxTurns" label="模型轮次上限" rules={required}>
                <InputNumber min={1} max={12} />
              </Form.Item>
              <Form.Item name="maxCalls" label="工具调用上限" rules={required}>
                <InputNumber min={1} max={20} />
              </Form.Item>
            </div>
          </>
        )}
        {kind === 'scenes' && (
          <>
            <h3>{scenes[item.scene]}</h3>
            {select('agentId', '绑定智能体', choices(data.agents))}
            <Alert showIcon message="更换绑定后当前排队任务会失效，需要重新分析。" />
          </>
        )}
        {test && (
          <>
            <h3>{item.name}</h3>
            <Alert
              showIcon
              type="info"
              message="使用采购付款报表示例调用真实模型。外部检索返回模拟数据，写操作只预览。"
            />
            {select('scene', '模拟场景', options(scenes))}
            <Form.Item name="domainId" label="模拟板块">
              <Select allowClear options={choices(domains)} />
            </Form.Item>
            {result && (
              <>
                <h4>分析结果</h4>
                <pre>{JSON.stringify(result.output, null, 2)}</pre>
                {result.previews.length > 0 && (
                  <>
                    <h4>拟执行操作</h4>
                    <pre>{JSON.stringify(result.previews, null, 2)}</pre>
                  </>
                )}
              </>
            )}
          </>
        )}
        {!test && toggle('enabled', '启用')}
      </Form>
    </Drawer>
  )
}
function Runs({ agents }: { agents: Row[] }) {
  const [q, set] = useState<Row>({ page: 1 }),
    [audit, show] = useState(false)
  const runs = useData('ai/runs?' + qs(q), 10000)
  const filter = (patch: Row) => set({ ...q, page: 1, ...patch })
  return (
    <section className="pi-section pi-runs">
      <div className="pi-heading">
        <h3>分析记录</h3>
        <Space>
          <Button onClick={() => show(true)}>操作审计</Button>
          <Button icon={<RefreshCw size={14} />} onClick={() => runs.refetch()}>
            刷新
          </Button>
        </Space>
      </div>
      <Space wrap className="pi-filters">
        <Input.Search placeholder="需求编号" allowClear onSearch={(reqNo) => filter({ reqNo })} />
        <Select
          allowClear
          placeholder="全部智能体"
          options={choices(agents)}
          onChange={(agentId) => filter({ agentId })}
        />
        <Select
          allowClear
          placeholder="全部场景"
          options={options(scenes)}
          onChange={(scene) => filter({ scene })}
        />
        <Select
          allowClear
          placeholder="全部状态"
          options={['RUNNING', 'SUCCESS', 'FAILED'].map((value) => ({ value, label: statuses[value][0] }))}
          onChange={(state) => filter({ state })}
        />
        <DatePicker.RangePicker
          onChange={(v) =>
            filter({ from: v?.[0]?.startOf('day').toISOString(), to: v?.[1]?.endOf('day').toISOString() })
          }
        />
      </Space>
      <Async query={runs}>
        {(d) => (
          <Table<Row>
            rowKey="id"
            scroll={{ x: 790 }}
            dataSource={d.items}
            pagination={{
              current: d.page,
              pageSize: d.pageSize,
              total: d.total,
              showSizeChanger: false,
              onChange: (page) => filter({ page }),
            }}
            columns={[
              { title: '执行时间', render: (_, r) => fmt(r.createdAt) },
              { title: '需求', render: (_, r) => r.task?.requirement.reqNo ?? '试运行' },
              { title: '场景', render: (_, r) => scenes[r.scene] },
              {
                title: '智能体 / 模型',
                render: (_, r) => (
                  <>
                    {r.snapshot.agent}
                    <small>{r.snapshot.model}</small>
                  </>
                ),
              },
              { title: '用时', render: (_, r) => (r.durationMs == null ? '—' : r.durationMs + ' ms') },
              { title: '状态', render: (_, r) => badge(r.state) },
            ]}
            expandable={{
              expandedRowRender: (r) => (
                <div>
                  {r.error && <Alert message={r.error} type="error" />}
                  <p>
                    发起人 {r.actor} · 智能体版本 {r.snapshot.agentRevision} · {r.calls.length} 次工具调用
                  </p>
                  {r.calls.map((c: Row) => (
                    <div key={c.id} className="pi-call">
                      <b>{c.name}</b> {badge(c.state)} {c.durationMs} ms{' '}
                      {c.action && (
                        <>
                          {badge(c.action.state)} {c.action.decidedBy} {c.action.outcome}
                        </>
                      )}{' '}
                      <Typography.Text copyable>{c.callKey}</Typography.Text>
                    </div>
                  ))}
                </div>
              ),
            }}
          />
        )}
      </Async>
      {audit && <Audit close={() => show(false)} />}
    </section>
  )
}
function Audit({ close }: { close: () => void }) {
  const q = useData('ai/audit')
  return (
    <Drawer open title="最近 100 条操作审计" onClose={close} width={480}>
      <Async query={q}>
        {(rows) =>
          rows.map((r: Row) => (
            <div key={r.id} className="pi-call">
              {auditNames[r.action] ?? r.action} #{r.target}
              <small>
                {fmt(r.createdAt)} · {r.actor}
              </small>
            </div>
          ))
        }
      </Async>
    </Drawer>
  )
}
type Cell = [string, (r: Row) => ReactNode]
function Grid({
  name,
  items,
  columns,
  action,
}: {
  name: string
  items: Row[]
  columns: Cell[]
  action?: ReactNode
}) {
  return (
    <section className="pi-section">
      <div className="pi-heading">
        <h3>
          {name} <span>{items.length}</span>
        </h3>
        {action}
      </div>
      <Table<Row>
        rowKey={(r) => r.id ?? r.scene}
        size="middle"
        scroll={{ x: 720 }}
        dataSource={items}
        locale={{ emptyText: '暂无' + name }}
        pagination={items.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
        columns={columns.map(([title, fn], i) => ({
          key: title,
          title,
          render: (_, r) => fn(r),
          align: i === columns.length - 1 ? 'right' : 'left',
        }))}
      />
    </section>
  )
}
const state: Cell = [
  '状态',
  (r) => <Tag color={r.enabled ? 'green' : 'default'}>{r.enabled ? '已启用' : '已停用'}</Tag>,
]
export function Center({ data: d, children }: { data: Row; children: ReactNode }) {
  const { message } = App.useApp()
  const [edit, setEdit] = useState<{ kind: string; item: Row }>()
  const [initId, setInitId] = useState<string>()
  const [busy, setBusy] = useState('')
  const { models = [], servers = [], agents = [], tools = [], providers = [] } = d
  const open = (kind: string, item: Row = {}) => setEdit({ kind, item })
  const add = (k: string) => (
    <Button icon={<Plus size={15} />} onClick={() => open(k)}>
      {'新增' + titles[k]}
    </Button>
  )
  const button = (kind: string, r: Row, label = '编辑') => (
    <Button size="small" type="link" onClick={() => open(kind, r)}>
      {label}
    </Button>
  )
  function check(path: string, label: string) {
    return (
      <Button
        size="small"
        loading={busy === path}
        onClick={async () => {
          setBusy(path)
          try {
            const result = await call('ai/' + path, {})
            message.success(result.message ?? '连接成功，发现 ' + result.count + ' 个工具')
            await refresh()
          } catch {
          } finally {
            setBusy('')
          }
        }}
      >
        {label}
      </Button>
    )
  }
  const bindings = Object.keys(scenes).map((scene) => ({
    scene,
    enabled: false,
    ...d.scenes?.find((r: Row) => r.scene === scene),
  }))
  const agentTools = (a?: Row): Row[] => tools.filter((t: Row) => a?.toolIds.includes(t.id))
  const references = (id: string) =>
    bindings
      .filter((b) => b.agentId === id && b.enabled)
      .map((b) => scenes[b.scene])
      .join('、') || '未绑定'
  const modelOf = (a: Row) => byId(models, a?.modelId)
  const health = (b: Row) => {
    const a = byId(agents, b.agentId),
      m = modelOf(a!)
    const unavailable = agentTools(a).some(
      (t) =>
        t.scenes.includes(b.scene) &&
        (!t.enabled || !t.available || (t.serverId && !byId(servers, t.serverId)?.enabled)),
    )
    const problem = !a
      ? '待绑定'
      : !b.enabled
        ? '已停用'
        : !a.enabled
          ? '智能体停用'
          : !m?.enabled
            ? '模型停用'
            : !byId(providers, m.providerId)?.enabled
              ? '服务商停用'
              : unavailable || (!m.supportsTools && a.toolIds.length)
                ? '工具不可用'
                : ''
    return <Tag color={problem ? 'orange' : 'green'}>{problem || '就绪'}</Tag>
  }
  const modelPane = (
    <>
      {children}
      <Grid
        name="模型目录"
        items={models}
        action={add('models')}
        columns={[
          [
            '模型名称',
            (r) => (
              <>
                <b>{r.name}</b>
                <small>{r.modelKey}</small>
              </>
            ),
          ],
          ['所属服务商', (r) => <span>{byId(providers, r.providerId)?.name}</span>],
          ['能力', (r) => (r.supportsTools ? <Tag color="blue">工具调用</Tag> : '文本分析')],
          ['智能体', (r) => agents.filter((a: Row) => a.modelId === r.id).length],
          state,
          [
            '操作',
            (r) => (
              <Space>
                {check('models/' + r.id + '/check', '测试')}
                {button('models', r)}
                <Button
                  size="small"
                  type="link"
                  disabled={!r.enabled || !byId(providers, r.providerId)?.enabled}
                  onClick={() => setInitId(r.id)}
                >
                  一键初始化智能体
                </Button>
              </Space>
            ),
          ],
        ]}
      />
    </>
  )
  const pluginPane = (
    <>
      <Grid
        name="MCP 服务"
        items={servers}
        action={add('mcp-servers')}
        columns={[
          [
            '连接',
            (r) => (
              <>
                <b>{r.name}</b>
                <small>{r.endpoint}</small>
              </>
            ),
          ],
          ['认证', (r) => auth[r.authType]],
          ['上次连接', (r) => fmt(r.lastCheckAt)],
          state,
          [
            '操作',
            (r) => (
              <Space wrap>
                {check('mcp-servers/' + r.id + '/check', '测试')}
                {check('mcp-servers/' + r.id + '/sync', '同步工具')}
                {button('mcp-servers', r)}
              </Space>
            ),
          ],
        ]}
      />
      <Grid
        name="工具目录"
        items={tools}
        columns={[
          [
            '工具',
            (r) => (
              <>
                <b>{r.name}</b>
                <small>{r.serverId ? byId(servers, r.serverId)?.name : r.description}</small>
              </>
            ),
          ],
          ['来源', (r) => (r.serverId ? 'MCP' : '内置')],
          ['属性', (r) => <Tag color={r.effect === 'WRITE' ? 'orange' : 'blue'}>{effects[r.effect]}</Tag>],
          ['授权场景', (r) => r.scenes.map((s: string) => scenes[s]).join('、') || '未授权'],
          ['状态', (r) => (r.available ? state[1](r) : <Tag color="red">需同步</Tag>)],
          ['操作', (r) => button('tools', r, '配置权限')],
        ]}
      />
    </>
  )
  const agentPane = (
    <Grid
      name="智能体"
      items={agents}
      action={add('agents')}
      columns={[
        [
          '智能体名称',
          (r) => (
            <>
              <b>{r.name}</b>
              <small>
                版本 {r.revision} · 最多 {r.maxTurns} 轮
              </small>
            </>
          ),
        ],
        ['模型', (r) => modelOf(r)?.name],
        ['工具', (r) => r.toolIds.length + ' 个'],
        ['场景', (r) => references(r.id)],
        state,
        [
          '操作',
          (r) => (
            <Space>
              <Button size="small" icon={<Play size={13} />} onClick={() => open('test', r)}>
                试运行
              </Button>
              {button('agents', r)}
            </Space>
          ),
        ],
      ]}
    />
  )
  const bindingPane = (
    <>
      <Grid
        name="场景绑定"
        items={bindings}
        columns={[
          ['业务场景', (r) => <b>{scenes[r.scene]}</b>],
          ['智能体', (r) => byId(agents, r.agentId)?.name ?? '—'],
          ['实际模型', (r) => modelOf(byId(agents, r.agentId)!)?.modelKey ?? '—'],
          [
            '场景工具',
            (r) =>
              agentTools(byId(agents, r.agentId))
                .filter((t) => t.enabled && t.scenes.includes(r.scene))
                .map((t) => t.name)
                .join('、') || '无',
          ],
          ['状态', health],
          ['操作', (r) => button('scenes', r, '配置绑定')],
        ]}
      />
      <section className="pi-section">
        <h3>分析触发方式</h3>
        <Form
          layout="vertical"
          initialValues={d}
          key={JSON.stringify([d.enabled, d.autoAnalyze, d.timeoutSeconds])}
          onFinish={async (v) => {
            try {
              await call('ai/settings', v)
              message.success('已保存触发设置')
              await refresh()
            } catch {}
          }}
        >
          <div className="pi-switches">
            <Form.Item name="enabled" label="启用 AI 分析" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="autoAnalyze" label="手动新增时自动分析" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="timeoutSeconds" label="单场景超时（秒）" rules={required}>
              <InputNumber min={10} max={300} />
            </Form.Item>
            <Form.Item>
              <Button htmlType="submit" type="primary">
                保存设置
              </Button>
            </Form.Item>
          </div>
          <small>Excel 导入与 API 可单独指定是否分析。关闭总开关后，待确认的写入也会暂停。</small>
        </Form>
      </section>
    </>
  )
  return (
    <div className="pi-center">
      <Tabs
        tabBarExtraContent={
          <Tag color={d.enabled ? 'green' : 'default'}>{d.enabled ? '分析已开启' : '分析已关闭'}</Tag>
        }
        items={[
          { key: 'models', label: '模型服务', icon: <Box />, children: modelPane },
          { key: 'tools', label: '插件与工具', icon: <Boxes />, children: pluginPane },
          { key: 'agents', label: '智能体', icon: <Bot />, children: agentPane },
          { key: 'binding', label: '场景绑定', icon: <Workflow />, children: bindingPane },
          { key: 'runs', label: '运行记录', icon: <History />, children: <Runs agents={agents} /> },
        ]}
      />
      {initId && <InitializeAgents modelId={initId} close={() => setInitId(undefined)} />}
      {edit && <Editor {...edit} data={d} close={() => setEdit(undefined)} />}
    </div>
  )
}
export function ActionCards({ r }: { r: Row }) {
  const path = 'requirements/' + r.id + '/ai-actions'
  const query = useData(
    path + '?v=' + r.version + '&state=' + r.aiState + '&count=' + r.results.length,
    ['RUNNING', 'QUEUED'].includes(r.aiState) ? 2500 : undefined,
  )
  const { message } = App.useApp()
  const [busy, setBusy] = useState('')
  const act = async (item: Row, op: string) => {
    setBusy(item.id)
    try {
      const result = await call(path + '/' + item.id + '/' + op, { version: r.version, digest: item.digest })
      if (['UNKNOWN', 'FAILED'].includes(result.state)) message.warning(result.outcome)
      else message.success(op === 'reject' ? '已拒绝' : '已执行')
    } catch {
    } finally {
      await refresh()
      setBusy('')
    }
  }
  return (
    <Async query={query}>
      {(rows: Row[]) =>
        rows.map((item) => {
          const p = item.payload
          return (
            <section key={item.id} className="pi-action">
              <div className="pi-heading">
                <h3>
                  <ShieldCheck size={17} />
                  {labels[p.key]} · {scenes[item.scene]}
                </h3>
                {badge(item.state)}
              </div>
              <small>
                {r.reqNo} · {item.tool} → {p.target}
              </small>
              <div className="pi-diff">
                <del>{p.before ?? '未设置'}</del>
                <b> → {p.value}</b>
              </div>
              {p.target !== 'ReqStack' && (
                <>
                  <pre>{JSON.stringify(p.params, null, 2)}</pre>
                  <small>追踪号 {item.trace}</small>
                </>
              )}
              {item.outcome && <p>{item.outcome}</p>}
              {item.state === 'PENDING' && (
                <div className="pi-heading">
                  <small>有效至 {fmt(item.expiresAt)}</small>
                  <Space>
                    <Button disabled={!!busy} onClick={() => act(item, 'reject')}>
                      拒绝
                    </Button>
                    <Popconfirm
                      title={'确认向 ' + p.target + ' 提交以上变更？'}
                      onConfirm={() => act(item, 'confirm')}
                    >
                      <Button disabled={!!busy} loading={busy === item.id} type="primary">
                        确认执行
                      </Button>
                    </Popconfirm>
                  </Space>
                </div>
              )}
            </section>
          )
        })
      }
    </Async>
  )
}

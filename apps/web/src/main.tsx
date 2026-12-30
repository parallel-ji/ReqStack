import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  ConfigProvider,
  Input,
  Button,
  Form,
  Drawer,
  Dropdown,
  Avatar,
  Badge,
  App as AntApp,
  Spin,
} from 'antd'
import zh from 'antd/locale/zh_CN'
import {
  Layers,
  Sparkles,
  LayoutDashboard,
  ListChecks,
  Kanban,
  CalendarRange,
  UsersRound,
  Send,
  UserRoundCheck,
  ChartNoAxesCombined,
  Users,
  ShieldCheck,
  Settings2,
  KeyRound,
  Tags,
  Boxes,
  History,
  Trash2,
  BookOpen,
  Plus,
  Search,
  Menu,
  ChevronsUpDown,
  PanelLeft,
  ArrowUpRight,
  LogIn,
  Bell,
} from 'lucide-react'
import { Row } from '../../../packages/shared'
import { ApiErrorNotifier, Async, call, client, Context, Dialog, FormDialog, logout, useData } from './common'
import { Home } from './workspace'
import { Recaps } from './recaps'
import { List, Stats } from './pool'
import { Editor } from './requirement-editor'
import { Detail, transition } from './detail'
import { AiSettings } from './ai'
import { Admin } from './admin'
import { LoginSettings } from './login-settings'
import { Notifications } from './notifications'
import './style.css'
import './collaboration.css'
const pages: [string, string, typeof Layers][] = [
  ['/', '工作台', LayoutDashboard],
  ['/all', '团队需求池', ListChecks],
  ['/owned', '我负责的', UserRoundCheck],
  ['/submitted', '我提报的', Send],
  ['/collaborating', '与我相关', UsersRound],
  ['/board', '需求看板', Kanban],
  ['/recaps', '团队回顾', CalendarRange],
  ['/stats', '统计分析', ChartNoAxesCombined],
  ['/users', '用户与权限', Users],
  ['/roles', '角色管理', ShieldCheck],
  ['/login', '登录方式', LogIn],
  ['/domains', '业务板块', Boxes],
  ['/dict', '标签与字典', Tags],
  ['/tokens', 'API 密钥', KeyRound],
  ['/ai', 'AI 智能体配置', Sparkles],
  ['/logs', '操作日志', History],
  ['/trash', '回收站', Trash2],
  ['/workflow', '流程配置', Settings2],
  ['/config', '提醒设置', Settings2],
]
function Brand() {
  return (
    <div className="brand">
      <span>
        <Layers size={22} strokeWidth={2.4} />
      </span>
      ReqStack
    </div>
  )
}
function safePath(v: unknown) {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !/[\\\r\n\t]/.test(v) ? v : '/'
}
function LoginForm({ localEnabled }: { localEnabled: boolean }) {
  const [busy, set] = useState(false)
  if (!localEnabled) return null
  return (
    <Form
      layout="vertical"
      initialValues={{ username: 'admin' }}
      onFinish={async (v) => {
        set(true)
        try {
          sessionStorage.token = (await call('auth/login', v)).token
          location.replace('/')
        } catch {
        } finally {
          set(false)
        }
      }}
    >
      <Form.Item name="username" label="账号" rules={[{ required: true }]}>
        <Input size="large" autoComplete="username" />
      </Form.Item>
      <Form.Item name="password" label="密码" rules={[{ required: true }]}>
        <Input.Password size="large" placeholder="请输入密码" autoComplete="current-password" />
      </Form.Item>
      <Button type="primary" htmlType="submit" block size="large" loading={busy}>
        登录
      </Button>
    </Form>
  )
}
function LoginOptions({ config }: { config: Row }) {
  const [busy, setBusy] = useState('')
  const providers: Row[] = config.providers || []
  const localEnabled = config.localEnabled !== false
  async function start(id: string) {
    setBusy(id)
    try {
      const res = await call('auth/oauth/' + id + '/start', {
        returnTo: location.pathname + location.search,
      })
      location.href = res.authorizeUrl
    } catch {
      setBusy('')
    }
  }
  if (!localEnabled && !providers.length) return <p>当前未启用可用的登录方式，请联系管理员配置登录方式。</p>
  return (
    <>
      {localEnabled && <LoginForm localEnabled={localEnabled} />}
      {providers.length > 0 && (
        <>
          {localEnabled && <div className="login-divider">或使用以下方式登录</div>}
          <div className="login-providers">
            {providers.map((p) => (
              <Button
                key={p.id}
                size="large"
                block
                icon={<LogIn size={17} />}
                loading={busy === p.id}
                onClick={() => start(p.id)}
              >
                {p.buttonLabel || p.name}
              </Button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
function Login() {
  const config = useData('auth/config')
  return (
    <div className="login">
      <div className="login-content">
        <Brand />
        <h1>登录需求工作台</h1>
        <p>使用你的账号或企业统一身份继续</p>
        <Async query={config}>{(d) => <LoginOptions config={d} />}</Async>
      </div>
    </div>
  )
}
function AuthCallback() {
  const { message } = AntApp.useApp()
  const [failed, setFailed] = useState(false)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    const params = new URLSearchParams(location.search)
    const ticket = params.get('ticket')
    const error = params.get('error')
    const returnTo = safePath(params.get('returnTo'))
    if (error || !ticket) {
      message.error(error ? params.get('message') || '登录失败，请重试' : '登录票据缺失，请重新登录')
      setFailed(true)
      return
    }
    call('auth/exchange', { ticket })
      .then((res: Row) => {
        sessionStorage.token = res.token
        location.replace(returnTo)
      })
      .catch(() => setFailed(true))
  }, [])
  if (failed) return <Login />
  return (
    <div className="login">
      <div className="login-content">
        <Spin size="large" />
        <p>正在完成登录…</p>
      </div>
    </div>
  )
}
function Entry() {
  const loc = useLocation()
  if (loc.pathname === '/auth/callback') return <AuthCallback />
  return sessionStorage.token ? <Root /> : <Login />
}
function Shell({ meta }: { meta: Row }) {
  const loc = useLocation(),
    go = useNavigate(),
    [mobile, setMobile] = useState(false),
    [collapsed, collapse] = useState(false)
  const [detail, open] = useState(''),
    [editing, edit] = useState<Row>(),
    [dialog, ask] = useState<Dialog>()
  const me = meta.me,
    nav = me.admin ? pages : pages.slice(0, 8)
  const active = pages.find((p) => p[0] === loc.pathname),
    unread = Number(useData('notifications/count', 30000).data?.unread || 0)
  const menu = (
    <>
      <Brand />
      <nav>
        {nav.map(([link, title, Icon], i) => (
          <React.Fragment key={link}>
            {i === 1 || i === 8 ? <small>{i === 1 ? '需求管理' : '系统管理'}</small> : null}
            <Link
              to={link}
              className={link === loc.pathname ? 'selected' : ''}
              onClick={() => setMobile(false)}
            >
              <Icon size={17} />
              {title}
            </Link>
          </React.Fragment>
        ))}
      </nav>
      <a className="doc" href="/docs" target="_blank">
        <BookOpen size={16} />
        接口文档
        <ArrowUpRight size={15} />
      </a>
    </>
  )
  const value = {
    ...meta,
    open,
    edit,
    ask,
    move: (r: Row, status: string) => transition(meta, r, status, ask),
  }
  return (
    <Context.Provider value={value}>
      <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
        <aside>{menu}</aside>
        <Drawer
          width={230}
          placement="left"
          open={mobile}
          onClose={() => setMobile(false)}
          closable={false}
          styles={{ body: { padding: 0, background: '#102143' } }}
        >
          <div className="mobile-menu">{menu}</div>
        </Drawer>
        <main>
          <header>
            <button className="hamb" aria-label="打开导航" onClick={() => setMobile(true)}>
              <Menu size={20} />
            </button>
            <button className="rail-toggle" aria-label="折叠导航" onClick={() => collapse(!collapsed)}>
              <PanelLeft size={18} />
            </button>
            <span className="crumb">
              {active?.[1] || (loc.pathname === '/notifications' ? '站内信' : '需求详情')}
            </span>
            <Input
              key={loc.search}
              className="search"
              prefix={<Search size={16} />}
              allowClear
              placeholder="搜索编号、标题或原文"
              onPressEnter={(e) => go('/all?q=' + encodeURIComponent(e.currentTarget.value))}
            />
            <Button icon={<Plus size={17} />} type="primary" onClick={() => edit({})}>
              新增需求
            </Button>
            <Link
              to="/notifications"
              className={'bell' + (loc.pathname === '/notifications' ? ' selected' : '')}
              aria-label={unread ? `站内信，${unread} 条未读` : '站内信'}
            >
              <Badge size="small" count={unread} overflowCount={99}>
                <Bell size={19} />
              </Badge>
            </Link>
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'password', label: '修改密码' },
                  { key: 'out', label: '退出登录' },
                ],
                onClick: ({ key }) =>
                  key === 'out'
                    ? logout(meta.logoutUrl)
                    : ask({
                        title: '修改密码',
                        keys: ['old*', 'password*'],
                        submit: async (v) => {
                          await call('auth/password', v)
                          logout()
                        },
                      }),
              }}
            >
              <button className="account">
                <Avatar style={{ background: '#e2ecff', color: '#275cc9' }}>{me.name[0]}</Avatar>
                <span>{me.name}</span>
                <ChevronsUpDown size={14} />
              </button>
            </Dropdown>
          </header>
          <section key={loc.pathname}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/recaps" element={<Recaps />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/requirements/:id" element={<Detail />} />
              {nav
                .slice(1)
                .filter((p) => !['/stats', '/recaps'].includes(p[0]))
                .map(([link, title]) => (
                  <Route
                    key={link}
                    path={link}
                    element={
                      pages.findIndex((p) => p[0] === link) < 7 || link === '/trash' ? (
                        <List view={link.slice(1)} title={title} />
                      ) : link === '/ai' ? (
                        <AiSettings />
                      ) : link === '/login' ? (
                        <LoginSettings />
                      ) : (
                        <Admin page={link.slice(1)} title={title} />
                      )
                    }
                  />
                ))}
              <Route path="*" element={<Link to="/">返回工作台</Link>} />
            </Routes>
          </section>
        </main>
        <Drawer
          title="需求详情"
          open={!!detail}
          width={820}
          onClose={() => open('')}
          extra={
            <Link to={'/requirements/' + detail} onClick={() => open('')}>
              独立页面 ↗
            </Link>
          }
        >
          {detail && <Detail id={detail} />}
        </Drawer>
        {editing && <Editor r={editing} close={() => edit(undefined)} />}
        {dialog && <FormDialog d={dialog} close={() => ask(undefined)} />}
      </div>
    </Context.Provider>
  )
}
function Root() {
  const data = useData('meta')
  return <Async query={data}>{(d) => <Shell meta={d} />}</Async>
}
createRoot(document.getElementById('root')!).render(
  <ConfigProvider
    locale={zh}
    theme={{
      token: {
        colorPrimary: '#295ed8',
        borderRadius: 10,
        colorText: '#172643',
        colorBorder: '#dce2ec',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
      },
      components: {
        Button: { primaryShadow: 'none', controlHeight: 32, paddingInline: 14 },
        Modal: { borderRadiusLG: 14 },
        Table: { headerBg: '#f4f7fd', headerColor: '#65738a' },
      },
    }}
  >
    <AntApp>
      <ApiErrorNotifier />
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <Entry />
        </BrowserRouter>
      </QueryClientProvider>
    </AntApp>
  </ConfigProvider>,
)

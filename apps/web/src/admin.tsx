import { useEffect, useState } from 'react'
import { Button, Input, Select, Tabs } from 'antd'
import { Plus, Search, RotateCcw } from 'lucide-react'
import { Row } from '../../../packages/shared'
import { Async, useApp, useData } from './common'
import { AdminTable, PageHeader, Refresh } from './admin-ui'
import { AdminEditor, BatchRoles, nouns, ReminderSettings, useAdminSave } from './admin-forms'
import { logColumns, resourceColumns } from './admin-columns'
import { tokenState } from './status'
import { WorkflowSettings } from './workflow'
import { Roles } from './roles'

function Logs() {
  const [page, jump] = useState(1),
    query = useData('admin/logs?page=' + page),
    m = useApp()
  return (
    <div className="panel admin-panel">
      <div className="admin-tools">
        <h3>接口请求</h3>
        <div className="log-note">
          <span>请求耗时</span>
          <span>500–1499 ms</span>
          <span>≥ 1500 ms</span>
        </div>
        <Refresh busy={query.isFetching} run={() => query.refetch()} />
      </div>
      <Async query={query}>
        {(d) => (
          <AdminTable
            page="logs"
            columns={logColumns(m.users)}
            rows={d.items}
            empty="暂无接口请求"
            minWidth={1050}
            pagination={{ current: page, pageSize: 50, total: d.total, onChange: jump }}
          />
        )}
      </Async>
    </div>
  )
}
function Directory({
  page,
  kind,
  rows,
  edit,
  busy,
  refetch,
}: {
  page: string
  kind: string
  rows: Row[]
  edit: (r: Row) => void
  busy: boolean
  refetch: () => void
}) {
  const m = useApp(),
    save = useAdminSave()
  const [search, setSearch] = useState(''),
    [role, chooseRole] = useState<string>(),
    [status, chooseStatus] = useState<string>()
  const [selected, setSelected] = useState<Set<string>>(new Set()),
    [batchOpen, setBatchOpen] = useState(false)
  const [now, tick] = useState(Date.now)
  const token = kind === 'tokens',
    fixed = ['status', 'priority'].includes(kind)
  useEffect(() => {
    if (!token) return
    const timer = setInterval(() => tick(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [token])
  useEffect(() => {
    setSelected(new Set())
    setBatchOpen(false)
  }, [search, role, status])
  useEffect(() => {
    if (kind !== 'users') return
    const available = new Set(rows.map((row) => String(row.id)))
    setSelected((old) => {
      const next = new Set([...old].filter((id) => available.has(id)))
      return next.size === old.size ? old : next
    })
  }, [kind, rows])
  const reset = () => {
    setSearch('')
    chooseRole(undefined)
    chooseStatus(undefined)
  }
  const term = search.trim().toLowerCase()
  const filtered = rows.filter((r) => {
    const state = token ? tokenState(r, now) : r.active ? '启用' : '停用'
    return (
      (!status || status === state) &&
      (!role || r.roles?.includes(role)) &&
      [r.name, r.username, r.code, r.email].some((x) => x?.toLowerCase().includes(term))
    )
  })
  const selectable = filtered.filter((row) => String(row.id) !== String(m.me.id))
  const allSelected = !!selectable.length && selectable.every((row) => selected.has(String(row.id)))
  const selectAll = () => {
    const next = new Set(selected)
    for (const row of selectable) next.add(String(row.id))
    setSelected(next)
  }
  const placeholder =
    kind === 'users'
      ? '搜索姓名、登录账号、邮箱'
      : fixed || ['type', 'completion'].includes(kind)
        ? '搜索名称、编码'
        : '搜索' + nouns[kind] + '名称'
  const enabled = rows.filter((r) => r.active).length
  const clearable = !!(role || status || search)
  return (
    <>
      <div className="admin-tools">
        <Input
          aria-label={placeholder}
          className="admin-search"
          prefix={<Search size={16} />}
          value={search}
          allowClear
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
        />
        {kind === 'users' && (
          <Select
            aria-label="筛选角色"
            placeholder="全部角色"
            value={role}
            allowClear
            onChange={chooseRole}
            options={(m.roles || []).map((r: Row) => ({ value: r.code, label: r.name }))}
          />
        )}
        {!fixed && (
          <Select
            aria-label="筛选状态"
            placeholder="全部状态"
            value={status}
            allowClear
            onChange={chooseStatus}
            options={(token ? ['正常', '即将过期', '已过期', '停用'] : ['启用', '停用']).map((value) => ({
              value,
              label: value,
            }))}
          />
        )}
        <Button type="text" onClick={reset} disabled={!clearable} icon={<RotateCcw size={14} />}>
          重置
        </Button>
        <div className="tools-end">
          {kind === 'domains' && (
            <div className="domain-summary">
              <span>
                启用 <b>{enabled}</b>
              </span>
              <span>
                停用 <b>{rows.length - enabled}</b>
              </span>
            </div>
          )}
          <Refresh
            busy={busy}
            run={() => {
              tick(Date.now())
              refetch()
            }}
          />
        </div>
      </div>
      {kind === 'users' && (
        <div className="admin-bulk">
          <span className="bulk-count">
            已选 <b>{selected.size}</b> 人
          </span>
          <div className="bulk-actions">
            <Button size="small" onClick={selectAll} disabled={!selectable.length || allSelected}>
              全选当前筛选结果
            </Button>
            <Button size="small" onClick={() => setSelected(new Set())} disabled={!selected.size}>
              清空选择
            </Button>
            <Button size="small" type="primary" disabled={!selected.size} onClick={() => setBatchOpen(true)}>
              批量调整角色
            </Button>
          </div>
        </div>
      )}
      <AdminTable
        key={JSON.stringify([search, role, status])}
        page={page}
        rows={filtered}
        columns={resourceColumns(kind, m.me.id, edit, (v) => save('tokens', v), now)}
        selection={
          kind === 'users'
            ? {
                selected,
                onChange: (next) => setSelected(next),
                disabled: (row) => String(row.id) === String(m.me.id),
              }
            : undefined
        }
        minWidth={
          token
            ? 1020
            : fixed
              ? 775
              : ['type', 'completion'].includes(kind)
                ? 900
                : kind === 'users'
                  ? 860
                  : 570
        }
        empty={clearable ? '没有符合筛选条件的记录' : '暂无' + nouns[kind]}
        emptyAction={
          clearable ? (
            <Button onClick={reset}>清空筛选</Button>
          ) : (
            !fixed && (
              <Button onClick={() => edit({})} type="link">
                新增{nouns[kind]}
              </Button>
            )
          )
        }
      />
      {batchOpen && (
        <BatchRoles
          rows={rows.filter((row) => selected.has(String(row.id)))}
          close={() => setBatchOpen(false)}
          done={() => {
            setBatchOpen(false)
            setSelected(new Set())
          }}
        />
      )}
    </>
  )
}
function Management({ page, title }: { page: string; title: string }) {
  const [tab, setTab] = useState('tags'),
    [editor, edit] = useState<Row>()
  const query = useData(page === 'tokens' ? 'admin/tokens' : 'meta')
  const kind = page === 'dict' ? tab : page
  const items = (data: Row, k: string): Row[] =>
    page === 'tokens'
      ? (data as Row[])
      : k === 'tags' || page !== 'dict'
        ? data[k]
        : data.dict.filter((item: Row) => item.kind === k)
  return (
    <>
      <PageHeader page={page} title={title}>
        {!['priority', 'status'].includes(kind) && (
          <Button icon={<Plus size={16} />} type="primary" onClick={() => edit({})}>
            新增{nouns[kind]}
          </Button>
        )}
      </PageHeader>
      <div className="panel admin-panel">
        <Async query={query}>
          {(data) => (
            <>
              {page === 'dict' && (
                <Tabs
                  className="admin-tabs"
                  activeKey={tab}
                  onChange={setTab}
                  items={['tags', 'type', 'completion', 'status', 'priority'].map((key) => ({
                    key,
                    label: (
                      <span>
                        {nouns[key]} <em>{items(data, key).length}</em>
                      </span>
                    ),
                  }))}
                />
              )}
              <Directory
                key={kind}
                page={page}
                kind={kind}
                rows={items(data, kind)}
                edit={edit}
                busy={query.isFetching}
                refetch={() => query.refetch()}
              />
            </>
          )}
        </Async>
      </div>
      {editor && <AdminEditor kind={kind} row={editor} close={() => edit(undefined)} />}
    </>
  )
}
export function Admin({ page, title }: { page: string; title: string }) {
  if (page === 'workflow')
    return (
      <>
        <PageHeader page={page} title={title} />
        <WorkflowSettings />
      </>
    )
  if (page === 'roles') return <Roles title={title} />
  if (page === 'logs' || page === 'config')
    return (
      <>
        <PageHeader page={page} title={title} />
        {page === 'logs' ? <Logs /> : <ReminderSettings />}
      </>
    )
  return <Management page={page} title={title} />
}

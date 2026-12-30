import { useState } from 'react'
import { newUuid } from './uuid'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Button,
  Checkbox,
  Input,
  message,
  Modal,
  Pagination,
  Popover,
  Popconfirm,
  Select,
  Space,
  Table,
  Tooltip,
  Upload,
} from 'antd'
import { Download, Upload as UploadIcon, SlidersHorizontal, Columns3, Bookmark, Undo2 } from 'lucide-react'
import { Row, tasks, states } from '../../../packages/shared'
import {
  Async,
  Badge,
  FlowMarks,
  call,
  Control,
  display,
  download,
  labels,
  NoRows,
  qs,
  refresh,
  useApp,
  useData,
} from './common'
import { StatusBadge } from './status'
import { PageHeader, Refresh, AdminTable, actorName } from './admin-ui'
import { AiState } from './ai'

function Filters({ q, set, keys }: { q: Row; set: (v: Row) => void; keys: string[] }) {
  return (
    <>
      {keys.map((k) => (
        <label key={k} className="filter">
          {['from', 'to'].includes(k) && labels[k]}
          <Control
            k={k}
            value={q[k]}
            onChange={(v: any) => set({ ...q, [k]: v?.target ? v.target.value : v, page: '1' })}
          />
        </label>
      ))}
    </>
  )
}
function Title({ r }: { r: Row }) {
  const m = useApp()
  return (
    <button className="row-title" onClick={() => m.open(r.id)}>
      <b>{r.title}</b>
      <small>
        {r.reqNo}　{display(m, 'domainId', r.domainId)}
      </small>
    </button>
  )
}
function Importer({ close }: { close: () => void }) {
  const m = useApp(),
    [analyze, setAnalyze] = useState(false)
  const [rows, set] = useState<Row[]>([]),
    [busy, wait] = useState(false),
    [key] = useState(newUuid)
  const ok = rows.filter((r) => !r.error),
    bad = rows.filter((r) => r.error)
  function errors() {
    const file = new Blob(
      [
        '\ufeff行号,错误原因\r\n' +
          bad.map((r) => r.row + ',"' + r.error.replaceAll('"', '""') + '"').join('\r\n'),
      ],
      { type: 'text/csv' },
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = '导入错误.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <Modal
      open
      title="批量导入 Excel"
      onCancel={close}
      okText={'导入有效行（' + ok.length + '）'}
      okButtonProps={{ disabled: !ok.length }}
      confirmLoading={busy}
      onOk={async () => {
        wait(true)
        try {
          const saved = await call(
            'requirements/batch',
            { items: ok.map((r) => r.item), excel: true, autoAnalyze: analyze },
            'POST',
            false,
            key,
          )
          if (saved[0]?.analysisSkipped) message.info('导入成功，已跳过分析 · ' + saved[0].analysisSkipped)
          else message.success('导入成功')
          close()
          refresh()
        } finally {
          wait(false)
        }
      }}
    >
      <Space className="my-4">
        <Button onClick={() => download('requirements/template', '需求导入模板.xlsx')}>下载模板</Button>
        <Upload
          showUploadList={false}
          beforeUpload={async (f) => {
            set([])
            const fd = new FormData()
            fd.append('file', f)
            set(await call('requirements/import', fd))
            return false
          }}
        >
          <Button>选择 .xlsx</Button>
        </Upload>
        {!!bad.length && <Button onClick={errors}>下载错误明细</Button>}
      </Space>
      <div className="mb-3">
        <Checkbox
          checked={analyze}
          disabled={!!m.ai?.disabledReason}
          onChange={(e) => setAnalyze(e.target.checked)}
        >
          同时执行 AI 分析
        </Checkbox>
        <span className="muted">{m.ai?.disabledReason}</span>
      </div>
      <Table<Row>
        rowKey="row"
        size="small"
        dataSource={rows}
        columns={[
          { title: '行号', dataIndex: 'row' },
          { title: '原文', render: (_, r) => r.item.originalContent },
          { title: '校验', render: (_, r) => r.error || '有效' },
        ]}
      />
    </Modal>
  )
}
function Board({ rows }: { rows: Row[] }) {
  const m = useApp()
  return (
    <div className="board">
      {m.dict
        .filter((x: Row) => x.kind === 'status')
        .map(({ code: s }: Row) => {
          const items = rows.filter((r) => r.status === s)
          return (
            <div
              key={s}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const r = rows.find((r) => r.id === e.dataTransfer.getData('text/plain'))
                if (!r || s === r.status) return
                if (r.moves.includes(s)) m.move(r, s)
                else message.warning('当前状态或权限不允许该操作')
              }}
            >
              <h3>
                <Badge r={{ status: s }} /> <em>{items.length}</em>
              </h3>
              {items.map((r) => (
                <div
                  key={r.id}
                  draggable={!!r.moves.length}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
                  className="panel"
                >
                  <Title r={r} />
                  <div className="flex justify-between items-center mt-3">
                    <Badge r={r} k="priority" />
                    {display(m, 'ownerId', r.ownerId)}
                  </div>
                  <div className="cell-group mt-2">
                    <FlowMarks r={r} />
                    {r.risk && <Badge r={r} k="risk" />}
                    {r.overdueDays > 0 ? (
                      <StatusBadge code="overdue">逾期 {r.overdueDays} 天</StatusBadge>
                    ) : (
                      <small className="muted">{r.reason}</small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        })}
    </div>
  )
}
export function List({ view, title }: { view: string; title: string }) {
  const m = useApp(),
    [params, setParams] = useSearchParams()
  const q: Row = Object.fromEntries(params),
    board = view === 'board',
    trash = view === 'trash'
  if (q.status && !Object.hasOwn(states, q.status)) delete q.status
  if (q.todo && !Object.hasOwn(tasks, q.todo)) delete q.todo
  const query = {
    ...q,
    view,
    todo: trash ? undefined : q.todo,
    pageSize: board ? 500 : 20,
  }
  const data = useData('requirements?' + qs(query))
  const [extra, expand] = useState(false),
    [upload, show] = useState(false),
    [selected, select] = useState<Row[]>([])
  const key = (trash ? 'trash-columns-' : 'columns-') + m.me.id
  const [cols, columns] = useState<string[]>(
    () =>
      JSON.parse(localStorage[key] || 'null') ||
      (trash
        ? ['status', 'priority', 'deletedBy', 'deletedAt']
        : ['priority', 'status', 'ownerId', 'latestProgress', 'nextStep', 'nextFollowUpAt', 'due', 'agent']),
  )
  const set = (v: Row) => {
    select([])
    setParams(qs(v), { replace: true })
  }
  const all = [
    'priority',
    'status',
    'completionName',
    'ownerId',
    'submitterName',
    'due',
    'agent',
    'latestProgress',
    'nextStep',
    'collaborators',
    'lastFollowUpAt',
    'risk',
    'type',
    'tags',
    'createdAt',
    'updatedAt',
    'nextFollowUpAt',
    ...(trash ? ['deletedBy', 'deletedAt'] : []),
  ]
  const names = {
    ...labels,
    latestProgress: '最新进展',
    collaborators: '协同人',
    due: '交付日期',
    agent: 'Agent 分析',
    deletedBy: '删除人',
    deletedAt: '删除时间',
  } as Row
  function bulk(field: string) {
    m.ask({
      title: field === 'ownerId' ? '批量分配负责人' : '批量替换标签',
      keys: [field + '*'],
      submit: async (v: Row) => {
        const results = await Promise.allSettled(
          selected.map((r) => call('requirements/' + r.id, { ...v, version: r.version }, 'PATCH')),
        )
        const failures = results.filter((r) => r.status === 'rejected')
        if (failures.length) message.warning(failures.length + ' 条更新失败，请刷新核对')
        select([])
      },
    })
  }
  return (
    <>
      {trash ? (
        <PageHeader page="trash" title={title} />
      ) : (
        <div className="heading">
          <h1>{title}</h1>
          <Space wrap>
            <Button icon={<UploadIcon size={15} />} onClick={() => show(true)}>
              批量导入
            </Button>
            <Button
              icon={<Download size={15} />}
              onClick={() => download('requirements/export?' + qs(query), '需求清单.xlsx')}
            >
              导出 Excel
            </Button>
          </Space>
        </div>
      )}
      <div className={trash ? 'panel admin-panel' : 'panel'}>
        <div className={trash ? 'admin-tools trash-tools' : 'toolbar pad'}>
          <Input.Search
            className="pool-search"
            key={q.q}
            defaultValue={q.q}
            placeholder="搜索需求"
            allowClear
            onSearch={(v) => set({ ...q, q: v, page: 1 })}
          />
          <Filters
            q={q}
            set={set}
            keys={
              trash
                ? ['domainId', 'status']
                : ['domainId', ...(board ? [] : ['status']), 'priority', 'ownerId']
            }
          />
          <Button icon={<SlidersHorizontal size={14} />} onClick={() => expand(!extra)}>
            {extra ? '收起筛选' : '更多筛选'}
          </Button>
          <Button type="text" onClick={() => set({})}>
            重置
          </Button>
          {!board && (
            <Popover
              trigger="click"
              content={
                <div style={{ maxWidth: 320 }}>
                  <Checkbox.Group
                    options={all.map((value) => ({ value, label: names[value] }))}
                    value={cols}
                    onChange={(v) => {
                      columns(v as string[])
                      localStorage[key] = JSON.stringify(v)
                    }}
                  />
                </div>
              }
            >
              <Button icon={<Columns3 size={15} />} aria-label="显示列" title="显示列">
                {!trash && '显示列'}
              </Button>
            </Popover>
          )}
          <Button
            icon={<Bookmark size={14} />}
            aria-label="保存筛选"
            title="保存筛选"
            onClick={() =>
              m.ask({
                title: '保存常用筛选',
                keys: ['name*'],
                submit: (v: Row) => call('filters', { ...v, criteria: q }),
              })
            }
          >
            {!trash && '保存筛选'}
          </Button>
          {trash && <Refresh busy={data.isFetching} run={() => data.refetch()} />}
          {!trash && (extra || q.todo) && (
            <Select
              placeholder="待办分类"
              allowClear
              className="pool-todo"
              options={Object.keys(tasks).map((value) => ({ value, label: tasks[value] }))}
              value={q.todo}
              onChange={(v) => set({ ...q, todo: v, page: 1 })}
            />
          )}
          {extra && (
            <Filters
              q={q}
              set={set}
              keys={[
                ...(trash ? ['priority', 'ownerId'] : []),
                'submitterName',
                'isHeld',
                'planned',
                'completionType',
                'type',
                ...(m.me.manager || m.me.handleOwn ? ['risk'] : []),
                'tagId',
                'from',
                'to',
              ]}
            />
          )}
          {!!m.filters.length && (
            <div className="basis-full flex gap-2 flex-wrap">
              {m.filters.map((f: Row) => (
                <Space.Compact key={f.id}>
                  <Button size="small" onClick={() => set(f.criteria)}>
                    {f.name}
                  </Button>
                  <Button
                    size="small"
                    onClick={async () => {
                      await call('filters', { name: f.name, remove: true })
                      refresh()
                    }}
                  >
                    ×
                  </Button>
                </Space.Compact>
              ))}
            </div>
          )}
          {selected.length > 0 && (
            <Space>
              已选 {selected.length} 条<Button onClick={() => bulk('ownerId')}>分配负责人</Button>
              <Button onClick={() => bulk('tagIds')}>替换标签</Button>
            </Space>
          )}
        </div>
        <Async query={data}>
          {(d) => {
            const pagination = {
              current: d.page,
              total: d.total,
              pageSize: d.pageSize,
              showSizeChanger: false,
              showTotal: (n: number) => '共 ' + n + ' 条',
              onChange: (page: number) => set({ ...q, page }),
            }
            const listColumns = all
              .filter((k) => cols.includes(k))
              .map((k) => ({
                title: names[k],
                width: ['latestProgress', 'nextStep'].includes(k)
                  ? 200
                  : k.endsWith('At') && k !== 'nextFollowUpAt'
                    ? 165
                    : 123,
                render: (r: Row) => {
                  if (k === 'status')
                    return (
                      <div className="cell-group">
                        <Badge r={r} />
                        <FlowMarks r={r} />
                      </div>
                    )
                  if (['priority', 'risk'].includes(k)) return <Badge r={r} k={k} />
                  if (k === 'collaborators')
                    return display(
                      m,
                      k,
                      r.participants?.filter((p: Row) => p.kind === 'collaborator'),
                    )
                  if (['latestProgress', 'nextStep'].includes(k))
                    return (
                      <div className="clip-progress" title={r[k]}>
                        {r[k] || '—'}
                      </div>
                    )
                  if (k === 'agent') return <AiState r={r} />
                  if (k === 'deletedBy') return actorName(m.users, r.deletedBy)
                  if (k === 'due')
                    return (
                      <>
                        {r.due || '—'}
                        {r.overdueDays > 0 && (
                          <div>
                            <StatusBadge code="overdue">逾期 {r.overdueDays} 天</StatusBadge>
                          </div>
                        )}
                      </>
                    )
                  return display(m, k, r[k])
                },
              }))
            const minWidth = listColumns.reduce((sum, c) => sum + c.width, trash ? 383 : 340)
            if (trash)
              return (
                <AdminTable
                  page="trash"
                  rows={d.items}
                  pagination={pagination}
                  minWidth={minWidth}
                  empty={Object.keys(q).length ? '没有符合条件的已删除需求' : '回收站为空'}
                  columns={[
                    {
                      title: '需求',
                      render: (r) => (
                        <div className="trash-title">
                          <strong>{r.title}</strong>
                          <small>
                            {r.reqNo}　{display(m, 'domainId', r.domainId)}
                          </small>
                        </div>
                      ),
                    },
                    ...listColumns,
                    {
                      title: '操作',
                      width: 105,
                      action: true,
                      render: (r) => (
                        <Popconfirm
                          title="恢复这条需求？"
                          description={'恢复后状态为「' + display(m, 'status', r.status) + '」。'}
                          okText="恢复"
                          onConfirm={async () => {
                            await call('requirements/' + r.id + '/restore', { version: r.version })
                            message.success('已恢复需求')
                            if (d.items.length === 1 && d.page > 1) set({ ...q, page: d.page - 1 })
                            await refresh()
                          }}
                        >
                          <Button
                            className="restore-action"
                            type="link"
                            size="small"
                            icon={<Undo2 size={15} />}
                          >
                            恢复
                          </Button>
                        </Popconfirm>
                      ),
                    },
                  ]}
                />
              )
            return board ? (
              <>
                <Board rows={d.items} />
                <Pagination className="p-3" {...pagination} />
              </>
            ) : (
              <Table<Row>
                rowKey="id"
                dataSource={d.items}
                scroll={{ x: minWidth }}
                pagination={pagination}
                rowSelection={
                  m.me.manager
                    ? {
                        selectedRowKeys: selected.map((r) => r.id),
                        onChange: (_, rows) => select(rows),
                        getCheckboxProps: (r) => ({ disabled: !r.canManage || r.status === 'DONE' }),
                      }
                    : undefined
                }
                columns={[
                  {
                    title: '需求',
                    width: 290,
                    render: (_, r) => (
                      <>
                        <Title r={r} />
                        {r.gaps.length > 0 && (
                          <Tooltip title={r.gaps.join('、')}>
                            <span>
                              <StatusBadge code="missing" dot={false}>
                                待补齐 · {r.gaps.length} 项
                              </StatusBadge>
                            </span>
                          </Tooltip>
                        )}
                      </>
                    ),
                  },
                  ...listColumns.map((c) => ({ ...c, render: (_: unknown, r: Row) => c.render(r) })),
                ]}
              />
            )
          }}
        </Async>
      </div>
      {upload && <Importer close={() => show(false)} />}
    </>
  )
}
export function Stats() {
  const m = useApp(),
    [q, set] = useState<Row>({}),
    data = useData('statistics?' + qs(q))
  return (
    <>
      <div className="heading">
        <h1>统计分析</h1>
        <div className="toolbar">
          <Filters keys={['from', 'to']} q={q} set={set} />
          <Button onClick={() => download('requirements/export?' + qs(q), '周报数据.xlsx')}>
            导出周报数据
          </Button>
        </div>
      </div>
      <Async query={data}>
        {(d) => (
          <>
            <div className="panel pad flex gap-8 flex-wrap">
              新增需求　<Link to={'/all?' + qs(q)}>{d.total}</Link>　
              <Link to={'/all?' + qs({ ...q, todo: 'overdue' })}>已逾期　{d.overdue}</Link>平均处理周期　
              {d.average ?? '—'} 天 <span>实际交付　{d.delivered ?? 0} 项</span>
            </div>
            <div className="stats">
              {['trend', 'status', 'domain', 'owner', 'completion'].map((k, i) => {
                const records = d[k] ?? {},
                  max = Math.max(...(Object.values(records) as number[]), 1)
                return (
                  <div className="panel pad" key={k}>
                    <h3>{['每日新增', '状态分布', '业务板块', '负责人未完成需求', '办结类型分布'][i]}</h3>
                    {Object.keys(records)
                      .sort()
                      .map((key) => (
                        <div className="graph" key={key}>
                          <span>
                            {k === 'status' ? (
                              <Badge r={{ status: key }} />
                            ) : key === '-' ? (
                              '未分配'
                            ) : (
                              display(m, ['day', 'status', 'domainId', 'ownerId', 'completionName'][i], key)
                            )}
                          </span>
                          <div>
                            <i style={{ width: (records[key] / max) * 100 + '%' }} />
                          </div>
                          <b>{records[key]}</b>
                        </div>
                      ))}
                    {!Object.keys(records).length && <NoRows />}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Async>
    </>
  )
}

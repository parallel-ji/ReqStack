import { useRef, useState, type ComponentRef } from 'react'
import { App as AntApp, Button, Empty, Input, Modal, Segmented, Select, Space, Switch, Tabs, Tag } from 'antd'
import { CalendarClock, Download, Sparkles } from 'lucide-react'
import { day, Row } from '../../../packages/shared'
import {
  Async,
  call,
  Control,
  copyText,
  display,
  download,
  fmt,
  qs,
  refresh,
  useApp,
  useData,
  Badge,
} from './common'

function period(name: string) {
  const d = new Date(day()),
    month = name.includes('月')
  if (month) d.setUTCDate(1)
  else d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  if (name === '上周') d.setUTCDate(d.getUTCDate() - 7)
  if (name === '上月') d.setUTCMonth(d.getUTCMonth() - 1)
  const from = day(d)
  if (month) d.setUTCMonth(d.getUTCMonth() + 1, 0)
  else d.setUTCDate(d.getUTCDate() + 6)
  return { period: month ? 'month' : 'week', from, to: day(d) }
}
const groups: Row = {
  new: '新增需求',
  move: '本期推进',
  delivered: '实际交付',
  closed: '办结合计',
  other: '其他办结',
  attention: '需关注',
}
function Filters({ q, set }: { q: Row; set: (q: Row) => void }) {
  return (
    <>
      <Segmented
        value={q.scope}
        options={[
          { value: 'team', label: '团队' },
          { value: 'mine', label: '个人' },
        ]}
        onChange={(v) => set({ ...q, scope: v })}
      />
      {['domainId', 'ownerId'].map((k) => (
        <Control
          key={k}
          k={k}
          value={q[k]}
          className="recap-filter"
          onChange={(v: string) => set({ ...q, [k]: v })}
        />
      ))}
    </>
  )
}
function Recap({ done }: { done: () => void }) {
  const [q, set] = useState<Row>({ ...period('本周'), scope: 'team' }),
    [preset, choose] = useState('本周'),
    [group, focus] = useState(''),
    m = useApp()
  const query = useData('recaps?' + qs(q))
  const [busy, wait] = useState(false)
  return (
    <>
      <div className="recap-toolbar">
        <Segmented
          value={preset}
          options={['本周', '上周', '本月', '上月', '自定义']}
          onChange={(v) => {
            choose(v)
            if (v !== '自定义') set({ ...q, ...period(v) })
          }}
        />
        <Filters q={q} set={set} />
        {preset === '自定义' && (
          <>
            <Select
              value={q.period}
              onChange={(v) => set({ ...q, period: v })}
              options={[
                { value: 'week', label: '周报' },
                { value: 'month', label: '月报' },
              ]}
            />
            {['from', 'to'].map((k) => (
              <Input
                aria-label={k === 'from' ? '开始日期' : '结束日期'}
                key={k}
                type="date"
                className="recap-date"
                value={q[k]}
                onChange={(e) => e.target.value && set({ ...q, [k]: e.target.value })}
              />
            ))}
          </>
        )}
      </div>
      <Async query={query}>
        {(d) => {
          const hit = (r: Row, k: string) =>
            !k ||
            (k === 'attention'
              ? r.attention
              : r.events.some((e: Row) =>
                  k === 'delivered' ? e.delivery : k === 'other' ? e.other : e.kind === k,
                ))
          const list = d.items.filter((r: Row) => hit(r, group))
          const domains = Array.from(
            new Set<string>(list.flatMap((r: Row) => r.events.map((e: Row) => e.domain))),
          )
          return (
            <>
              <div className="period-line">
                <span>
                  {q.from} 至 {q.to}　·　取数于 {fmt(d.takenAt)}
                </span>
                <Space wrap>
                  <Button
                    icon={<Download size={15} />}
                    onClick={() => download('recaps/export?' + qs(q), '周期回顾.xlsx')}
                  >
                    导出 Excel
                  </Button>
                  <Button
                    type="primary"
                    loading={busy}
                    disabled={!d.items.length}
                    icon={<Sparkles size={15} />}
                    onClick={async () => {
                      wait(true)
                      try {
                        await call('reports', q)
                        await refresh()
                        done()
                      } finally {
                        wait(false)
                      }
                    }}
                  >
                    AI 生成{q.period === 'week' ? '周报' : '月报'}
                  </Button>
                </Space>
              </div>
              <div className="recap-numbers">
                {Object.keys(groups).map((k) => (
                  <button key={k} aria-pressed={group === k} onClick={() => focus(group === k ? '' : k)}>
                    {groups[k]}
                    <b>{d.counts[k]}</b>
                  </button>
                ))}
              </div>
              <div className="recap-layout">
                <div className="panel pad">
                  <div className="progress-tools">
                    <h3>{groups[group] || '推进动态'}</h3>
                    <small className="muted">每项按需求去重 · {list.length} 条</small>
                  </div>
                  {!list.length && <Empty description="此范围暂无动态，请调整周期或筛选条件" />}
                  {domains.map((domain) => (
                    <div key={domain} className="recap-domain">
                      <h3>{domain}</h3>
                      {list
                        .filter((r: Row) => r.events.some((e: Row) => e.domain === domain))
                        .map((r: Row) => (
                          <button key={r.id} className="story" onClick={() => m.open(r.id)}>
                            <b>{r.title}</b>　<Badge r={r} />
                            {r.events
                              .filter((e: Row) => e.domain === domain)
                              .map((e: Row, i: number) => (
                                <div key={i}>
                                  <time>{e.date.slice(5)}</time>
                                  <span>
                                    {e.label}　{e.text}{' '}
                                    <small>
                                      {e.actorName} · {display(m, 'ownerId', e.ownerId)}
                                      {e.fallback ? '（当前归属）' : ''}
                                    </small>
                                  </span>
                                </div>
                              ))}
                            {r.nextStep && <p>下一步　{r.nextStep}</p>}
                          </button>
                        ))}
                    </div>
                  ))}
                </div>
                <div className="panel pad recap-side">
                  {['attention', 'new', 'delivered', 'closed', 'other'].map((k) => (
                    <div key={k}>
                      <h3>
                        {groups[k]} · {d.counts[k]}
                      </h3>
                      {d.items
                        .filter((r: Row) => hit(r, k))
                        .map((r: Row) => (
                          <button key={r.id} onClick={() => m.open(r.id)}>
                            {r.title}
                            <small>{(k === 'attention' && r.riskDesc) || r.reqNo}</small>
                          </button>
                        ))}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )
        }}
      </Async>
    </>
  )
}
function Draft({ r, close, again }: { r: Row; close: () => void; again: () => void }) {
  const { message } = AntApp.useApp()
  const editor = useRef<ComponentRef<typeof Input.TextArea>>(null)
  const [body, set] = useState(r.body),
    [busy, wait] = useState(false)
  return (
    <Modal open width={820} title={r.title} onCancel={close} footer={null}>
      <p className="muted">
        私人草稿 · 第 {r.version} 版 · 取数于 {fmt(r.takenAt)}
      </p>
      <Input.TextArea
        ref={editor}
        aria-label="报告正文"
        maxLength={1000000}
        autoSize={{ minRows: 12, maxRows: 20 }}
        value={body}
        onChange={(e) => set(e.target.value)}
      />
      <div className="recap-toolbar">
        <Button
          type="primary"
          loading={busy}
          disabled={!body.trim() || body === r.body}
          onClick={async () => {
            wait(true)
            try {
              await call('reports/' + r.id, { version: r.version, body }, 'PATCH')
              message.success('已保存新版本')
              await refresh()
              close()
            } finally {
              wait(false)
            }
          }}
        >
          保存修改
        </Button>
        <Button
          disabled={!body}
          onClick={async () => {
            try {
              await call('reports/' + r.id)
            } catch {
              // 接口层已提示错误，权限复核失败时不能复制正文。
              return
            }
            if (!editor.current) return
            if (await copyText(body)) {
              message.success('已复制')
            } else {
              editor.current?.focus({ cursor: 'all', preventScroll: true })
              message.warning('自动复制失败，请手动复制已选中的正文')
            }
          }}
        >
          复制正文
        </Button>
        <Button
          disabled={body !== r.body}
          onClick={() => download('reports/' + r.id + '/export', r.title + '.txt')}
        >
          导出报告
        </Button>
        <Button
          onClick={async () => {
            await call('reports', r.filters)
            again()
            close()
          }}
        >
          重新生成新草稿
        </Button>
        {!!r.revisions.length && (
          <Select
            placeholder="载入历史版本"
            options={r.revisions.map((v: Row) => ({ value: v.version, label: '第 ' + v.version + ' 版' }))}
            onChange={(v) => set(r.revisions.find((x: Row) => x.version === v).body)}
          />
        )}
      </div>
      <details>
        <summary>引用需求 · {r.sources.length}</summary>
        {r.sources.map((v: Row) => (
          <p key={v.id}>
            <a target="_blank" rel="noreferrer" href={'/requirements/' + v.id}>
              {v.reqNo}　{v.title}
            </a>
          </p>
        ))}
      </details>
    </Modal>
  )
}
function Reports() {
  const data = useData('reports', 4000),
    [selected, open] = useState<Row>()
  return (
    <Async query={data}>
      {(rows) => (
        <div className="panel pad">
          <h3>我的报告</h3>
          <p className="muted">只有你可以查看草稿。重新生成会保留之前的报告。</p>
          {!rows.length && <Empty description="在周期回顾中生成第一份报告" />}
          {rows.map((r: Row) => (
            <div className="report-row" key={r.id}>
              <div>
                <strong>{r.title}</strong>
                <p className="muted">
                  {r.slot ? '定时' : '手动'} · {fmt(r.createdAt)} · 第 {r.version} 版
                </p>
                {r.error && <p className="urgent">{r.error}</p>}
              </div>
              <Space>
                <Tag color={r.state === 'FAILED' ? 'red' : r.state === 'READY' ? 'green' : 'blue'}>
                  {({ FAILED: '失败', READY: '已生成', RUNNING: '生成中', QUEUED: '排队中' } as Row)[r.state]}
                </Tag>
                {r.state === 'READY' && (
                  <Button onClick={async () => open(await call('reports/' + r.id))}>查看草稿</Button>
                )}
                {r.state === 'FAILED' && (
                  <Button
                    onClick={async () => {
                      await call('reports/' + r.id + '/retry', {})
                      data.refetch()
                    }}
                  >
                    重试
                  </Button>
                )}
              </Space>
            </div>
          ))}
          {selected && <Draft r={selected} close={() => open(undefined)} again={() => data.refetch()} />}
        </div>
      )}
    </Async>
  )
}
function Schedules() {
  const query = useData('report-schedules'),
    [edit, set] = useState<Row>(),
    m = useApp()
  const save = async (s: Row) => {
    await call('report-schedules', s)
    set(undefined)
    await query.refetch()
  }
  const label = (s: Row) =>
    s.period === 'week'
      ? '周' + '一二三四五六日'[s.weekday - 1]
      : s.weekday
        ? '每月 ' + s.weekday + ' 日'
        : '每月末'
  return (
    <div className="panel pad">
      <div className="progress-tools">
        <h3>定时生成</h3>
        <Button
          icon={<CalendarClock size={15} />}
          onClick={() => set({ period: 'week', weekday: 5, clock: '17:00', scope: 'mine', enabled: true })}
        >
          新增计划
        </Button>
      </div>
      <p className="muted">按北京时间执行，服务恢复后补生成错过的周期。无对应日期时按月末执行。</p>
      <Async query={query}>
        {(rows) =>
          rows.length ? (
            rows.map((s: Row) => (
              <div className="report-row" key={s.id}>
                <div>
                  <b>
                    {label(s)} {s.clock} · {s.filters.scope === 'mine' ? '个人' : '团队'}
                    {s.period === 'week' ? '周报' : '月报'}
                  </b>
                  <p className="muted">
                    {s.filters.domainId ? display(m, 'domainId', s.filters.domainId) : '全部板块'} ·{' '}
                    {s.filters.ownerId ? display(m, 'ownerId', s.filters.ownerId) : '全部负责人'}　
                    {s.enabled ? '下次 ' + fmt(s.nextAt) : '已停用'}
                  </p>
                </div>
                <Space>
                  <Button onClick={() => set({ ...s, ...s.filters })}>编辑计划</Button>
                  <Switch
                    aria-label="启用计划"
                    checked={s.enabled}
                    onChange={(enabled) => save({ ...s, ...s.filters, enabled })}
                  />
                </Space>
              </div>
            ))
          ) : (
            <Empty description="暂无定时计划" />
          )
        }
      </Async>
      {edit && (
        <Modal
          open
          title="定时计划"
          onCancel={() => set(undefined)}
          onOk={() => save(edit)}
          okText="保存计划"
        >
          <div className="recap-toolbar">
            <Segmented
              options={[
                { value: 'week', label: '周报' },
                { value: 'month', label: '月报' },
              ]}
              value={edit.period}
              onChange={(period) => set({ ...edit, period, weekday: period === 'week' ? 5 : 0 })}
            />
            <Select
              className="recap-weekday"
              value={edit.weekday}
              options={Array.from({ length: edit.period === 'week' ? 7 : 32 }, (_, i) => {
                const weekday = edit.period === 'week' ? i + 1 : i
                return { value: weekday, label: label({ ...edit, weekday }) }
              })}
              onChange={(weekday) => set({ ...edit, weekday })}
            />
            <Input
              type="time"
              className="recap-clock"
              value={edit.clock}
              onChange={(e) => set({ ...edit, clock: e.target.value })}
            />
          </div>
          <div className="recap-toolbar">
            <Filters q={edit} set={set} />
          </div>
        </Modal>
      )}
    </div>
  )
}
export function Recaps() {
  const [tab, set] = useState('recap')
  return (
    <>
      <h1>团队回顾</h1>
      <Tabs
        activeKey={tab}
        onChange={set}
        items={[
          { key: 'recap', label: '周期回顾', children: <Recap done={() => set('reports')} /> },
          { key: 'reports', label: '我的报告', children: <Reports /> },
          { key: 'schedule', label: '定时设置', children: <Schedules /> },
        ]}
      />
    </>
  )
}

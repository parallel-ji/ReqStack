import { useState } from 'react'
import { Button, Empty, Input, Segmented } from 'antd'
import { Search, ChevronLeft, ArrowUpRight, CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Row, day, tasks } from '../../../packages/shared'
import { Async, Control, display, Badge, qs, useApp, useData } from './common'
import { Detail } from './detail'

function group(r: Row) {
  const t = r.todos
  if (t.includes('hold')) return '挂起复看'
  if (t.includes('today') || t.includes('overdue') || r.due === day()) return '今天要跟进'
  if (t.includes('claim')) return '待认领'
  if (t.includes('missing')) return '待补齐'
  if (t.includes('stale') || t.includes('soon')) return '建议关注'
  return '其他进行中'
}
const groups = ['今天要跟进', '建议关注', '待认领', '待补齐', '挂起复看', '其他进行中']
function Desk({ data }: { data: Row }) {
  const m = useApp(),
    [selected, select] = useState(''),
    [mobile, show] = useState(false)
  const [todo, pick] = useState('')
  const rows: Row[] = (data.items || data.pending).filter(
    (r: Row) => r.status !== 'DONE' && (!todo || r.todos.includes(todo)),
  )
  const ordered = groups.map((name) => ({
    name,
    rows: rows
      .filter((r) => group(r) === name)
      .sort((a, b) => b.overdueDays - a.overdueDays || a.priority.localeCompare(b.priority)),
  }))
  const current = rows.find((r) => r.id === selected) ?? ordered.find((g) => g.rows.length)?.rows[0]
  return (
    <>
      <div className="agenda-tabs">
        {Object.entries(tasks).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={todo === k}
            onClick={() => {
              pick(todo === k ? '' : k)
              show(false)
            }}
          >
            {label} <b>{data.counts[k] ?? 0}</b>
          </button>
        ))}
      </div>
      <div className={'desk ' + (mobile && current ? 'reading' : '')}>
        <div className="agenda">
          {todo ? (
            <div className="filter-title">
              {tasks[todo]}{' '}
              <Button type="link" onClick={() => pick('')}>
                清除筛选
              </Button>
            </div>
          ) : null}
          {(todo ? [{ name: tasks[todo], rows: rows.filter((r) => r.todos.includes(todo)) }] : ordered).map(
            (g) =>
              !!g.rows.length && (
                <div key={g.name}>
                  <h3>
                    {g.name}
                    <small>{g.rows.length}</small>
                  </h3>
                  {g.rows.map((r) => (
                    <button
                      className="agenda-item"
                      aria-pressed={r.id === current?.id}
                      key={r.id}
                      onClick={() => {
                        select(r.id)
                        show(true)
                      }}
                    >
                      <span>
                        <strong>{r.title}</strong>
                        <Badge r={r} k="priority" />
                      </span>
                      <span className="line-clamp">
                        {r.holdReason ||
                          r.nextStep ||
                          r.latestProgress ||
                          r.reason ||
                          display(m, 'domainId', r.domainId)}
                      </span>
                      <span>
                        <Badge r={r} />
                        <small className={r.overdueDays ? 'urgent' : ''}>
                          {r.overdueDays
                            ? '逾期 ' + r.overdueDays + ' 天'
                            : r.todos.map((k: string) => tasks[k]).join(' · ') || r.due}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              ),
          )}
          {!rows.some((r) => !todo || r.todos.includes(todo)) && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无匹配需求" />
          )}
        </div>
        <div className="reader" key={current?.id}>
          {current ? (
            <>
              <div className="reader-nav">
                <Button
                  type="text"
                  className="agenda-back"
                  onClick={() => show(false)}
                  icon={<ChevronLeft size={15} />}
                >
                  返回列表
                </Button>
                <Link to={'/requirements/' + current.id}>
                  独立页面 <ArrowUpRight size={14} />
                </Link>
              </div>
              <Detail id={current.id} />
            </>
          ) : (
            <Empty description="当前范围没有进行中的需求">
              <Button type="primary" onClick={() => m.edit({})}>
                快速录入
              </Button>
            </Empty>
          )}
        </div>
      </div>
      {data.activity?.length > 0 && (
        <details className="activity-list">
          <summary>最近活动</summary>
          {data.activity.map((e: Row) => (
            <p key={e.id}>
              {e.actorName} · {e.action}　
              <button onClick={() => m.open(e.reqId)}>{e.requirement?.title}</button>
            </p>
          ))}
        </details>
      )}
    </>
  )
}
export function Home() {
  const [q, set] = useState<Row>({ view: 'owned' }),
    data = useData('dashboard?' + qs(q), 60000)
  return (
    <div className="workspace">
      <div className="heading">
        <div className="work-title">
          <h1>我的工作台</h1>
          <CalendarDays size={15} />
          {day()}
        </div>
      </div>
      <div className="desk-filters">
        <Input
          allowClear
          prefix={<Search size={15} />}
          placeholder="筛选当前需求"
          onChange={(e) => set({ ...q, q: e.target.value })}
        />
        {['domainId', 'ownerId', 'priority'].map((k) => (
          <Control key={k} k={k} value={q[k]} onChange={(v: string) => set({ ...q, [k]: v })} />
        ))}
      </div>
      <div className="workspace-scope">
        <Segmented
          options={[
            { label: '我负责的', value: 'owned' },
            { label: '与我相关', value: 'collaborating' },
            { label: '全部可见', value: 'all' },
          ]}
          value={q.view || 'owned'}
          onChange={(view) => set({ ...q, view })}
        />
      </div>
      <Async query={data}>{(d) => <Desk data={d} />}</Async>
    </div>
  )
}

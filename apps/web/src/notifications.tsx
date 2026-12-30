import { useEffect, useState } from 'react'
import { App as AntApp, Button, Empty, Pagination, Segmented, Space } from 'antd'
import { Bell, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Row } from '../../../packages/shared'
import { Async, call, fmt, qs, refresh, useData } from './common'

const pageSize = 20

export function Notifications() {
  const { message } = AntApp.useApp()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [page, setPage] = useState(1)
  const [busy, wait] = useState(false)
  const go = useNavigate()
  const query = useData('notifications?' + qs({ filter, page, pageSize }), 30000)
  const data = query.data as Row | undefined

  useEffect(() => {
    if (data && !data.items.length && page > 1)
      setPage(Math.max(1, Math.ceil(data.total / pageSize)))
  }, [data, page])

  async function readAll() {
    wait(true)
    try {
      await call('notifications/read-all', {}, 'POST')
      await refresh()
      message.success('已全部标为已读')
    } catch {
    } finally {
      wait(false)
    }
  }

  async function open(n: Row) {
    if (!n.readAt) {
      try {
        await call('notifications/' + n.id + '/read', {}, 'POST')
      } catch {
        return
      }
      void refresh()
    }
    go('/requirements/' + n.reqId)
  }

  return (
    <div className="notifications">
      <div className="notice-head">
        <div className="work-title">
          <h1>站内信</h1>
          {data && (
            <span>
              共 {data.total} 条{data.unread ? ` · ${data.unread} 条未读` : ''}
            </span>
          )}
        </div>
        <Space wrap>
          <Segmented
            value={filter}
            options={[
              { value: 'all', label: '全部' },
              { value: 'unread', label: '未读' },
            ]}
            onChange={(v) => {
              setFilter(v as 'all' | 'unread')
              setPage(1)
            }}
          />
          <Button
            icon={<Check size={14} />}
            disabled={!data?.unread || busy}
            loading={busy}
            onClick={readAll}
          >
            全部已读
          </Button>
        </Space>
      </div>
      <Async query={query}>
        {(d: Row) => (
          <>
            {d.items.length ? (
              <div className="notice-list">
                {d.items.map((n: Row) => (
                  <button
                    key={n.id}
                    type="button"
                    className={'notice-item' + (n.readAt ? '' : ' unread')}
                    onClick={() => open(n)}
                  >
                    <span className="notice-dot" aria-hidden="true" />
                    <span className="notice-main">
                      <span className="notice-meta">
                        <Bell size={14} />
                        <b>{n.actorName}</b>
                        <span>记录了进展</span>
                        <time>{fmt(n.createdAt)}</time>
                      </span>
                      <strong>
                        {n.reqNo} · {n.title}
                      </strong>
                      <span className="notice-snippet">{n.snippet}</span>
                      <small>
                        进展日期 {n.occurredOn} · {n.readAt ? '已读' : '未读'}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="notice-empty">
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={filter === 'unread' ? '暂无未读站内信' : '暂无站内信'}
                />
              </div>
            )}
            {d.total > pageSize && (
              <div className="notice-pager">
                <Pagination
                  current={d.page}
                  pageSize={d.pageSize}
                  total={d.total}
                  showSizeChanger={false}
                  size="small"
                  onChange={setPage}
                />
              </div>
            )}
          </>
        )}
      </Async>
    </div>
  )
}

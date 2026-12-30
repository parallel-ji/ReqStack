import { Progress, NextAction, People } from './progress'
import { ActionCards } from './pi-center'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, Modal, Upload, Alert, Descriptions, Space, Tabs, Checkbox, Popconfirm } from 'antd'
import { AiControls, AiProgress, Business, Feedback } from './ai'
import { StatusBadge } from './status'
import { Row, suggestions, workflow } from '../../../packages/shared'
import {
  api,
  Async,
  Badge,
  call,
  Dialog,
  display,
  download,
  FlowMarks,
  fmt,
  labels,
  NoRows,
  refresh,
  useApp,
  useData,
} from './common'

function FieldValue({ k, value }: { k: string; value: any }) {
  const m = useApp()
  return ['risk', 'priority', 'status'].includes(k) ? (
    <Badge k={k} r={{ [k]: value }} />
  ) : (
    <>{display(m, k, value)}</>
  )
}
const path = (r: Row) => 'requirements/' + r.id

export function transition(m: Row, r: Row, target: string, ask: (d: Dialog) => void) {
  if (target !== 'IN_PROGRESS' && target !== 'DONE') return
  const done = target === 'DONE',
    rules = workflow(m.config ?? {})
  if (done && r.gaps?.length) {
    Modal.confirm({
      title: '完成前请先补齐信息',
      content: r.gaps.join('、'),
      okText: '去补齐',
      cancelText: '取消',
      onOk: () => m.edit(r),
    })
    return
  }
  ask({
    title: done ? '完成需求' : r.status === 'DONE' ? '重新打开需求' : '开始跟进',
    keys: done ? ['completionType*', 'reason' + (rules.requireNote ? '*' : '')] : [],
    initial: done
      ? {
          completionType: m.dict.find((d: Row) => d.kind === 'completion' && d.active && d.code === 'NORMAL')
            ?.code,
        }
      : {},
    extra: (
      <>
        <p>{r.title}</p>
        <p className="muted">
          {display(m, 'status', r.status)} → {display(m, 'status', target)}
          {done ? ' · 完成后停止跟进提醒' : ''}
        </p>
      </>
    ),
    submit: (v) => api.transition(r.id, r.version, target, v),
  })
}
function hold(m: Row, r: Row) {
  const rules = workflow(m.config ?? {})
  m.ask({
    title: r.isHeld ? '解除挂起' : '挂起需求',
    keys: r.isHeld
      ? []
      : [
          'holdReason' + (rules.requireHoldReason ? '*' : ''),
          'nextFollowUpAt' + (rules.requireReviewDate ? '*' : ''),
        ],
    extra: (
      <p className="muted">
        {r.isHeld ? '解除后保留原跟进日期和排期。' : '挂起不会改变主状态，下次跟进日期用于提醒复看。'}
      </p>
    ),
    initial: { nextFollowUpAt: r.nextFollowUpAt },
    submit: (v: Row) =>
      api.hold(r.id, {
        version: r.version,
        isHeld: !r.isHeld,
        ...v,
        ...(!r.isHeld ? { nextFollowUpAt: v.nextFollowUpAt || null } : {}),
      }),
  })
}
function ResultItem({ r, item }: { r: Row; item: Row }) {
  const m = useApp(),
    [chosen, set] = useState<string[]>([])
  if (!item.payload)
    return (
      <div className="entry">
        <span className="muted">
          {fmt(item.createdAt)} · v{item.sourceVersion}
        </span>
        {item.sourceVersion !== r.version && <Alert type="warning" message="需求已更新，请核对分析内容" />}
        <Business data={item.business} />
      </div>
    )
  const opts = suggestions(
    item.payload,
    m.domains.filter((x: Row) => x.active),
    m.dict.filter((x: Row) => x.active),
  )
  return (
    <div className="entry">
      <b>
        {item.actorName} · {item.analysisId}
      </b>{' '}
      <span className="muted">
        {fmt(item.createdAt)} · v{item.sourceVersion}
      </span>
      {item.sourceVersion !== r.version && <Alert type="warning" message="需求已变化，请重新核对建议" />}
      {item.business && <Business data={item.business} />}
      <h4 className="ai-private">内部评估与采纳 · 仅授权人员可见</h4>
      {opts.domainId && opts.domainId !== r.domainId && (
        <Alert type="info" message="采纳新板块会将原内部评估保留在历史中。请分开确认板块与内部评估。" />
      )}
      <Checkbox.Group value={chosen} onChange={(v) => set(v as string[])}>
        {Object.entries(opts).map(([k, v]) => (
          <div key={k} className="my-2">
            <Checkbox value={k} disabled={!r.canManage || r.status === 'DONE'}>
              {labels[k]}　<FieldValue k={k} value={r[k]} /> → <FieldValue k={k} value={v} />
              {item.adopted?.includes(k) && <StatusBadge code="已采纳" />}
            </Checkbox>
          </div>
        ))}
      </Checkbox.Group>
      {['relatedSystems', 'dependencies', 'impactScope', ...(item.business ? [] : ['questions'])].map(
        (k, i) =>
          item.payload[k] && (
            <p key={k}>
              {['关联系统', '依赖', '影响范围', '疑问点'][i]}　{display(m, k, item.payload[k])}
            </p>
          ),
      )}
      {item.payload.priorityBasis && <p>优先级依据　{item.payload.priorityBasis}</p>}
      {item.payload.workloadBasis && <p>估算依据　{item.payload.workloadBasis}</p>}
      {item.payload.sources?.length > 0 && (
        <p>参考资料（待核对）　{display(m, 'sources', item.payload.sources)}</p>
      )}
      {Array.isArray(item.payload.similar) &&
        item.payload.similar.map((v: Row, i: number) => (
          <p key={i}>
            相似需求　{String(v.reqNo)} · {String(v.reason)}
          </p>
        ))}
      <details>
        <summary>查看完整 JSON</summary>
        <pre>{JSON.stringify(item.payload, null, 2)}</pre>
      </details>
      {r.canManage && r.status !== 'DONE' && (
        <Button
          className="mt-3"
          disabled={!chosen.length}
          onClick={async () => {
            await call(path(r) + '/agent-results/' + item.id + '/adopt', {
              fields: chosen,
              version: r.version,
            })
            set([])
            refresh()
          }}
        >
          采纳所选建议
        </Button>
      )}
    </div>
  )
}
function Body({ r }: { r: Row }) {
  const [busy, wait] = useState(false)
  const m = useApp(),
    active = r.status !== 'DONE',
    manager = r.canManage && active
  const doIt = async (suffix: string, method = 'POST') => {
    wait(true)
    try {
      await call(path(r) + suffix, { version: r.version }, method)
      await refresh()
    } finally {
      wait(false)
    }
  }
  const info = (keys: string[]) => (
    <Descriptions
      size="small"
      column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}
      items={keys.map((k) => ({ key: k, label: labels[k], children: <FieldValue k={k} value={r[k]} /> }))}
    />
  )
  const entries = (rows: Row[], render: (v: Row) => React.ReactNode) =>
    rows.length ? (
      rows.map((v) => (
        <div key={v.id} className="entry">
          <b>{v.actorName}</b>　<span className="muted">{fmt(v.createdAt)}</span>
          {render(v)}
        </div>
      ))
    ) : (
      <NoRows />
    )
  const panels: Record<string, React.ReactNode> = {
    跟进: <Progress key={r.id} r={r} />,
    需求信息: (
      <>
        {info([
          'domainId',
          'type',
          'submitterId',
          'submitterName',
          'ownerId',
          'creatorName',
          'createdAt',
          'expectedOnlineDate',
          'plannedOnlineDate',
          'nextFollowUpAt',
          'lastFollowUpAt',
          ...(r.canManage ? ['risk', 'workload', 'evaluationSummary'] : []),
          'tags',
          'participants',
          'source',
          'deliveredAt',
          'closedAt',
          'completionName',
        ])}
        <div className="ticket-list">
          <div className="flex justify-between items-center">
            <b>关联工单</b>
            {r.canLink && (
              <Button
                size="small"
                onClick={() =>
                  m.ask({
                    title: '关联研发工单',
                    keys: ['ticket*', 'url*'],
                    submit: (v: Row) => api.link(r.id, { ticket: v.ticket, url: v.url, version: r.version }),
                  })
                }
              >
                关联工单
              </Button>
            )}
          </div>
          {r.links?.length ? (
            r.links.map((l: Row) => (
              <a key={l.id} href={l.url} target="_blank" rel="noreferrer">
                {l.ticket} ↗
              </a>
            ))
          ) : (
            <span className="muted">暂无关联工单</span>
          )}
        </div>
        <Feedback key={r.feedbackAt || r.id} r={r} />
        {['originalContent', 'description', 'goal', 'riskDesc', 'remark', 'reason']
          .filter((k) => r[k])
          .map((k) => (
            <div className="text-block" key={k}>
              <b>{labels[k]}</b>
              <p>{r[k]}</p>
            </div>
          ))}
      </>
    ),
    'Agent 分析': (
      <>
        <AiControls r={r} />
        <AiProgress r={r} />
        <ActionCards r={r} />
        {r.results.length ? r.results.map((v: Row) => <ResultItem key={v.id} r={r} item={v} />) : <NoRows />}
      </>
    ),
    资料: (
      <>
        {active && (r.canEdit || r.canProgress) && (
          <Upload
            showUploadList={false}
            beforeUpload={async (file) => {
              await api.upload(r.id, r.version, file)
              refresh()
              return false
            }}
          >
            <Button>上传附件</Button>
          </Upload>
        )}
        {entries(r.attachments, (v) => {
          const suffix = '/attachments/' + v.id
          return (
            <div>
              {v.filename}{' '}
              <Space>
                {/\.(pdf|png|jpe?g|gif|webp|txt)$/i.test(v.filename) && (
                  <Button type="link" onClick={() => download(path(r) + suffix, v.filename, true)}>
                    预览
                  </Button>
                )}
                <Button type="link" onClick={() => download(path(r) + suffix, v.filename)}>
                  下载
                </Button>
                {active && (manager || m.me.key === v.actor) && (
                  <Popconfirm title="删除此附件？" onConfirm={() => doIt(suffix, 'DELETE')}>
                    <Button type="text" danger>
                      删除
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            </div>
          )
        })}
      </>
    ),
  }
  return (
    <div className="detail">
      <Space wrap>
        <span className="muted">{r.reqNo}</span>
        <FlowMarks r={r} />
        <Badge r={r} />
        <Badge r={r} k="priority" />
      </Space>
      <h2>{r.title}</h2>
      <People r={r} />
      {(r.goal || r.description || r.originalContent) && (
        <p className="goal-excerpt">{r.goal || r.description || r.originalContent}</p>
      )}
      <Space wrap className="mb-4">
        {active && r.canEdit && (
          <Button disabled={busy} onClick={() => m.edit(r)}>
            编辑
          </Button>
        )}
        {manager && !r.ownerId && (
          <Button loading={busy} onClick={() => doIt('/claim')}>
            认领
          </Button>
        )}
        {r.moves.map((s: string, i: number) => (
          <Button disabled={busy} key={s} type={!i ? 'primary' : 'default'} onClick={() => m.move(r, s)}>
            {s === 'DONE' ? '标记完成' : r.status === 'DONE' ? '重新打开' : '开始跟进'}
          </Button>
        ))}
        {active && r.canPlan && <Button onClick={() => hold(m, r)}>{r.isHeld ? '解除挂起' : '挂起'}</Button>}
        {m.me.admin && (
          <Popconfirm
            title="移入回收站？"
            onConfirm={async () => {
              await doIt('', 'DELETE')
              m.open('')
              if (location.pathname.startsWith('/requirements/')) location.assign('/all')
            }}
          >
            <Button danger type="text">
              删除
            </Button>
          </Popconfirm>
        )}
      </Space>
      {r.gaps.length > 0 && active && (
        <Alert showIcon message={'待补齐 · ' + r.gaps.join('、')} type="warning" />
      )}
      <NextAction r={r} />
      <Tabs
        key={r.id}
        items={['跟进', '需求信息', '资料', 'Agent 分析'].map((label) => ({
          key: label,
          label,
          children: panels[label],
        }))}
      />
    </div>
  )
}
export function Detail({ id }: { id?: string }) {
  const params = useParams()
  const query = useData('requirements/' + (id || params.id))
  return (
    <div className={id ? '' : 'panel pad'}>
      <Async query={query}>{(r) => <Body key={r.id} r={r} />}</Async>
    </div>
  )
}

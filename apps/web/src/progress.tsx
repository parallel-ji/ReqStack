import { useState } from 'react'
import { newUuid } from './uuid'
import { App as AntApp, Button, Input, Space, Modal, Upload, Empty, Tag, Checkbox } from 'antd'
import {
  Bell,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  LockKeyhole,
  Paperclip,
  SquarePen,
} from 'lucide-react'
import { day, Row, shift } from '../../../packages/shared'
import { api, call, display, download, fmt, refresh, submitterAccount, useApp } from './common'

export function People({ r }: { r: Row }) {
  const m = useApp()
  const team = r.participants.filter((p: Row) => p.kind === 'collaborator')
  return (
    <div className="people">
      {['domainId', 'ownerId', 'submitterName', 'expectedOnlineDate', 'plannedOnlineDate'].map((key, i) => (
        <span key={key}>
          <small>{['板块', '负责人', '需求提出人', '期望', '计划'][i]}</small>
          {display(m, key, r[key])}
        </span>
      ))}
      {team.length > 0 && (
        <span>
          <small>协同人</small>
          {display(m, 'participants', team)}
        </span>
      )}
    </div>
  )
}
export function NextAction({ r }: { r: Row }) {
  const m = useApp()
  const edit = () =>
    m.ask({
      title: '调整跟进计划',
      keys: ['nextStep', 'nextFollowUpAt', 'plannedOnlineDate'],
      initial: {
        plannedOnlineDate: r.plannedOnlineDate,
        nextStep: r.nextStep,
        nextFollowUpAt: r.nextFollowUpAt,
      },
      submit: (v: Row) =>
        call(
          'requirements/' + r.id + '/follow-up-plan',
          {
            version: r.version,
            plannedOnlineDate: v.plannedOnlineDate || null,
            nextStep: v.nextStep || null,
            nextFollowUpAt: v.nextFollowUpAt || null,
          },
          'PATCH',
        ),
    })
  if (!r.canSeeInternal && r.status !== 'DONE') return null
  const note: Row = { DONE: r.completionName || '已完成' }
  return (
    <div className="next-action">
      <CalendarClock size={20} />
      <div>
        <strong>
          {note[r.status] || (r.isHeld ? '挂起复看' : '') || (!r.ownerId ? '待认领' : '下一步行动')}
        </strong>
        {r.nextFollowUpAt && r.status !== 'DONE' && (
          <span className={r.nextFollowUpAt <= day() ? 'urgent' : ''}>{r.nextFollowUpAt} 提醒</span>
        )}
        <div>
          {r.isHeld
            ? r.holdReason || '等待复看'
            : r.status === 'DONE'
              ? r.reason || '已停止跟进提醒'
              : r.nextStep || (!r.ownerId ? '认领后设置下一步' : '尚未安排')}
        </div>
      </div>
      {r.canPlan && r.status !== 'DONE' && (
        <Button type="link" onClick={edit}>
          调整计划
        </Button>
      )}
    </div>
  )
}

const drafts = new Map<string, Row>()
function blank() {
  return { occurredOn: day(), content: '', files: [], notify: [], key: newUuid() }
}
export function Progress({ r }: { r: Row }) {
  const { message: toast } = AntApp.useApp()
  const m = useApp(),
    key = m.me.id + '/' + r.id,
    path = 'requirements/' + r.id
  const [draft, put] = useState<Row>(() => drafts.get(key) || blank())
  const [mode, set] = useState(drafts.get(key)?.mode || ''),
    [busy, wait] = useState(false),
    [sharing, show] = useState<Row>(),
    [picking, pick] = useState(false),
    [historyOpen, openHistory] = useState(false)
  const team = (r.participants ?? [])
    .filter((p: Row) => p.kind === 'collaborator' && String(p.userId) !== String(m.me.id))
    .flatMap((p: Row) => {
      const user = m.users?.find((u: Row) => String(u.id) === String(p.userId))
      return user?.active ? [user] : []
    })
  const notify = (draft.notify ?? [])
    .map(String)
    .filter((v: string) => team.some((u: Row) => String(u.id) === v))
  const update = (p: Row) => {
    const value = { ...draft, mode, ...p }
    drafts.set(key, value)
    put(value)
  }
  const reset = () => {
    drafts.delete(key)
    put(blank())
    set('')
  }
  const progress = mode === 'progress',
    active = r.status !== 'DONE',
    events: Row[] = r.timeline ?? [],
    history = events.slice(1),
    shown = historyOpen ? events : events.slice(0, 1)
  async function save() {
    wait(true)
    let version = r.version,
      entryId = draft.entryId,
      notified = 0
    try {
      if (progress && !entryId) {
        const result = await call(
          path + '/follow-ups',
          {
            version,
            content: draft.content,
            occurredOn: draft.occurredOn,
            ...(notify.length ? { notifyUserIds: notify } : {}),
            ...(draft.plan
              ? { nextStep: draft.nextStep || null, nextFollowUpAt: draft.nextFollowUpAt || null }
              : {}),
          },
          'POST',
          false,
          draft.key,
        )
        version = result.version
        entryId = result.entryId
        notified = notify.length
        update({ entryId, notify: [] })
      }
      const remaining = [...draft.files]
      while (remaining.length) {
        await api.upload(r.id, version, remaining[0].originFileObj, entryId)
        remaining.shift()
        update({ entryId, files: [...remaining] })
        version++
      }
      reset()
      toast.success(
        progress
          ? notified
            ? `进展已记录，已通知 ${notified} 位协同人`
            : draft.entryId
              ? '剩余附件已上传'
              : '进展已记录'
          : '资料已添加',
      )
    } catch {
      if (entryId) toast.warning('正文已保存，剩余附件可重试')
    } finally {
      await refresh()
      wait(false)
    }
  }
  return (
    <div className="progress">
      <div className="progress-tools">
        <strong>全部动态 · {events.length}</strong>
        {active && !mode && (
          <Space wrap>
            {(r.canProgress || r.canEdit) && (
              <Button icon={<Paperclip size={15} />} onClick={() => set('file')}>
                加资料
              </Button>
            )}
            {r.canProgress && (
              <Button type="primary" icon={<SquarePen size={15} />} onClick={() => set('progress')}>
                记进展
              </Button>
            )}
          </Space>
        )}
      </div>
      {active && mode && (
        <div className="compose">
          {progress && (
            <>
              <label>
                进展日期{' '}
                <Input
                  aria-label="进展日期"
                  type="date"
                  disabled={!!draft.entryId || busy}
                  max={day()}
                  value={draft.occurredOn}
                  onChange={(e) => update({ occurredOn: e.target.value })}
                />
              </label>
              <Input.TextArea
                aria-label="进展内容"
                disabled={!!draft.entryId || busy}
                autoFocus
                rows={3}
                maxLength={12000}
                placeholder="这次确认了什么？有什么结果或待解决的问题？"
                value={draft.content}
                onChange={(e) => update({ content: e.target.value })}
              />
              {r.canPlan && !draft.entryId && (
                <Checkbox
                  disabled={busy}
                  checked={!!draft.plan}
                  onChange={(e) =>
                    update({ plan: e.target.checked, nextStep: r.nextStep, nextFollowUpAt: r.nextFollowUpAt })
                  }
                >
                  同时调整下一步与提醒
                </Checkbox>
              )}
              {draft.plan && !draft.entryId && (
                <Space wrap>
                  <Input
                    placeholder="下一步行动"
                    value={draft.nextStep ?? ''}
                    onChange={(e) => update({ nextStep: e.target.value })}
                  />
                  <Input
                    aria-label="提醒日期"
                    type="date"
                    value={draft.nextFollowUpAt ?? ''}
                    onChange={(e) => update({ nextFollowUpAt: e.target.value })}
                  />
                  <Button onClick={() => update({ nextFollowUpAt: shift(1) })}>明天</Button>
                </Space>
              )}
              <div className="notify-line">
                <Button
                  icon={<Bell size={14} />}
                  disabled={!!draft.entryId || busy || !team.length}
                  onClick={() => pick(true)}
                >
                  通知协同人{notify.length ? `（${notify.length}）` : ''}
                </Button>
                {!draft.entryId && (
                  <small>
                    {team.length
                      ? notify.length
                        ? '已选择：' +
                          notify
                            .map((v: string) => team.find((u: Row) => String(u.id) === v)?.name)
                            .join('、')
                        : '保存进展时以站内信通知选中的协同人'
                      : '当前需求暂无可通知的协同人'}
                  </small>
                )}
              </div>
            </>
          )}
          <Upload
            multiple
            disabled={busy}
            beforeUpload={() => false}
            fileList={draft.files}
            onChange={(v) => update({ files: v.fileList })}
          >
            <Button icon={<Paperclip size={14} />}>选择附件</Button>
          </Upload>
          <small>
            {r.canSeeInternal
              ? '默认仅内部可见，负责人可在保存后预览并同步进展及所附资料。'
              : '作为业务资料上传，负责人和协同人可见。'}
          </small>
          <Space>
            <Button
              type="primary"
              loading={busy}
              disabled={progress ? !draft.content.trim() || !draft.occurredOn : !draft.files.length}
              onClick={save}
            >
              {draft.entryId ? '重试上传' : progress ? '保存进展' : '保存资料'}
            </Button>
            <Button disabled={busy} onClick={reset}>
              取消
            </Button>
          </Space>
        </div>
      )}
      {!events.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无动态" />}
      {shown.map((e) => (
        <article key={e.key} className={'event ' + e.kind}>
          <div className="event-head">
            <b>{e.actorName}</b>
            <span>{e.label}</span>
            {e.kind === 'progress' && events.find((v) => v.kind === 'progress') === e && (
              <Tag color="blue">最新进展</Tag>
            )}
            <time>
              {e.date === day(e.createdAt) ? fmt(e.createdAt) : e.date + ' · 补录于 ' + fmt(e.createdAt)}
            </time>
          </div>
          {e.content && <p>{e.content}</p>}
          {e.conclusion && <p>{e.conclusion}</p>}
          {e.nextStep && (
            <p className="muted">
              <CornerDownRight size={13} /> {e.nextStep}
            </p>
          )}
          {e.files?.map((file: Row) => (
            <Button
              type="link"
              key={file.id}
              onClick={() => download(path + '/attachments/' + file.id, file.filename)}
              icon={<Paperclip size={14} />}
            >
              {file.filename}
            </Button>
          ))}
          {e.kind === 'progress' && r.canSeeInternal && (
            <div className="share-line">
              {e.sharedAt ? (
                '已同步给提报人'
              ) : (
                <>
                  <LockKeyhole size={12} /> 内部可见
                  {active && r.canPlan && (
                    <Button type="link" size="small" onClick={() => show(e)}>
                      同步给提报人
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </article>
      ))}
      {history.length > 0 && (
        <Button
          type="link"
          className="history-toggle"
          icon={historyOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          aria-expanded={historyOpen}
          onClick={() => openHistory((v) => !v)}
        >
          {historyOpen ? '收起历史动态' : `展开历史动态（${history.length}）`}
        </Button>
      )}
      {picking && (
        <Modal
          open
          title="通知协同人"
          onCancel={() => pick(false)}
          footer={
            <Button type="primary" onClick={() => pick(false)}>
              确定
            </Button>
          }
        >
          {draft.entryId ? (
            <p>进展已保存，站内信已发送，剩余附件可直接重试上传。</p>
          ) : (
            <>
              <p>保存进展时，将以站内信通知以下选中的协同人。</p>
              {team.length ? (
                <>
                  <Checkbox
                    disabled={busy}
                    checked={notify.length === team.length}
                    indeterminate={notify.length > 0 && notify.length < team.length}
                    onChange={(e) =>
                      update({ notify: e.target.checked ? team.map((u: Row) => String(u.id)) : [] })
                    }
                  >
                    全选
                  </Checkbox>
                  <Checkbox.Group
                    className="notify-options"
                    disabled={busy}
                    value={notify}
                    onChange={(values) => update({ notify: values.map(String) })}
                    options={team.map((u: Row) => ({ label: u.name, value: String(u.id) }))}
                  />
                  {notify.length > 0 && (
                    <small>
                      已选择：
                      {notify.map((v: string) => team.find((u: Row) => String(u.id) === v)?.name).join('、')}
                    </small>
                  )}
                </>
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前需求暂无可通知的协同人" />
              )}
            </>
          )}
        </Modal>
      )}
      {sharing && (
        <Modal
          open
          title={'同步给提报账号 · ' + submitterAccount(m, r.submitterId)}
          onCancel={() => show(undefined)}
          okButtonProps={{ disabled: !r.submitterId }}
          okText="确认同步"
          onOk={async () => {
            await call(path + '/follow-ups/' + sharing.id + '/share', { version: r.version })
            show(undefined)
            await refresh()
          }}
        >
          <p>
            {r.submitterId
              ? '确认下列内容可以对外展示。同步后不能追加附件。'
              : '请先在需求信息中关联提报账号。'}
          </p>
          <pre>
            {sharing.content}
            {sharing.conclusion && '\n' + sharing.conclusion}
          </pre>
          {sharing.files?.map((f: Row) => (
            <p key={f.id}>附件　{f.filename}</p>
          ))}
        </Modal>
      )}
    </div>
  )
}

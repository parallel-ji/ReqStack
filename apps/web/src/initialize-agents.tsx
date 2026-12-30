import { useState } from 'react'
import { Alert, Button, Modal, Tag } from 'antd'
import { Bot, BookOpenCheck } from 'lucide-react'
import { call, refresh, useData } from './common'

const statuses = {
  READY: ['待创建', 'blue'],
  CREATED: ['已创建并绑定', 'green'],
  BOUND: ['已绑定，跳过', 'default'],
  DISABLED: ['绑定已停用，跳过', 'default'],
  CONFLICT: ['存在同名智能体', 'orange'],
  SKIPPED: ['未选择，跳过', 'default'],
}
type Initialization = {
  model: string
  modelKey: string
  provider: string
  version: string
  items: { scene: 'business' | 'internal' | 'report'; name: string; status: keyof typeof statuses }[]
}

export function InitializeAgents({ modelId, close }: { modelId: string; close: () => void }) {
  const path = 'ai/models/' + modelId + '/initialize'
  const preview = useData(path)
  const [result, setResult] = useState<Initialization>()
  const [saving, setSaving] = useState(false)
  const data: Initialization | undefined = result ?? preview.data
  const pending = data?.items.filter((x) => x.status === 'READY').map((x) => x.scene) ?? []
  const conflict = data?.items.some((x) => x.status === 'CONFLICT')
  const submit = async () => {
    if (!data || !pending.length || saving) return
    setSaving(true)
    try {
      const saved: Initialization = await call(path, { version: data.version, scenes: pending })
      setResult(saved)
      await refresh()
    } catch {
      await preview.refetch()
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      open
      title={result ? '初始化结果' : '一键初始化智能体'}
      width={510}
      onCancel={close}
      closable={!saving}
      keyboard={!saving}
      maskClosable={!saving}
      footer={
        <>
          <Button disabled={saving} onClick={close}>
            {!result && pending.length ? '取消' : '关闭'}
          </Button>
          {!result && pending.length > 0 && (
            <Button
              type="primary"
              loading={saving}
              disabled={preview.isFetching || preview.isError}
              onClick={submit}
            >
              确认初始化
            </Button>
          )}
        </>
      }
    >
      {!result && preview.isError ? (
        <Alert
          type="warning"
          message="预览失败，请核对模型与服务商是否启用。"
          action={<Button onClick={() => preview.refetch()}>重新预览</Button>}
        />
      ) : !data ? (
        <p>正在核对场景绑定…</p>
      ) : (
        <>
          <div className="pi-init-model">
            <strong>{data.model}</strong>
            <span>
              {data.provider} · {data.modelKey}
            </span>
          </div>
          {data.items.map((item) => {
            const [text, color] = statuses[item.status]
            const business = item.scene === 'business'
            return (
              <div key={item.scene} className="pi-init-row">
                {business ? <BookOpenCheck size={19} /> : <Bot size={19} />}
                <div>
                  <strong>{item.name}</strong>
                  <small>
                    {business ? '业务分析' : item.scene === 'report' ? '周期工作总结' : '内部评估'}
                  </small>
                </div>
                <Tag color={color}>{text}</Tag>
              </div>
            )
          })}
          <p className="pi-init-note">
            只为未绑定的场景创建智能体。新智能体不授权任何工具，分析开关保持不变。
          </p>
          {conflict && (
            <Alert type="warning" showIcon message="同名智能体已跳过。请在「场景绑定」中核对后手动选择。" />
          )}
        </>
      )}
    </Modal>
  )
}

import { useRef, useState } from 'react'
import { Button, Form, Input, Select, Tag } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, Search } from 'lucide-react'
import type { ModelOption, Row } from '../../../packages/shared'
import { call } from './common'

const normalize = (value: string) => value.trim().toLowerCase()

export function ModelFields({ providers, models, item }: { providers: Row[]; models: Row[]; item: Row }) {
  const form = Form.useFormInstance()
  const providerId = Form.useWatch('providerId', form)
  const provider = providers.find((p) => p.id === providerId)
  const [manual, setManual] = useState(!!item.id)
  const customName = useRef(!!item.name)
  const list = useQuery({
    queryKey: ['provider-models', providerId, provider?.updatedAt],
    enabled: !!provider?.enabled && !manual,
    queryFn: () => call<{ items: ModelOption[] }>('ai/providers/' + providerId + '/models'),
    gcTime: 0,
    retry: false,
  })
  const existing = new Set(
    models.filter((m) => m.providerId === providerId && m.id !== item.id).map((m) => normalize(m.modelKey)),
  )
  const options = (list.data?.items ?? []).map(({ name, modelKey }) => {
    const added = existing.has(normalize(modelKey))
    const reason = added ? '已添加' : modelKey.length > 100 ? '标识过长' : ''
    return { value: modelKey, label: modelKey, name, reason, disabled: !!reason }
  })
  function setDefaultName(name: string) {
    if (!customName.current) form.setFieldValue('name', name)
  }
  function clearModel() {
    form.setFieldValue('modelKey', undefined)
    setDefaultName('')
  }
  function listHint() {
    if (!provider || manual) return
    if (!provider.enabled) return '服务商已停用，可手动输入或先启用服务商。'
    if (list.isFetching) return '正在获取模型列表…'
    if (list.isError) return list.error.message + '。可重试或手动输入。'
    if (!options.length) return '服务商没有返回模型，可重试或手动输入。'
  }
  const hint = listHint()
  return (
    <>
      <Form.Item
        name="providerId"
        label="模型服务商"
        rules={[{ required: true, message: '请选择模型服务商' }]}
      >
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="选择已配置的服务商"
          onChange={clearModel}
          options={providers.map((p) => ({ value: p.id, label: p.name + (p.enabled ? '' : '（已停用）') }))}
        />
      </Form.Item>
      <div className="pi-model-picker">
        <div className="pi-model-actions">
          {!manual && provider?.enabled && (
            <Button
              size="small"
              type="text"
              aria-label="刷新模型列表"
              title="刷新模型列表"
              icon={<RefreshCw size={14} />}
              disabled={list.isFetching}
              onClick={() => list.refetch()}
            />
          )}
          <Button
            type="link"
            size="small"
            onClick={() => {
              if (manual) clearModel()
              setManual(!manual)
            }}
          >
            {manual ? '搜索选择' : '手动输入'}
          </Button>
        </div>
        <Form.Item
          name="modelKey"
          label={manual ? '模型标识' : '搜索模型'}
          extra={hint}
          rules={[
            {
              required: true,
              whitespace: true,
              message: manual ? '请填写模型标识' : '请选择模型，或切换为手动输入',
            },
            {
              validator: (_, value) =>
                value && existing.has(normalize(value))
                  ? Promise.reject(new Error('该模型已添加到当前服务商'))
                  : Promise.resolve(),
            },
          ]}
        >
          {manual ? (
            <Input
              maxLength={100}
              placeholder="输入完整模型标识，例如 qwen-plus"
              onChange={() => setDefaultName('')}
            />
          ) : (
            <Select
              key={providerId}
              showSearch
              allowClear
              loading={list.isFetching}
              disabled={!provider?.enabled}
              placeholder={provider ? '按名称或模型标识搜索' : '请先选择服务商'}
              suffixIcon={<Search size={16} />}
              options={options}
              filterOption={(text, o) => !!o && normalize(o.name + ' ' + o.value).includes(normalize(text))}
              optionRender={({ data: o }) => (
                <div className="pi-model-option">
                  <div>
                    <strong>{o.name}</strong>
                    {o.name !== o.value && <small>{o.value}</small>}
                  </div>
                  {o.reason && <Tag>{o.reason}</Tag>}
                </div>
              )}
              onChange={(key) => {
                const o = options.find((x) => x.value === key)
                setDefaultName(o ? (o.name.length <= 180 ? o.name : o.value) : '')
              }}
              notFoundContent={hint || '未找到匹配型号，可切换为手动输入'}
            />
          )}
        </Form.Item>
      </div>
      <Form.Item
        name="name"
        label="模型名称"
        rules={[{ required: true, whitespace: true, message: '请填写模型名称' }]}
      >
        <Input
          maxLength={180}
          placeholder={manual ? '输入模型显示名称' : '选择模型后自动填写，可修改'}
          onChange={(e) => {
            customName.current = !!e.target.value.trim()
          }}
        />
      </Form.Item>
    </>
  )
}

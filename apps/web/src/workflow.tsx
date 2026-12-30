import { useState } from 'react'
import { Button, Checkbox, Form, Switch } from 'antd'
import { ArrowRight, Save, CalendarDays, ListChecks, CircleCheckBig } from 'lucide-react'
import { Link } from 'react-router-dom'
import { workflow, completionFields, type Workflow } from '../../../packages/shared'
import { useAdminSave } from './admin-forms'
import { Badge, useApp } from './common'

const groups = [
  {
    title: '跟进与工单',
    icon: ListChecks,
    items: [
      ['autoStart', '首次记录进展时自动开始', '仅分派、认领或调整日期不会开始跟进。'],
      ['allowLinks', '跟进中允许关联工单', '无需先排期。关闭后，已有工单仍可查看。'],
    ],
  },
  {
    title: '挂起复看',
    icon: CalendarDays,
    items: [
      ['requireHoldReason', '挂起时填写原因', '在需求详情和历史动态中保留等待原因。'],
      ['requireReviewDate', '挂起时设置复看日期', '使用下次跟进日期提醒负责人。'],
    ],
  },
  {
    title: '完成与重开',
    icon: CircleCheckBig,
    items: [
      ['directDone', '允许待跟进直接完成', '跳过开始跟进，仍会校验完成必填项。'],
      ['requireNote', '完成时填写说明', '记录处理结果，便于日后回查。'],
      ['reopen', '允许重新打开', '重新进入跟进中，并保留原办结历史。'],
    ],
  },
] as const

export function WorkflowSettings() {
  const { config } = useApp()
  const initial = workflow(config)
  const [form] = Form.useForm<Workflow>()
  const save = useAdminSave()
  const [busy, setBusy] = useState(false)
  const [changed, setChanged] = useState(false)
  return (
    <Form
      form={form}
      className="flow-settings"
      initialValues={initial}
      onValuesChange={() => setChanged(true)}
      onFinish={async (values) => {
        setBusy(true)
        try {
          await save('workflow', values)
          setChanged(false)
        } catch {
          /* 接口已给出错误提示，保留未保存的选择。 */
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="panel flow-strip">
        <b>需求主流程</b>
        <Badge r={{ status: 'PENDING' }} />
        <ArrowRight size={16} />
        <Badge r={{ status: 'IN_PROGRESS' }} />
        <ArrowRight size={16} />
        <Badge r={{ status: 'DONE' }} />
        <Link to="/dict">管理状态与完成类型</Link>
      </div>
      <div className="flow-grid">
        {groups.map(({ title, items, icon: Icon }) => (
          <section className="panel" key={title}>
            <h3>
              <Icon size={18} />
              {title}
            </h3>
            {items.map(([name, label, note]) => (
              <div className="flow-line" key={name}>
                <label htmlFor={name}>
                  {label}
                  <small>{note}</small>
                </label>
                <Form.Item name={name} noStyle valuePropName="checked">
                  <Switch aria-label={label} />
                </Form.Item>
              </div>
            ))}
          </section>
        ))}
        <section className="panel">
          <h3>
            <ListChecks size={18} />
            完成前必填字段
          </h3>
          <p>缺项时仍可跟进。标题在入池时始终必填，办结时始终需要选择完成类型。</p>
          <Form.Item name="requiredFields">
            <Checkbox.Group
              options={Object.entries(completionFields).map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
        </section>
      </div>
      <div className="flow-save">
        <span className="muted">{changed ? '有未保存的更改' : '规则对所有业务板块生效'}</span>
        <Button
          disabled={busy}
          onClick={() => {
            form.setFieldsValue(workflow({}))
            setChanged(true)
          }}
        >
          恢复默认值
        </Button>
        <Button type="primary" disabled={!changed} icon={<Save size={16} />} loading={busy} htmlType="submit">
          保存流程配置
        </Button>
      </div>
    </Form>
  )
}

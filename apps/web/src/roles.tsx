import { useState } from 'react'
import {
  App,
  Button,
  Checkbox,
  ColorPicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Tooltip,
} from 'antd'
import { PenLine, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { permissionLabels, type Row } from '../../../packages/shared'
import { Async, call, refresh, useData } from './common'
import { AdminTable, PageHeader, Refresh, type AdminColumn } from './admin-ui'
import { useAdminSave } from './admin-forms'
import { palette, StatusBadge } from './status'

function RoleColorField({ form }: { form: any }) {
  const color = Form.useWatch('color', form) || '#3366dd'
  const name = Form.useWatch('name', form)
  return (
    <div className="color-tools">
      <ColorPicker
        value={color}
        disabledAlpha
        format="hex"
        showText
        presets={[{ label: '常用颜色', colors: Object.values(palette) }]}
        onChange={(value) => form.setFieldValue('color', value.toHexString().slice(0, 7))}
      />
      <div className="color-sample">
        预览{' '}
        <StatusBadge code="ROLE" color={color} dot={false}>
          {name || '未命名'}
        </StatusBadge>
      </div>
    </div>
  )
}

function RoleEditor({ row, close }: { row: Row; close: () => void }) {
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const save = useAdminSave()
  const editing = !!row.code
  const adminRole = row.code === 'ADMIN'
  const activeLocked =
    adminRole || (editing && row.active && (row.userCount > 0 || row.loginReferenced))
  const activeReason = adminRole
    ? '管理员角色不能停用'
    : editing && row.active && row.userCount > 0
      ? '该角色仍分配给用户，请先调整用户角色后再停用'
      : editing && row.active && row.loginReferenced
        ? '该角色仍被登录方式的自动开通配置引用，无法停用'
        : ''
  async function submit(values: Row) {
    setBusy(true)
    try {
      const payload: Row = {
        name: values.name,
        color: values.color || null,
        sort: values.sort ?? 0,
        active: !!values.active,
        permissions: values.permissions,
      }
      if (editing) payload.code = row.code
      await save('roles', payload)
      close()
    } catch {
      // 接口层已提示具体错误，保留表单供修正。
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      width={580}
      className="admin-modal"
      title={editing ? '编辑角色' : '新增角色'}
      onCancel={close}
      onOk={() => form.submit()}
      okText={editing ? '保存修改' : '确认新增'}
      confirmLoading={busy}
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={{
          name: row.name || '',
          color: row.color || '#3366dd',
          sort: row.sort ?? 0,
          active: row.active ?? true,
          permissions: row.permissions?.length ? row.permissions : ['submit'],
        }}
        onFinish={submit}
      >
        {editing && (
          <Form.Item label="角色编码" extra="系统标识创建后不可修改。">
            <Input value={row.code} disabled />
          </Form.Item>
        )}
        <div className="admin-pair">
          <Form.Item
            name="name"
            label="角色名称"
            rules={[{ required: true, whitespace: true, message: '请填写角色名称' }]}
          >
            <Input maxLength={180} placeholder="请输入角色名称" />
          </Form.Item>
          <Form.Item
            name="sort"
            label="排序"
            rules={[
              { required: true, message: '请输入排序' },
              { type: 'integer', message: '请输入整数' },
            ]}
          >
            <InputNumber min={0} max={100000} className="w-full" />
          </Form.Item>
        </div>
        <Form.Item name="color" hidden>
          <Input />
        </Form.Item>
        <Form.Item label="显示颜色">
          <RoleColorField form={form} />
        </Form.Item>
        <Form.Item
          name="permissions"
          label="权限配置"
          rules={[{ required: true, message: '至少选择一个权限' }]}
          extra="保存后对已分配该角色的用户立即生效。"
        >
          <Checkbox.Group
            options={Object.entries(permissionLabels).map(([value, label]) => ({
              value,
              label,
              disabled: adminRole && value === 'admin',
            }))}
          />
        </Form.Item>
        <div className="switch-line">
          <label htmlFor="role-active">启用角色</label>
          <Form.Item name="active" valuePropName="checked" noStyle>
            <Switch id="role-active" disabled={activeLocked} checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </div>
        {activeLocked && <p className="muted">{activeReason}</p>}
      </Form>
    </Modal>
  )
}

function RoleActions({ row, edit }: { row: Row; edit: (r: Row) => void }) {
  const { message } = App.useApp()
  const deleteDisabled = row.userCount > 0 || row.loginReferenced
  const reason =
    row.userCount > 0
      ? '该角色仍分配给用户，请先调整用户角色'
      : row.loginReferenced
        ? '该角色仍被登录方式的自动开通配置引用'
        : ''
  const remove = async () => {
    try {
      await call('admin/roles/' + encodeURIComponent(row.code), undefined, 'DELETE')
      message.success('角色已删除')
    } catch {
      // 接口客户端已显示具体的引用或权限提示。
    }
    await refresh()
  }
  return (
    <div className="row-actions">
      <Button size="small" type="link" icon={<PenLine size={14} />} onClick={() => edit(row)}>
        编辑
      </Button>
      {!row.builtin &&
        (deleteDisabled ? (
          <Tooltip title={reason}>
            <span>
              <Button size="small" type="link" danger icon={<Trash2 size={14} />} disabled>
                删除
              </Button>
            </span>
          </Tooltip>
        ) : (
          <Popconfirm
            title="确认删除角色？"
            description={
              <div style={{ maxWidth: 245, overflowWrap: 'anywhere' }}>
                将永久删除「{row.name}」，此操作无法撤销。
              </div>
            }
            okText="确认删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={remove}
          >
            <Button size="small" type="link" danger icon={<Trash2 size={14} />}>
              删除
            </Button>
          </Popconfirm>
        ))}
    </div>
  )
}

export function Roles({ title }: { title: string }) {
  const [editor, edit] = useState<Row>()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<string>()
  const query = useData('admin/roles')
  const term = search.trim().toLowerCase()
  const rows = (query.data || []).filter((r: Row) => {
    const state = r.active ? '启用' : '停用'
    return (
      (!status || status === state) &&
      [r.name, r.code].some((value: string) => value?.toLowerCase().includes(term))
    )
  })
  const reset = () => {
    setSearch('')
    setStatus(undefined)
  }
  const clearable = !!(search || status)
  const columns: AdminColumn[] = [
    {
      title: '角色',
      render: (r) => (
        <div className="cell-group">
          <StatusBadge code={r.code} color={r.color} dot={false}>
            {r.name}
          </StatusBadge>
          {r.builtin && <span className="muted">内置</span>}
        </div>
      ),
    },
    {
      title: '权限',
      render: (r) => (
        <div className="cell-group">
          {r.permissions.map((permission: string) => (
            <span className="scope-chip" key={permission}>
              {permissionLabels[permission] || permission}
            </span>
          ))}
        </div>
      ),
    },
    { title: '用户数', width: 88, render: (r) => r.userCount },
    { title: '排序', width: 78, render: (r) => r.sort },
    {
      title: '状态',
      width: 108,
      render: (r) => <StatusBadge code={r.active ? '启用' : '停用'} />,
    },
    {
      title: '登录方式引用',
      width: 132,
      render: (r) =>
        r.loginReferenced ? (
          <StatusBadge code="登录引用" color={palette.blue} dot={false}>
            已引用
          </StatusBadge>
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      title: '操作',
      action: true,
      width: 166,
      render: (r) => <RoleActions row={r} edit={edit} />,
    },
  ]
  return (
    <>
      <PageHeader page="roles" title={title}>
        <Button icon={<Plus size={16} />} type="primary" onClick={() => edit({})}>
          新增角色
        </Button>
      </PageHeader>
      <div className="panel admin-panel">
        <Async query={query}>
          {() => (
            <>
              <div className="admin-tools">
                <Input
                  aria-label="搜索角色名称、编码"
                  className="admin-search"
                  prefix={<Search size={16} />}
                  value={search}
                  allowClear
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索角色名称、编码"
                />
                <Select
                  aria-label="筛选状态"
                  placeholder="全部状态"
                  value={status}
                  allowClear
                  onChange={setStatus}
                  options={['启用', '停用'].map((value) => ({ value, label: value }))}
                />
                <Button
                  type="text"
                  onClick={reset}
                  disabled={!clearable}
                  icon={<RotateCcw size={14} />}
                >
                  重置
                </Button>
                <div className="tools-end">
                  <Refresh busy={query.isFetching} run={() => query.refetch()} />
                </div>
              </div>
              <AdminTable
                page="roles"
                rows={rows}
                columns={columns}
                empty={clearable ? '没有符合筛选条件的角色' : '暂无角色'}
                emptyAction={
                  clearable ? (
                    <Button onClick={reset}>清空筛选</Button>
                  ) : (
                    <Button type="link" onClick={() => edit({})}>
                      新增角色
                    </Button>
                  )
                }
                minWidth={940}
              />
            </>
          )}
        </Async>
      </div>
      {editor && <RoleEditor row={editor} close={() => edit(undefined)} />}
    </>
  )
}

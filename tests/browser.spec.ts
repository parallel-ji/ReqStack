import 'dotenv/config'
import { test, expect } from '@playwright/test'
test('管理员登录、工作台、填写标题和原文入池、查看与筛选', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: 'output/playwright/ai-home.png' })
  const token = await page.evaluate(() => sessionStorage.token)
  const me = (
    await (await page.request.get('/api/v1/meta', { headers: { Authorization: 'Bearer ' + token } })).json()
  ).data.me
  await page.getByText('新增需求').first().click()
  const createdModal = page.locator('.ant-modal')
  await expect(createdModal.locator('#title')).toBeVisible()
  await expect(createdModal.locator('#intake-original')).toBeHidden()
  const ai = createdModal.getByRole('button', { name: /AI整理/ })
  const titleBox = (await createdModal.locator('#title').boundingBox())!
  const aiBox = (await ai.boundingBox())!
  expect(aiBox.y + aiBox.height).toBeLessThanOrEqual(titleBox.y)
  await createdModal.getByRole('button', { name: '保存入池' }).click()
  await expect(createdModal.getByText('请填写需求标题')).toBeVisible()
  await createdModal.locator('#title').fill('浏览器验收需求')
  await ai.click()
  await expect(createdModal.locator('#intake-original')).toBeVisible()
  const originalBox = (await createdModal.locator('#intake-original').boundingBox())!
  const expandedTitleBox = (await createdModal.locator('#title').boundingBox())!
  expect(originalBox.y + originalBox.height).toBeLessThanOrEqual(expandedTitleBox.y + 1)
  await createdModal.getByPlaceholder(/粘贴聊天/).fill('第一版背景')
  await expect(
    createdModal
      .locator('.ant-form-item')
      .filter({ hasText: '提报账号' })
      .locator('.ant-select-selection-item'),
  ).toHaveText(me.name)
  await expect(createdModal.locator('#submitterName')).toHaveValue(me.name)
  await page.getByText('保存入池').click()
  await expect(page.locator('.ant-drawer .detail h2')).toHaveText('浏览器验收需求')
  await page.locator('.ant-drawer').getByRole('tab', { name: '需求信息' }).click()
  await expect(page.locator('.ant-drawer .detail')).toContainText('第一版背景')
  await expect(
    page.locator('.ant-drawer .ant-descriptions-item').filter({ hasText: '需求提出人' }),
  ).toContainText(me.name)
  await page
    .locator('.ant-drawer .detail')
    .getByRole('button', { name: /认\s*领/ })
    .click()
  await expect(page.locator('.ant-drawer .detail').getByRole('button', { name: /认\s*领/ })).toHaveCount(0)
  await page
    .locator('.ant-drawer .detail')
    .getByRole('button', { name: /编\s*辑/ })
    .click()
  await page.locator('.ant-modal input#title').fill('浏览器验收需求（已编辑）')
  const edit = page.locator('.ant-modal')
  for (const key of ['workload', 'evaluationSummary', 'goal', 'stakeholderIds'])
    await expect(edit.locator('#' + key)).toBeVisible()
  await edit.locator('#goal').fill('编辑时补充业务目标')
  await edit.getByLabel('需求提出人').fill('编辑后的业务同事')
  await page.getByText('保存修改').click()
  await expect(page.locator('.ant-drawer .detail h2')).toHaveText('浏览器验收需求（已编辑）')
  await expect(
    page.locator('.ant-drawer .ant-descriptions-item').filter({ hasText: '提报账号' }),
  ).toContainText(me.name)
  await expect(
    page.locator('.ant-drawer .ant-descriptions-item').filter({ hasText: '需求提出人' }),
  ).toContainText('编辑后的业务同事')
  await page.getByPlaceholder('填写可向提报人公开的结论或下一步安排').fill('正在核对付款口径')
  await page.getByRole('button', { name: '发布反馈' }).click()
  await page.locator('.ant-popconfirm .ant-btn-primary').click()
  await expect(page.locator('.ai-feedback')).toContainText('已发布')
  await page.locator('.ant-drawer').getByRole('tab', { name: 'Agent 分析' }).click()
  await expect(page.getByRole('button', { name: '开始分析' })).toBeDisabled()
  await page.locator('.ant-drawer').getByRole('tab', { name: '跟进' }).click()
  await page.locator('.ant-drawer .detail').getByText('记进展').click()
  await page.getByLabel('进展内容').fill('下周确认范围')
  await page.getByText('保存进展').click()
  await expect(page.locator('.ant-drawer .event.progress')).toContainText('下周确认范围')
  const historyToggle = page.locator('.ant-drawer').getByRole('button', { name: /展开历史动态/ })
  await expect(historyToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.ant-drawer .event')).toHaveCount(1)
  const historyCount = Number((await historyToggle.textContent())?.match(/（(\d+)）/)?.[1])
  await historyToggle.click()
  await expect(page.locator('.ant-drawer .event')).toHaveCount(historyCount + 1)
  await page.locator('.ant-drawer').getByRole('button', { name: '收起历史动态' }).click()
  await expect(page.locator('.ant-drawer .event')).toHaveCount(1)
  await page.locator('.ant-drawer-close').click()
  await page.locator('.agenda-item').filter({ hasText: '浏览器验收需求' }).first().click()
  await expect(page.locator('.reader .event.progress').first()).toContainText('下周确认范围')
  await page.screenshot({ path: 'output/playwright/v6-workspace.png' })
  await page.locator('nav a[href="/recaps"]').click()
  await expect(page.locator('.story').first()).toBeVisible()
  await page.getByRole('tab', { name: '定时设置' }).click()
  await page.getByText('新增计划').click()
  await page.locator('.ant-modal').getByText('保存计划').click()
  await expect(page.locator('.report-row').first()).toContainText('17:00')
  await page.locator('nav a[href="/all"]').click()
  await expect(page.locator('.row-title').first()).toContainText('浏览器验收需求')
  for (const path of [
    'board',
    'stats',
    'users',
    'roles',
    'domains',
    'dict',
    'tokens',
    'logs',
    'config',
    'trash',
  ]) {
    await page.locator('nav a[href="/' + path + '"]').click()
    await expect(page.locator('h1')).toBeVisible()
    await page.waitForTimeout(120)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('.agenda-tabs')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'output/playwright/ai-mobile.png' })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})
test('新增需求区分账号代录、姓名代录与普通用户自助提报', async ({ page }) => {
  const username = 'intake-' + Date.now(),
    password = crypto.randomUUID(),
    name = '业务同事' + Date.now()
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.agenda')).toBeVisible()
  const headers = { Authorization: 'Bearer ' + (await page.evaluate(() => sessionStorage.token)) }
  const user = await page.request.post('/api/v1/admin/users', {
    headers,
    data: { username, password, name, roles: ['SUBMITTER'] },
  })
  expect(user.ok()).toBeTruthy()
  const meta = (await (await page.request.get('/api/v1/meta', { headers })).json()).data
  const person = meta.users.find((u: any) => u.username === username)
  const board = meta.domains[0]
  const modal = page.locator('.ant-modal')
  async function openForm(title: string, original?: string) {
    await page.goto('/')
    await page.getByRole('button', { name: '新增需求' }).click()
    await expect(modal.locator('#intake-details')).toBeHidden()
    await modal.locator('#title').fill(title)
    if (original !== undefined) {
      await modal.getByRole('button', { name: /AI整理/ }).click()
      await modal.getByPlaceholder(/粘贴聊天/).fill(original)
    }
    await modal.locator('#domainId').click()
    await page.locator('.ant-select-item-option').getByText(board.name, { exact: true }).click()
  }
  async function save() {
    const created = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/requirements') && r.request().method() === 'POST',
    )
    await modal.getByRole('button', { name: '保存入池' }).click()
    const result = await created
    expect(result.status()).toBe(201)
    const payload = result.request().postDataJSON()
    for (const key of ['workload', 'evaluationSummary', 'goal', 'stakeholderIds'])
      expect(payload).not.toHaveProperty(key)
    const { id } = (await result.json()).data
    await expect(page.locator('.ant-drawer .detail h2')).toBeVisible()
    const detail = await page.request.get('/api/v1/requirements/' + id, { headers })
    return (await detail.json()).data
  }
  await openForm('代录有账号同事的业务需求', '代录原始背景')
  await modal
    .locator('.ant-select')
    .filter({ has: page.locator('#submitterId') })
    .click()
  await modal.locator('#submitterId').fill(name)
  await expect(page.locator('.ant-select-item-option').getByText(name, { exact: true })).toBeVisible()
  await modal.locator('#submitterId').press('Enter')
  await expect(modal.locator('#submitterName')).toHaveValue(name)
  await modal.getByLabel('需求提出人').fill('采购部李敏')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await expect(modal.locator('#workload, #evaluationSummary, #stakeholderIds')).toHaveCount(0)
  await expect(modal.getByRole('group', { name: '跟进安排' })).toBeVisible()
  await expect(modal.locator('#collaboratorIds')).toBeVisible()
  await modal.locator('#title').fill('折叠后保留标题')
  await modal.locator('#expectedOnlineDate').fill('2030-09-30')
  await modal.locator('#expectedOnlineDate').press('Enter')
  await modal.locator('#description').fill('保留整理描述')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.getByRole('button', { name: /已有进展/ }).click()
  await modal.getByLabel('进展内容').fill('已确认需求范围')
  await modal.getByRole('button', { name: /已有进展/ }).click()
  await modal.getByRole('button', { name: /提醒我/ }).click()
  await modal.getByLabel('下一步内容').fill('确认排期')
  await modal.locator('#nextFollowUpAt').fill('2030-09-01')
  await modal.locator('#nextFollowUpAt').press('Enter')
  for (const panel of ['AI整理', '提醒我']) {
    await modal.getByRole('button', { name: new RegExp(panel) }).click()
    await modal.getByRole('button', { name: new RegExp(panel) }).click()
  }
  await expect(modal.locator('#intake-original textarea')).toHaveValue('代录原始背景')
  await expect(modal.getByLabel('下一步内容')).toHaveValue('确认排期')
  await modal.getByRole('button', { name: new RegExp('提醒我') }).click()
  await modal
    .locator('input[type=file]')
    .setInputFiles({ name: '资料.txt', mimeType: 'text/plain', buffer: Buffer.from('说明') })
  const linked = await save()
  expect(linked).toMatchObject({
    title: '折叠后保留标题',
    originalContent: '代录原始背景',
    description: '保留整理描述',
    expectedOnlineDate: '2030-09-30',
    nextStep: '确认排期',
    nextFollowUpAt: '2030-09-01',
    status: 'IN_PROGRESS',
    submitterId: person.id,
    submitterName: '采购部李敏',
    creator: meta.me.key,
    domainId: board.id,
  })
  expect(linked.followUps).toHaveLength(1)
  expect(linked.followUps[0]).toMatchObject({ content: '已确认需求范围', nextStep: '确认排期', nextFollowUpAt: '2030-09-01' })
  expect(linked.history.some((h: any) => h.changes?.autoStart)).toBe(true)
  expect(linked.attachments[0].filename).toBe('资料.txt')

  await page.setViewportSize({ width: 390, height: 844 })
  await openForm('手机代录')
  await modal.locator('#submitterName').fill(name)
  expect(await save()).toMatchObject({
    title: '手机代录',
    originalContent: '',
    submitterId: meta.me.id,
    submitterName: name,
    creator: meta.me.key,
    domainId: board.id,
  })

  await page.evaluate(() => sessionStorage.clear())
  await page.goto('/')
  await page.locator('#username').fill(username)
  await page.getByPlaceholder('请输入密码').fill(password)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.agenda')).toBeVisible()
  await openForm('普通账号代录')
  await expect(modal.locator('#submitterId')).toHaveValue(username)
  await expect(modal.locator('#submitterName')).toHaveValue(name)
  await expect(modal.locator('#submitterId')).not.toBeEditable()
  await expect(modal.locator('#submitterName')).toBeEditable()
  await modal.locator('#submitterName').fill('无账号同事')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await expect(modal.locator('#intake-details h3')).toHaveText(['需求信息', '补充说明'])
  await expect(
    modal.locator('#workload, #evaluationSummary, #stakeholderIds, #ownerId, #risk'),
  ).toHaveCount(0)
  expect(await save()).toMatchObject({
    title: '普通账号代录',
    originalContent: '',
    submitterId: person.id,
    submitterName: '无账号同事',
    creator: 'user:' + person.id,
    domainId: board.id,
  })
})

test('配置百炼模型服务商并检查移动端布局', async ({ page }) => {
  const providerName = '百炼验收-' + Date.now()
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await page.locator('nav a[href="/ai"]').click()
  await expect(page.locator('h1')).toHaveText('AI 智能体配置')
  await page.getByRole('button', { name: '新增服务商' }).click()
  const modal = page.locator('.ant-modal')
  await modal.locator('#name').fill(providerName)
  await modal.locator('.ant-select').first().click()
  await page.locator('.ant-select-item-option').filter({ hasText: '阿里云百炼' }).click()
  await expect(modal.locator('#baseUrl')).toHaveValue('https://dashscope.aliyuncs.com/compatible-mode/v1')
  await expect(modal.locator('#model, #businessModel, #internalModel')).toHaveCount(0)
  await modal.locator('#secret').fill('test-secret')
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/ai/providers') && r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: '确认新增' }).click()
  expect((await saved).status()).toBe(201)
  await expect(page.getByText(providerName, { exact: true })).toBeVisible()
  await expect(page.locator('.login-provider-card').filter({ hasText: providerName })).toContainText(
    'https://dashscope.aliyuncs.com/compatible-mode/v1',
  )
  await page.reload()
  await expect(page.getByText(providerName, { exact: true })).toBeVisible()
  await page.screenshot({ path: 'output/playwright/ai-settings.png', animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByText(providerName, { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({
    path: 'output/playwright/ai-mobile-settings.png',
    fullPage: true,
    animations: 'disabled',
  })
})

test('Pi 管理中心创建模型、智能体并绑定，检查工具和运行记录', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await page.locator('nav a[href="/ai"]').click()
  const tab = async (name: string) => page.getByRole('tab', { name, exact: true }).click()
  const name = '测试模型' + Date.now()
  const token = await page.evaluate(() => sessionStorage.token)
  const providerName = '本地测试服务' + Date.now()
  const res = await page.request.post('/api/v1/ai/providers', {
    headers: { Authorization: 'Bearer ' + token },
    data: {
      type: 'OPENAI',
      name: providerName,
      enabled: true,
      config: { baseUrl: 'https://pi.invalid/v1' },
    },
  })
  expect(res.ok()).toBeTruthy()
  await page.reload()
  const editor = page.locator('.pi-editor')
  const save = async () => {
    await editor.getByText('保存配置').click()
    await expect(editor).toHaveCount(0)
  }
  await page.getByRole('button', { name: '新增模型' }).click()
  const providerId = (await res.json()).data.id
  await page.route('**/api/v1/ai/providers/' + providerId + '/models', (route) =>
    route.fulfill({
      json: {
        code: 'OK',
        data: {
          items: [
            { name, modelKey: 'deepseek-demo' },
            { name: '其他模型', modelKey: 'other' },
          ],
        },
      },
    }),
  )
  const providerSelect = editor.locator('.ant-select').first()
  await providerSelect.click()
  await providerSelect.locator('input').fill(providerName)
  await page.locator('.ant-select-item-option').filter({ hasText: providerName }).click()
  await editor.locator('#modelKey').fill('DeepSeek')
  await page.locator('.pi-model-option').filter({ hasText: 'deepseek-demo' }).click()
  await expect(editor.locator('#name')).toHaveValue(name)
  await editor.locator('#supportsTools').click()
  await save()
  const init = page.getByRole('row').filter({ hasText: name }).getByText('一键初始化智能体')
  const catalog = await page.request.get('/api/v1/ai/catalog', {
    headers: { Authorization: 'Bearer ' + token },
  })
  const existing = (await catalog.json()).data.scenes.length
  await init.click()
  const preview = page.getByRole('dialog')
  await expect(preview.locator('.pi-init-row')).toHaveCount(3)
  await expect(preview.getByText('待创建')).toHaveCount(3 - existing)
  if (!existing) {
    await expect(preview).toContainText('需求分析助手')
    await expect(preview).toContainText('内部评估专家')
    await preview.screenshot({ path: 'output/playwright/pi-initialize.png' })
  }
  if (existing < 3) {
    await preview.getByText('确认初始化').click()
    await expect(preview.getByText('已创建并绑定')).toHaveCount(3 - existing)
    await preview.locator('.ant-modal-footer button').click()
    await expect(preview).toHaveCount(0)
    await init.click()
  }
  await expect(preview.getByText('已绑定，跳过')).toHaveCount(3)
  await expect(preview.getByText('确认初始化')).toHaveCount(0)
  await preview.locator('.ant-modal-footer button').click()
  await expect(preview).toHaveCount(0)
  await tab('插件与工具')
  await expect(page.getByText('prioritize', { exact: true })).toBeVisible()
  await tab('智能体')
  await page.getByText('新增智能体').click()
  await editor.locator('#name').fill('助手' + name)
  await editor.locator('.ant-select').first().click()
  await page.locator('.ant-select-item-option').filter({ hasText: name }).click()
  await editor.locator('#instruction').fill('请核对财务需求')
  await save()
  await expect(
    page.locator('.ant-tabs-tabpane-active').getByText('助手' + name, { exact: true }),
  ).toBeVisible()
  await tab('场景绑定')
  await page.getByText('配置绑定').first().click()
  await editor.locator('.ant-select').click()
  await page
    .locator('.ant-select-item-option')
    .filter({ hasText: '助手' + name })
    .click()
  if ((await editor.locator('#enabled').getAttribute('aria-checked')) === 'false')
    await editor.locator('#enabled').click()
  await save()
  await expect(
    page.locator('.ant-tabs-tabpane-active').getByText('助手' + name, { exact: true }),
  ).toBeVisible()
  await page.screenshot({ path: 'output/playwright/pi-scenes.png' })
  await tab('运行记录')
  await expect(page.getByText('操作审计')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: 'output/playwright/pi-mobile.png' })
  expect(errors).toEqual([])
})

test('管理员删除板块、标签和需求类型，固定字典不显示删除操作', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  const token = await page.evaluate(() => sessionStorage.token)
  for (const [resource, label] of [
    ['domains', '业务板块'],
    ['tags', '标签'],
    ['dict', '需求类型'],
  ]) {
    const name = '临时' + label + Date.now()
    const res = await page.request.post('/api/v1/admin/' + resource, {
      headers: { Authorization: 'Bearer ' + token },
      data: { name },
    })
    expect(res.ok()).toBeTruthy()
    const {
      data: { id },
    } = await res.json()
    await page.setViewportSize({ width: resource === 'tags' ? 390 : 1440, height: 900 })
    await page.goto(resource === 'domains' ? '/domains' : '/dict')
    if (resource === 'dict') await page.getByRole('tab', { name: /需求类型/ }).click()
    await page.locator('.admin-search input').fill(name)
    const row = page.locator('.ant-table-row,.mobile-admin article').filter({ hasText: name })
    const remove = row.getByRole('button', { name: /删\s*除/ })
    await remove.click()
    const pop = page.locator('.ant-popconfirm:visible')
    await expect(pop).toContainText('确认删除' + label + '？')
    await expect(pop).toContainText(name)
    await pop.locator('.ant-btn-default').click()
    await expect(pop).toHaveCount(0)
    await expect(row).toBeVisible()
    await remove.click()
    const deleted = page.waitForResponse(
      (r) => r.request().method() === 'DELETE' && r.url().endsWith('/admin/' + resource + '/' + id),
    )
    await pop.getByText('确认删除', { exact: true }).click()
    expect((await deleted).status()).toBe(200)
    await expect(row).toHaveCount(0)
    await expect(page.getByText('没有符合筛选条件的记录')).toBeVisible()
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    )
  }
  for (const label of [/状态/, /优先级/]) {
    await page.getByRole('tab', { name: label }).click()
    await expect(page.locator('.ant-table-row').first()).toBeVisible()
    await expect(page.locator('.ant-table-row').getByRole('button', { name: /删\s*除/ })).toHaveCount(0)
  }
})

test('管理员删除已停用的用户', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  const token = await page.evaluate(() => sessionStorage.token)
  const headers = { Authorization: 'Bearer ' + token }
  const username = 'remove.' + Date.now()
  const password = crypto.randomUUID()
  const name = '临时删除'
  const created = await page.request.post('/api/v1/admin/users', {
    headers,
    data: { username, name, password, roles: ['SUBMITTER'], domains: [] },
  })
  expect(created.ok()).toBeTruthy()
  const users = (await (await page.request.get('/api/v1/admin/users', { headers })).json()).data
  const id = users.find((u: { username: string }) => u.username === username)?.id
  expect(id).toBeTruthy()
  expect(
    (await page.request.delete('/api/v1/admin/users/' + id, { headers })).status(),
  ).toBe(400)
  const disabled = await page.request.post('/api/v1/admin/users', {
    headers,
    data: { id, name, roles: ['SUBMITTER'], domains: [], active: false },
  })
  expect(disabled.ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/users')
  await page.locator('.admin-search input').fill(username)
  const row = page.locator('.ant-table-row,.mobile-admin article').filter({ hasText: username })
  await row.getByRole('button', { name: /删\s*除/ }).click()
  const pop = page.locator('.ant-popconfirm:visible')
  await expect(pop).toContainText('确认删除用户？')
  await expect(pop).toContainText(name + '（' + username + '）')
  const deleted = page.waitForResponse(
    (r) => r.request().method() === 'DELETE' && r.url().endsWith('/admin/users/' + id),
  )
  await pop.getByText('确认删除', { exact: true }).click()
  expect((await deleted).status()).toBe(200)
  await expect(row).toHaveCount(0)
  await expect(page.getByText('用户已删除')).toBeVisible()
  const login = await page.request.post('/api/v1/auth/login', {
    data: { username, password },
  })
  expect(login.status()).toBe(401)
  const again = await page.request.post('/api/v1/admin/users', {
    headers,
    data: { username, name, password, roles: ['SUBMITTER'], domains: [] },
  })
  expect(again.ok()).toBeTruthy()
})

test('管理员批量调整用户角色', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  const token = await page.evaluate(() => sessionStorage.token)
  const headers = { Authorization: 'Bearer ' + token }
  const suffix = Date.now()
  const created: { id: string; email: string; name: string }[] = []
  for (const key of ['a', 'b']) {
    const name = `批量${key}${suffix}`
    const email = `batch${suffix}.${key}@example.com`
    const res = await page.request.post('/api/v1/admin/users', {
      headers,
      data: {
        username: `batch${suffix}.${key}`,
        name,
        email,
        password: crypto.randomUUID(),
        roles: ['SUBMITTER'],
        domains: [],
      },
    })
    expect(res.ok()).toBeTruthy()
    created.push({ id: '', email, name })
  }
  const listed = (await (await page.request.get('/api/v1/admin/users', { headers })).json()).data
  for (const item of created) {
    const match = listed.find((u: any) => u.email === item.email)
    expect(match?.id).toBeTruthy()
    item.id = match.id
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/users')
  await page.getByPlaceholder('搜索姓名、登录账号、邮箱').fill(`batch${suffix}`)
  const rows = page.locator('.ant-table-row')
  await expect(rows).toHaveCount(2)
  for (const item of created) {
    await rows.filter({ hasText: item.name }).locator('.ant-checkbox-input').check()
  }
  await expect(page.locator('.bulk-count')).toHaveText('已选 2 人')
  await page.getByRole('button', { name: '批量调整角色' }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: '批量调整角色' })
  await expect(modal).toContainText('已选择 2 位用户')
  await modal.locator('.ant-select-selector').click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: '产研团队' })
    .click()
  await modal.locator('.batch-summary').click()
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/v1/admin/users/batch-roles'),
  )
  await modal.getByRole('button', { name: '确认调整' }).click()
  const result = await response
  expect(result.ok()).toBeTruthy()
  expect((await result.json()).data).toEqual({ updated: 2, skipped: 0 })
  await expect(page.getByText('已调整 2 人，0 人无需变更')).toBeVisible()
  await expect(modal).toBeHidden()
  for (const item of created)
    await expect(page.locator('.ant-table-row').filter({ hasText: item.name })).toContainText('产研团队')
  const after = (await (await page.request.get('/api/v1/admin/users', { headers })).json()).data
  for (const item of created) {
    const match = after.find((u: any) => u.id === item.id)
    expect([...match.roles].sort()).toEqual(['SUBMITTER', 'TEAM'])
  }
  expect(errors).toEqual([])
})

test('跨账号发进展站内信通知协同人与移动端查看', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.agenda')).toBeVisible()
  const headers = { Authorization: 'Bearer ' + (await page.evaluate(() => sessionStorage.token)) }
  const create = async (path: string, data: any) => {
    const result = await page.request.post('/api/v1/' + path, { headers, data })
    expect(result.ok()).toBeTruthy()
    return (await result.json()).data
  }
  const username = 'collab-' + Date.now(),
    password = 'test-' + crypto.randomUUID(),
    name = '协同小林',
    marker = '请确认站内信内容 ' + username
  await create('admin/users', { username, password, name, roles: ['SUBMITTER'], domains: [] })
  const meta = (await (await page.request.get('/api/v1/meta', { headers })).json()).data
  const collab = meta.users.find((u: any) => u.username === username)
  const req = await create('requirements', {
    title: marker,
    originalContent: marker,
    ownerId: meta.me.id,
    submitterId: meta.me.id,
    collaboratorIds: [collab.id],
    domainId: meta.domains[0].id,
    type: 'T1',
    autoAnalyze: false,
  })
  await page.goto('/requirements/' + req.id)
  await page.getByText('记进展', { exact: true }).click()
  await page.getByLabel('进展内容').fill(marker)
  await page
    .locator('.notify-line')
    .getByRole('button', { name: /通知协同人/ })
    .click()
  const modal = page.locator('.ant-modal').filter({ hasText: '通知协同人' })
  await modal.getByText(name, { exact: true }).click()
  await modal.getByRole('button', { name: /确\s*定/ }).click()
  await page.getByRole('button', { name: '保存进展', exact: true }).click()
  await expect(page.getByText('进展已记录，已通知 1 位协同人')).toBeVisible()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const receiver = await ctx.newPage()
  try {
    await receiver.goto('http://127.0.0.1:3101')
    await receiver.locator('input#username').fill(username)
    await receiver.getByPlaceholder('请输入密码').fill(password)
    await receiver.locator('button[type=submit]').click()
    const bell = receiver.getByRole('link', { name: '站内信，1 条未读' })
    await expect(bell).toBeVisible()
    expect(await receiver.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
    await bell.click()
    await expect(receiver.locator('h1')).toHaveText('站内信')
    const item = receiver.locator('.notice-item.unread')
    await expect(item).toHaveCount(1)
    await expect(item).toContainText(marker)
    await item.click()
    await expect(receiver).toHaveURL(new RegExp('/requirements/' + req.id + '$'))
    await expect(receiver.locator('.detail h2')).toContainText(username)
    await expect(receiver.getByRole('link', { name: '站内信', exact: true })).toBeVisible()
    await receiver.goto('/notifications')
    await expect(receiver.locator('.notice-item')).toHaveCount(1)
    await expect(receiver.locator('.notice-item.unread')).toHaveCount(0)
    expect(await receiver.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  } finally {
    await ctx.close()
  }
})
test('跨账号发进展、同步给提报人、移动端返回与周期回顾', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.agenda')).toBeVisible()
  const headers = { Authorization: 'Bearer ' + (await page.evaluate(() => sessionStorage.token)) }
  const create = async (path: string, data: any) => {
    const result = await page.request.post('/api/v1/' + path, { headers, data })
    expect(result.ok()).toBeTruthy()
    return (await result.json()).data
  }
  const username = 'buyer-' + Date.now(),
    password = 'test-' + crypto.randomUUID()
  await create('admin/users', { username, password, name: '业务小周', roles: ['SUBMITTER'], domains: [] })
  const meta = (await (await page.request.get('/api/v1/meta', { headers })).json()).data
  const req = await create('requirements', {
    title: '同步样例 ' + username,
    originalContent: '同步样例 ' + username,
    ownerId: meta.me.id,
    submitterName: '无账号需求提出人',
    submitterId: meta.users.find((u: any) => u.username === username).id,
    domainId: meta.domains[0].id,
    type: 'T1',
    autoAnalyze: false,
  })
  await page.goto('/requirements/' + req.id)
  await page.getByText('记进展', { exact: true }).click()
  await page.getByLabel('进展内容').fill('周三已完成付款明细核对')
  await page
    .locator('.compose input[type=file]')
    .setInputFiles({ name: 'confirm.txt', mimeType: 'text/plain', buffer: Buffer.from('ok') })
  await page.getByText('保存进展', { exact: true }).click()
  const share = page.getByRole('button', { name: '同步给提报人' })
  await expect(share).toBeVisible()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const receiver = await ctx.newPage()
  try {
    await receiver.goto('http://127.0.0.1:3101')
    await receiver.locator('input#username').fill(username)
    await receiver.getByPlaceholder('请输入密码').fill(password)
    await receiver.locator('button[type=submit]').click()
    await receiver.getByText('全部可见', { exact: true }).click()
    await receiver.locator('.agenda-item').filter({ hasText: username }).first().click()
    await expect(receiver.locator('.reader h2')).toContainText(username)
    await expect(receiver.locator('.reader')).not.toContainText('confirm.txt')
    await share.click()
    await expect(page.locator('.ant-modal-title')).toHaveText('同步给提报账号 · 业务小周（' + username + '）')
    await page.getByText('确认同步', { exact: true }).click()
    await expect(page.locator('.event').first()).toContainText('同步进展')
    await page.getByRole('button', { name: /展开历史动态/ }).click()
    await expect(page.locator('.share-line').first()).toContainText('已同步')
    await receiver.reload()
    await receiver.getByText('全部可见', { exact: true }).click()
    await receiver.locator('.agenda-item').filter({ hasText: username }).first().click()
    await expect(receiver.locator('.reader .event.progress')).toContainText('confirm.txt')
    await receiver.getByRole('button', { name: '返回列表' }).click()
    await expect(receiver.locator('.agenda')).toBeVisible()
    await page.goto('/recaps')
    await expect(page.locator('.story').filter({ hasText: username })).toContainText('周三已完成付款明细核对')
    await page.screenshot({ path: 'output/playwright/v6-recap.png' })
  } finally {
    await ctx.close()
  }
})

test('流程配置保存后刷新仍有效，移动端配置及三列看板可用', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  await page.goto('/workflow')
  const field = page.locator('#autoStart')
  await expect(field).toHaveAttribute('aria-checked', 'true')
  for (const enabled of [false, true]) {
    await field.click()
    await page.getByRole('button', { name: '保存流程配置' }).click()
    await expect(page.getByText('规则对所有业务板块生效')).toBeVisible()
    await page.reload()
    await expect(field).toHaveAttribute('aria-checked', String(enabled))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.goto('/board')
  await expect(page.locator('.board > div > h3')).toHaveCount(3)
  await expect(page.locator('.board > div > h3')).toContainText(['待跟进', '跟进中', '已完成'])
})

test('看板拖拽可取消、直接完成及重开，挂起保留跟进状态', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('请输入密码').fill(process.env.ADMIN_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '我的工作台' })).toBeVisible()
  const headers = { Authorization: 'Bearer ' + (await page.evaluate(() => sessionStorage.token)) }
  const meta = (await (await page.request.get('/api/v1/meta', { headers })).json()).data
  const title = '看板回归' + Date.now()
  const res = await page.request.post('/api/v1/requirements', {
    headers,
    data: {
      title,
      originalContent: title,
      ownerId: meta.me.id,
      domainId: meta.domains[0].id,
      type: 'T1',
      submitterName: '看板提报人',
      autoAnalyze: false,
    },
  })
  expect(res.ok()).toBe(true)
  const req = (await res.json()).data
  await page.goto('/board')
  const col = page.locator('.board > div')
  const card = (i: number) => col.nth(i).locator('.panel').filter({ hasText: title })
  const drag = (from: number, to: number) =>
    card(from).dragTo(col.nth(to), {
      sourcePosition: { x: 8, y: 8 },
      targetPosition: { x: 20, y: 20 },
    })
  const modal = page.locator('.ant-modal')
  const confirm = async () => {
    await modal.locator('.ant-modal-footer button.ant-btn-primary').click()
    await expect(modal).toHaveCount(0)
  }
  await expect(card(0)).toBeVisible()
  await page.waitForLoadState('networkidle')
  await drag(0, 2)
  await expect(modal).toContainText('正常完成')
  await modal.locator('.ant-modal-close').click()
  await expect(modal).toHaveCount(0)
  await drag(0, 2)
  await confirm()
  await expect(card(2)).toContainText('正常完成')
  await drag(2, 1)
  await confirm()
  await expect(card(1)).toBeVisible()
  await page.goto('/requirements/' + req.id)
  await page.getByRole('button', { name: /^挂\s*起$/ }).click()
  await modal.locator('#holdReason').fill('等待接口')
  await modal.locator('#nextFollowUpAt').fill('2099-01-10')
  await confirm()
  await expect(page.getByRole('button', { name: '解除挂起' })).toBeVisible()
  await expect(page.locator('.detail')).toContainText('跟进中')
})

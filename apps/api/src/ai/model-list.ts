import type { ModelOption } from '../../../../packages/shared'
import { AiProviderError } from './contract'

const invalid = '服务商返回的模型列表格式不正确'

// 只在百炼官方域名映射原生接口。自建网关始终沿用管理员配置的路径。
function nativeCatalog(base: URL) {
  return (
    base.pathname === '/compatible-mode/v1' &&
    (/^dashscope(?:-[a-z0-9-]+)?\.aliyuncs\.com$/.test(base.hostname) ||
      base.hostname.endsWith('.maas.aliyuncs.com'))
  )
}

export async function discoverModels(
  baseUrl: string,
  bailian: boolean,
  headers: Record<string, string>,
  transport: typeof fetch = fetch,
): Promise<ModelOption[]> {
  const base = new URL(baseUrl)
  const compatible = baseUrl + '/models'
  let native = bailian && nativeCatalog(base)
  const signal = AbortSignal.timeout(12000)
  const models = new Map<string, ModelOption>()
  const cursors = new Set<string>()
  let after = ''
  let received = 0
  const request = async (url: URL) => {
    try {
      return await transport(url.href, { method: 'GET', headers, signal, redirect: 'error' })
    } catch {
      throw new AiProviderError('模型列表请求失败，请检查服务地址或网络后重试')
    }
  }

  for (let page = 1; page <= 20; page++) {
    const url = new URL(native ? '/api/v1/models' : compatible, base)
    if (native) {
      url.searchParams.set('page_no', String(page))
      url.searchParams.set('page_size', '100')
    } else if (after) {
      url.searchParams.set('after', after)
    }
    let response = await request(url)
    if (native && page === 1 && [404, 405].includes(response.status)) {
      await response.body?.cancel()
      native = false
      response = await request(new URL(compatible))
    }
    if (!response.ok) {
      await response.body?.cancel()
      const reason = [401, 403].includes(response.status)
        ? '请检查服务密钥及模型列表权限'
        : [404, 405].includes(response.status)
          ? '当前服务商未提供模型列表接口'
          : '请稍后重试'
      throw new AiProviderError('获取模型列表失败（' + response.status + '），' + reason)
    }
    const body = await response.json().catch(() => null)
    const rows = native ? body?.output?.models : body?.data
    if (!Array.isArray(rows)) throw new AiProviderError(invalid)
    for (const row of rows) {
      const key = native ? row?.model : row?.id
      if (typeof key !== 'string' || !key.trim()) continue
      const modelKey = key.trim()
      const display = row.name ?? row.display_name
      const name = typeof display === 'string' && display.trim() ? display.trim() : modelKey
      if (!models.has(modelKey)) models.set(modelKey, { modelKey, name })
    }
    received += rows.length
    if (received && !models.size) throw new AiProviderError(invalid)
    if (native) {
      if (!rows.length || body.output.total == null || received >= Number(body.output.total)) break
    } else {
      if (body.has_more !== true) break
      after = body.last_id
      if (typeof after !== 'string' || !after || cursors.has(after)) throw new AiProviderError(invalid)
      cursors.add(after)
    }
    if (page === 20) throw new AiProviderError('模型列表分页过多，请手动填写模型标识')
  }
  return [...models.values()]
}

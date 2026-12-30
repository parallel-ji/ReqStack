import { describe, it, expect, vi } from 'vitest'
import { bailianProvider } from '../apps/api/src/ai/bailian'
import { openaiProvider } from '../apps/api/src/ai/openai'

const config = { baseUrl: 'https://llm.example.com/custom/v1/' }
describe('服务商模型列表', () => {
  it('百炼沿用原域名，按页获取名称和模型标识，过滤多余字段和重复项', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          output: {
            models: [
              { name: '深度求索', model: 'deepseek-v3', description: '其他字段' },
              { model: 'qwen-plus' },
            ],
            total: 4,
            page_size: 2,
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          output: { models: [{ model: 'deepseek-v3' }, { model: 'qwen-max' }], total: 4, page_size: 2 },
        }),
      )
    const result = await bailianProvider.listModels({
      config: { baseUrl: 'https://demo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/' },
      secret: 'test-key',
      transport,
    })
    expect(result).toEqual([
      { modelKey: 'deepseek-v3', name: '深度求索' },
      { modelKey: 'qwen-plus', name: 'qwen-plus' },
      { modelKey: 'qwen-max', name: 'qwen-max' },
    ])
    expect(transport).toHaveBeenCalledTimes(2)
    expect(transport.mock.calls[1][0]).toBe(
      'https://demo.cn-beijing.maas.aliyuncs.com/api/v1/models?page_no=2&page_size=100',
    )
    expect(transport.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: 'Bearer test-key' },
    })
  })
  it('百炼原生路径未提供时，仅尝试同一服务地址下的兼容接口', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'qwen-plus' }] }))
    expect(await bailianProvider.listModels({ config: {}, secret: 'key', transport })).toEqual([
      { modelKey: 'qwen-plus', name: 'qwen-plus' },
    ])
    expect(transport.mock.calls[1][0]).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/models')
  })
  it('兼容接口保留私有网关前缀，按游标翻页，缺少名称时使用标识', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: [{ id: 'vendor/one', display_name: '一号' }],
          has_more: true,
          last_id: 'vendor/one',
        }),
      )
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'two' }] }))
    expect(await openaiProvider.listModels({ config, secret: null, transport })).toEqual([
      { name: '一号', modelKey: 'vendor/one' },
      { name: 'two', modelKey: 'two' },
    ])
    expect(transport.mock.calls[0][0]).toBe('https://llm.example.com/custom/v1/models')
    expect(transport.mock.calls[1][0]).toBe('https://llm.example.com/custom/v1/models?after=vendor%2Fone')
    expect(new Headers(transport.mock.calls[0][1]?.headers).has('Authorization')).toBe(false)
  })
  it('空列表、错误格式及服务商拒绝返回不同结果，错误不透传上游正文', async () => {
    const load = (body: unknown, status = 200) =>
      openaiProvider.listModels({
        config,
        secret: null,
        transport: async () => Response.json(body, { status }),
      })
    await expect(load({ data: [] })).resolves.toEqual([])
    await expect(load({ data: [{}] })).rejects.toThrow('格式不正确')
    await expect(load({ message: '敏感信息' }, 403)).rejects.toThrow(
      /^获取模型列表失败（403），请检查服务密钥及模型列表权限$/,
    )
    await expect(load({ data: [{ id: 'x' }], last_id: 'x', has_more: true })).rejects.toThrow('格式不正确')
    await expect(
      openaiProvider.listModels({
        config,
        secret: null,
        transport: async () => {
          throw new Error('内部异常')
        },
      }),
    ).rejects.toThrow('请检查服务地址或网络')
  })
})

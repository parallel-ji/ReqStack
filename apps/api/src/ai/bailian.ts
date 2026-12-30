import { compatibleProvider } from './openai'

export const bailianProvider = compatibleProvider({
  type: 'BAILIAN',
  label: '阿里云百炼',
  requiresSecret: true,
  defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
})

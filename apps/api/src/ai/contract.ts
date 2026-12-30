import type { ModelOption } from '../../../../packages/shared'
import type { z } from 'zod'

export class AiProviderError extends Error {}
export const safeError = (e: unknown) => (e instanceof AiProviderError ? e.message : '分析未完成，请稍后重试')

export type RunTrace = {
  key: string
  responseId?: string
  usage?: unknown
}

export type ChatRole = 'business' | 'internal' | 'report'

export interface ProviderContext {
  modelKey: string
  config: unknown
  secret: string | null
  timeoutSeconds: number
  transport?: typeof fetch
}

export interface ProviderRunContext extends ProviderContext {
  tools?: import('@earendil-works/pi-agent-core', { with: { 'resolution-mode': 'import' } }).AgentTool<any>[]
  maxTurns?: number
  maxCalls?: number
  system: string
  input: string
  trace: RunTrace
  save: () => Promise<void>
}

export type ProviderTestContext = ProviderContext

export interface AiProviderAdapter {
  type: string
  label: string
  requiresSecret: boolean
  configSchema: z.ZodType<any>
  listModels(ctx: Pick<ProviderContext, 'config' | 'secret' | 'transport'>): Promise<ModelOption[]>
  run(ctx: ProviderRunContext): Promise<unknown>
  test(ctx: ProviderTestContext): Promise<string>
}

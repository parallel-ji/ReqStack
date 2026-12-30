import type { AiProviderAdapter } from './contract'
import { bailianProvider } from './bailian'
import { openaiProvider } from './openai'

export const adapters: Record<string, AiProviderAdapter> = {
  OPENAI: openaiProvider,
  BAILIAN: bailianProvider,
}

export const providerTypeKeys = Object.keys(adapters) as [string, ...string[]]

export const providerTypes = Object.values(adapters).map((a) => ({
  type: a.type,
  label: a.label,
  requiresSecret: a.requiresSecret,
}))

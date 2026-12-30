import { z } from 'zod'
import { ids, short } from '../core'

export class AuthError extends Error {}

export const allowHttpAuthEndpoints = () => process.env.ALLOW_HTTP_AUTH_ENDPOINTS === 'true'

export const endpoint = (label: string) =>
  z
    .string()
    .trim()
    .max(512)
    .superRefine((value, ctx) => {
      const issue = (message: string) =>
        ctx.addIssue({ code: z.ZodIssueCode.custom, message })
      const url = URL.parse(value)
      if (!url) return issue(`${label}地址格式不正确`)
      if (url.username || url.password) return issue(`${label}不能包含用户名或密码`)
      if (url.search || url.hash) return issue(`${label}不能包含查询参数或片段`)
      if (url.protocol === 'https:') return
      if (url.protocol === 'http:') {
        if (allowHttpAuthEndpoints()) return
        return issue(`${label}必须使用 HTTPS 地址，可信内网可配置 ALLOW_HTTP_AUTH_ENDPOINTS=true`)
      }
      issue(`${label}仅支持 HTTP 或 HTTPS 地址`)
    })

const mappingSchema = z
  .object({
    subject: z.string().trim().min(1).max(100).default('sub'),
    name: z.string().trim().min(1).max(100).default('name'),
    email: z.string().trim().min(1).max(100).default('email'),
    username: z.string().trim().min(1).max(100).default('preferred_username'),
  })
  .strict()

const provisioningSchema = z
  .object({
    mode: z.enum(['bind', 'auto']).default('bind'),
    defaultRoles: z
      .array(z.string().trim().min(1).max(191))
      .max(50)
      .transform((v) => [...new Set(v)])
      .default(['SUBMITTER']),
    defaultDomains: ids.default([]),
    allowedEmailDomains: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(180)
          .transform((v) => v.toLowerCase().replace(/^@/, '')),
      )
      .max(50)
      .default([]),
    allowUnverifiedEmail: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.mode === 'auto' && !value.defaultRoles.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['defaultRoles'],
        message: '自动开通至少需要选择一个默认角色',
      })
  })

export const baseConfig = z.object({
  clientId: short,
  scopes: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  clientAuth: z.enum(['basic', 'post']).default('basic'),
  buttonLabel: z.string().trim().max(40).optional(),
  claimMapping: mappingSchema.default({}),
  provisioning: provisioningSchema.default({}),
})

export type ClaimMapping = z.infer<typeof mappingSchema>

export interface ExternalIdentity {
  subject: string
  name?: string
  email?: string
  username?: string
  emailVerified?: boolean
}

export interface AuthContext {
  config: any
  secret: string | null
  redirectUri: string
  transport?: typeof fetch
}

export interface CallbackContext extends AuthContext {
  code: string
  state: string
  nonce?: string | null
  verifier: string
  callbackUrl: string
}

export interface LoginProviderAdapter {
  type: string
  configSchema: z.ZodType<any>
  authorizationUrl(
    ctx: AuthContext,
    input: { state: string; nonce?: string; codeChallenge: string },
  ): Promise<string>
  complete(ctx: CallbackContext): Promise<ExternalIdentity>
  test(ctx: AuthContext): Promise<string>
  logoutUrl?(config: any, redirectUri: string): string | undefined
}

export function claim(data: unknown, path: string): unknown {
  if (!path) return undefined
  let value: any = data
  for (const key of path.split('.')) {
    if (value == null || typeof value !== 'object') return undefined
    value = value[key]
  }
  return value
}

function text(value: unknown, max = 180) {
  if (value == null) return undefined
  const s = String(value).trim()
  return s ? [...s].slice(0, max).join('') : undefined
}

export function mapIdentity(
  data: unknown,
  config: {
    claimMapping: ClaimMapping
  },
  verified?: boolean,
): ExternalIdentity {
  const m = config.claimMapping
  const subject = text(claim(data, m.subject), 191)
  if (!subject) throw new AuthError('身份提供方未返回用户标识')
  const email = text(claim(data, m.email), 191)?.toLowerCase()
  return {
    subject,
    name: text(claim(data, m.name)),
    email,
    username: text(claim(data, m.username)),
    emailVerified:
      verified ?? (claim(data, 'email_verified') === true || claim(data, 'email_verified') === 'true'),
  }
}

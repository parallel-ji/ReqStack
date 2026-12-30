import { createHash, randomBytes } from 'node:crypto'
import { BadRequestException, UnauthorizedException } from '@nestjs/common'
import { z } from 'zod'
import { db, digest, found, id as idSchema, jwt, need } from '../core'
import { checkDomainScope } from '../directory'
import { decryptSecret, encryptSecret } from '../secrets'
import { resolveProvisioningRoles } from '../roles'
import { oauth2Provider } from './oauth2'
import { oidcProvider } from './oidc'
import {
  AuthError,
  type ExternalIdentity,
  type LoginProviderAdapter,
} from './provider'

const adapters: Record<string, LoginProviderAdapter> = {
  OIDC: oidcProvider,
  OAUTH2: oauth2Provider,
}
const adapterOf = (type: string) => adapters[type]
export const providerTypes = Object.keys(adapters)
const random = (bytes = 32) => randomBytes(bytes).toString('base64url')
const sha = (value: string) => createHash('sha256').update(value).digest('base64url')

export function safeReturnTo(value: unknown) {
  if (typeof value !== 'string' || !value) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  if (/[\u0000-\u001f]/.test(value)) return '/'
  try {
    const parsed = new URL(value, 'http://local')
    return parsed.origin === 'http://local' ? parsed.pathname + parsed.search + parsed.hash : '/'
  } catch {
    return '/'
  }
}

const baseUrl = () => (process.env.PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/+$/, '')

function parseConfig(adapter: LoginProviderAdapter, raw: unknown) {
  const result = adapter.configSchema.safeParse(raw)
  if (!result.success) {
    const message = result.error.issues
      .map((i) => (i.path.join('.') || '配置') + ' ' + i.message)
      .join('，')
    throw new AuthError('登录方式配置不正确：' + message)
  }
  return result.data
}

function decrypt(provider: { secret: string | null }) {
  if (!provider.secret) return null
  try {
    return decryptSecret(provider.secret)
  } catch {
    throw new AuthError('登录方式的客户端密钥无法解密，请重新填写')
  }
}

function redirectUri(providerId: bigint | string) {
  return `${baseUrl()}/api/v1/auth/oauth/${providerId}/callback`
}

function cleanUsername(value: string | undefined, fallback: string) {
  const cleaned = (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+/, '')
    .slice(0, 40)
  return cleaned || fallback
}

const failRedirect = (message: string) =>
  `${baseUrl()}/auth/callback?error=1&message=${encodeURIComponent(message.slice(0, 200))}`

export class AuthService {
  adapter(type: string) {
    const adapter = adapterOf(type)
    if (!adapter) throw new AuthError('不支持的登录方式类型')
    return adapter
  }

  async settings() {
    const row = await db.authSettings.findUnique({ where: { id: 1 } })
    return { localEnabled: row?.localEnabled ?? true }
  }

  async saveSettings(body: { localEnabled?: unknown }) {
    const localEnabled = z.boolean().parse(body.localEnabled)
    if (!localEnabled) {
      need((await db.authProvider.count({ where: { enabled: true } })) > 0, '请先启用至少一种外部登录方式')
    }
    await db.authSettings.upsert({
      where: { id: 1 },
      create: { id: 1, localEnabled },
      update: { localEnabled },
    })
    return { localEnabled }
  }

  async publicConfig() {
    const settings = await this.settings()
    const providers = await db.authProvider.findMany({
      where: { enabled: true },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    })
    return {
      localEnabled: settings.localEnabled,
      providers: providers.map((p) => ({
        id: String(p.id),
        type: p.type,
        name: p.name,
        buttonLabel: (p.config as any)?.buttonLabel || p.name,
      })),
    }
  }

  async start(providerId: string, returnTo: unknown) {
    try {
      const pid = BigInt(idSchema.parse(providerId))
      const provider = found(
        await db.authProvider.findFirst({ where: { id: pid, enabled: true } }),
      )
      const adapter = this.adapter(provider.type)
      const config = parseConfig(adapter, provider.config)
      const secret = decrypt(provider)
      const state = random(32),
        verifier = random(48),
        challenge = sha(verifier),
        nonce = provider.type === 'OIDC' ? random(16) : undefined
      await db.authRequest.deleteMany({ where: { expiresAt: { lt: new Date() } } })
      await db.authRequest.create({
        data: {
          stateDigest: digest(state),
          providerId: provider.id,
          nonce,
          verifier,
          returnTo: safeReturnTo(returnTo),
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      })
      const authorizeUrl = await adapter.authorizationUrl(
        { config, secret, redirectUri: redirectUri(provider.id) },
        { state, nonce, codeChallenge: challenge },
      )
      return { authorizeUrl }
    } catch (e) {
      if (e instanceof AuthError) throw new BadRequestException(e.message)
      throw e
    }
  }

  async callback(providerId: string, query: Record<string, any>) {
    try {
      const pid = BigInt(idSchema.parse(providerId))
      const provider = found(
        await db.authProvider.findFirst({ where: { id: pid, enabled: true } }),
      )
      const adapter = this.adapter(provider.type)
      const config = parseConfig(adapter, provider.config)
      const state = z.string().min(16).max(200).parse(query.state)
      const request = await db.$transaction(async (tx) => {
        const stored = await tx.authRequest.findUnique({ where: { stateDigest: digest(state) } })
        if (!stored || stored.providerId !== provider.id || stored.expiresAt <= new Date()) {
          if (stored) await tx.authRequest.deleteMany({ where: { stateDigest: digest(state) } })
          throw new AuthError('登录请求已失效，请重新登录')
        }
        const removed = await tx.authRequest.deleteMany({ where: { stateDigest: digest(state) } })
        if (!removed.count) throw new AuthError('登录请求已失效，请重新登录')
        return stored
      })
      if (query.error) throw new AuthError('外部登录未完成，请重试')
      const code = z.string().min(1).max(4000).parse(query.code)
      const redirect = redirectUri(provider.id)
      const callbackUrl =
        redirect + '?' + new URLSearchParams({ code, state: String(query.state) }).toString()
      const identity = await adapter.complete({
        config,
        secret: decrypt(provider),
        redirectUri: redirect,
        code,
        state,
        nonce: request.nonce,
        verifier: request.verifier,
        callbackUrl,
      })
      const user = await this.resolveUser(provider, config, identity)
      const ticket = 'lt_' + random(32)
      await db.loginTicket.deleteMany({ where: { expiresAt: { lt: new Date() } } })
      await db.loginTicket.create({
        data: {
          digest: digest(ticket),
          userId: user.id,
          providerId: provider.id,
          expiresAt: new Date(Date.now() + 60 * 1000),
        },
      })
      const to = safeReturnTo(request.returnTo)
      const params = new URLSearchParams({ ticket })
      if (to !== '/') params.set('returnTo', to)
      return `${baseUrl()}/auth/callback?${params.toString()}`
    } catch (e) {
      if (e instanceof AuthError) return failRedirect(e.message)
      console.error('外部登录失败', e instanceof Error ? e.name : '未知异常')
      return failRedirect('登录失败，请稍后重试')
    }
  }

  async resolveUser(
    provider: { id: bigint; type: string },
    config: any,
    identity: ExternalIdentity,
  ) {
    return db.$transaction(async (tx) => {
      const bound = await tx.userIdentity.findUnique({
        where: { providerId_subject: { providerId: provider.id, subject: identity.subject } },
        include: { user: true },
      })
      if (bound) {
        if (!bound.user.active) throw new AuthError('账号已停用')
        await tx.userIdentity.update({
          where: { id: bound.id },
          data: { email: identity.email ?? bound.email, lastLoginAt: new Date() },
        })
        return bound.user
      }
      const email = identity.email?.toLowerCase()
      const allowed: string[] = config.provisioning.allowedEmailDomains
      if (allowed.length) {
        const ok = !!email && allowed.some((domain) => email.endsWith('@' + domain))
        if (!ok) throw new AuthError('邮箱域不在允许登录范围')
      }
      const trusted = identity.emailVerified === true || config.provisioning.allowUnverifiedEmail
      if (trusted) {
        const names = [identity.username, email].filter((v): v is string => !!v)
        const match = await tx.user.findFirst({
          where: {
            OR: [...(email ? [{ email }] : []), ...(names.length ? [{ username: { in: names } }] : [])],
          },
        })
        if (match) {
          if (!match.active) throw new AuthError('账号已停用')
          await tx.userIdentity.create({
            data: {
              userId: match.id,
              providerId: provider.id,
              subject: identity.subject,
              email: email ?? null,
              lastLoginAt: new Date(),
            },
          })
          return match
        }
      }
      if (config.provisioning.mode !== 'auto')
        throw new AuthError('账号尚未绑定，请联系管理员绑定后再登录')

      const checkedRoles = await resolveProvisioningRoles(tx, config.provisioning.defaultRoles)
      if (!checkedRoles.ok) throw new AuthError(checkedRoles.message + '，请联系管理员')
      const roles = checkedRoles.roles.map((r) => ({ code: r.code }))
      const wantedDomains: string[] = config.provisioning.defaultDomains
      const domains = await tx.domain.findMany({
        where: { id: { in: wantedDomains.map(BigInt) }, active: true },
        select: { id: true },
      })
      if (domains.length !== new Set(wantedDomains).size)
        throw new AuthError('自动开通的默认板块不可用，请联系管理员')
      const base = cleanUsername(
        identity.username || email?.split('@')[0] || identity.name || 'user',
        'user',
      )
      let username = base
      for (let i = 0; i < 5 && (await tx.user.findUnique({ where: { username } })); i++)
        username = base + '_' + random(3).replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase()
      const usedEmail =
        email && !(await tx.user.findUnique({ where: { email } })) ? email : null
      const name = [...(identity.name || identity.username || username)].slice(0, 180).join('')
      const created = await tx.user.create({
        data: {
          username,
          name,
          email: usedEmail,
          password: null,
          global: false,
          active: true,
          roles: { create: roles.map((role) => ({ role: { connect: role } })) },
          domains: {
            create: domains.map((domain) => ({ domain: { connect: { id: domain.id } } })),
          },
          identities: {
            create: {
              providerId: provider.id,
              subject: identity.subject,
              email: email ?? null,
              lastLoginAt: new Date(),
            },
          },
        },
      })
      return created
    })
  }

  async exchange(ticket: unknown) {
    try {
      const value = z.string().min(10).max(300).parse(ticket)
      const row = await db.$transaction(async (tx) => {
        const foundTicket = await tx.loginTicket.findUnique({
          where: { digest: digest(value) },
          include: { user: true },
        })
        if (!foundTicket || foundTicket.expiresAt <= new Date()) {
          if (foundTicket)
            await tx.loginTicket.deleteMany({ where: { digest: digest(value) } })
          throw new AuthError('登录票据已失效，请重新登录')
        }
        const removed = await tx.loginTicket.deleteMany({ where: { digest: digest(value) } })
        if (!removed.count) throw new AuthError('登录票据已失效，请重新登录')
        return foundTicket
      })
      if (!row.user.active) throw new AuthError('账号已停用')
      const via = row.providerId ? 'provider:' + row.providerId : 'local'
      return {
        token: jwt.sign(
          { sub: String(row.user.id), session: row.user.session, via },
          { expiresIn: '12h' },
        ),
      }
    } catch (e) {
      if (e instanceof AuthError) throw new UnauthorizedException(e.message)
      throw e
    }
  }

  async providers() {
    const rows = await db.authProvider.findMany({ orderBy: [{ sort: 'asc' }, { id: 'asc' }] })
    return rows.map((p) => ({
      id: String(p.id),
      type: p.type,
      name: p.name,
      enabled: p.enabled,
      sort: p.sort,
      config: p.config,
      secretConfigured: !!p.secret,
      callbackUrl: redirectUri(p.id),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }))
  }

  async saveProvider(body: Record<string, any>) {
    const target = body.id ? BigInt(idSchema.parse(body.id)) : undefined
    const old = target
      ? found(await db.authProvider.findUnique({ where: { id: target } }))
      : undefined
    const type = old?.type ?? z.enum(['OIDC', 'OAUTH2']).parse(body.type)
    if (old && body.type && body.type !== old.type) need(false, '登录方式类型不可修改')
    const adapter = this.adapter(type)
    const parsed = adapter.configSchema.safeParse(body.config)
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((i) => (i.path.join('.') || '配置') + ' ' + i.message)
        .join('，')
      need(false, message)
    }
    const config = parsed.data
    const domains: string[] = config.provisioning?.defaultDomains ?? []
    const name = z.string().trim().min(1).max(100).parse(body.name)
    const enabled = z.boolean().default(false).parse(body.enabled)
    const sort = z.coerce.number().int().min(-1000).max(1000).default(0).parse(body.sort ?? 0)
    let secret = old?.secret ?? null
    if (body.clearSecret === true) secret = null
    if (typeof body.secret === 'string' && body.secret.trim()) {
      try {
        secret = encryptSecret(body.secret.trim())
      } catch (e) {
        need(false, e instanceof Error ? e.message : '密钥无法加密保存')
      }
    }
    const saved = await db.$transaction(async (tx) => {
      await checkDomainScope(tx, domains)
      const roleCodes = config.provisioning?.defaultRoles ?? []
      if (roleCodes.length || config.provisioning?.mode === 'auto') {
        const checked = await resolveProvisioningRoles(tx, roleCodes)
        if (!checked.ok) need(false, checked.message)
      }
      const data = { name, enabled, sort, config, secret }
      return target
        ? tx.authProvider.update({ where: { id: target }, data })
        : tx.authProvider.create({ data: { type, ...data } })
    })
    return (await this.providers()).find((p) => p.id === String(saved.id))
  }

  async checkProvider(providerId: string) {
    try {
      const pid = BigInt(idSchema.parse(providerId))
      const provider = found(await db.authProvider.findUnique({ where: { id: pid } }))
      const adapter = this.adapter(provider.type)
      const config = parseConfig(adapter, provider.config)
      const message = await adapter.test({
        config,
        secret: decrypt(provider),
        redirectUri: redirectUri(provider.id),
      })
      return { message }
    } catch (e) {
      if (e instanceof AuthError) throw new BadRequestException(e.message)
      throw e
    }
  }

  async bindIdentity(body: Record<string, any>) {
    const userId = BigInt(idSchema.parse(body.userId)),
      providerId = BigInt(idSchema.parse(body.providerId))
    if (body.remove) {
      await db.userIdentity.deleteMany({ where: { userId, providerId } })
      return true
    }
    const provider = found(await db.authProvider.findUnique({ where: { id: providerId } }))
    const user = found(await db.user.findUnique({ where: { id: userId } }))
    const subject = z.string().trim().min(1).max(191).parse(body.subject)
    const existing = await db.userIdentity.findUnique({
      where: { providerId_subject: { providerId, subject } },
    })
    need(!existing || existing.userId === userId, '该外部身份已绑定到其他账号')
    const current = await db.userIdentity.findUnique({
      where: { userId_providerId: { userId, providerId } },
    })
    if (current)
      await db.userIdentity.update({
        where: { id: current.id },
        data: { subject, email: body.email ? String(body.email) : current.email },
      })
    else
      await db.userIdentity.create({
        data: {
          userId: user.id,
          providerId: provider.id,
          subject,
          email: body.email ? String(body.email) : null,
        },
      })
    return true
  }

  async logoutUrl(via: string | undefined) {
    if (!via?.startsWith('provider:')) return undefined
    const pid = BigInt(via.slice(9))
    const provider = await db.authProvider.findUnique({ where: { id: pid } })
    if (!provider?.enabled) return undefined
    const adapter = this.adapter(provider.type)
    if (!adapter.logoutUrl) return undefined
    try {
      const config = parseConfig(adapter, provider.config)
      return adapter.logoutUrl(config, redirectUri(provider.id))
    } catch {
      return undefined
    }
  }
}

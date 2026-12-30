import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const VERSION = 'v1'
const AAD = Buffer.from('reqstack:secrets:v1')

function key() {
  const raw = process.env.SECRETS_KEY?.trim()
  if (!raw) throw new Error('请配置 SECRETS_KEY 后再保存密钥')
  const buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (buf.length !== 32) throw new Error('SECRETS_KEY 必须是 32 字节（64 位十六进制或 base64）')
  return buf
}

export const secretsReady = () => {
  try {
    key()
    return true
  } catch {
    return false
  }
}

export function encryptSecret(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(AAD)
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.')
}

export function decryptSecret(value: string) {
  const [version, iv, tag, body] = value.split('.')
  if (version !== VERSION || !iv || !tag || !body) throw new Error('密钥密文格式不正确')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
  decipher.setAAD(AAD)
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8')
}

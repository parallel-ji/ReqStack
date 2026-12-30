import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
const secret = () => randomBytes(24).toString('hex')
const mysql = secret()
const values = {
  MYSQL_PASSWORD: mysql,
  MYSQL_ROOT_PASSWORD: secret(),
  DATABASE_URL: `mysql://reqstack:${mysql}@127.0.0.1:33306/reqstack`,
  JWT_SECRET: secret(),
  ADMIN_PASSWORD: secret().slice(0, 16),
  SECRETS_KEY: randomBytes(32).toString('base64'),
}
const pending = new Set(Object.keys(values))
const content = readFileSync('.env.example', 'utf8')
  .split('\n')
  .map((line) => {
    const [name, value] = line.split('=', 2)
    if (!value?.includes('replace_me') || !pending.delete(name)) return line
    return `${name}=${values[name]}`
  })
  .join('\n')
if (pending.size) throw new Error('模板缺少占位符：' + [...pending].join('、'))
writeFileSync('.env', content, { flag: 'wx', mode: 0o600 })
console.log('已生成 .env，管理员 admin 的初始密码见 ADMIN_PASSWORD')

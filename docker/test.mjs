import 'dotenv/config'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'

const project = 'reqstack_test_' + randomUUID()
const env = {
  ...process.env,
  MYSQL_PORT: '0',
  REQSTACK_TEST: '1',
  UPLOAD_DIR: 'output/test-files',
  PORT: '3101',
}
const compose = (...args) =>
  spawnSync(
    'docker',
    ['compose', '-f', 'docker-compose.yml', '-f', 'docker/compose.test.yml', '-p', project, ...args],
    { env, encoding: 'utf8', stdio: ['ignore', args[0] === 'port' ? 'pipe' : 'inherit', 'inherit'] },
  )

async function run(script) {
  const child = spawn('pnpm', [script], { env, stdio: 'inherit' })
  const stop = () => child.kill('SIGTERM')
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  try {
    const [status] = await once(child, 'exit')
    if (status !== 0) process.exitCode = status ?? 1
  } finally {
    process.off('SIGTERM', stop)
    process.off('SIGINT', stop)
  }
}

try {
  if (compose('up', '-d', '--wait', 'mysql').status !== 0) process.exitCode = 1
  else {
    const address = compose('port', 'mysql', '3306').stdout.trim()
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw new Error('无法获取本机测试库端口')
    env.DATABASE_URL =
      'mysql://reqstack:' + encodeURIComponent(env.MYSQL_PASSWORD) + '@' + address + '/reqstack_test'
    if (process.argv[2] === 'serve') {
      await run('demo')
      if (!process.exitCode) await run('start')
    } else await run('test')
  }
} finally {
  if (compose('down').status !== 0) process.exitCode = 1
}

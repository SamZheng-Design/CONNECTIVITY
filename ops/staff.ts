/**
 * 运营人员名单的维护命令。名单是数据库里的 staff 表（migrations/0004_staff.sql），按手机号登记。
 * 站点上没有任何页面可以改这张表，只能用这条命令。
 *
 * 用法：
 *   npm run staff -- list                      列出名单
 *   npm run staff -- add 13800000000 张三       登记一个手机号，后面是备注（这是谁）；已经登记过的只改备注
 *   npm run staff -- remove 13800000000        从名单里拿掉
 * 默认操作本地数据库。最后加 --remote 操作线上数据库（部署之后才有；这条路径到 B17 部署时再验证）。
 *
 * 可以先登记、后注册：登记的是手机号，那个人用这个号码登录之后就是运营人员。
 * 拿掉之后，他的下一个请求起就不是运营人员了，不用等他重新登录。
 */
import { execFileSync } from 'node:child_process'

/** 数据库的名字，与 wrangler.jsonc 和 package.json 里的 db:migrate 一致。 */
const DATABASE_NAME = 'webapp-production'
const PHONE_PATTERN = /^1[3-9]\d{9}$/
const NOTE_MAX_LENGTH = 60

const args = process.argv.slice(2)
const remote = args.includes('--remote')
const [command, phone, ...noteParts] = args.filter((arg) => arg !== '--remote')

/** 把一段文字写成 SQL 里的字符串。单引号写两遍，这样它只是文字的一部分，不会结束字符串。 */
function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`
}

/** 执行一条 SQL，返回查到的行。命令本身失败时抛错。 */
function run(sql: string): Record<string, unknown>[] {
  const output = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', DATABASE_NAME, remote ? '--remote' : '--local', '--json', '--command', sql],
    { encoding: 'utf8', env: { ...process.env, CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  const start = output.indexOf('[')
  const parsed = JSON.parse(start === -1 ? '[]' : output.slice(start)) as unknown
  const first = Array.isArray(parsed) ? (parsed[0] as { results?: unknown } | undefined) : undefined
  return Array.isArray(first?.results) ? (first.results as Record<string, unknown>[]) : []
}

function fail(message: string): never {
  console.error(message)
  console.error(
    '用法：npm run staff -- list | add <手机号> <备注> | remove <手机号>   （加 --remote 操作线上）'
  )
  process.exit(1)
}

function requirePhone(): string {
  if (phone === undefined || !PHONE_PATTERN.test(phone)) {
    fail(`手机号必须是 11 位中国大陆手机号，收到的是：${phone ?? '（没有填）'}`)
  }
  return phone
}

function list(): void {
  const rows = run('SELECT phone, note, created_at FROM staff ORDER BY created_at, phone')
  console.log(`运营人员名单（${remote ? '线上' : '本地'}数据库）：${rows.length} 人`)
  for (const row of rows) {
    console.log(`  ${String(row['phone'])}  ${String(row['note'])}  登记于 ${String(row['created_at'])}`)
  }
}

switch (command) {
  case 'list':
    list()
    break
  case 'add': {
    const target = requirePhone()
    const note = noteParts.join(' ').trim()
    if (note === '' || note.length > NOTE_MAX_LENGTH) {
      fail(`请在手机号后面写上备注（这是谁），最多 ${NOTE_MAX_LENGTH} 个字。`)
    }
    run(
      `INSERT INTO staff (phone, note, created_at) VALUES (${quote(target)}, ${quote(note)}, ${quote(new Date().toISOString())})
       ON CONFLICT (phone) DO UPDATE SET note = excluded.note`
    )
    const saved = run(`SELECT note FROM staff WHERE phone = ${quote(target)}`)
    if (saved.length !== 1) {
      fail(`没有登记上：${target}`)
    }
    console.log(`已登记：${target}  ${String(saved[0]?.['note'])}`)
    list()
    break
  }
  case 'remove': {
    const target = requirePhone()
    if (run(`SELECT phone FROM staff WHERE phone = ${quote(target)}`).length === 0) {
      fail(`名单里没有这个手机号：${target}`)
    }
    run(`DELETE FROM staff WHERE phone = ${quote(target)}`)
    console.log(`已拿掉：${target}`)
    list()
    break
  }
  default:
    fail(command === undefined ? '没有写要做什么。' : `不认识的命令：${command}`)
}

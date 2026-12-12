/**
 * 运行验收：把刚构建好的站点在本地真实跑起来，再从外面检查一遍。
 *
 * 依次做：执行数据库迁移 → 重启服务 → 等健康检查通过 → 冒烟检查 → 浏览器走查 → 核对进程和日志。
 * 迁移放在最前面：健康检查会核对应当有的表是不是都在，表不齐站点就算不正常。
 * 迁移是幂等的，已经执行过的不会再执行。
 * 最后一步看三件事：进程仍然在线；验收期间没有自己重启过；错误日志没有新增内容。
 *
 * 用法：先 npm run check（它会构建），再 npm run verify。
 * 本脚本依赖 pm2，只用于本地和沙盒；线上环境的检查用 npm run smoke 指向线上地址。
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'

const APP_NAME = 'webapp'
const HEALTH_URL = 'http://localhost:3000/api/health'
const HEALTH_WAIT_SECONDS = 40

/** pm2 里一个进程的状态。 */
type ProcessInfo = {
  status: string
  restarts: number
  errorLogPath: string
}

/** 验收的一个环节的结果。 */
type Stage = {
  name: string
  ok: boolean
  detail: string
}

const stages: Stage[] = []

/** 从 pm2 读出本应用进程的状态。进程不存在时返回 null。 */
function readProcess(): ProcessInfo | null {
  const output = execFileSync('pm2', ['jlist'], { encoding: 'utf8' })
  const start = output.indexOf('[')
  const list = JSON.parse(start === -1 ? '[]' : output.slice(start)) as unknown
  if (!Array.isArray(list)) {
    return null
  }
  for (const entry of list as { name?: unknown; pm2_env?: Record<string, unknown> }[]) {
    if (entry.name === APP_NAME && entry.pm2_env !== undefined) {
      return {
        status: String(entry.pm2_env['status']),
        restarts: Number(entry.pm2_env['restart_time']),
        errorLogPath: String(entry.pm2_env['pm_err_log_path'])
      }
    }
  }
  return null
}

function fileSize(path: string): number {
  return existsSync(path) ? statSync(path).size : 0
}

/** 等健康检查返回 200。超时返回 false。 */
async function waitForHealth(): Promise<boolean> {
  for (let second = 0; second < HEALTH_WAIT_SECONDS; second += 1) {
    try {
      const response = await fetch(HEALTH_URL)
      if (response.status === 200) {
        return true
      }
    } catch {
      // 服务还没起来，继续等。
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  return false
}

/** 执行一条命令，输出直接显示。返回是否成功。 */
function runCommand(command: string, args: string[]): boolean {
  return spawnSync(command, args, { stdio: 'inherit' }).status === 0
}

async function main(): Promise<void> {
  if (!existsSync('dist/_worker.js')) {
    stages.push({ name: '构建产物', ok: false, detail: '没有 dist/_worker.js。先执行 npm run check' })
    return
  }

  const migrated = spawnSync('npm', ['run', '--silent', 'db:migrate'], { stdio: 'ignore' }).status === 0
  stages.push({
    name: '数据库迁移',
    ok: migrated,
    detail: migrated ? '本地数据库已是最新' : '迁移没有执行成功。单独执行 npm run db:migrate 看报错'
  })
  if (!migrated) {
    return
  }

  const restarted =
    readProcess() === null
      ? spawnSync('pm2', ['start', 'ecosystem.config.cjs'], { stdio: 'ignore' }).status === 0
      : spawnSync('pm2', ['restart', APP_NAME], { stdio: 'ignore' }).status === 0
  const healthy = restarted && (await waitForHealth())
  stages.push({
    name: '重启服务',
    ok: healthy,
    detail: healthy ? '健康检查通过' : `${HEALTH_WAIT_SECONDS} 秒内健康检查没有通过`
  })
  if (!healthy) {
    return
  }

  const before = readProcess()
  const errorLogBefore = before === null ? 0 : fileSize(before.errorLogPath)

  const smokeOk = runCommand('node', ['ops/smoke.ts'])
  stages.push({ name: '冒烟检查', ok: smokeOk, detail: smokeOk ? '通过' : '不通过，见上面的输出' })

  if (smokeOk) {
    const walkOk = runCommand('node', ['tests/walkthrough/walk.ts'])
    stages.push({ name: '浏览器走查', ok: walkOk, detail: walkOk ? '问题数为 0' : '有问题，见上面的输出' })
  } else {
    stages.push({ name: '浏览器走查', ok: false, detail: '冒烟检查没过，没有执行' })
  }

  const after = readProcess()
  if (before === null || after === null) {
    stages.push({ name: '进程与日志', ok: false, detail: '读不到进程状态' })
    return
  }
  const selfRestarts = after.restarts - before.restarts
  const errorLogGrowth = fileSize(after.errorLogPath) - errorLogBefore
  const processOk = after.status === 'online' && selfRestarts === 0 && errorLogGrowth === 0
  stages.push({
    name: '进程与日志',
    ok: processOk,
    detail: `状态 ${after.status}；验收期间自行重启 ${selfRestarts} 次；错误日志新增 ${errorLogGrowth} 字节（${after.errorLogPath}）`
  })
}

await main()

console.log('')
console.log('运行验收')
for (const stage of stages) {
  console.log(`${stage.ok ? '✓' : '✗'} ${stage.name}：${stage.detail}`)
}
const failed = stages.filter((stage) => !stage.ok).length
console.log(failed === 0 ? '运行验收：全部通过' : `运行验收：${failed} 个环节不通过`)
if (failed > 0) {
  process.exitCode = 1
}

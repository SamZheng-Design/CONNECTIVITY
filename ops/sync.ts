/**
 * 代码同步：把本地提交推到两个远端，并核对三处是否一致。
 *
 * 两个远端：
 *   origin    Sam 的 GitHub 仓库，分支 main
 *   genspark  平台仓库，分支 main。平台在每轮对话结束时也会自动推送一次；这里先推，结果是一样的
 *
 * 用法：
 *   npm run sync          推送并核对。有未提交的改动时拒绝执行
 *   npm run sync:check    只核对，不推送
 *
 * 只做快进推送，从不强推。远端有本地没有的提交时推送会失败，这时停下来查原因，不覆盖。
 * 平台仓库的访问凭证来自环境变量。推送失败时会输出远端给出的原因，输出前先把凭证遮掉。
 */
import { execFileSync, spawnSync } from 'node:child_process'

const BRANCH = 'main'
const GITHUB_REMOTE = 'origin'
const PLATFORM_REMOTE = 'genspark'
const checkOnly = process.argv.includes('--check')

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

/** 远端的地址。没有配置这个远端时返回 null。 */
function remoteUrl(remote: string): string | null {
  const result = spawnSync('git', ['remote', 'get-url', remote], { encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : null
}

/** 平台仓库带凭证的地址。缺少远端或凭证时返回 null。这个值不能输出。 */
function platformAuthorizedUrl(): string | null {
  const url = remoteUrl(PLATFORM_REMOTE)
  const token = process.env['GSK_TOKEN']
  if (url === null || token === undefined || token === '') {
    return null
  }
  return url.replace(/^(https?:\/\/)/, `$1x-access-token:${token}@`)
}

/** 读远端分支当前指向的提交。读不到时返回 null。 */
function remoteHead(target: string, extraArgs: string[]): string | null {
  const result = spawnSync('git', [...extraArgs, 'ls-remote', target, `refs/heads/${BRANCH}`], {
    encoding: 'utf8'
  })
  if (result.status !== 0) {
    return null
  }
  return result.stdout.split(/\s+/)[0] || null
}

/** 把文字里的访问凭证遮掉：环境变量里的凭证本身，以及网址里 :// 和 @ 之间的部分。 */
function redact(text: string): string {
  const token = process.env['GSK_TOKEN']
  const withoutToken = token === undefined || token === '' ? text : text.split(token).join('***')
  return withoutToken.replace(/:\/\/[^@/\s]*@/g, '://***@')
}

/**
 * 快进推送。
 * @returns 成功时返回 null；失败时返回远端给出的原因（已遮掉凭证）
 */
function push(target: string, extraArgs: string[]): string | null {
  const result = spawnSync('git', [...extraArgs, 'push', target, `HEAD:refs/heads/${BRANCH}`], {
    encoding: 'utf8'
  })
  if (result.status === 0) {
    return null
  }
  const reasons = redact(result.stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /rejected|denied|error|fatal/i.test(line))
  return reasons[0] ?? '远端没有给出原因'
}

const NO_CREDENTIAL_HELPER = ['-c', 'credential.helper=']
const problems: string[] = []
const localHead = git(['rev-parse', 'HEAD'])
const uncommitted = git(['status', '--porcelain'])
const platformUrl = platformAuthorizedUrl()

if (uncommitted !== '') {
  problems.push(`有 ${uncommitted.split('\n').length} 处未提交的改动`)
}

if (!checkOnly && uncommitted === '') {
  const githubFailure = push(GITHUB_REMOTE, [])
  if (githubFailure !== null) {
    problems.push(`推送到 GitHub 失败：${githubFailure}`)
  }
  const platformFailure = platformUrl === null ? null : push(platformUrl, NO_CREDENTIAL_HELPER)
  if (platformFailure !== null) {
    problems.push(`推送到平台仓库失败：${platformFailure}`)
  }
}

const githubHead = remoteHead(GITHUB_REMOTE, [])
const platformHead = platformUrl === null ? null : remoteHead(platformUrl, NO_CREDENTIAL_HELPER)

function describe(head: string | null): string {
  if (head === null) {
    return '读不到'
  }
  return `${head.slice(0, 7)}  ${head === localHead ? '一致' : '不一致'}`
}

console.log(checkOnly ? '代码同步（只核对）' : '代码同步')
console.log(`本地      ${localHead.slice(0, 7)}  ${git(['log', '-1', '--format=%s'])}`)
console.log(`GitHub    ${describe(githubHead)}`)
console.log(`平台仓库  ${describe(platformHead)}`)

if (githubHead !== localHead) {
  problems.push('GitHub 与本地不一致')
}
if (platformHead !== localHead) {
  problems.push(platformHead === null ? '读不到平台仓库' : '平台仓库与本地不一致')
}

if (problems.length === 0) {
  console.log('代码同步：三处一致')
} else {
  console.log(`代码同步：${problems.join('；')}`)
  process.exitCode = 1
}

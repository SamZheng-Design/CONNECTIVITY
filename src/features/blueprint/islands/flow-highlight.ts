/**
 * 总览页的交互块：选一条流程，高亮它经过的模块。
 *
 * 负责：切换流程按钮和步骤按钮的选中状态；给模块方块加步骤角标；让无关模块变淡；
 *       把所选流程记在网址的 # 后面，刷新或分享链接时保持选中。
 * 不负责：流程的内容。步骤和模块编号由服务端写在页面元素的属性里（约定见 ../schema.ts）。
 */
import { FLOW_HASH_KEY, parseModuleIds } from '../schema'

type Selection = {
  flowId: string | null
  stepNumber: number | null
}

const flowButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-flow-button]'))
const flowPanels = Array.from(document.querySelectorAll<HTMLElement>('[data-flow-panel]'))
const moduleTiles = Array.from(document.querySelectorAll<HTMLElement>('[data-module-id]'))
const clearButton = document.querySelector<HTMLButtonElement>('[data-flow-clear]')

const selection: Selection = { flowId: null, stepNumber: null }

/** 从网址的 # 部分读出流程编号。没有或不认识时返回 null。 */
function readFlowIdFromHash(): string | null {
  const parameters = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const flowId = parameters.get(FLOW_HASH_KEY)
  if (flowId === null) {
    return null
  }
  return flowPanels.some((panel) => panel.dataset.flowPanel === flowId) ? flowId : null
}

/** 把当前选中的流程写回网址，不产生新的浏览记录。 */
function writeFlowIdToHash(flowId: string | null): void {
  const base = window.location.pathname + window.location.search
  const target = flowId === null ? base : `${base}#${FLOW_HASH_KEY}=${encodeURIComponent(flowId)}`
  window.history.replaceState(null, '', target)
}

/** 按当前选择刷新整页的显示。 */
function render(): void {
  const activePanel = flowPanels.find((panel) => panel.dataset.flowPanel === selection.flowId) ?? null

  for (const button of flowButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.flowButton === selection.flowId))
  }
  for (const panel of flowPanels) {
    panel.hidden = panel !== activePanel
  }
  if (clearButton !== null) {
    clearButton.hidden = activePanel === null
  }

  /** 模块编号 → 它出现在哪几步。 */
  const stepNumbersByModule = new Map<string, number[]>()
  /** 当前要突出显示的模块。 */
  const emphasized = new Set<string>()

  if (activePanel !== null) {
    const stepButtons = Array.from(activePanel.querySelectorAll<HTMLButtonElement>('[data-step-number]'))
    let selectedDescription: string | null = null

    for (const stepButton of stepButtons) {
      const stepNumber = Number(stepButton.dataset.stepNumber)
      const moduleIds = parseModuleIds(stepButton.dataset.moduleIds)
      const isSelected = stepNumber === selection.stepNumber
      stepButton.setAttribute('aria-pressed', String(isSelected))
      if (isSelected) {
        selectedDescription = stepButton.dataset.stepDescription ?? null
      }
      for (const moduleId of moduleIds) {
        const existing = stepNumbersByModule.get(moduleId) ?? []
        existing.push(stepNumber)
        stepNumbersByModule.set(moduleId, existing)
        if (selection.stepNumber === null || isSelected) {
          emphasized.add(moduleId)
        }
      }
    }

    const hint = activePanel.querySelector<HTMLElement>('[data-step-hint]')
    if (hint !== null) {
      hint.textContent = selectedDescription ?? hint.dataset.defaultText ?? ''
    }
  }

  for (const tile of moduleTiles) {
    const moduleId = tile.dataset.moduleId ?? ''
    const stepNumbers = stepNumbersByModule.get(moduleId)
    const badge = tile.querySelector<HTMLElement>('[data-step-badge]')

    if (activePanel !== null && !emphasized.has(moduleId)) {
      tile.dataset.dimmed = 'true'
    } else {
      delete tile.dataset.dimmed
    }
    if (badge !== null) {
      badge.hidden = stepNumbers === undefined
      badge.textContent = stepNumbers === undefined ? '' : stepNumbers.join(' · ')
    }
  }
}

/** 选中一条流程；再点一次同一条则取消。 */
function selectFlow(flowId: string | null): void {
  selection.flowId = selection.flowId === flowId ? null : flowId
  selection.stepNumber = null
  writeFlowIdToHash(selection.flowId)
  render()
}

/** 选中流程里的一步；再点一次同一步则回到看整条流程。 */
function selectStep(stepNumber: number): void {
  selection.stepNumber = selection.stepNumber === stepNumber ? null : stepNumber
  render()
}

for (const button of flowButtons) {
  button.addEventListener('click', () => selectFlow(button.dataset.flowButton ?? null))
}
for (const panel of flowPanels) {
  for (const stepButton of Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-step-number]'))) {
    stepButton.addEventListener('click', () => selectStep(Number(stepButton.dataset.stepNumber)))
  }
}
clearButton?.addEventListener('click', () => {
  selection.flowId = null
  selection.stepNumber = null
  writeFlowIdToHash(null)
  render()
})
window.addEventListener('hashchange', () => {
  selection.flowId = readFlowIdFromHash()
  selection.stepNumber = null
  render()
})

selection.flowId = readFlowIdFromHash()
render()

/**
 * 通用组件共用的小工具。
 *
 * 负责：拼接 class；挑出允许透传到元素上的属性。
 * 不负责：任何具体组件的样式。
 */

/** 把若干段 class 拼成一个字符串，跳过空值。 */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' ')
}

/**
 * 组件允许原样透传到最外层元素上的属性。
 * data-* 供交互块定位元素，aria-* 供无障碍说明。其余属性一律不透传，避免组件被随意改样式。
 */
export type PassThroughAttributes = {
  [key: `data-${string}`]: string | number | boolean | undefined
  [key: `aria-${string}`]: string | boolean | undefined
}

/**
 * 从组件的入参里挑出 data-* 和 aria-* 属性。
 * @returns 只含这两类属性的对象，可以直接展开到元素上
 */
export function pickPassThrough(props: object): Record<string, unknown> {
  const picked: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('data-') || key.startsWith('aria-')) {
      picked[key] = value
    }
  }
  return picked
}

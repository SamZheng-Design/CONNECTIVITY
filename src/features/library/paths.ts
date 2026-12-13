/**
 * 生意库的网址，集中在这一处。生意库的根地址取自全站导航，页头和这里不会写岔。
 */
import { SITE_NAVIGATION } from '../../layouts/navigation'

const ROOT = SITE_NAVIGATION.find((entry) => entry.key === 'library')?.href ?? '/library'

export const LIBRARY_PATHS = {
  /** 生意库首页：全部 Sector。 */
  home: ROOT,
  /** Sector 页：这个行业下的 BU。 */
  sector: (sectorSlug: string): string => `${ROOT}/${sectorSlug}`,
  /** BU 页：这类生意下的 SBU。 */
  businessUnit: (sectorSlug: string, buSlug: string): string => `${ROOT}/${sectorSlug}/${buSlug}`,
  /** SBU 页：店型的模型摘要、默认角色和模板版本。 */
  sbu: (sbuId: string): string => `${ROOT}/sbu/${sbuId}`
} as const

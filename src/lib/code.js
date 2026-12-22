import { isCss } from './css.js'
import { isJson } from './json.js'

/** Which code editor (if any) a cell should open: 'json' | 'css' | null. JSON is checked first (it is stricter). */
export function detectLang(value, column = '') {
  if (!value) return null
  if (isJson(value)) return 'json'
  if (isCss(value, column)) return 'css'
  return null
}

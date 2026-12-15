import type { PluginCreator } from 'postcss'
declare const leanFx: PluginCreator<{ report?: (stats: object) => void }>
export default leanFx
export declare const stripGlow: (value: string) => string
export declare const hasGlow: (value: string) => boolean
export declare const gate: (lean: string, rich: string) => string
export declare const LEAN_FX_ROOT_CSS: string

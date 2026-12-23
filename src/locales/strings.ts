import en from './en.json'

export const strings = en

export const fill = (template: string, values: Record<string, string | number>) => template.replaceAll(/\{(\w+)\}/g, (_, key: string) => String(values[key]))

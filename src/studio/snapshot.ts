import { type Book } from './types'

export function docStamp(d: Book) {
  return JSON.stringify({ ...d, messages: [], applied: [] })
}

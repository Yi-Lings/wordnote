import { Capacitor } from '@capacitor/core'
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite'
import { dictionaryEntries, resolveWord } from '../data'
import type { PronunciationAccent, WordEntry } from '../types'

interface ApiPhonetic {
  text?: string
  audio?: string
}

interface ApiDefinition {
  definition?: string
  example?: string
}

interface ApiMeaning {
  partOfSpeech?: string
  definitions?: ApiDefinition[]
}

interface ApiEntry {
  word?: string
  phonetic?: string
  phonetics?: ApiPhonetic[]
  meanings?: ApiMeaning[]
}

const partLabels: Record<string, string> = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  pronoun: 'pron.',
  preposition: 'prep.',
  conjunction: 'conj.',
  interjection: 'interj.',
  determiner: 'det.',
}

const sqlite = new SQLiteConnection(CapacitorSQLite)
let localDatabase: Promise<SQLiteDBConnection> | null = null
const onlinePayloadCache = new Map<string, ApiEntry[]>()
const onlinePayloadRequests = new Map<string, Promise<ApiEntry[] | null>>()
const pronunciationAudioCache = new Map<string, string | null>()
const ONLINE_PAYLOAD_CACHE_LIMIT = 150
const PRONUNCIATION_CACHE_LIMIT = ONLINE_PAYLOAD_CACHE_LIMIT * 2

function normalizeWord(raw: string) {
  return raw.toLowerCase().replace(/[^a-z']/g, '')
}

function normalizeAudioUrl(raw?: string) {
  const value = raw?.trim() ?? ''
  return value.startsWith('//') ? `https:${value}` : value
}

export function isPronunciationAudioForAccent(rawUrl: string | undefined, accent: PronunciationAccent) {
  const url = normalizeAudioUrl(rawUrl)
  if (!url) return false
  let fileName: string
  try {
    const pathname = new URL(url, 'https://pronunciation.invalid').pathname
    fileName = pathname.slice(pathname.lastIndexOf('/') + 1)
  } catch {
    const path = url.split(/[?#]/, 1)[0]
    fileName = path.slice(path.lastIndexOf('/') + 1)
  }
  try {
    fileName = decodeURIComponent(fileName)
  } catch {
    // A malformed filename is still safe to classify using its raw text.
  }
  const marker = accent === 'uk' ? '(?:uk|gb)' : 'us'
  const stem = fileName.toLowerCase().replace(/\.[a-z0-9]+$/i, '')
  return new RegExp(`[-_.]${marker}(?:[-_.]?\\d+)?$`, 'i').test(stem)
}

function findPronunciationAudio(entries: ApiEntry[], accent: PronunciationAccent) {
  return entries
    .flatMap((entry) => entry.phonetics ?? [])
    .map((phonetic) => normalizeAudioUrl(phonetic.audio))
    .find((audio) => isPronunciationAudioForAccent(audio, accent))
}

function pronunciationCacheKey(word: string, accent: PronunciationAccent) {
  return `${word}\u0000${accent}`
}

function rememberPronunciationAudio(key: string, audio: string | null) {
  pronunciationAudioCache.delete(key)
  pronunciationAudioCache.set(key, audio)
  while (pronunciationAudioCache.size > PRONUNCIATION_CACHE_LIMIT) {
    const oldest = pronunciationAudioCache.keys().next().value
    if (oldest === undefined) break
    pronunciationAudioCache.delete(oldest)
  }
}

function cachePronunciationAudio(word: string, entries: ApiEntry[]) {
  rememberPronunciationAudio(pronunciationCacheKey(word, 'uk'), findPronunciationAudio(entries, 'uk') ?? null)
  rememberPronunciationAudio(pronunciationCacheKey(word, 'us'), findPronunciationAudio(entries, 'us') ?? null)
}

function isChineseQuery(query: string) {
  return /[\u3400-\u9fff]/.test(query)
}

function rowToWordEntry(row: Record<string, unknown>): WordEntry {
  const word = String(row.word ?? '')
  const translation = String(row.translation ?? '').trim()
  const definition = String(row.definition ?? '').trim()
  const detail = String(row.detail ?? '').trim()
  const phoneticAudio = normalizeAudioUrl(String(row.audio ?? '')) || undefined
  return {
    dictionaryId: Number(row.id) || undefined,
    word,
    phonetic: String(row.phonetic ?? ''),
    part: String(row.part_of_speech ?? 'word') || 'word',
    definition: translation || definition || '暂无中文释义',
    example: detail || `You found “${word}” in your dictionary.`,
    exampleTranslation: translation ? '本地完整中英词库 · ECDICT' : '本地完整词库 · 英文释义',
    level: 'B2',
    dictionarySource: 'local',
    phoneticAudio,
    phoneticAudioUk: isPronunciationAudioForAccent(phoneticAudio, 'uk') ? phoneticAudio : undefined,
    phoneticAudioUs: isPronunciationAudioForAccent(phoneticAudio, 'us') ? phoneticAudio : undefined,
  }
}

async function getLocalDatabase() {
  if (!Capacitor.isNativePlatform()) return null
  if (!localDatabase) {
    localDatabase = (async () => {
      await CapacitorSQLite.copyFromAssets({ overwrite: false })
      const connection = await sqlite.createConnection('dictionary', false, 'no-encryption', 1, true)
      await connection.open()
      return connection
    })()
  }
  return localDatabase
}

export async function searchLocalWords(query: string, limit = 12): Promise<WordEntry[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const database = await getLocalDatabase()
  if (!database) {
    const normalized = trimmed.toLowerCase()
    return dictionaryEntries
      .filter((entry) => entry.word.toLowerCase().includes(normalized) || entry.definition.toLowerCase().includes(normalized))
      .slice(0, limit)
  }

  if (isChineseQuery(trimmed)) {
    const values = await database.query(
      'SELECT id, word, phonetic, definition, translation, part_of_speech, detail, audio FROM entries WHERE translation LIKE ? OR definition LIKE ? ORDER BY length(word) LIMIT ?',
      [`%${trimmed}%`, `%${trimmed}%`, limit],
    )
    return (values.values ?? []).map((row) => rowToWordEntry(row as Record<string, unknown>))
  }

  const terms = trimmed.toLowerCase().replace(/[^a-z0-9' ]/g, '').split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const match = terms.map((term) => `${term}*`).join(' AND ')
  const prefixValues = await database.query(
    'SELECT e.id, e.word, e.phonetic, e.definition, e.translation, e.part_of_speech, e.detail, e.audio FROM entries_fts f JOIN entries e ON e.id = f.rowid WHERE entries_fts MATCH ? ORDER BY CASE WHEN lower(e.word) = lower(?) THEN 0 WHEN lower(e.word) LIKE lower(?) THEN 1 ELSE 2 END, length(e.word) LIMIT ?',
    [match, trimmed, `${trimmed}%`, limit],
  )

  const fuzzyQuery = terms.join(' ')
  const fuzzyValues = await database.query(
    'SELECT id, word, phonetic, definition, translation, part_of_speech, detail, audio FROM entries WHERE lower(word) LIKE lower(?) ORDER BY CASE WHEN lower(word) = lower(?) THEN 0 WHEN lower(word) LIKE lower(?) THEN 1 ELSE 2 END, length(word) LIMIT ?',
    [`%${fuzzyQuery}%`, fuzzyQuery, `${fuzzyQuery}%`, limit],
  )

  const seen = new Set<string>()
  const rows = [...(prefixValues.values ?? []), ...(fuzzyValues.values ?? [])].filter((row) => {
    const word = String((row as Record<string, unknown>).word ?? '').toLowerCase()
    if (!word || seen.has(word)) return false
    seen.add(word)
    return true
  }).slice(0, limit)
  return rows.map((row) => rowToWordEntry(row as Record<string, unknown>))
}

export async function lookupLocalWord(raw: string): Promise<WordEntry | null> {
  const normalized = normalizeWord(raw)
  if (!normalized) return null
  const database = await getLocalDatabase()
  if (!database) return resolveWord(normalized)

  const values = await database.query(
    'SELECT id, word, phonetic, definition, translation, part_of_speech, detail, audio FROM entries WHERE word = ? COLLATE NOCASE LIMIT 1',
    [normalized],
  )
  const row = values.values?.[0]
  return row ? rowToWordEntry(row as Record<string, unknown>) : null
}

async function fetchOnlineEntries(word: string) {
  const cached = onlinePayloadCache.get(word)
  if (cached) return cached
  const pending = onlinePayloadRequests.get(word)
  if (pending) return pending

  const request = (async (): Promise<ApiEntry[] | null> => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 7000)
    try {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) return null
      const payload = await response.json() as ApiEntry[]
      if (!Array.isArray(payload)) return null

      onlinePayloadCache.delete(word)
      onlinePayloadCache.set(word, payload)
      while (onlinePayloadCache.size > ONLINE_PAYLOAD_CACHE_LIMIT) {
        const oldest = onlinePayloadCache.keys().next().value
        if (oldest === undefined) break
        onlinePayloadCache.delete(oldest)
      }
      cachePronunciationAudio(word, payload)
      return payload
    } catch {
      return null
    } finally {
      window.clearTimeout(timeout)
    }
  })()

  onlinePayloadRequests.set(word, request)
  try {
    return await request
  } finally {
    if (onlinePayloadRequests.get(word) === request) onlinePayloadRequests.delete(word)
  }
}

export function getEntryPronunciationAudio(entry: WordEntry, accent: PronunciationAccent) {
  const accentAudio = accent === 'uk' ? entry.phoneticAudioUk : entry.phoneticAudioUs
  return [accentAudio, entry.phoneticAudio]
    .map((audio) => normalizeAudioUrl(audio))
    .find((audio) => isPronunciationAudioForAccent(audio, accent))
}

export async function lookupOnlinePronunciationAudio(raw: string, accent: PronunciationAccent) {
  const word = normalizeWord(raw)
  if (!word) return undefined
  const key = pronunciationCacheKey(word, accent)
  if (pronunciationAudioCache.has(key)) return pronunciationAudioCache.get(key) ?? undefined

  const payload = await fetchOnlineEntries(word)
  if (!payload) return undefined
  const audio = findPronunciationAudio(payload, accent)
  rememberPronunciationAudio(key, audio ?? null)
  return audio
}

export async function lookupOnlineWord(raw: string): Promise<WordEntry | null> {
  const word = normalizeWord(raw)
  if (!word) return null

  const payload = await fetchOnlineEntries(word)
  if (!payload) return null
  const first = payload[0]
  if (!first) return null

  const meanings = (first.meanings ?? []).filter((meaning) => meaning.definitions?.length)
  const definitions = meanings
    .flatMap((meaning) => meaning.definitions?.map((definition) => definition.definition).filter(Boolean) ?? [])
    .slice(0, 4) as string[]
  const example = meanings
    .flatMap((meaning) => meaning.definitions?.map((definition) => definition.example).filter(Boolean) ?? [])
    .find(Boolean) ?? `Use “${first.word ?? word}” in a sentence.`
  const phonetics = payload.flatMap((entry) => entry.phonetics ?? [])
  const phonetic = first.phonetic || phonetics.map((item) => item.text).find(Boolean) || ''
  const phoneticAudioUk = findPronunciationAudio(payload, 'uk')
  const phoneticAudioUs = findPronunciationAudio(payload, 'us')
  const phoneticAudio = phoneticAudioUs
    ?? phoneticAudioUk
    ?? phonetics.map((item) => normalizeAudioUrl(item.audio)).find(Boolean)
  const part = meanings
    .map((meaning) => partLabels[meaning.partOfSpeech ?? ''] ?? meaning.partOfSpeech)
    .filter(Boolean)
    .slice(0, 3)
    .join(' / ') || 'word'

  return {
    word: first.word ?? word,
    phonetic,
    part,
    definition: definitions.join(' '),
    example,
    exampleTranslation: 'Online English dictionary · Wiktionary',
    level: 'B2',
    dictionarySource: 'online',
    phoneticAudio,
    phoneticAudioUk,
    phoneticAudioUs,
  }
}

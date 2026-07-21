export type Tab = 'read' | 'search' | 'words' | 'profile'

export type WordSource = 'local' | 'online' | 'fallback'

export type PronunciationAccent = 'us' | 'uk'

export interface WordEntry {
  dictionaryId?: number
  word: string
  phonetic: string
  part: string
  definition: string
  example: string
  exampleTranslation: string
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1'
  dictionarySource?: WordSource
  phoneticAudio?: string
  phoneticAudioUk?: string
  phoneticAudioUs?: string
}

export interface SavedWord extends WordEntry {
  bookId: string
  savedAt: string
  encounters: number
  mastered: boolean
  source?: string
  sourceArticleId?: string
}

export interface WordBook {
  id: string
  name: string
  createdAt: string
}

export interface StudyStats {
  schemaVersion: 2
  dailyStudyMs: Record<string, number>
  totalStudyMs: number
  streakDays: number
  lastStudyDate: string
}

/** Local-only identity shown on the profile page. */
export interface UserProfile {
  name: string
  /** A preset id (for example `preset:leaf`) or a compressed image data URL. */
  avatar: string
  avatarColor: string
}

export interface Article {
  id: string
  title: string
  chineseTitle: string
  summary: string
  category: string
  level: 'A2' | 'B1' | 'B2'
  minutes: number
  cover: string
  paragraphs: string[]
}

export type NoteType = 'highlight' | 'text' | 'word' | 'article'

export interface Note {
  id: string
  articleId: string
  articleTitle: string
  type: NoteType
  paragraphIndex?: number
  startOffset?: number
  endOffset?: number
  quotedText?: string
  content: string
  color: 'yellow' | 'green' | 'blue' | 'pink'
  linkedWord?: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

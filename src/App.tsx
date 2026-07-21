import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import {
  ArrowLeft,
  BookOpenText,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Download,
  FilePlus2,
  FileText,
  Flame,
  Headphones,
  LibraryBig,
  LoaderCircle,
  MoreHorizontal,
  NotebookPen,
  Palette,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  Volume2,
  X,
} from 'lucide-react'
import './App.css'
import { articles, popularSearches, readingCovers, resolveWord } from './data'
import { useLocalStorage } from './hooks/useLocalStorage'
import { lookupLocalWord, lookupOnlineWord, searchLocalWords } from './services/dictionary'
import { speakWord } from './services/pronunciation'
import { exportWordBook } from './services/wordbookExport'
import { exportArticle, exportNotes, type ArticleExportFormat, type NotesExportFormat } from './services/articleExport'
import { ProfileIdentity } from './ProfileIdentity'
import { MotionPresence, isMotionExitActive, useReducedMotion, type MotionPhase } from './components/MotionPresence'
import { SwipePager } from './components/SwipePager'
import type { Article, Note, NoteType, PronunciationAccent, SavedWord, StudyStats, Tab, WordBook, WordEntry } from './types'

const navItems = [
  { id: 'read' as const, label: '阅读', icon: BookOpenText },
  { id: 'search' as const, label: '查词', icon: Search },
  { id: 'words' as const, label: '生词本', icon: LibraryBig },
  { id: 'profile' as const, label: '我的', icon: CircleUserRound },
]

const STUDY_STATS_KEY = 'shici-study-stats-v2'
const TAB_TAP_ENTER_MS = 170
const READER_ENTER_MS = 280
const READER_EXIT_MS = 240
const SHEET_EXIT_MS = 240
const ROUTE_AFTER_SHEET_MS = 260
type WordBookFilter = 'learning' | 'mastered'
const tabOrder = navItems.map((item) => item.id)

const defaultStudyStats: StudyStats = {
  schemaVersion: 2,
  dailyStudyMs: {},
  totalStudyMs: 0,
  streakDays: 0,
  lastStudyDate: '',
}

function dateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function splitStudyDuration(startedAt: number, endedAt: number) {
  const segments: Array<{ day: string, durationMs: number }> = []
  let cursor = startedAt
  while (cursor < endedAt) {
    const nextMidnight = new Date(cursor)
    nextMidnight.setHours(24, 0, 0, 0)
    const segmentEnd = Math.min(endedAt, nextMidnight.getTime())
    segments.push({ day: dateKey(new Date(cursor)), durationMs: segmentEnd - cursor })
    cursor = segmentEnd
  }
  return segments
}

function calculateStudyStreak(dailyStudyMs: Record<string, number>, lastStudyDate: string) {
  const cursor = new Date(`${lastStudyDate}T12:00:00`)
  if (Number.isNaN(cursor.getTime())) return 0
  let streak = 0
  while ((dailyStudyMs[dateKey(cursor)] ?? 0) > 0) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

function formatStudyDuration(durationMs: number) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60_000)
  if (durationMs > 0 && totalMinutes === 0) return '<1 分钟'
  if (totalMinutes < 60) return `${totalMinutes} 分钟`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`
}

function App() {
  const reducedMotion = useReducedMotion()
  const [activeTab, setActiveTab] = useState<Tab>('read')
  const [tabMotion, setTabMotion] = useState<MotionPhase>('entered')
  const [tabNavigationRequest, setTabNavigationRequest] = useState(0)
  const [wordBookFilter, setWordBookFilter] = useState<WordBookFilter>('learning')
  const [activeArticle, setActiveArticle] = useState<Article | null>(null)
  const [readerMotion, setReaderMotion] = useState<MotionPhase>('entered')
  const [selectedWord, setSelectedWord] = useState<WordEntry | null>(null)
  const [selectedWordParagraphIndex, setSelectedWordParagraphIndex] = useState<number | undefined>()
  const [selectedSource, setSelectedSource] = useState<string>()
  const [wordLoading, setWordLoading] = useState(false)
  const [toast, setToast] = useState('')
  const wordLookupId = useRef(0)
  const toastTimer = useRef<number | null>(null)
  const pendingLookup = useRef<{ value: string | WordEntry, source?: string, trackSearch: boolean, paragraphIndex?: number, sourceArticleId?: string } | null>(null)
  const [savedWords, setSavedWords] = useLocalStorage<SavedWord[]>('shici-saved-words', [])
  const [wordBooks, setWordBooks] = useLocalStorage<WordBook[]>('shici-word-books', [])
  const [activeBookId, setActiveBookId] = useLocalStorage<string>('shici-active-word-book', '')
  const [recentSearches, setRecentSearches] = useLocalStorage<string[]>('shici-recent-searches', [])
  const [readingProgress, setReadingProgress] = useLocalStorage<Record<string, number>>('shici-reading-progress', {})
  const [studyStats, setStudyStats] = useLocalStorage<StudyStats>(STUDY_STATS_KEY, defaultStudyStats)
  const [pronunciationAccent, setPronunciationAccent] = useLocalStorage<PronunciationAccent>('shici-pronunciation-accent', 'us')
  const [onlineDictionary, setOnlineDictionary] = useLocalStorage<Record<string, WordEntry>>('shici-online-dictionary', {})
  const [customArticles, setCustomArticles] = useLocalStorage<Article[]>('shici-custom-articles', [])
  const [notes, setNotes] = useLocalStorage<Note[]>('shici-reading-notes', [])
  const [bookPickerOpen, setBookPickerOpen] = useState(false)
  const [exportingBook, setExportingBook] = useState(false)
  const [importSheetOpen, setImportSheetOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [titleEditorArticle, setTitleEditorArticle] = useState<Article | null>(null)
  const [noteEditor, setNoteEditor] = useState<{
    article: Article
    type: NoteType
    paragraphIndex?: number
    quotedText?: string
    linkedWord?: string
    color?: Note['color']
    note?: Note
  } | null>(null)
  const [focusParagraphIndex, setFocusParagraphIndex] = useState<number | undefined>()
  const [lastDeletedNote, setLastDeletedNote] = useState<Note | null>(null)
  const studyStatsRef = useRef(studyStats)
  const studySessionStartedAt = useRef<{ monotonicTime: number } | null>(null)
  const backActionRef = useRef<() => void>(() => undefined)
  const screenBackHandlerRef = useRef<(() => boolean) | null>(null)
  const activeTabRef = useRef<Tab>(activeTab)
  const tabMotionRef = useRef<MotionPhase>(tabMotion)
  const tabMotionTimerRef = useRef<number | null>(null)
  const swipeInteractionRef = useRef(false)
  const readerMotionRef = useRef<MotionPhase>(readerMotion)
  const reducedMotionRef = useRef(reducedMotion)
  const readerMotionTimer = useRef<number | null>(null)
  const deferredActionTimer = useRef<number | null>(null)
  const deferredActionRef = useRef<(() => void) | null>(null)
  const deferredActionVersion = useRef(0)
  const activeBook = wordBooks.find((book) => book.id === activeBookId)
  const feedArticles = [...customArticles, ...articles]
  studyStatsRef.current = studyStats
  activeTabRef.current = activeTab
  tabMotionRef.current = tabMotion
  readerMotionRef.current = readerMotion
  reducedMotionRef.current = reducedMotion

  useEffect(() => {
    const hasLegacyWords = savedWords.some((word) => !word.bookId)
    if (!hasLegacyWords) return
    const legacyBookId = 'legacy-my-words'
    if (!wordBooks.some((book) => book.id === legacyBookId)) {
      setWordBooks((current) => [{ id: legacyBookId, name: '我的生词', createdAt: new Date().toISOString() }, ...current])
    }
    setSavedWords((current) => current.map((word) => word.bookId ? word : { ...word, bookId: legacyBookId }))
    if (!activeBookId) setActiveBookId(legacyBookId)
  }, [activeBookId, savedWords, setActiveBookId, setSavedWords, setWordBooks, wordBooks])

  useEffect(() => {
    const hasMalformedTags = notes.some((note) => !Array.isArray(note.tags))
    if (!hasMalformedTags) return
    setNotes((current) => current.map((note) => ({ ...note, tags: Array.isArray(note.tags) ? note.tags : [] })))
  }, [notes, setNotes])

  useEffect(() => {
    let disposed = false
    let listener: Awaited<ReturnType<typeof NativeApp.addListener>> | undefined
    void NativeApp.addListener('backButton', () => backActionRef.current()).then((handle) => {
      if (disposed) void handle.remove()
      else listener = handle
    })
    return () => {
      disposed = true
      if (listener) void listener.remove()
    }
  }, [])

  const setTabMotionPhase = useCallback((phase: MotionPhase) => {
    tabMotionRef.current = phase
    setTabMotion(phase)
  }, [])

  const cancelDeferredAction = useCallback(() => {
    deferredActionVersion.current += 1
    if (deferredActionTimer.current !== null) window.clearTimeout(deferredActionTimer.current)
    deferredActionTimer.current = null
    deferredActionRef.current = null
  }, [])

  const flushDeferredAction = useCallback(() => {
    const action = deferredActionRef.current
    if (!action) return
    deferredActionVersion.current += 1
    if (deferredActionTimer.current !== null) window.clearTimeout(deferredActionTimer.current)
    deferredActionTimer.current = null
    deferredActionRef.current = null
    action()
  }, [])

  const settleTab = useCallback((tab: Tab) => {
    if (tabMotionTimerRef.current !== null) window.clearTimeout(tabMotionTimerRef.current)
    tabMotionTimerRef.current = null
    activeTabRef.current = tab
    setActiveTab(tab)
    setTabMotionPhase('entered')
  }, [setTabMotionPhase])

  const setTab = useCallback((tab: Tab) => {
    cancelDeferredAction()
    setTabNavigationRequest((current) => current + 1)
    if (tab === activeTabRef.current) return
    settleTab(tab)
    if (reducedMotionRef.current) return
    setTabMotionPhase('entering')
    tabMotionTimerRef.current = window.setTimeout(() => {
      tabMotionTimerRef.current = null
      if (tabMotionRef.current === 'entering') setTabMotionPhase('entered')
    }, TAB_TAP_ENTER_MS)
  }, [cancelDeferredAction, setTabMotionPhase, settleTab])

  const commitSwipeTab = useCallback((tab: Tab) => {
    cancelDeferredAction()
    settleTab(tab)
  }, [cancelDeferredAction, settleTab])

  const handleSwipeInteractionChange = useCallback((active: boolean) => {
    swipeInteractionRef.current = active
  }, [])

  useLayoutEffect(() => {
    if (activeArticle === null) window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [activeArticle, activeTab])

  const deferAfterSheetExit = useCallback((action: () => void) => {
    cancelDeferredAction()
    deferredActionRef.current = action
    if (reducedMotionRef.current) {
      flushDeferredAction()
      return
    }
    const version = deferredActionVersion.current
    deferredActionTimer.current = window.setTimeout(() => {
      if (version !== deferredActionVersion.current) return
      deferredActionTimer.current = null
      const pendingAction = deferredActionRef.current
      deferredActionRef.current = null
      pendingAction?.()
    }, ROUTE_AFTER_SHEET_MS)
  }, [cancelDeferredAction, flushDeferredAction])

  useEffect(() => {
    if (!reducedMotion) return
    flushDeferredAction()
    if (tabMotionTimerRef.current !== null) window.clearTimeout(tabMotionTimerRef.current)
    tabMotionTimerRef.current = null
    if (tabMotionRef.current !== 'entered') setTabMotionPhase('entered')
  }, [flushDeferredAction, reducedMotion, setTabMotionPhase])

  useEffect(() => () => {
    if (readerMotionTimer.current !== null) window.clearTimeout(readerMotionTimer.current)
    if (tabMotionTimerRef.current !== null) window.clearTimeout(tabMotionTimerRef.current)
    cancelDeferredAction()
  }, [cancelDeferredAction])

  const recordStudyDuration = useCallback((startedAt: number, endedAt: number) => {
    if (endedAt <= startedAt) return
    const segments = splitStudyDuration(startedAt, endedAt)
    const lastStudyDate = segments.at(-1)?.day
    if (!lastStudyDate) return
    const current = studyStatsRef.current
    const dailyStudyMs = { ...(current.dailyStudyMs ?? {}) }
    for (const segment of segments) {
      dailyStudyMs[segment.day] = (dailyStudyMs[segment.day] ?? 0) + segment.durationMs
    }
    const next: StudyStats = {
      schemaVersion: 2,
      dailyStudyMs,
      totalStudyMs: (current.totalStudyMs ?? 0) + (endedAt - startedAt),
      streakDays: calculateStudyStreak(dailyStudyMs, lastStudyDate),
      lastStudyDate,
    }
    studyStatsRef.current = next
    setStudyStats(next)
  }, [setStudyStats])

  const commitStudySession = useCallback(() => {
    const started = studySessionStartedAt.current
    if (started === null) return
    const endedAt = Date.now()
    const monotonicTime = performance.now()
    const elapsedMs = Math.max(0, monotonicTime - started.monotonicTime)
    studySessionStartedAt.current = { monotonicTime }
    recordStudyDuration(endedAt - elapsedMs, endedAt)
  }, [recordStudyDuration])

  const studyScreenActive = activeArticle !== null || selectedWord !== null || activeTab !== 'profile'
  useEffect(() => {
    const start = () => {
      if (studyScreenActive && document.visibilityState === 'visible' && studySessionStartedAt.current === null) {
        studySessionStartedAt.current = { monotonicTime: performance.now() }
      }
    }
    const stop = () => {
      commitStudySession()
      studySessionStartedAt.current = null
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') start()
      else stop()
    }

    if (studyScreenActive) start()
    else stop()
    const checkpoint = window.setInterval(commitStudySession, 10_000)
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', stop)

    let disposed = false
    let appStateListener: Awaited<ReturnType<typeof NativeApp.addListener>> | undefined
    void NativeApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) start()
      else stop()
    }).then((handle) => {
      if (disposed) void handle.remove()
      else appStateListener = handle
    })

    return () => {
      disposed = true
      window.clearInterval(checkpoint)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', stop)
      if (appStateListener) void appStateListener.remove()
      stop()
    }
  }, [commitStudySession, studyScreenActive])

  const showToast = (message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = window.setTimeout(() => setToast(''), 2100)
  }

  const pronounceWord = async (entry: WordEntry) => {
    const result = await speakWord(entry, pronunciationAccent)
    if (result.status === 'superseded') return
    if (result.status === 'unavailable') {
      showToast(result.requestedAccent === 'uk'
        ? '该词暂时没有可用发音'
        : '该词暂时没有可用的美音')
      return
    }
    if (result.actualAccent !== result.requestedAccent) {
      showToast('英音暂不可用，已自动改用美音')
    }
  }

  const saveWord = (entry: WordEntry, source: string | undefined, bookId: string, automatic = true, sourceArticleId?: string) => {
    const normalized = entry.word.toLowerCase()
    const bookName = wordBooks.find((book) => book.id === bookId)?.name ?? '当前单词本'
    const alreadySaved = savedWords.some((item) => item.bookId === bookId && item.word.toLowerCase() === normalized)

    setSavedWords((current) => {
      const existing = current.find((item) => item.bookId === bookId && item.word.toLowerCase() === normalized)
      if (existing) {
        return current.map((item) => item.bookId === bookId && item.word.toLowerCase() === normalized
          ? { ...item, ...entry, encounters: item.encounters + 1, savedAt: item.savedAt, mastered: item.mastered, source: source ?? item.source, sourceArticleId: sourceArticleId ?? item.sourceArticleId }
          : item)
      }
      return [{ ...entry, bookId, savedAt: new Date().toISOString(), encounters: 1, mastered: false, source, sourceArticleId }, ...current]
    })
    showToast(alreadySaved ? `「${bookName}」遇见次数 +1` : automatic ? `已自动加入「${bookName}」` : `已加入「${bookName}」`)
  }

  const openWord = async (value: string | WordEntry, source?: string, trackSearch = false, targetBookId = activeBookId, paragraphIndex?: number, sourceArticleId?: string) => {
    if (!targetBookId) {
      pendingLookup.current = { value, source, trackSearch, paragraphIndex, sourceArticleId }
      setBookPickerOpen(true)
      return
    }

    const entry = typeof value === 'string' ? resolveWord(value) : value
    const word = entry.word.toLowerCase()
    const cached = onlineDictionary[word]
    const requestId = ++wordLookupId.current

    setSelectedWord(entry)
    setSelectedWordParagraphIndex(paragraphIndex)
    setSelectedSource(source)
    if (trackSearch) {
      setRecentSearches((current) => [word, ...current.filter((item) => item !== word)].slice(0, 6))
    }
    setWordLoading(true)
    let localEntry: WordEntry | null = null
    try {
      localEntry = await lookupLocalWord(word)
    } catch {
      localEntry = null
    }
    if (wordLookupId.current !== requestId) return
    if (localEntry && localEntry.dictionarySource !== 'fallback') {
      setSelectedWord(localEntry)
      setWordLoading(false)
       saveWord(localEntry, source, targetBookId, true, sourceArticleId)
      return
    }

    if (cached) {
      setSelectedWord(cached)
      setWordLoading(false)
       saveWord(cached, source, targetBookId, true, sourceArticleId)
      return
    }

    const onlineEntry = await lookupOnlineWord(word)
    if (onlineEntry) {
      setOnlineDictionary((current) => {
        const entries = Object.entries({ [word]: onlineEntry, ...current }).slice(0, 250)
        return Object.fromEntries(entries)
      })
    }
    if (wordLookupId.current !== requestId) return
    if (onlineEntry) {
      setSelectedWord(onlineEntry)
       saveWord(onlineEntry, source, targetBookId, true, sourceArticleId)
    } else {
      setSelectedWord({ ...entry, dictionarySource: 'fallback' })
    }
    setWordLoading(false)
  }

  const closeWord = () => {
    wordLookupId.current += 1
    setWordLoading(false)
    setSelectedWord(null)
    setSelectedWordParagraphIndex(undefined)
  }

  const setReaderMotionPhase = useCallback((phase: MotionPhase) => {
    readerMotionRef.current = phase
    setReaderMotion(phase)
  }, [])

  const openArticle = (article: Article) => {
    cancelDeferredAction()
    settleTab('read')
    if (readerMotionTimer.current !== null) window.clearTimeout(readerMotionTimer.current)
    setActiveArticle(article)
    if (reducedMotionRef.current) {
      setReaderMotionPhase('entered')
      return
    }
    setReaderMotionPhase('entering')
    readerMotionTimer.current = window.setTimeout(() => {
      readerMotionTimer.current = null
      if (readerMotionRef.current === 'entering') setReaderMotionPhase('entered')
    }, READER_ENTER_MS)
  }

  const finishReaderExit = useCallback(() => {
    readerMotionTimer.current = null
    screenBackHandlerRef.current = null
    setFocusParagraphIndex(undefined)
    settleTab('read')
    setActiveArticle(null)
    setReaderMotionPhase('entered')
  }, [setReaderMotionPhase, settleTab])

  function closeReader() {
    if (readerMotionRef.current === 'exiting') return
    closeWord()
    if (readerMotionTimer.current !== null) window.clearTimeout(readerMotionTimer.current)
    if (reducedMotionRef.current) {
      finishReaderExit()
      return
    }
    setReaderMotionPhase('exiting')
    readerMotionTimer.current = window.setTimeout(finishReaderExit, READER_EXIT_MS)
  }

  useEffect(() => {
    if (!reducedMotion) return
    if (readerMotionTimer.current !== null) window.clearTimeout(readerMotionTimer.current)
    readerMotionTimer.current = null
    if (readerMotionRef.current === 'exiting') finishReaderExit()
    else if (readerMotionRef.current === 'entering') setReaderMotionPhase('entered')
  }, [finishReaderExit, reducedMotion, setReaderMotionPhase])

  const selectBook = (bookId: string) => {
    setActiveBookId(bookId)
    setBookPickerOpen(false)
    const pending = pendingLookup.current
    pendingLookup.current = null
    if (pending) void openWord(pending.value, pending.source, pending.trackSearch, bookId, pending.paragraphIndex, pending.sourceArticleId)
  }

  const createBook = (rawName: string) => {
    const name = rawName.trim().slice(0, 18)
    const existing = wordBooks.find((book) => book.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing.id
    const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setWordBooks((current) => [...current, { id, name, createdAt: new Date().toISOString() }])
    return id
  }

  const deleteBook = (bookId: string) => {
    const book = wordBooks.find((item) => item.id === bookId)
    if (!book || !window.confirm(`删除「${book.name}」及其中全部单词？`)) return
    setWordBooks((current) => current.filter((item) => item.id !== bookId))
    setSavedWords((current) => current.filter((item) => item.bookId !== bookId))
    if (activeBookId === bookId) setActiveBookId('')
  }

  const closeBookPicker = () => {
    pendingLookup.current = null
    setBookPickerOpen(false)
  }

  const isSaved = (word: string) => savedWords.some((item) => item.bookId === activeBookId && item.word.toLowerCase() === word.toLowerCase())

  const exportActiveBook = async () => {
    if (!activeBook) return
    const entries = savedWords.filter((word) => word.bookId === activeBook.id)
    if (!entries.length) {
      showToast('当前单词本还没有词条')
      return
    }
    setExportingBook(true)
    try {
      const result = await exportWordBook(activeBook.name, entries)
      showToast(`已生成 ${result.fileName}`)
    } catch {
      showToast('导出已取消或失败')
    } finally {
      setExportingBook(false)
    }
  }

  const saveNote = (draft: {
    id?: string
    article: Article
    type: NoteType
    paragraphIndex?: number
    quotedText?: string
    linkedWord?: string
    content: string
    color: Note['color']
    tags: string[]
  }) => {
    const now = new Date().toISOString()
    setNotes((current) => {
      const existing = draft.id ? current.find((note) => note.id === draft.id) : undefined
      const next: Note = {
        id: draft.id ?? `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        articleId: draft.article.id,
        articleTitle: draft.article.title,
        type: draft.type,
        paragraphIndex: draft.paragraphIndex,
        quotedText: draft.quotedText,
        content: draft.content.trim(),
        color: draft.color,
        linkedWord: draft.linkedWord,
        tags: draft.tags,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      if (existing) return current.map((note) => note.id === existing.id ? next : note)
      return [next, ...current]
    })
    setNoteEditor(null)
    showToast(draft.id ? '笔记已更新' : '笔记已保存')
  }

  const deleteNote = (note: Note) => {
    setNotes((current) => current.filter((item) => item.id !== note.id))
    setLastDeletedNote(note)
    showToast('笔记已删除，可撤销')
  }

  const undoDeleteNote = () => {
    if (!lastDeletedNote) return
    setNotes((current) => current.some((note) => note.id === lastDeletedNote.id) ? current : [lastDeletedNote, ...current])
    setLastDeletedNote(null)
    showToast('已撤销删除')
  }

  const exportArticleFile = async (article: Article, format: ArticleExportFormat) => {
    try {
      const result = await exportArticle(article, notes.filter((note) => note.articleId === article.id), format)
      showToast(`已生成 ${result.fileName}`)
    } catch {
      showToast('导出已取消或失败')
    }
  }

  const deleteArticle = (article: Article) => {
    if (!article.id.startsWith('custom-')) {
      showToast('内置阅读不能删除')
      return
    }
    if (!window.confirm(`删除「${article.title}」？`)) return
    const deleteRelatedNotes = window.confirm('同时删除这篇文章的笔记吗？点击“取消”会保留笔记备份。')
    setCustomArticles((current) => current.filter((item) => item.id !== article.id))
    setReadingProgress((current) => {
      const next = { ...current }
      delete next[article.id]
      return next
    })
    if (deleteRelatedNotes) setNotes((current) => current.filter((note) => note.articleId !== article.id))
    closeReader()
    showToast(deleteRelatedNotes ? '文章和相关笔记已删除' : '文章已删除，笔记已保留')
  }

  const renameArticle = (article: Article, nextTitle: string) => {
    const title = nextTitle.trim()
    if (!title) {
      showToast('标题不能为空')
      return false
    }
    if (title === article.title) {
      setTitleEditorArticle(null)
      return true
    }
    const legacySourceIsUnambiguous = !feedArticles.some((item) =>
      item.id !== article.id && item.title === article.title)
    const updated = { ...article, title }
    setCustomArticles((current) => current.map((item) => item.id === article.id ? updated : item))
    setActiveArticle((current) => current?.id === article.id ? updated : current)
    setNotes((current) => current.map((note) => note.articleId === article.id
      ? { ...note, articleTitle: title }
      : note))
    setLastDeletedNote((current) => current?.articleId === article.id
      ? { ...current, articleTitle: title }
      : current)
    setSavedWords((current) => current.map((word) => {
      const belongsToArticle = word.sourceArticleId === article.id
        || (!word.sourceArticleId && legacySourceIsUnambiguous && word.source === article.title)
      return belongsToArticle ? { ...word, source: title, sourceArticleId: article.id } : word
    }))
    setTitleEditorArticle(null)
    showToast('文章标题已更新')
    return true
  }

  const openNote = (note: Note) => {
    const article = feedArticles.find((item) => item.id === note.articleId)
    if (!article) {
      showToast('原文章已删除，仍可导出这条笔记')
      return
    }
    setNotesOpen(false)
    deferAfterSheetExit(() => {
      setFocusParagraphIndex(note.paragraphIndex)
      openArticle(article)
    })
  }

  const finishArticle = (article: Article) => {
    setReadingProgress((current) => ({ ...current, [article.id]: 100 }))
    closeReader()
    showToast('已完成本篇阅读')
  }

  const importArticle = (title: string, text: string) => {
    const paragraphs = text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean)
    const wordCount = text.split(/\s+/).filter(Boolean).length
    const previousCover = customArticles[0]?.cover
    const availableCovers = readingCovers.filter((cover) => cover !== previousCover)
    const coverPool = availableCovers.length ? availableCovers : readingCovers
    const imported: Article = {
      id: `custom-${Date.now()}`,
      title: title.trim() || `我的阅读 · ${dateKey()}`,
      chineseTitle: '导入文本',
      summary: '来自你的自定义阅读材料',
      category: '我的文本',
      level: 'B1',
      minutes: Math.max(1, Math.ceil(wordCount / 160)),
      cover: coverPool[Math.floor(Math.random() * coverPool.length)],
      paragraphs: paragraphs.length ? paragraphs : [text.trim()],
    }
    setCustomArticles((current) => [imported, ...current].slice(0, 20))
    setImportSheetOpen(false)
    deferAfterSheetExit(() => {
      setFocusParagraphIndex(undefined)
      openArticle(imported)
    })
  }

  const openWordBook = (filter: WordBookFilter) => {
    setWordBookFilter(filter)
    setTab('words')
  }

  const registerScreenBackHandler = useCallback((handler: (() => boolean) | null) => {
    screenBackHandlerRef.current = handler
  }, [])

  backActionRef.current = () => {
    const canceledDeferredRoute = deferredActionRef.current !== null
    cancelDeferredAction()
    if (canceledDeferredRoute || isMotionExitActive() || swipeInteractionRef.current || tabMotionRef.current !== 'entered' || readerMotionRef.current === 'exiting') return
    if (titleEditorArticle) {
      setTitleEditorArticle(null)
      return
    }
    if (noteEditor) {
      setNoteEditor(null)
      return
    }
    if (bookPickerOpen) {
      closeBookPicker()
      return
    }
    if (selectedWord) {
      closeWord()
      return
    }
    if (importSheetOpen) {
      setImportSheetOpen(false)
      return
    }
    if (notesOpen) {
      setNotesOpen(false)
      return
    }
    if (screenBackHandlerRef.current?.()) return
    if (activeArticle) {
      closeReader()
      return
    }
    if (activeTab !== 'read') {
      setTab('read')
      return
    }
    void NativeApp.minimizeApp()
  }

  const renderMainTab = (tab: Tab, interactive: boolean) => {
    switch (tab) {
      case 'read':
        return (
          <HomePage
            feedArticles={feedArticles}
            progress={readingProgress}
            streakDays={studyStats.streakDays ?? 0}
            onOpenArticle={(article) => { setFocusParagraphIndex(undefined); openArticle(article) }}
            onImportText={() => setImportSheetOpen(true)}
            onSearch={() => setTab('search')}
          />
        )
      case 'search':
        return (
          <SearchPage
            recentSearches={recentSearches}
            activeBook={activeBook}
            onClearRecent={() => setRecentSearches([])}
            onChooseBook={() => setBookPickerOpen(true)}
            onWord={(entry) => void openWord(entry, '主动查词', true)}
          />
        )
      case 'words':
        return (
          <WordBookPage
            books={wordBooks}
            activeBookId={activeBookId}
            words={savedWords}
            filter={wordBookFilter}
            exporting={exportingBook}
            pronunciationAccent={pronunciationAccent}
            onSpeak={(entry) => void pronounceWord(entry)}
            onExport={exportActiveBook}
            onFilterChange={setWordBookFilter}
            onManageBooks={() => setBookPickerOpen(true)}
            onWord={(entry) => void openWord(entry, entry.source)}
            onToggleMastered={(word) => setSavedWords((current) => current.map((item) => item.bookId === activeBookId && item.word === word ? { ...item, mastered: !item.mastered } : item))}
            onDelete={(word) => setSavedWords((current) => current.filter((item) => item.bookId !== activeBookId || item.word !== word))}
          />
        )
      case 'profile':
        return <ProfilePage activeScreen={interactive} savedWords={savedWords} stats={studyStats} pronunciationAccent={pronunciationAccent} notesCount={notes.length} onSavePronunciationAccent={setPronunciationAccent} onOpenNotes={() => setNotesOpen(true)} onOpenWordBook={openWordBook} registerBackHandler={registerScreenBackHandler} />
    }
  }

  const mainSwipeDisabled = tabMotion !== 'entered'
    || Boolean(selectedWord || bookPickerOpen || importSheetOpen || notesOpen || noteEditor)

  return (
    <>
      {activeArticle ? (
        <main key="reader" className="app-shell reader-shell" data-motion-state={readerMotion}>
        <Reader
          key={activeArticle.id}
          article={activeArticle}
          progress={readingProgress[activeArticle.id] ?? 0}
          focusParagraphIndex={focusParagraphIndex}
          articleNotes={notes.filter((note) => note.articleId === activeArticle.id)}
          onBack={closeReader}
          onFinish={() => finishArticle(activeArticle)}
          onProgress={(progress) => setReadingProgress((current) => ({ ...current, [activeArticle.id]: progress }))}
           onWord={(word, paragraphIndex) => void openWord(word, activeArticle.title, false, activeBookId, paragraphIndex, activeArticle.id)}
          onCreateNote={(draft) => setNoteEditor({ article: activeArticle, ...draft })}
           onExport={(format) => void exportArticleFile(activeArticle, format)}
           onRename={() => setTitleEditorArticle(activeArticle)}
           onDelete={() => deleteArticle(activeArticle)}
           canDelete={activeArticle.id.startsWith('custom-')}
           canRename={activeArticle.id.startsWith('custom-')}
           registerBackHandler={registerScreenBackHandler}
          />
        <MotionPresence exitMs={SHEET_EXIT_MS}>
          {selectedWord ? (
            <WordSheet
              entry={selectedWord}
              saved={isSaved(selectedWord.word)}
              loading={wordLoading}
              bookName={activeBook?.name}
              pronunciationAccent={pronunciationAccent}
              onSpeak={(entry) => void pronounceWord(entry)}
              onClose={closeWord}
              onSave={() => activeBookId && saveWord(selectedWord, selectedSource, activeBookId, false)}
              onNote={() => {
                const word = selectedWord.word
                closeWord()
                setNoteEditor({ article: activeArticle, type: 'word', paragraphIndex: selectedWordParagraphIndex, linkedWord: word, quotedText: word })
              }}
            />
          ) : null}
        </MotionPresence>
        <MotionPresence exitMs={SHEET_EXIT_MS}>
          {bookPickerOpen ? (
            <WordBookPicker books={wordBooks} words={savedWords} activeBookId={activeBookId} required={Boolean(pendingLookup.current)} onSelect={selectBook} onCreate={createBook} onDelete={deleteBook} onClose={closeBookPicker} />
          ) : null}
        </MotionPresence>
        <MotionPresence exitMs={SHEET_EXIT_MS}>
          {noteEditor ? <NoteEditor {...noteEditor} onClose={() => setNoteEditor(null)} onSave={saveNote} /> : null}
        </MotionPresence>
        <MotionPresence exitMs={SHEET_EXIT_MS}>
          {titleEditorArticle ? <ArticleTitleSheet article={titleEditorArticle} onClose={() => setTitleEditorArticle(null)} onSave={renameArticle} /> : null}
        </MotionPresence>
        </main>
      ) : (
        <main key="main" className="app-shell">
      <SwipePager
        activeTab={activeTab}
        tabs={tabOrder}
        disabled={mainSwipeDisabled}
        reducedMotion={reducedMotion}
        navigationMotion={tabMotion}
        navigationRequest={tabNavigationRequest}
        renderPage={renderMainTab}
        onCommit={commitSwipeTab}
        onInteractionChange={handleSwipeInteractionChange}
      />

      <nav className="bottom-nav" aria-label="主导航">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={activeTab === id ? 'active' : ''}
            onClick={() => setTab(id)}
            aria-current={activeTab === id ? 'page' : undefined}
          >
            <Icon size={21} strokeWidth={activeTab === id ? 2.5 : 2} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {selectedWord ? (
          <WordSheet
            entry={selectedWord}
            saved={isSaved(selectedWord.word)}
            loading={wordLoading}
            bookName={activeBook?.name}
            pronunciationAccent={pronunciationAccent}
            onSpeak={(entry) => void pronounceWord(entry)}
            onClose={closeWord}
            onSave={() => activeBookId && saveWord(selectedWord, selectedSource, activeBookId, false)}
          />
        ) : null}
      </MotionPresence>
      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {bookPickerOpen ? (
          <WordBookPicker books={wordBooks} words={savedWords} activeBookId={activeBookId} required={Boolean(pendingLookup.current)} onSelect={selectBook} onCreate={createBook} onDelete={deleteBook} onClose={closeBookPicker} />
        ) : null}
      </MotionPresence>
      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {importSheetOpen ? <ImportTextSheet onClose={() => setImportSheetOpen(false)} onImport={importArticle} /> : null}
      </MotionPresence>
      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {notesOpen ? <NotesCenter notes={notes} canUndo={Boolean(lastDeletedNote)} obscured={Boolean(noteEditor)} onClose={() => setNotesOpen(false)} onOpenNote={openNote} onEdit={(note) => {
          const article = feedArticles.find((item) => item.id === note.articleId)
          if (article) setNoteEditor({ article, type: note.type, paragraphIndex: note.paragraphIndex, quotedText: note.quotedText, linkedWord: note.linkedWord, color: note.color, note })
        }} onDelete={deleteNote} onUndo={undoDeleteNote} onExport={async (format) => {
          try { const result = await exportNotes(notes, format); showToast(`已生成 ${result.fileName}`) } catch { showToast('导出已取消或失败') }
        }} /> : null}
      </MotionPresence>
      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {noteEditor ? <NoteEditor {...noteEditor} onClose={() => setNoteEditor(null)} onSave={saveNote} /> : null}
      </MotionPresence>
        </main>
      )}
      <MotionPresence exitMs={180} blockBackDuringExit={false}>
        {toast ? <div className="toast" role="status" aria-live="polite"><Check size={16} />{toast}</div> : null}
      </MotionPresence>
    </>
  )
}

function HomePage({ feedArticles, progress, streakDays, onOpenArticle, onImportText, onSearch }: {
  feedArticles: Article[]
  progress: Record<string, number>
  streakDays: number
  onOpenArticle: (article: Article) => void
  onImportText: () => void
  onSearch: () => void
}) {
  const featured = feedArticles[0] ?? articles[0]
  const hasProgress = (progress[featured.id] ?? 0) > 0
  const todayLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', weekday: 'short' }).format(new Date()).toUpperCase()

  return (
    <div className="home-page page-pad">
      <header className="home-header">
        <div>
          <p className="eyebrow">{todayLabel}</p>
          <h1>词笺</h1>
          <p className="header-subtitle">读一点，记住一点。</p>
        </div>
        <div className="streak" aria-label={`连续学习 ${streakDays} 天`}>
          <Flame size={20} fill="currentColor" />
          <strong>{streakDays}</strong>
          <span>天</span>
        </div>
      </header>

      <button className="quick-search" type="button" onClick={onSearch}>
        <Search size={19} />
        <span>随手查一个单词</span>
        <ChevronRight size={18} />
      </button>

      <section>
        <div className="section-heading">
          <div>
            <span className="section-kicker"><Sparkles size={14} /> 每日一读</span>
            <h2>为你精选</h2>
          </div>
          <button type="button" className="icon-button" onClick={onImportText} aria-label="导入阅读文本" title="导入阅读文本"><FilePlus2 size={20} /></button>
        </div>
        <button className="featured-article" type="button" onClick={() => onOpenArticle(featured)}>
          <img src={featured.cover} alt="阳光穿过茂密森林" />
          <div className="featured-shade" />
          <div className="featured-content">
            <div className="article-meta light"><span>{featured.category}</span><span>{featured.level}</span><span>{featured.minutes} MIN</span></div>
            <h3>{featured.title}</h3>
            <p>{featured.chineseTitle}</p>
            <div className="read-cta">
              <span>{hasProgress ? '继续阅读' : '开始阅读'}</span>
              <ChevronRight size={17} />
            </div>
          </div>
          {hasProgress && <div className="cover-progress"><span style={{ width: `${progress[featured.id]}%` }} /></div>}
        </button>
      </section>

      <section className="continue-section">
        <div className="section-heading compact">
          <h2>继续探索</h2>
          <span className="subtle">2 篇精选</span>
        </div>
        {feedArticles.slice(1).map((article) => (
          <button className="article-list-item" type="button" key={article.id} onClick={() => onOpenArticle(article)}>
            <img src={article.cover} alt="图书馆书架" />
            <div>
              <div className="article-meta"><span>{article.category}</span><span>{article.level}</span></div>
              <h3>{article.title}</h3>
              <p>{article.chineseTitle} · {article.minutes} 分钟</p>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
      </section>
    </div>
  )
}

function SearchPage({ recentSearches, activeBook, onClearRecent, onChooseBook, onWord }: {
  recentSearches: string[]
  activeBook?: WordBook
  onClearRecent: () => void
  onChooseBook: () => void
  onWord: (entry: WordEntry) => void
}) {
  const [query, setQuery] = useState('')
  const normalized = query.trim().toLowerCase()
  const [matches, setMatches] = useState<WordEntry[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    let active = true
    if (!normalized) {
      setMatches([])
      setSearching(false)
      return () => { active = false }
    }
    setSearching(true)
    const timer = window.setTimeout(() => {
      void searchLocalWords(normalized, 12).then((results) => {
        if (!active) return
        setMatches(results)
        setSearching(false)
      }).catch(() => {
        if (active) {
          setMatches([])
          setSearching(false)
        }
      })
    }, 280)
    return () => { active = false; window.clearTimeout(timer) }
  }, [normalized])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!normalized) return
    const exactMatch = matches.find((entry) => entry.word.toLowerCase() === normalized)
    if (exactMatch) {
      onWord(exactMatch)
      return
    }
    void searchLocalWords(normalized, 1).then((results) => onWord(results[0] ?? resolveWord(normalized)))
  }

  return (
    <div className="search-page page-pad">
      <header className="simple-header">
        <p className="eyebrow">DICTIONARY</p>
        <h1>查词</h1>
        <p>收录常用阅读词汇，支持中英文检索。</p>
      </header>
      <button type="button" className={`active-book-bar ${activeBook ? '' : 'empty'}`} onClick={onChooseBook}>
        <LibraryBig size={18} />
        <span>{activeBook ? <>查词后自动加入「<strong>{activeBook.name}</strong>」</> : '先选择一个单词本，再开始查词'}</span>
        <ChevronRight size={17} />
      </button>
      <form className="search-field" onSubmit={submit}>
        <Search size={20} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="输入英文或中文释义"
          autoCapitalize="none"
          autoComplete="off"
          aria-label="搜索单词"
        />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="清空搜索"><X size={18} /></button>}
      </form>

      {normalized ? (
        <section className="search-results">
          <div className="section-heading compact">
            <h2>搜索结果</h2>
            <span className="subtle">{matches.length || 1} 个词</span>
          </div>
          {searching ? (
            <div className="searching-state"><LoaderCircle size={18} />正在搜索本地完整词库…</div>
          ) : matches.length > 0 ? matches.map((entry) => (
            <WordResult key={entry.word} entry={entry} onClick={() => onWord(entry)} />
          )) : (
            <WordResult entry={resolveWord(normalized)} onClick={() => onWord(resolveWord(normalized))} />
          )}
        </section>
      ) : (
        <>
          {recentSearches.length > 0 && (
            <section className="chip-section">
              <div className="section-heading compact">
                <h2>最近查过</h2>
                <button type="button" className="text-button" onClick={onClearRecent}>清空</button>
              </div>
              <div className="word-chips">
                {recentSearches.map((word) => <button type="button" key={word} onClick={() => onWord(resolveWord(word))}>{word}</button>)}
              </div>
            </section>
          )}
          <section className="chip-section">
            <div className="section-heading compact"><h2>本周高频</h2><span className="subtle">阅读 B1</span></div>
            <div className="popular-list">
              {popularSearches.map((word, index) => (
                <button type="button" key={word} onClick={() => onWord(resolveWord(word))}>
                  <span className="rank">0{index + 1}</span>
                  <div><strong>{word}</strong><p>{resolveWord(word).definition}</p></div>
                  <ChevronRight size={18} />
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function WordResult({ entry, onClick }: { entry: WordEntry, onClick: () => void }) {
  return (
    <button type="button" className="word-result" onClick={onClick}>
      <div><strong>{entry.word}</strong><span>{entry.phonetic}</span></div>
      <p><em>{entry.part}</em> {entry.definition}</p>
      <ChevronRight size={18} />
    </button>
  )
}

function WordBookPage({ books, activeBookId, words, filter, exporting, pronunciationAccent, onSpeak, onExport, onFilterChange, onManageBooks, onWord, onToggleMastered, onDelete }: {
  books: WordBook[]
  activeBookId: string
  words: SavedWord[]
  filter: WordBookFilter
  exporting: boolean
  pronunciationAccent: PronunciationAccent
  onSpeak: (entry: SavedWord) => void
  onExport: () => void
  onFilterChange: (filter: WordBookFilter) => void
  onManageBooks: () => void
  onWord: (entry: SavedWord) => void
  onToggleMastered: (word: string) => void
  onDelete: (word: string) => void
}) {
  const activeBook = books.find((book) => book.id === activeBookId)
  const bookWords = words.filter((word) => word.bookId === activeBookId)
  const visibleWords = bookWords.filter((word) => filter === 'mastered' ? word.mastered : !word.mastered)

  return (
    <div className="wordbook-page page-pad">
      <header className="simple-header wordbook-header">
        <p className="eyebrow">MY WORDS</p>
        <h1>生词本</h1>
        <p>把阅读中遇见的词，变成真正会用的词。</p>
      </header>
      <button type="button" className={`active-book-bar book-page-bar ${activeBook ? '' : 'empty'}`} onClick={onManageBooks}>
        <LibraryBig size={18} />
        <span>{activeBook ? <><strong>{activeBook.name}</strong><small>{bookWords.length} 个词条</small></> : '创建或选择你的第一个单词本'}</span>
        <ChevronRight size={17} />
      </button>
      <div className="wordbook-tools">
        <span>{activeBook ? '当前单词本' : '尚未选择单词本'}</span>
        <button type="button" className="export-button" disabled={!activeBook || !bookWords.length || exporting} onClick={onExport}>
          <Download size={16} />{exporting ? '导出中…' : '导出 TXT'}
        </button>
      </div>
      <div className="segmented" role="group" aria-label="生词状态">
        <button type="button" aria-pressed={filter === 'learning'} className={filter === 'learning' ? 'active' : ''} onClick={() => onFilterChange('learning')}>学习中 <span>{bookWords.filter((word) => !word.mastered).length}</span></button>
        <button type="button" aria-pressed={filter === 'mastered'} className={filter === 'mastered' ? 'active' : ''} onClick={() => onFilterChange('mastered')}>已掌握 <span>{bookWords.filter((word) => word.mastered).length}</span></button>
      </div>

      {visibleWords.length ? (
        <div className="saved-list">
          {visibleWords.map((entry) => (
            <article className="saved-word" key={entry.word}>
              <button type="button" className="saved-main" onClick={() => onWord(entry)}>
                <div className="saved-top"><div><h3>{entry.word}</h3><span>{entry.phonetic}</span></div><span className="level-badge">{entry.level}</span></div>
                <p><em>{entry.part}</em> {entry.definition}</p>
                <div className="saved-meta"><span>遇见 {entry.encounters} 次</span>{entry.source && <span>来自 · {entry.source}</span>}</div>
              </button>
              <div className="saved-actions">
                  <button type="button" onClick={() => onSpeak(entry)} aria-label={`用${pronunciationAccent === 'uk' ? '英音' : '美音'}朗读 ${entry.word}`} title={`${pronunciationAccent === 'uk' ? '英音' : '美音'}朗读`}><Volume2 size={17} /></button>
                <button type="button" onClick={() => onToggleMastered(entry.word)} className="master-action">{entry.mastered ? '继续学习' : '标记掌握'}<Check size={16} /></button>
                <button type="button" onClick={() => onDelete(entry.word)} aria-label={`删除 ${entry.word}`} title="删除"><Trash2 size={16} /></button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon"><Bookmark size={28} /></div>
          <h2>{activeBook ? (filter === 'learning' ? '还没有生词' : '还没有已掌握的词') : '还没有选择单词本'}</h2>
          <p>{activeBook ? (filter === 'learning' ? '阅读时轻点不熟悉的单词，就能随手收进这里。' : '把学习中的词标记为掌握，它会出现在这里。') : '先创建或选择一本单词本，查词时会自动收录。'}</p>
          {!activeBook && <button type="button" className="empty-action" onClick={onManageBooks}><Plus size={16} />创建单词本</button>}
        </div>
      )}
    </div>
  )
}

function WordBookPicker({ books, words, activeBookId, required, onSelect, onCreate, onDelete, onClose }: {
  books: WordBook[]
  words: SavedWord[]
  activeBookId: string
  required: boolean
  onSelect: (bookId: string) => void
  onCreate: (name: string) => string
  onDelete: (bookId: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState('')

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const bookId = onCreate(trimmed)
    setName('')
    onSelect(bookId)
  }

  return (
    <div className="book-picker-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !required && onClose()}>
      <section className="book-picker" role="dialog" aria-modal="true" aria-label="选择单词本">
        <header>
          <div><p className="eyebrow">WORD BOOKS</p><h2>{required ? '先选择单词本' : '管理单词本'}</h2><p>{required ? '查到的词会自动收录到当前选择的单词本。' : '按考试、课程或自己的计划整理词汇。'}</p></div>
          {!required && <button type="button" className="close-button" onClick={onClose} aria-label="关闭" title="关闭"><X size={20} /></button>}
        </header>
        <div className="book-options">
          {books.map((book) => {
            const count = words.filter((word) => word.bookId === book.id).length
            return (
              <div className={`book-option ${activeBookId === book.id ? 'active' : ''}`} key={book.id}>
                <button type="button" onClick={() => onSelect(book.id)}>
                  <span className="book-option-icon"><LibraryBig size={18} /></span>
                  <span><strong>{book.name}</strong><small>{count} 个词条</small></span>
                  {activeBookId === book.id && <Check size={18} />}
                </button>
                <button type="button" className="book-delete" onClick={() => onDelete(book.id)} aria-label={`删除 ${book.name}`} title="删除"><Trash2 size={15} /></button>
              </div>
            )
          })}
        </div>
        <form className="new-book-form" onSubmit={submit}>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={18} placeholder="例如：六级核心词" aria-label="新单词本名称" />
          <button type="submit" aria-label="创建单词本" title="创建单词本"><Plus size={18} /></button>
        </form>
        {!required && <button type="button" className="picker-done" onClick={onClose}>完成</button>}
      </section>
    </div>
  )
}

function ProfilePage({ activeScreen, savedWords, stats, pronunciationAccent, notesCount, onSavePronunciationAccent, onOpenNotes, onOpenWordBook, registerBackHandler }: {
  activeScreen: boolean
  savedWords: SavedWord[]
  stats: StudyStats
  pronunciationAccent: PronunciationAccent
  notesCount: number
  onSavePronunciationAccent: (accent: PronunciationAccent) => void
  onOpenNotes: () => void
  onOpenWordBook: (filter: WordBookFilter) => void
  registerBackHandler: (handler: (() => boolean) | null) => void
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const identityBackHandlerRef = useRef<(() => boolean) | null>(null)
  const registerIdentityBackHandler = useCallback((handler: (() => boolean) | null) => {
    identityBackHandlerRef.current = handler
  }, [])
  const mastered = savedWords.filter((word) => word.mastered).length
  const streakDays = stats.streakDays ?? 0
  const totalStudyMs = stats.totalStudyMs ?? 0
  const today = new Date()
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (6 - index))
    return date
  })
  const weekValues = weekDays.map((date) => (stats.dailyStudyMs ?? {})[dateKey(date)] ?? 0)
  const maxStudyMs = Math.max(1, ...weekValues)
  const weekTotalMs = weekValues.reduce((sum, value) => sum + value, 0)
  const weekLabels = ['日', '一', '二', '三', '四', '五', '六']

  useEffect(() => {
    if (!activeScreen) {
      registerBackHandler(null)
      return
    }
    const handleBack = () => {
      if (identityBackHandlerRef.current?.()) return true
      if (settingsOpen) {
        setSettingsOpen(false)
        return true
      }
      return false
    }
    registerBackHandler(handleBack)
    return () => registerBackHandler(null)
  }, [activeScreen, registerBackHandler, settingsOpen])

  return (
    <div className="profile-page page-pad">
      <ProfileIdentity streakDays={streakDays} registerBackHandler={registerIdentityBackHandler} />
      <section className="stats-band">
        <div><strong>{streakDays}</strong><span>连续天数</span></div>
        <button type="button" onClick={() => onOpenWordBook('learning')} aria-label={`累计生词 ${savedWords.length}，打开生词本学习中`}><strong>{savedWords.length}</strong><span>累计生词</span></button>
        <button type="button" onClick={() => onOpenWordBook('mastered')} aria-label={`已经掌握 ${mastered}，打开生词本已掌握`}><strong>{mastered}</strong><span>已经掌握</span></button>
      </section>
      <section className="week-section">
        <div className="section-heading compact"><div><span className="section-kicker">本周学习</span><h2>{formatStudyDuration(weekTotalMs)}</h2></div><span className="trend">累计 {formatStudyDuration(totalStudyMs)}</span></div>
        <div className="week-chart" aria-label="本周每日学习时长">
          {weekDays.map((date, index) => (
            <div key={dateKey(date)}><span className={index === 6 ? 'today' : ''} style={{ height: `${Math.max(8, Math.round((weekValues[index] / maxStudyMs) * 100))}%` }} /><small>{weekLabels[date.getDay()]}</small></div>
          ))}
        </div>
      </section>
      <section className="settings-list">
        <div className="section-heading compact"><h2>学习设置</h2></div>
        <button type="button" onClick={() => setSettingsOpen(true)}><span className="setting-icon amber"><Headphones size={18} /></span><div><strong>发音偏好</strong><p>{pronunciationAccent === 'uk' ? '英式英语' : '美式英语'} · 点击可切换</p></div><ChevronRight size={18} /></button>
        <button type="button" onClick={() => setSettingsOpen(true)}><span className="setting-icon ink"><LibraryBig size={18} /></span><div><strong>离线词库</strong><p>ECDICT · 770,611 条本地词条</p></div><span className="ready-dot" /></button>
        <button type="button" onClick={onOpenNotes}><span className="setting-icon green"><NotebookPen size={18} /></span><div><strong>笔记中心</strong><p>{notesCount ? `${notesCount} 条阅读笔记 · 支持搜索和导出` : '划选句子或段落，留下第一条笔记'}</p></div><ChevronRight size={18} /></button>
      </section>
      <MotionPresence exitMs={SHEET_EXIT_MS}>
        {settingsOpen ? <SettingsSheet pronunciationAccent={pronunciationAccent} onSavePronunciationAccent={onSavePronunciationAccent} onClose={() => setSettingsOpen(false)} /> : null}
      </MotionPresence>
    </div>
  )
}

function SettingsSheet({ pronunciationAccent, onSavePronunciationAccent, onClose }: {
  pronunciationAccent: PronunciationAccent
  onSavePronunciationAccent: (accent: PronunciationAccent) => void
  onClose: () => void
}) {
  const [accent, setAccent] = useState<PronunciationAccent>(pronunciationAccent)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    onSavePronunciationAccent(accent)
    onClose()
  }

  return (
    <div className="settings-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet" role="dialog" aria-modal="true" aria-label="学习设置">
        <header><div><p className="eyebrow">SETTINGS</p><h2>学习设置</h2><p>发音偏好保存在本机，查词与生词本统一使用。</p></div><button type="button" className="close-button" onClick={onClose} aria-label="关闭设置" title="关闭设置"><X size={20} /></button></header>
        <form onSubmit={submit}>
          <fieldset className="pronunciation-preference">
            <legend><Headphones size={17} /><span><strong>发音偏好</strong><small>查词与生词本统一使用</small></span></legend>
            <div className="accent-segmented" role="radiogroup" aria-label="发音偏好">
              <button type="button" role="radio" aria-checked={accent === 'us'} className={accent === 'us' ? 'active' : ''} onClick={() => setAccent('us')}><strong>美音</strong><span>English (US)</span></button>
              <button type="button" role="radio" aria-checked={accent === 'uk'} className={accent === 'uk' ? 'active' : ''} onClick={() => setAccent('uk')}><strong>英音</strong><span>English (UK)</span></button>
            </div>
          </fieldset>
          <div className="settings-info"><LibraryBig size={17} /><div><strong>离线词库</strong><p>ECDICT · 770,611 条 · 首次查词时初始化</p></div></div>
          <button type="submit" className="settings-save"><Check size={17} />保存设置</button>
        </form>
      </section>
    </div>
  )
}

function ImportTextSheet({ onClose, onImport }: {
  onClose: () => void
  onImport: (title: string, text: string) => void
}) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!text.trim()) {
      setError('请先粘贴一段英文文本')
      return
    }
    onImport(title, text)
  }

  return (
    <div className="settings-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet import-sheet" role="dialog" aria-modal="true" aria-label="导入阅读文本">
        <header><div><p className="eyebrow">IMPORT READING</p><h2>导入阅读文本</h2><p>粘贴后会生成一篇可点词查词的阅读文章。</p></div><button type="button" className="close-button" onClick={onClose} aria-label="关闭导入" title="关闭导入"><X size={20} /></button></header>
        <form onSubmit={submit}>
          <label><span>文章标题（可选）</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} placeholder="例如：试卷阅读 Passage 1" /></label>
          <label><span>粘贴英文正文</span><textarea value={text} onChange={(event) => { setText(event.target.value); setError('') }} rows={9} placeholder="把英文文章或试卷阅读粘贴到这里……" autoFocus /></label>
          {error && <p className="form-error">{error}</p>}
          <button type="submit" className="settings-save"><FilePlus2 size={17} />导入并开始阅读</button>
        </form>
      </section>
    </div>
  )
}

function ArticleTitleSheet({ article, onClose, onSave }: {
  article: Article
  onClose: () => void
  onSave: (article: Article, title: string) => boolean
}) {
  const [title, setTitle] = useState(article.title)
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    onSave(article, title)
  }

  return (
    <div className="settings-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet title-edit-sheet" role="dialog" aria-modal="true" aria-label="修改文章标题">
        <header><div><p className="eyebrow">EDIT READING</p><h2>修改文章标题</h2><p>标题会同步显示在阅读卡片和笔记中。</p></div><button type="button" className="close-button" onClick={onClose} aria-label="关闭修改标题" title="关闭修改标题"><X size={20} /></button></header>
        <form onSubmit={submit}>
          <label><span>文章标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} autoFocus /></label>
          <button type="submit" className="settings-save"><Check size={17} />保存标题</button>
        </form>
      </section>
    </div>
  )
}

function Reader({ article, progress, focusParagraphIndex, articleNotes, onBack, onFinish, onProgress, onWord, onCreateNote, onExport, onRename, onDelete, canDelete, canRename, registerBackHandler }: {
  article: Article
  progress: number
  focusParagraphIndex?: number
  articleNotes: Note[]
  onBack: () => void
  onFinish: () => void
  onProgress: (progress: number) => void
  onWord: (word: string, paragraphIndex: number) => void
  onCreateNote: (draft: { type: NoteType, paragraphIndex?: number, quotedText?: string, color?: Note['color'] }) => void
  onExport: (format: ArticleExportFormat) => void
  onRename: () => void
  onDelete: () => void
  canDelete: boolean
  canRename: boolean
  registerBackHandler: (handler: (() => boolean) | null) => void
}) {
  const reducedMotion = useReducedMotion()
  const [currentProgress, setCurrentProgress] = useState(progress)
  const [menuOpen, setMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [selection, setSelection] = useState<{ text: string, paragraphIndex: number } | null>(null)
  const articleBodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focusParagraphIndex === undefined) return
    const element = articleBodyRef.current?.querySelector(`[data-reader-paragraph="${focusParagraphIndex}"]`)
    element?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
  }, [focusParagraphIndex, reducedMotion])

  useEffect(() => {
    if (!menuOpen) return
    const handleDismiss = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return
        setMenuOpen(false)
        setExportOpen(false)
        return
      }
      const target = event.target
      if (!(target instanceof Element) || !target.closest('.reader-menu-wrap')) {
        setMenuOpen(false)
        setExportOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleDismiss)
    document.addEventListener('keydown', handleDismiss)
    return () => {
      document.removeEventListener('pointerdown', handleDismiss)
      document.removeEventListener('keydown', handleDismiss)
    }
  }, [menuOpen])

  const handleReaderBack = useCallback(() => {
    if (exportOpen) {
      setExportOpen(false)
      return true
    }
    if (menuOpen) {
      setMenuOpen(false)
      return true
    }
    if (selection) {
      window.getSelection()?.removeAllRanges()
      setSelection(null)
      return true
    }
    return false
  }, [exportOpen, menuOpen, selection])

  useEffect(() => {
    registerBackHandler(handleReaderBack)
    return () => registerBackHandler(null)
  }, [handleReaderBack, registerBackHandler])

  useEffect(() => {
    const handleSelectionChange = () => {
      const current = window.getSelection()
      const text = current?.toString().trim() ?? ''
      const anchor = current?.anchorNode
      const body = articleBodyRef.current
      if (!text || !anchor || !body || !body.contains(anchor)) {
        setSelection(null)
        return
      }
      const paragraph = (anchor.parentElement ?? body).closest('[data-reader-paragraph]')
      const paragraphIndex = Number(paragraph?.getAttribute('data-reader-paragraph'))
      if (Number.isFinite(paragraphIndex)) setSelection({ text, paragraphIndex })
    }
    document.addEventListener('selectionchange', handleSelectionChange)
    return () => document.removeEventListener('selectionchange', handleSelectionChange)
  }, [])

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget
    const available = target.scrollHeight - target.clientHeight
    const next = available > 0 ? Math.min(100, Math.round((target.scrollTop / available) * 100)) : 100
    if (Math.abs(next - currentProgress) >= 3) {
      setCurrentProgress(next)
      onProgress(next)
    }
  }

  const handleSelection = (event: React.SyntheticEvent<HTMLDivElement>) => {
    const body = event.currentTarget
    window.setTimeout(() => {
      const current = window.getSelection()
      const text = current?.toString().trim() ?? ''
      if (!text) {
        setSelection(null)
        return
      }
      const anchor = current?.anchorNode
      const paragraph = (anchor?.parentElement ?? body).closest('[data-reader-paragraph]')
      const paragraphIndex = Number(paragraph?.getAttribute('data-reader-paragraph'))
      if (Number.isFinite(paragraphIndex)) setSelection({ text, paragraphIndex })
    }, 80)
  }

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges()
    setSelection(null)
  }

  const closeMenu = () => {
    setMenuOpen(false)
    setExportOpen(false)
  }

  const renderParagraph = (paragraph: string, paragraphIndex: number) => {
    const highlights = articleNotes
      .filter((note) => note.type === 'highlight' && note.paragraphIndex === paragraphIndex && note.quotedText)
      .map((note) => ({ note, start: paragraph.indexOf(note.quotedText ?? '') }))
      .filter((item) => item.start >= 0)
      .sort((left, right) => left.start - right.start)
    const renderTokens = (value: string, prefix: string) => value.split(/([A-Za-z]+(?:['’][A-Za-z]+)?)/g).map((token, index) => /^[A-Za-z]/.test(token)
      ? <span className="reader-word" key={`${prefix}-${token}-${index}`} role="button" tabIndex={0} onClick={() => onWord(token, paragraphIndex)} onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onWord(token, paragraphIndex) }
        }}>{token}</span>
      : <span key={`${prefix}-space-${index}`}>{token}</span>)
    if (!highlights.length) return renderTokens(paragraph, 'plain')
    const chunks: React.ReactNode[] = []
    let cursor = 0
    highlights.forEach(({ note, start }) => {
      const quoted = note.quotedText ?? ''
      if (start < cursor) return
      if (start > cursor) chunks.push(<span key={`before-${start}`}>{renderTokens(paragraph.slice(cursor, start), `before-${start}`)}</span>)
      chunks.push(<mark className={`reader-highlight reader-highlight-${note.color}`} key={`highlight-${start}`}>{renderTokens(quoted, `highlight-${start}`)}</mark>)
      cursor = start + quoted.length
    })
    if (cursor < paragraph.length) chunks.push(<span key="after-highlight">{renderTokens(paragraph.slice(cursor), 'after')}</span>)
    return chunks
  }

  return (
    <div className="reader" onScroll={handleScroll}>
      <header className="reader-nav">
        <button type="button" className="icon-button" onClick={() => { if (!handleReaderBack()) onBack() }} aria-label="返回" title="返回"><ArrowLeft size={22} /></button>
        <div className="reader-progress"><span style={{ width: `${Math.max(4, currentProgress)}%` }} /></div>
        <div className="reader-menu-wrap">
          <button type="button" className="icon-button" onClick={() => { setMenuOpen((open) => !open); setExportOpen(false) }} aria-label="更多选项" title="更多选项" aria-haspopup="menu" aria-expanded={menuOpen}>
            <MoreHorizontal size={22} />
          </button>
          <MotionPresence exitMs={180}>
            {menuOpen ? <div className="reader-menu" role="menu" aria-label="阅读操作">
              <button type="button" role="menuitem" onClick={() => { onCreateNote({ type: 'article', color: 'yellow' }); closeMenu() }}>
                <NotebookPen size={16} aria-hidden="true" /><span className="reader-menu-label">整篇文章笔记</span>
              </button>
              {canRename && <button type="button" role="menuitem" onClick={() => { onRename(); closeMenu() }}>
                <Pencil size={16} aria-hidden="true" /><span className="reader-menu-label">修改标题</span>
              </button>}
              <button type="button" role="menuitem" onClick={() => setExportOpen((open) => !open)} aria-haspopup="menu" aria-expanded={exportOpen}>
                <Download size={16} aria-hidden="true" /><span className="reader-menu-label">导出阅读</span><ChevronRight className="reader-menu-chevron" size={14} aria-hidden="true" />
              </button>
              <MotionPresence exitMs={140}>
                {exportOpen ? <div className="reader-export-options">
                  <button type="button" role="menuitem" onClick={() => { onExport('pdf'); closeMenu() }}><FileText size={15} aria-hidden="true" /><span className="reader-menu-label">PDF</span></button>
                  <button type="button" role="menuitem" onClick={() => { onExport('txt'); closeMenu() }}><FileText size={15} aria-hidden="true" /><span className="reader-menu-label">TXT</span></button>
                  <button type="button" role="menuitem" onClick={() => { onExport('md'); closeMenu() }}><FileText size={15} aria-hidden="true" /><span className="reader-menu-label">Markdown</span></button>
                  <button type="button" role="menuitem" onClick={() => { onExport('json'); closeMenu() }}><FileText size={15} aria-hidden="true" /><span className="reader-menu-label">JSON</span></button>
                </div> : null}
              </MotionPresence>
              <button type="button" role="menuitem" className={canDelete ? 'danger' : 'disabled'} disabled={!canDelete} onClick={() => { onDelete(); closeMenu() }}>
                <Trash2 size={16} aria-hidden="true" /><span className="reader-menu-label">{canDelete ? '删除文章' : '内置文章不可删除'}</span>
              </button>
            </div> : null}
          </MotionPresence>
        </div>
      </header>
      <article className="reader-article">
        <div className="reader-cover"><img src={article.cover} alt="阅读文章封面" /></div>
        <div className="reader-heading">
          <div className="article-meta"><span>{article.category}</span><span>{article.level}</span><span><Clock3 size={12} /> {article.minutes} MIN</span></div>
          <h1>{article.title}</h1>
          <p>{article.chineseTitle}</p>
        </div>
        <div className="tap-hint"><Sparkles size={15} /><span>轻点英文查词；划选句子后可高亮或添加笔记</span></div>
        <div ref={articleBodyRef} className="article-body" onMouseUp={handleSelection} onTouchEnd={handleSelection} onPointerUp={handleSelection}>
          {article.paragraphs.map((paragraph, paragraphIndex) => {
            const focused = focusParagraphIndex === paragraphIndex
            return (
              <div className={`reader-paragraph-wrap ${focused ? 'focused' : ''}`} key={paragraphIndex}>
                <p data-reader-paragraph={paragraphIndex}>{renderParagraph(paragraph, paragraphIndex)}</p>
                <button type="button" className="paragraph-note-button" onClick={() => onCreateNote({ type: 'text', paragraphIndex, quotedText: paragraph, color: 'yellow' })} aria-label={`为第 ${paragraphIndex + 1} 段添加笔记`} title="为这一段添加笔记"><NotebookPen size={15} /></button>
              </div>
            )
          })}
        </div>
        <MotionPresence exitMs={180}>
          {selection ? <div className="note-selection-toolbar" onMouseDown={(event) => event.preventDefault()}>
            <span>已选 {selection.text.length} 字</span>
            <button type="button" className="color-dot yellow" onClick={() => { onCreateNote({ type: 'highlight', paragraphIndex: selection.paragraphIndex, quotedText: selection.text, color: 'yellow' }); clearSelection() }} aria-label="黄色高亮" title="黄色高亮" />
            <button type="button" className="color-dot green" onClick={() => { onCreateNote({ type: 'highlight', paragraphIndex: selection.paragraphIndex, quotedText: selection.text, color: 'green' }); clearSelection() }} aria-label="绿色高亮" title="绿色高亮" />
            <button type="button" className="color-dot blue" onClick={() => { onCreateNote({ type: 'highlight', paragraphIndex: selection.paragraphIndex, quotedText: selection.text, color: 'blue' }); clearSelection() }} aria-label="蓝色高亮" title="蓝色高亮" />
            <button type="button" className="color-dot pink" onClick={() => { onCreateNote({ type: 'highlight', paragraphIndex: selection.paragraphIndex, quotedText: selection.text, color: 'pink' }); clearSelection() }} aria-label="粉色高亮" title="粉色高亮" />
            <button type="button" className="selection-note-button" onClick={() => { onCreateNote({ type: 'text', paragraphIndex: selection.paragraphIndex, quotedText: selection.text, color: 'yellow' }); clearSelection() }}><NotebookPen size={15} />笔记</button>
          </div> : null}
        </MotionPresence>
        <div className="article-finish">
          <div><Check size={22} /></div>
          <h2>读完了</h2>
          <p>回到生词本，复习刚刚遇见的单词。</p>
          <button type="button" onClick={onFinish}>完成阅读</button>
        </div>
      </article>
    </div>
  )
}

function NoteEditor({ article, type, paragraphIndex, quotedText, linkedWord, color, note, onClose, onSave }: {
  article: Article
  type: NoteType
  paragraphIndex?: number
  quotedText?: string
  linkedWord?: string
  color?: Note['color']
  note?: Note
  onClose: () => void
  onSave: (draft: { id?: string, article: Article, type: NoteType, paragraphIndex?: number, quotedText?: string, linkedWord?: string, content: string, color: Note['color'], tags: string[] }) => void
}) {
  const [content, setContent] = useState(note?.content ?? '')
  const [tags, setTags] = useState(note?.tags.join(', ') ?? '')
  const [selectedColor, setSelectedColor] = useState<Note['color']>(note?.color ?? color ?? 'yellow')
  const title = type === 'article' ? '整篇文章笔记' : type === 'word' ? `单词笔记 · ${linkedWord ?? ''}` : type === 'highlight' ? '高亮笔记' : '段落笔记'
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    onSave({
      id: note?.id,
      article,
      type,
      paragraphIndex: note?.paragraphIndex ?? paragraphIndex,
      quotedText: note?.quotedText ?? quotedText,
      linkedWord: note?.linkedWord ?? linkedWord,
      content,
      color: selectedColor,
      tags: tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 8),
    })
  }
  return (
    <div className="settings-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet note-editor-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header><div><p className="eyebrow">READING NOTES</p><h2>{title}</h2><p>{article.title}</p></div><button type="button" className="close-button" onClick={onClose} aria-label="关闭笔记编辑" title="关闭"><X size={20} /></button></header>
        {quotedText && <blockquote>{quotedText}</blockquote>}
        <form onSubmit={submit}>
          <label className="note-content-label"><span>{type === 'highlight' ? '备注（可选）' : '笔记内容'}</span><textarea value={content} onChange={(event) => setContent(event.target.value)} rows={5} autoFocus placeholder="写下你的理解、疑问或复盘要点……" /></label>
          <label><span>标签</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="例如：六级、易错、论点" /></label>
          <div className="note-color-picker"><span><Palette size={15} />高亮颜色</span><div>{(['yellow', 'green', 'blue', 'pink'] as const).map((value) => <button type="button" key={value} className={`color-dot ${value} ${selectedColor === value ? 'selected' : ''}`} onClick={() => setSelectedColor(value)} aria-label={`${value}高亮`} title={`${value}高亮`} />)}</div></div>
          <button type="submit" className="settings-save"><Check size={17} />{note ? '保存修改' : '保存笔记'}</button>
        </form>
      </section>
    </div>
  )
}

function NotesCenter({ notes, canUndo, obscured = false, onClose, onOpenNote, onEdit, onDelete, onUndo, onExport }: {
  notes: Note[]
  canUndo: boolean
  obscured?: boolean
  onClose: () => void
  onOpenNote: (note: Note) => void
  onEdit: (note: Note) => void
  onDelete: (note: Note) => void
  onUndo: () => void
  onExport: (format: NotesExportFormat) => void
}) {
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const tags = Array.from(new Set(notes.flatMap((note) => note.tags))).slice(0, 12)
  const normalized = query.trim().toLowerCase()
  const visible = notes.filter((note) => {
    const haystack = `${note.articleTitle} ${note.quotedText ?? ''} ${note.content} ${note.linkedWord ?? ''} ${note.tags.join(' ')}`.toLowerCase()
    return (!normalized || haystack.includes(normalized)) && (!tag || note.tags.includes(tag))
  })
  const typeLabel = (type: NoteType) => type === 'highlight' ? '高亮' : type === 'word' ? '单词' : type === 'article' ? '文章' : '文字'
  return (
    <div className="settings-layer notes-layer" role="presentation" aria-hidden={obscured ? true : undefined} inert={obscured ? true : undefined} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet notes-center" role="dialog" aria-modal="true" aria-label="笔记中心">
        <header><div><p className="eyebrow">NOTE CENTER</p><h2>笔记中心</h2><p>{notes.length ? `${notes.length} 条笔记，全部保存在本机` : '阅读时划选句子，随手留下复盘记录'}</p></div><button type="button" className="close-button" onClick={onClose} aria-label="关闭笔记中心" title="关闭"><X size={20} /></button></header>
        <div className="notes-actions"><div className="notes-export-actions"><button type="button" className="text-button primary" onClick={() => onExport('pdf')}><FileText size={15} />导出 PDF</button><button type="button" className="text-button" onClick={() => onExport('txt')}>TXT</button><button type="button" className="text-button" onClick={() => onExport('md')}>MD</button><button type="button" className="text-button" onClick={() => onExport('json')}><Download size={15} />JSON 备份</button></div>{canUndo && <button type="button" className="text-button" onClick={onUndo}><Undo2 size={15} />撤销删除</button>}</div>
        {notes.length > 0 && <>
          <div className="notes-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索文章、原文或笔记" aria-label="搜索笔记" /></div>
          {tags.length > 0 && <div className="note-tags"><button type="button" className={!tag ? 'active' : ''} onClick={() => setTag('')}>全部</button>{tags.map((value) => <button type="button" className={tag === value ? 'active' : ''} key={value} onClick={() => setTag(value)}><Tag size={12} />{value}</button>)}</div>}
          <div className="notes-list">{visible.length ? visible.map((note) => <article className={`note-card note-card-${note.color}`} key={note.id}>
            <button type="button" className="note-card-main" onClick={() => onOpenNote(note)}><div className="note-card-top"><span>{typeLabel(note.type)}</span><small>{note.articleTitle}</small></div>{note.quotedText && <blockquote>{note.quotedText}</blockquote>}<p>{note.content || '高亮片段'}</p>{note.linkedWord && <strong className="note-linked-word">{note.linkedWord}</strong>}{note.tags.length > 0 && <div className="note-card-tags">{note.tags.map((value) => <span key={value}>#{value}</span>)}</div>}</button>
            <div className="note-card-actions"><button type="button" onClick={() => onEdit(note)} aria-label="编辑笔记" title="编辑笔记"><NotebookPen size={15} /></button><button type="button" onClick={() => onDelete(note)} aria-label="删除笔记" title="删除笔记"><Trash2 size={15} /></button></div>
          </article>) : <div className="empty-state compact-empty"><div className="empty-icon"><Search size={24} /></div><h2>没有匹配笔记</h2><p>试试搜索文章标题、原文片段或标签。</p></div>}</div>
        </>}
        {!notes.length && <div className="empty-state compact-empty"><div className="empty-icon"><NotebookPen size={25} /></div><h2>还没有笔记</h2><p>打开一篇阅读，划选句子即可高亮或写下复盘内容。</p></div>}
      </section>
    </div>
  )
}

function WordSheet({ entry, saved, loading, bookName, pronunciationAccent, onSpeak, onClose, onSave, onNote }: {
  entry: WordEntry
  saved: boolean
  loading: boolean
  bookName?: string
  pronunciationAccent: PronunciationAccent
  onSpeak: (entry: WordEntry) => void
  onClose: () => void
  onSave: () => void
  onNote?: () => void
}) {
  return (
    <div className="sheet-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="word-sheet" role="dialog" aria-modal="true" aria-label={`${entry.word} 的释义`}>
        <div className="sheet-handle" />
        <header>
          <div><div className="word-title-line"><h2>{entry.word}</h2><span>{entry.level}</span></div><p>{entry.phonetic}</p></div>
          <button type="button" className="sound-button" onClick={() => onSpeak(entry)} aria-label={`用${pronunciationAccent === 'uk' ? '英音' : '美音'}朗读 ${entry.word}`} title={`${pronunciationAccent === 'uk' ? '英音' : '美音'}朗读`}><Volume2 size={21} /></button>
          <button type="button" className="close-button" onClick={onClose} aria-label="关闭" title="关闭"><X size={20} /></button>
        </header>
        {loading ? (
          <div className="lookup-status">
            <LoaderCircle size={22} />
            <div><strong>正在查询完整词典</strong><p>正在获取音标、释义、例句和发音…</p></div>
          </div>
        ) : (
          <>
            <div className={`dictionary-source ${entry.dictionarySource ?? 'local'}`}>
              {entry.dictionarySource === 'online' ? '在线完整词典 · 英文释义' : entry.dictionarySource === 'fallback' ? '未找到在线词条' : '本地离线词库 · 中文释义'}
            </div>
            <div className="definition"><span>{entry.part}</span><p>{entry.definition}</p></div>
            <div className="example-block">
              <span>例句</span>
              <p>{entry.example}</p>
              <small>{entry.exampleTranslation}</small>
            </div>
          </>
        )}
        <button type="button" disabled={loading || entry.dictionarySource === 'fallback' || !bookName} className={saved ? 'save-word saved' : 'save-word'} onClick={onSave}>
          {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
          {loading ? '查询完成后自动加入' : entry.dictionarySource === 'fallback' ? '暂未找到该词条' : saved ? `已自动加入「${bookName}」 · 再记一次` : `加入「${bookName ?? '单词本'}」`}
        </button>
        {onNote && <button type="button" className="note-word-button" onClick={onNote}><NotebookPen size={16} />为这个词添加笔记</button>}
      </section>
    </div>
  )
}

export default App

import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  getEntryPronunciationAudio,
  isPronunciationAudioForAccent,
  lookupOnlinePronunciationAudio,
} from './dictionary'
import type { PronunciationAccent, WordEntry } from '../types'

interface PronunciationPlugin {
  speak(options: { text: string, accent: PronunciationAccent }): Promise<void>
}

interface RemotePlayback {
  audio: HTMLAudioElement
  finish: (played: boolean) => void
}

type PronunciationSource = 'native' | 'browser' | 'recording'

export type PronunciationResult =
  | { status: 'played', requestedAccent: PronunciationAccent, actualAccent: PronunciationAccent, source: PronunciationSource }
  | { status: 'unavailable', requestedAccent: PronunciationAccent }
  | { status: 'superseded', requestedAccent: PronunciationAccent }

type AccentAttempt =
  | { status: 'played', source: PronunciationSource }
  | { status: 'unavailable' }
  | { status: 'superseded' }

const Pronunciation = registerPlugin<PronunciationPlugin>('Pronunciation')
const knownWorkingBrowserVoices: Partial<Record<PronunciationAccent, string>> = {}
const ONLINE_RECORDING_LOOKUP_WAIT_MS = 1_000
const ONLINE_RECORDING_START_WAIT_MS = 2_000
let activeRemotePlayback: RemotePlayback | null = null
let pronunciationRequest = 0

function wasSuperseded(error: unknown) {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error as { code?: unknown }).code === 'TTS_SUPERSEDED'
}

function normalizeLanguage(language: string) {
  return language.trim().toLowerCase().replace(/_/g, '-')
}

function voiceKey(voice: SpeechSynthesisVoice) {
  return `${voice.name}\u0000${normalizeLanguage(voice.lang)}\u0000${voice.localService}`
}

async function speakWithBrowserVoice(
  synth: SpeechSynthesis,
  text: string,
  voice: SpeechSynthesisVoice,
) {
  return await new Promise<boolean>((resolve) => {
    let settled = false
    let started = false
    let timeoutId: number | undefined
    const finish = (played: boolean) => {
      if (settled) return
      settled = true
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      resolve(played)
    }
    const setTimeoutFor = (milliseconds: number) => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(() => finish(false), milliseconds)
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    // The utterance language must match the selected fallback voice. Marking an
    // en-US voice as en-GB can make Android WebView accept it without audio.
    utterance.lang = voice.lang
    utterance.rate = 0.82
    utterance.onstart = () => {
      started = true
      setTimeoutFor(8_000)
    }
    utterance.onerror = () => finish(false)
    utterance.onend = () => finish(started)
    try {
      synth.cancel()
      setTimeoutFor(2_500)
      synth.speak(utterance)
    } catch {
      finish(false)
    }
  })
}

async function speakWithSynth(
  text: string,
  accent: PronunciationAccent,
  isCurrent: () => boolean,
) {
  if (!('speechSynthesis' in window) || !isCurrent()) return false
  const synth = window.speechSynthesis
  const language = accent === 'uk' ? 'en-gb' : 'en-us'
  const voices = synth.getVoices()
  if (!voices.length) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 700))
    if (!isCurrent()) return false
  }
  const availableVoices = synth.getVoices()
    .filter((voice) => normalizeLanguage(voice.lang) === language)
  const candidates: SpeechSynthesisVoice[] = []
  const addCandidate = (voice?: SpeechSynthesisVoice) => {
    if (voice && !candidates.includes(voice)) candidates.push(voice)
  }

  addCandidate(availableVoices.find((voice) => voiceKey(voice) === knownWorkingBrowserVoices[accent]))
  addCandidate(availableVoices.find((voice) => voice.localService))
  addCandidate(availableVoices[0])

  for (const voice of candidates) {
    if (!isCurrent()) return false
    const played = await speakWithBrowserVoice(synth, text, voice)
    if (!isCurrent()) return false
    if (played) {
      knownWorkingBrowserVoices[accent] = voiceKey(voice)
      return true
    }
  }
  return false
}

function stopRemoteAudio() {
  const playback = activeRemotePlayback
  activeRemotePlayback = null
  if (!playback) return
  playback.finish(true)
  try {
    playback.audio.pause()
    playback.audio.removeAttribute('src')
    playback.audio.load()
  } catch {
    // The audio element may already have been released by the WebView.
  }
}

function cancelBrowserSpeech() {
  if (!('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    // Speech synthesis can disappear while a WebView is being suspended.
  }
}

function playRemoteAudio(
  audioUrl: string | undefined,
  accent: PronunciationAccent,
  requestId: number,
  startupTimeoutMs = 2_500,
) {
  if (!isPronunciationAudioForAccent(audioUrl, accent)) return Promise.resolve(false)
  const normalizedUrl = audioUrl?.startsWith('//') ? `https:${audioUrl}` : audioUrl
  if (!normalizedUrl) return Promise.resolve(false)

  const audio = new Audio(normalizedUrl)
  audio.preload = 'auto'
  audio.volume = 1

  return new Promise<boolean>((resolve) => {
    let settled = false
    let started = false
    let timeoutId: number | undefined
    const release = () => {
      try {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      } catch {
        // The WebView can release the element before an error callback arrives.
      }
    }
    const finish = (played: boolean) => {
      if (settled) return
      settled = true
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('error', onError)
      if (activeRemotePlayback?.audio === audio) activeRemotePlayback = null
      resolve(requestId !== pronunciationRequest || played)
    }
    const onEnded = () => finish(true)
    const onError = () => {
      finish(started)
      release()
    }
    const onPlaying = () => {
      if (settled || started) return
      started = true
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(onError, 8_000)
    }

    activeRemotePlayback = { audio, finish }
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('error', onError)
    timeoutId = window.setTimeout(onError, startupTimeoutMs)
    try {
      void audio.play().then(onPlaying).catch(onError)
    } catch {
      onError()
    }
  })
}

async function tryTts(
  text: string,
  accent: PronunciationAccent,
  requestId: number,
): Promise<AccentAttempt> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Pronunciation.speak({ text, accent })
      if (requestId !== pronunciationRequest) return { status: 'superseded' }
      return { status: 'played', source: 'native' }
    } catch (error) {
      if (wasSuperseded(error) || requestId !== pronunciationRequest) {
        return { status: 'superseded' }
      }
    }
  } else {
    try {
      const played = await speakWithSynth(
        text,
        accent,
        () => requestId === pronunciationRequest,
      )
      if (requestId !== pronunciationRequest) return { status: 'superseded' }
      if (played) {
        return { status: 'played', source: 'browser' }
      }
    } catch {
      if (requestId !== pronunciationRequest) return { status: 'superseded' }
    }
  }
  return requestId === pronunciationRequest
    ? { status: 'unavailable' }
    : { status: 'superseded' }
}

async function tryAccent(
  entry: WordEntry,
  text: string,
  accent: PronunciationAccent,
  requestId: number,
  recordingWaitMs: number,
): Promise<AccentAttempt> {
  if (requestId !== pronunciationRequest) return { status: 'superseded' }
  const suppliedAudio = getEntryPronunciationAudio(entry, accent)
  let audioUrl = suppliedAudio
  if (!audioUrl) {
    const onlineAudio = lookupOnlinePronunciationAudio(text, accent)
    let timeoutId: number | undefined
    try {
      audioUrl = await Promise.race([
        onlineAudio,
        new Promise<undefined>((resolve) => {
          timeoutId = window.setTimeout(() => resolve(undefined), recordingWaitMs)
        }),
      ])
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
    }
  }
  if (requestId !== pronunciationRequest) return { status: 'superseded' }
  if (audioUrl) {
    const played = await playRemoteAudio(
      audioUrl,
      accent,
      requestId,
      ONLINE_RECORDING_START_WAIT_MS,
    )
    if (requestId !== pronunciationRequest) return { status: 'superseded' }
    if (played) return { status: 'played', source: 'recording' }
  }

  return tryTts(text, accent, requestId)
}

export async function speakWord(
  entry: WordEntry,
  requestedAccent: PronunciationAccent = 'us',
): Promise<PronunciationResult> {
  const text = entry.word.trim()
  if (!text) return { status: 'unavailable', requestedAccent }
  const requestId = ++pronunciationRequest
  stopRemoteAudio()
  cancelBrowserSpeech()

  const requested = await tryAccent(
    entry,
    text,
    requestedAccent,
    requestId,
    ONLINE_RECORDING_LOOKUP_WAIT_MS,
  )
  if (requested.status === 'superseded') {
    return { status: 'superseded', requestedAccent }
  }
  if (requested.status === 'played') {
    return {
      status: 'played',
      requestedAccent,
      actualAccent: requestedAccent,
      source: requested.source,
    }
  }

  if (requestedAccent === 'uk') {
    const fallback = await tryAccent(
      entry,
      text,
      'us',
      requestId,
      ONLINE_RECORDING_LOOKUP_WAIT_MS,
    )
    if (fallback.status === 'superseded') {
      return { status: 'superseded', requestedAccent }
    }
    if (fallback.status === 'played') {
      return {
        status: 'played',
        requestedAccent,
        actualAccent: 'us',
        source: fallback.source,
      }
    }
  }

  return { status: 'unavailable', requestedAccent }
}

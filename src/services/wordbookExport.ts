import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { SavedWord } from '../types'

function fileSafeName(name: string) {
  return name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'wordbook'
}

export async function exportWordBook(name: string, entries: SavedWord[]) {
  const words = entries.map((entry) => entry.word.trim()).filter(Boolean)
  if (!words.length) throw new Error('empty-wordbook')

  const content = words.join('\n')
  const fileName = `${fileSafeName(name)}-${new Date().toISOString().slice(0, 10)}.txt`

  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return { fileName, shared: false }
  }

  const file = await Filesystem.writeFile({
    path: fileName,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  })
  await Share.share({
    title: `${name} · 单词本`,
    url: file.uri,
    dialogTitle: '导出单词本',
  })
  return { fileName, shared: true }
}

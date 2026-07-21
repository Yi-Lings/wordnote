import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { Article, Note } from '../types'

export type ArticleExportFormat = 'txt' | 'md' | 'json' | 'pdf'

function fileSafeName(name: string) {
  return name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'reading'
}

function download(content: BlobPart, fileName: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function wrapAscii(value: string, width = 88) {
  const normalized = value.replace(/\r/g, '').replace(/[^\x20-\x7E\n\t]/g, '?')
  const lines: string[] = []
  normalized.split('\n').forEach((line) => {
    if (!line) {
      lines.push('')
      return
    }
    for (let index = 0; index < line.length; index += width) lines.push(line.slice(index, index + width))
  })
  return lines
}

function pdfLiteral(value: string) {
  return `(${value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`
}

function makePdf(lines: string[]) {
  const pageLines = 44
  const pages: string[][] = []
  for (let index = 0; index < lines.length; index += pageLines) pages.push(lines.slice(index, index + pageLines))
  if (!pages.length) pages.push([])

  const objects: string[] = []
  const addObject = (body: string) => { objects.push(body); return objects.length }
  const catalogId = addObject('')
  const pagesId = addObject('')
  const fontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds: number[] = []

  pages.forEach((page) => {
    const commands = ['BT', '/F1 10 Tf', '50 770 Td', '14 TL']
    page.forEach((line) => {
      commands.push(`${pdfLiteral(line)} Tj`, 'T*')
    })
    commands.push('ET')
    const stream = commands.join('\n')
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    pageIds.push(addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`))
  })

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xrefOffset = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n` })
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  return pdf
}

function toBase64(value: string) {
  let result = ''
  const chunk = 0x8000
  // PDF is assembled as a binary string. Preserve each byte instead of
  // re-encoding high-bit marker bytes as UTF-8 before calling btoa.
  for (let index = 0; index < value.length; index += chunk) {
    const bytes: number[] = []
    for (let offset = index; offset < Math.min(index + chunk, value.length); offset += 1) bytes.push(value.charCodeAt(offset) & 0xff)
    result += String.fromCharCode(...bytes)
  }
  return btoa(result)
}

function articleText(article: Article) {
  return [article.title, article.chineseTitle, '', ...article.paragraphs].join('\n')
}

function articleMarkdown(article: Article, notes: Note[]) {
  const noteText = notes.length
    ? `\n\n## Notes\n${notes.map((note) => `- ${note.quotedText ? `"${note.quotedText}" - ` : ''}${note.content || '(highlight)'}${note.tags.length ? ` [${note.tags.join(', ')}]` : ''}`).join('\n')}`
    : ''
  return `# ${article.title}\n\n${article.chineseTitle}\n\n${article.paragraphs.join('\n\n')}${noteText}\n`
}

export async function exportArticle(article: Article, notes: Note[], format: ArticleExportFormat) {
  const baseName = `${fileSafeName(article.title)}-${new Date().toISOString().slice(0, 10)}`
  let fileName = `${baseName}.${format}`
  let content = ''
  let mime = 'text/plain;charset=utf-8'
  let binary = false

  if (format === 'txt') content = articleText(article)
  if (format === 'md') { content = articleMarkdown(article, notes); mime = 'text/markdown;charset=utf-8' }
  if (format === 'json') { content = JSON.stringify({ article, notes }, null, 2); mime = 'application/json;charset=utf-8' }
  if (format === 'pdf') {
    fileName = `${baseName}.pdf`
    const noteLines = notes.flatMap((note) => [`[${note.type}] ${note.quotedText ?? ''}`, note.content, note.tags.length ? `Tags: ${note.tags.join(', ')}` : '', ''])
    content = makePdf(wrapAscii([article.title, article.chineseTitle, '', ...article.paragraphs, ...(notes.length ? ['', 'NOTES', ...noteLines] : [])].join('\n')))
    mime = 'application/pdf'
    binary = true
  }

  if (!Capacitor.isNativePlatform()) {
    download(binary ? new Uint8Array([...content].map((char) => char.charCodeAt(0))) : content, fileName, mime)
    return { fileName, shared: false }
  }

  const file = await Filesystem.writeFile({
    path: fileName,
    data: binary ? toBase64(content) : content,
    directory: Directory.Cache,
    ...(binary ? {} : { encoding: Encoding.UTF8 }),
    recursive: true,
  })
  await Share.share({ title: article.title, url: file.uri, dialogTitle: '导出阅读' })
  return { fileName, shared: true }
}

export type NotesExportFormat = ArticleExportFormat

function notesLines(notes: Note[]) {
  return notes.flatMap((note) => [
    `[${note.type}] ${note.quotedText ?? ''}`,
    note.content || '(highlight)',
    note.tags?.length ? `Tags: ${note.tags.join(', ')}` : '',
    '',
  ])
}

function notesMarkdown(notes: Note[]) {
  return `# 词笺阅读笔记\n\n${notes.map((note) => {
    const quote = note.quotedText ? `> ${note.quotedText.replace(/\n/g, '\n> ')}\n\n` : ''
    const tags = note.tags?.length ? `\n\nTags: ${note.tags.join(', ')}` : ''
    return `## ${note.articleTitle}\n\n${quote}${note.content || '(highlight)'}${tags}`
  }).join('\n\n')}\n`
}

export async function exportNotes(notes: Note[], format: NotesExportFormat) {
  const baseName = `词笺-阅读笔记-${new Date().toISOString().slice(0, 10)}`
  const fileName = `${baseName}.${format}`
  let content = ''
  let mime = 'text/plain;charset=utf-8'
  let binary = false

  if (format === 'txt') content = notesLines(notes).join('\n')
  if (format === 'md') { content = notesMarkdown(notes); mime = 'text/markdown;charset=utf-8' }
  if (format === 'json') { content = JSON.stringify(notes, null, 2); mime = 'application/json;charset=utf-8' }
  if (format === 'pdf') {
    content = makePdf(wrapAscii(['Wordnote reading notes', '', ...notesLines(notes)].join('\n')))
    mime = 'application/pdf'
    binary = true
  }

  if (!Capacitor.isNativePlatform()) {
    download(binary ? new Uint8Array([...content].map((char) => char.charCodeAt(0))) : content, fileName, mime)
    return { fileName, shared: false }
  }

  const file = await Filesystem.writeFile({
    path: fileName,
    data: binary ? toBase64(content) : content,
    directory: Directory.Cache,
    ...(binary ? {} : { encoding: Encoding.UTF8 }),
    recursive: true,
  })
  await Share.share({ title: '词笺阅读笔记', url: file.uri, dialogTitle: '导出笔记' })
  return { fileName, shared: true }
}

export async function exportNotesBackup(notes: Note[]) {
  const fileName = `词笺-笔记备份-${new Date().toISOString().slice(0, 10)}.json`
  const content = JSON.stringify(notes, null, 2)
  if (!Capacitor.isNativePlatform()) {
    download(content, fileName, 'application/json;charset=utf-8')
    return { fileName, shared: false }
  }
  const file = await Filesystem.writeFile({ path: fileName, data: content, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true })
  await Share.share({ title: '词笺笔记备份', url: file.uri, dialogTitle: '备份笔记' })
  return { fileName, shared: true }
}

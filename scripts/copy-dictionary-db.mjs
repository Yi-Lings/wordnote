import { copyFileSync, mkdirSync, statSync, unlinkSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const source = resolve('public/assets/databases/dictionary.db')
const targetDirectory = resolve('android/app/src/main/assets/public/assets/databases')
const target = resolve(targetDirectory, 'dictionary.db')
const staleTarget = resolve('android/app/src/main/assets/databases/dictionary.db')

mkdirSync(targetDirectory, { recursive: true })
if (existsSync(staleTarget)) unlinkSync(staleTarget)
copyFileSync(source, target)
console.log(`Copied dictionary.db (${statSync(source).size} bytes) to Android assets`)

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SetStateAction } from 'react'

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      return stored ? (JSON.parse(stored) as T) : initialValue
    } catch {
      return initialValue
    }
  })
  const valueRef = useRef(value)
  valueRef.current = value

  const setStoredValue = useCallback((action: SetStateAction<T>) => {
    const next = typeof action === 'function'
      ? (action as (current: T) => T)(valueRef.current)
      : action
    valueRef.current = next
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* keep the in-memory value */ }
    setValue(next)
  }, [key])

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(valueRef.current)) } catch { /* storage can be unavailable */ }
  }, [key, value])

  return [value, setStoredValue] as const
}

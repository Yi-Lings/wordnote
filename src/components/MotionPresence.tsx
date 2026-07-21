import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export type MotionPhase = 'entering' | 'entered' | 'exiting'

type MotionRenderChild = (phase: MotionPhase) => ReactNode

export interface MotionPresenceProps {
  children: ReactNode | MotionRenderChild
  present?: boolean
  exitMs?: number
  className?: string
  blockBackDuringExit?: boolean
  blockPointerDuringExit?: boolean
  onExitComplete?: () => void
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const DEFAULT_EXIT_MS = 240

let activeExitCount = 0

function getReducedMotionPreference() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false

  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches
  } catch {
    return false
  }
}

function hasRenderableChild(child: ReactNode | MotionRenderChild) {
  return child !== null && child !== undefined && child !== false
}

export function isMotionExitActive() {
  return activeExitCount > 0
}

export function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(getReducedMotionPreference)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY)
    const updatePreference = () => setReducedMotion(mediaQuery.matches)
    updatePreference()

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', updatePreference)
      return () => mediaQuery.removeEventListener('change', updatePreference)
    }

    mediaQuery.addListener(updatePreference)
    return () => mediaQuery.removeListener(updatePreference)
  }, [])

  return reducedMotion
}

export function MotionPresence({
  children,
  present,
  exitMs = DEFAULT_EXIT_MS,
  className,
  blockBackDuringExit = true,
  blockPointerDuringExit = blockBackDuringExit,
  onExitComplete,
}: MotionPresenceProps) {
  const reducedMotion = useReducedMotion()
  const isPresent = present ?? hasRenderableChild(children)
  const initialChild = isPresent ? children : null
  const [renderedChild, setRenderedChild] = useState<ReactNode | MotionRenderChild | null>(initialChild)
  const [phase, setPhaseState] = useState<MotionPhase>(() => (
    isPresent && !reducedMotion ? 'entering' : 'entered'
  ))

  const phaseRef = useRef(phase)
  const renderedChildRef = useRef(renderedChild)
  const wasPresentRef = useRef(isPresent)
  const presentRef = useRef(isPresent)
  const exitCountedRef = useRef(false)
  const onExitCompleteRef = useRef(onExitComplete)

  presentRef.current = isPresent
  onExitCompleteRef.current = onExitComplete

  const setPhase = useCallback((nextPhase: MotionPhase) => {
    phaseRef.current = nextPhase
    setPhaseState(nextPhase)
  }, [])

  const registerExit = useCallback(() => {
    if (exitCountedRef.current) return
    exitCountedRef.current = true
    activeExitCount += 1
  }, [])

  const releaseExit = useCallback(() => {
    if (!exitCountedRef.current) return
    exitCountedRef.current = false
    activeExitCount = Math.max(0, activeExitCount - 1)
  }, [])

  const removeExitedChild = useCallback(() => {
    if (presentRef.current || renderedChildRef.current === null) return

    releaseExit()
    renderedChildRef.current = null
    setRenderedChild(null)
    setPhase('entered')
    onExitCompleteRef.current?.()
  }, [releaseExit, setPhase])

  const completeExit = useCallback(() => {
    if (phaseRef.current !== 'exiting') return
    removeExitedChild()
  }, [removeExitedChild])

  useLayoutEffect(() => {
    if (isPresent) {
      const shouldEnter = !wasPresentRef.current || phaseRef.current === 'exiting'
      wasPresentRef.current = true
      renderedChildRef.current = children
      setRenderedChild(children)
      releaseExit()

      if (shouldEnter) {
        setPhase(reducedMotion ? 'entered' : 'entering')
      } else if (reducedMotion && phaseRef.current === 'entering') {
        setPhase('entered')
      }
      return
    }

    const wasPresent = wasPresentRef.current
    wasPresentRef.current = false
    if (renderedChildRef.current === null) return

    if (reducedMotion) {
      removeExitedChild()
      return
    }

    if (blockBackDuringExit) registerExit()
    else releaseExit()

    if (wasPresent || phaseRef.current !== 'exiting') setPhase('exiting')
  }, [
    blockBackDuringExit,
    children,
    isPresent,
    reducedMotion,
    registerExit,
    releaseExit,
    removeExitedChild,
    setPhase,
  ])

  useEffect(() => {
    if (phase !== 'entering') return
    if (reducedMotion) {
      setPhase('entered')
      return
    }

    let secondFrame = 0
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (presentRef.current && phaseRef.current === 'entering') setPhase('entered')
      })
    })

    return () => {
      window.cancelAnimationFrame(firstFrame)
      if (secondFrame) window.cancelAnimationFrame(secondFrame)
    }
  }, [phase, reducedMotion, setPhase])

  useEffect(() => {
    if (phase !== 'exiting') return
    if (reducedMotion) {
      completeExit()
      return
    }

    const safeExitMs = Number.isFinite(exitMs) ? Math.max(0, exitMs) : DEFAULT_EXIT_MS
    const fallbackTimer = window.setTimeout(completeExit, safeExitMs)
    return () => window.clearTimeout(fallbackTimer)
  }, [completeExit, exitMs, phase, reducedMotion])

  useLayoutEffect(() => releaseExit, [releaseExit])

  if (renderedChild === null) return null

  const content = typeof renderedChild === 'function'
    ? renderedChild(phase)
    : renderedChild
  const wrapperClassName = className ? `motion-presence ${className}` : 'motion-presence'
  const isExiting = phase === 'exiting'

  return (
    <div
      className={wrapperClassName}
      data-motion-state={phase}
      data-state={phase}
      aria-hidden={isExiting ? true : undefined}
      style={{ display: 'contents' }}
    >
      {isExiting && blockPointerDuringExit && typeof document !== 'undefined'
        ? createPortal(<div className="motion-exit-blocker" aria-hidden="true" />, document.body)
        : null}
      <div className="motion-presence-content" inert={isExiting ? true : undefined} style={{ display: 'contents' }}>
        {content}
      </div>
    </div>
  )
}

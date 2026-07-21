import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { MotionPhase } from './MotionPresence'
import type { Tab } from '../types'

interface SwipePagerProps {
  activeTab: Tab
  tabs: readonly Tab[]
  disabled?: boolean
  reducedMotion: boolean
  navigationMotion: MotionPhase
  navigationRequest: number
  renderPage: (tab: Tab, interactive: boolean) => ReactNode
  onCommit: (tab: Tab) => void
  onInteractionChange?: (active: boolean) => void
}

interface ResumeSettleState {
  basisTab: Tab
  targetTab: Tab
  fromOffset: number
  targetOffset: number
  width: number
  scrollY: number
}

interface GestureState {
  pointerId: number
  basisTab: Tab
  startX: number
  startY: number
  startOffset: number
  offset: number
  width: number
  scrollY: number
  intent: 'pending' | 'horizontal'
  takeover: boolean
  userDelta: number
  samples: Array<{ x: number, time: number }>
  resume?: ResumeSettleState
}

interface SettleState {
  generation: number
  basisTab: Tab
  targetTab: Tab
  fromOffset: number
  targetOffset: number
  offset: number
  width: number
  scrollY: number
  startedAt: number
  duration: number
  frameId: number
}

const INTENT_THRESHOLD_PX = 8
const COMMIT_DISTANCE_RATIO = 0.24
const COMMIT_VELOCITY_PX_MS = 0.45
const PROJECTION_TIME_MS = 150
const SYSTEM_EDGE_PX = 20
const EDGE_RESISTANCE_PX = 28
const CLICK_SUPPRESSION_MS = 420
const SWIPE_IGNORE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  '.segmented',
  '.accent-segmented',
  '.note-tags',
  '.settings-layer',
  '.profile-editor-layer',
  '[role="dialog"]',
  '[data-swipe-ignore]',
].join(',')

function resistEdge(distance: number) {
  return EDGE_RESISTANCE_PX * (1 - Math.exp(-distance / EDGE_RESISTANCE_PX))
}

function recentVelocity(samples: GestureState['samples'], x: number, time: number) {
  const recent = [...samples, { x, time }].filter((sample) => time - sample.time <= 90)
  const first = recent[0]
  const last = recent.at(-1)
  const previous = samples.at(-1)
  if (!first || !last || !previous || last.time - first.time < 8 || time - previous.time > 80) return 0
  return (last.x - first.x) / (last.time - first.time)
}

function settleDuration(distance: number, width: number, velocity: number) {
  const distanceRatio = Math.min(1, distance / Math.max(1, width))
  const velocityDiscount = Math.min(2, Math.abs(velocity)) * 18
  return Math.round(Math.max(150, Math.min(245, 160 + Math.sqrt(distanceRatio) * 82 - velocityDiscount)))
}

function easeOutCubic(progress: number) {
  return 1 - Math.pow(1 - progress, 3)
}

export function SwipePager({
  activeTab,
  tabs,
  disabled = false,
  reducedMotion,
  navigationMotion,
  navigationRequest,
  renderPage,
  onCommit,
  onInteractionChange,
}: SwipePagerProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef(new Map<Tab, HTMLDivElement>())
  const gestureRef = useRef<GestureState | null>(null)
  const settleRef = useRef<SettleState | null>(null)
  const generationRef = useRef(0)
  const suppressClickUntilRef = useRef(0)

  const activeIndex = tabs.indexOf(activeTab)

  const invalidateSettle = () => {
    generationRef.current += 1
    const settle = settleRef.current
    if (settle) window.cancelAnimationFrame(settle.frameId)
    settleRef.current = null
  }

  const resetPageStyles = () => {
    for (const page of pageRefs.current.values()) {
      page.style.removeProperty('transform')
      page.style.removeProperty('transition')
      page.style.removeProperty('will-change')
    }
    rootRef.current?.classList.remove('swipe-dragging', 'swipe-settling')
  }

  const setDirectMotionStyles = () => {
    for (const page of pageRefs.current.values()) {
      page.style.transition = 'none'
      page.style.willChange = 'transform'
    }
  }

  const positionPages = (basisTab: Tab, offset: number, width: number, scrollY: number) => {
    const basisIndex = tabs.indexOf(basisTab)
    if (basisIndex < 0) return
    tabs.forEach((tab, index) => {
      const page = pageRefs.current.get(tab)
      if (!page) return
      const x = offset + (index - basisIndex) * width
      const previewY = Number.isFinite(window.scrollY) ? window.scrollY : scrollY
      const y = tab === activeTab ? 0 : previewY
      page.style.transform = `translate3d(${x}px, ${y}px, 0)`
    })
  }

  const finishAtTab = (tab: Tab) => {
    invalidateSettle()
    gestureRef.current = null
    const root = rootRef.current
    root?.classList.remove('swipe-dragging')

    if (tab === activeTab) {
      resetPageStyles()
    } else {
      // Keep the completed frame in place until React swaps the active page.
      root?.classList.add('swipe-settling')
      onCommit(tab)
    }
    onInteractionChange?.(false)
  }

  const startSettle = ({
    basisTab,
    targetTab,
    fromOffset,
    targetOffset,
    width,
    scrollY,
    velocity,
  }: ResumeSettleState & { velocity: number }) => {
    invalidateSettle()
    gestureRef.current = null
    const root = rootRef.current
    if (!root) return

    root.classList.remove('swipe-dragging')
    root.classList.add('swipe-settling')
    setDirectMotionStyles()
    positionPages(basisTab, fromOffset, width, scrollY)
    onInteractionChange?.(true)

    const distance = Math.abs(targetOffset - fromOffset)
    if (reducedMotion || distance < 0.5) {
      positionPages(basisTab, targetOffset, width, scrollY)
      finishAtTab(targetTab)
      return
    }

    const generation = ++generationRef.current
    const settle: SettleState = {
      generation,
      basisTab,
      targetTab,
      fromOffset,
      targetOffset,
      offset: fromOffset,
      width,
      scrollY,
      startedAt: performance.now(),
      duration: settleDuration(distance, width, velocity),
      frameId: 0,
    }
    settleRef.current = settle

    const animate = (now: number) => {
      const current = settleRef.current
      if (!current || current.generation !== generation) return
      const progress = Math.min(1, (now - current.startedAt) / current.duration)
      const eased = easeOutCubic(progress)
      current.offset = current.fromOffset + (current.targetOffset - current.fromOffset) * eased
      positionPages(current.basisTab, current.offset, current.width, current.scrollY)

      if (progress < 1) {
        current.frameId = window.requestAnimationFrame(animate)
        return
      }
      current.offset = current.targetOffset
      positionPages(current.basisTab, current.targetOffset, current.width, current.scrollY)
      finishAtTab(current.targetTab)
    }

    settle.frameId = window.requestAnimationFrame(animate)
  }

  const releaseCapture = (root: HTMLDivElement, pointerId: number) => {
    if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId)
  }

  const resumeInterruptedSettle = (gesture: GestureState, root: HTMLDivElement) => {
    gestureRef.current = null
    releaseCapture(root, gesture.pointerId)
    const resume = gesture.resume
    if (!resume) return
    startSettle({ ...resume, velocity: 0 })
  }

  useLayoutEffect(() => {
    const root = rootRef.current
    const gesture = gestureRef.current
    gestureRef.current = null
    if (root && gesture) releaseCapture(root, gesture.pointerId)
    generationRef.current += 1
    const settle = settleRef.current
    if (settle) window.cancelAnimationFrame(settle.frameId)
    settleRef.current = null
    for (const page of pageRefs.current.values()) {
      page.style.removeProperty('transform')
      page.style.removeProperty('transition')
      page.style.removeProperty('will-change')
    }
    root?.classList.remove('swipe-dragging', 'swipe-settling')
    onInteractionChange?.(false)
  }, [activeTab, disabled, navigationRequest, onInteractionChange, reducedMotion])

  useLayoutEffect(() => () => {
    const gesture = gestureRef.current
    gestureRef.current = null
    if (gesture && rootRef.current) releaseCapture(rootRef.current, gesture.pointerId)
    invalidateSettle()
    onInteractionChange?.(false)
  }, [onInteractionChange])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || gestureRef.current || event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return
    const target = event.target
    if (target instanceof Element && target.closest(SWIPE_IGNORE_SELECTOR)) return

    const viewportWidth = window.visualViewport?.width ?? window.innerWidth
    if (event.clientX <= SYSTEM_EDGE_PX || event.clientX >= viewportWidth - SYSTEM_EDGE_PX) return

    const root = event.currentTarget
    const activeSettle = settleRef.current
    if (root.classList.contains('swipe-settling') && !activeSettle) return
    const width = activeSettle?.width ?? root.getBoundingClientRect().width
    if (width <= 0) return

    if (activeSettle) {
      const oldBasisIndex = tabs.indexOf(activeSettle.basisTab)
      const newBasisIndex = tabs.indexOf(activeSettle.targetTab)
      const newOffset = activeSettle.offset + (newBasisIndex - oldBasisIndex) * width
      const resume: ResumeSettleState = {
        basisTab: activeSettle.basisTab,
        targetTab: activeSettle.targetTab,
        fromOffset: activeSettle.offset,
        targetOffset: activeSettle.targetOffset,
        width,
        scrollY: activeSettle.scrollY,
      }

      invalidateSettle()
      root.classList.remove('swipe-settling')
      setDirectMotionStyles()
      positionPages(activeSettle.targetTab, newOffset, width, activeSettle.scrollY)
      gestureRef.current = {
        pointerId: event.pointerId,
        basisTab: activeSettle.targetTab,
        startX: event.clientX,
        startY: event.clientY,
        startOffset: newOffset,
        offset: newOffset,
        width,
        scrollY: activeSettle.scrollY,
        intent: 'pending',
        takeover: true,
        userDelta: 0,
        samples: [{ x: event.clientX, time: event.timeStamp }],
        resume,
      }
      if (event.pointerType !== 'touch') root.setPointerCapture(event.pointerId)
      suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESSION_MS
      return
    }

    gestureRef.current = {
      pointerId: event.pointerId,
      basisTab: activeTab,
      startX: event.clientX,
      startY: event.clientY,
      startOffset: 0,
      offset: 0,
      width,
      scrollY: window.scrollY,
      intent: 'pending',
      takeover: false,
      userDelta: 0,
      samples: [{ x: event.clientX, time: event.timeStamp }],
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return

    const deltaX = event.clientX - gesture.startX
    const deltaY = event.clientY - gesture.startY
    if (gesture.intent === 'pending') {
      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < INTENT_THRESHOLD_PX) return
      if (Math.abs(deltaY) >= Math.abs(deltaX)) {
        if (gesture.resume) resumeInterruptedSettle(gesture, event.currentTarget)
        else gestureRef.current = null
        return
      }

      gesture.intent = 'horizontal'
      gesture.resume = undefined
      event.currentTarget.classList.add('swipe-dragging')
      setDirectMotionStyles()
      if (event.pointerType !== 'touch' && !event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onInteractionChange?.(true)
    }

    event.preventDefault()
    const basisIndex = tabs.indexOf(gesture.basisTab)
    const rawOffset = gesture.startOffset + deltaX
    let offset = Math.max(-gesture.width, Math.min(gesture.width, rawOffset))
    if (rawOffset > 0 && basisIndex <= 0) offset = resistEdge(rawOffset)
    if (rawOffset < 0 && basisIndex >= tabs.length - 1) offset = -resistEdge(-rawOffset)
    gesture.offset = offset
    gesture.userDelta = deltaX

    const now = event.timeStamp
    gesture.samples.push({ x: event.clientX, time: now })
    gesture.samples = gesture.samples.filter((sample) => now - sample.time <= 100)
    positionPages(gesture.basisTab, offset, gesture.width, gesture.scrollY)
  }

  const finishPointer = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    if (gesture.intent !== 'horizontal') {
      if (gesture.resume) resumeInterruptedSettle(gesture, event.currentTarget)
      else gestureRef.current = null
      return
    }

    event.preventDefault()
    suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESSION_MS
    const velocity = cancelled ? 0 : recentVelocity(gesture.samples, event.clientX, event.timeStamp)
    const projectedOffset = gesture.offset + velocity * PROJECTION_TIME_MS
    const crossedDistance = Math.abs(gesture.offset) >= gesture.width * COMMIT_DISTANCE_RATIO
    const flicked = Math.abs(velocity) >= COMMIT_VELOCITY_PX_MS
    const distanceKeepsDirection = crossedDistance && Math.sign(projectedOffset) === Math.sign(gesture.offset)
    const velocityKeepsDirection = flicked
      && Math.sign(projectedOffset) === Math.sign(velocity)
      && (!crossedDistance || Math.sign(velocity) === Math.sign(gesture.offset))
    let commitDirection = cancelled
      ? 0
      : distanceKeepsDirection ? Math.sign(gesture.offset) : velocityKeepsDirection ? Math.sign(velocity) : 0
    const takeoverStartDirection = Math.sign(gesture.startOffset)
    const projectedUserDelta = gesture.userDelta + velocity * PROJECTION_TIME_MS
    const takeoverMovesTowardCenter = gesture.takeover
      && takeoverStartDirection !== 0
      && projectedUserDelta * takeoverStartDirection < 0
      && Math.sign(projectedOffset) === takeoverStartDirection
    if (takeoverMovesTowardCenter) commitDirection = 0
    const basisIndex = tabs.indexOf(gesture.basisTab)
    const targetIndex = basisIndex - commitDirection
    const targetTab = tabs[targetIndex] ?? gesture.basisTab
    const targetOffset = targetTab === gesture.basisTab ? 0 : commitDirection * gesture.width

    gestureRef.current = null
    releaseCapture(event.currentTarget, gesture.pointerId)
    startSettle({
      basisTab: gesture.basisTab,
      targetTab,
      fromOffset: gesture.offset,
      targetOffset,
      width: gesture.width,
      scrollY: gesture.scrollY,
      velocity,
    })
  }

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (
      performance.now() < suppressClickUntilRef.current
      || gestureRef.current?.intent === 'horizontal'
      || rootRef.current?.classList.contains('swipe-settling')
    ) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return (
    <div
      ref={rootRef}
      className="page-container swipe-pager"
      data-navigation-motion={navigationMotion}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishPointer(event, false)}
      onPointerCancel={(event) => finishPointer(event, true)}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) finishPointer(event, true)
      }}
      onClickCapture={handleClickCapture}
    >
      {tabs.map((tab) => {
        const index = tabs.indexOf(tab)
        const role = index < activeIndex ? 'previous' : index > activeIndex ? 'next' : 'current'
        const interactive = role === 'current'
        return (
          <div
            key={tab}
            ref={(node) => {
              if (node) pageRefs.current.set(tab, node)
              else pageRefs.current.delete(tab)
            }}
            className={`swipe-page swipe-page-${role}${interactive ? '' : ' swipe-page-preview'}`}
            inert={interactive ? undefined : true}
            aria-hidden={interactive ? undefined : true}
          >
            {renderPage(tab, interactive)}
          </div>
        )
      })}
    </div>
  )
}

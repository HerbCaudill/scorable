import { useEffect, useRef, useState } from "react"
import { registerSW } from "virtual:pwa-register"
import { IconRefresh } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { updateHolds } from "./updateHolds"
import { updateTiming } from "./updateTiming"

/**
 * Install app updates at moments nobody can notice: while the page is hidden, or as it starts or
 * returns after a long absence and before any input. Each window saves its committed games first and
 * reloads only when no move or entry in progress, and no update hold, would be lost. An update that
 * finds no such moment for a long time gets a quiet button.
 */
export function UpdateNotice({ beforeReload }: Props) {
  const [offered, setOffered] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState<string>()
  const state = useRef<UpdateState>({
    activated: false,
    requested: false,
    manual: false,
    watched: new Set(),
    lastCheck: 0,
    freshUntil: 0,
  })
  const events = useRef<UpdateEvents>(undefined)
  const save = useRef(beforeReload)
  useEffect(() => {
    save.current = beforeReload
  }, [beforeReload])

  useEffect(() => {
    const current = state.current
    // Strict Mode repeats effects; registration and its callbacks must stay singular.
    if (current.activate) return
    current.save = () => save.current()
    current.lastCheck = Date.now()
    // A cold start, such as iOS relaunching an evicted app, is as unnoticeable as a return, unless
    // someone already touched the page before it mounted.
    if (!navigator.userActivation?.hasBeenActive)
      current.freshUntil = Date.now() + updateTiming.returnGrace

    /** A new worker is waiting to take over. */
    const found = () => {
      if (current.pendingSince !== undefined) return
      current.pendingSince = Date.now()
      events.current?.ready()
    }

    /** The new worker took over, whichever window activated it. */
    const activated = () => {
      if (current.activated) return
      current.activated = true
      current.pendingSince ??= Date.now()
      events.current?.activated()
    }

    /** Follow a new worker through its lifecycle. */
    const watch = (
      /** A worker that replaces the active one. */
      worker: ServiceWorker | null,
    ) => {
      if (!worker || current.watched.has(worker)) return
      current.watched.add(worker)
      const changed = () => {
        if (worker.state === "installed") found()
        if (worker.state === "activated") activated()
        if (worker.state === "activated" || worker.state === "redundant")
          worker.removeEventListener("statechange", changed)
      }
      worker.addEventListener("statechange", changed)
      changed()
    }

    // Workbox reports a waiting worker only after a short delay, and activation only to windows it
    // already told and that had a controller. A window opened before any worker controlled it, or one
    // whose update another window activated quickly, would never hear. The registration always tells.
    current.activate = registerSW({
      // Without this, vite-plugin-pwa reloads every window it told about the update as soon as the
      // new worker takes control, whatever the window is doing. Each window reloads itself instead.
      onNeedReload: () => {},
      onRegisteredSW: (_url, registration) => {
        current.registration = registration
        if (!registration) return
        const watchUpdates = () => {
          // A first visit's worker is not an update.
          if (!registration.active) return
          // Another window may have activated a newer worker while this one was still loading.
          if (window.pageController && registration.active !== window.pageController) activated()
          watch(registration.waiting)
          watch(registration.installing)
        }
        watchUpdates()
        registration.addEventListener("updatefound", watchUpdates)
      },
    })
  }, [])

  useEffect(() => {
    const current = state.current
    let retry: ReturnType<typeof setTimeout> | undefined

    /** Ask the browser to fetch the worker script; otherwise it checks only when a page loads. */
    const check = () => {
      current.lastCheck = Date.now()
      current.registration?.update().catch(() => {})
    }

    /** Hidden pages, and fresh starts or returns before any input, can reload unnoticed. */
    const unnoticed = () => document.visibilityState === "hidden" || Date.now() < current.freshUntil

    /** Apply a waiting update now if this is a quiet moment and nothing unsaved would be lost. */
    const installQuietly = () => {
      if (current.pendingSince === undefined || current.manual || !unnoticed()) return true
      if (blocker()) return false
      // A move started while saving, or a failure, waits for the next quiet moment; a long wait
      // still reaches the button.
      install(current).then(
        blocked => {
          if (blocked) current.requested = false
        },
        () => {
          current.requested = false
        },
      )
      return true
    }

    /** Keep retrying while hidden, since entries often finish just after the page hides. */
    const installWhileHidden = (attempt = 0) => {
      clearTimeout(retry)
      if (installQuietly() || attempt >= hiddenRetries) return
      retry = setTimeout(() => {
        if (document.visibilityState === "hidden") installWhileHidden(attempt + 1)
      }, updateTiming.hiddenRetry)
    }

    /** Offer the button once an update has waited too long for a quiet moment. */
    const offerIfOverdue = () => {
      if (
        current.pendingSince !== undefined &&
        Date.now() - current.pendingSince >= updateTiming.offerAfter
      )
        setOffered(true)
    }

    /** Leaving the app is the main quiet moment. */
    const hidden = () => {
      current.hiddenAt = Date.now()
      current.freshUntil = 0
      installWhileHidden()
    }
    /** Returning checks for updates, and after a long absence opens a quiet moment. */
    const visibility = () => {
      if (document.visibilityState === "hidden") return hidden()
      clearTimeout(retry)
      const away = Date.now() - (current.hiddenAt ?? Date.now())
      if (away >= updateTiming.longAbsence)
        current.freshUntil = Date.now() + updateTiming.returnGrace
      check()
      installQuietly()
      offerIfOverdue()
    }
    /** Once someone touches the app, a reload would interrupt them. */
    const input = () => {
      current.freshUntil = 0
    }
    const tick = setInterval(() => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - current.lastCheck >= updateTiming.checkEvery) check()
      offerIfOverdue()
    }, tickEvery)

    events.current = {
      ready: () => installWhileHidden(),
      activated: () => {
        if (current.manual) {
          current.manual = false
          reload(current).then(
            blocked => {
              if (!blocked) return
              setUpdating(false)
              setError(blocked)
            },
            () => {
              setUpdating(false)
              setError(failed)
            },
          )
        } else if (current.requested && !blocker())
          reload(current).then(
            blocked => {
              if (blocked) installWhileHidden()
            },
            // A failed save keeps this window open; the next quiet moment tries again.
            () => {},
          )
        // Saving may still be finishing, here or in the window that activated the worker.
        else installWhileHidden()
        current.requested = false
      },
    }
    document.addEventListener("visibilitychange", visibility)
    window.addEventListener("pagehide", hidden)
    for (const type of inputEvents) window.addEventListener(type, input, { capture: true })
    return () => {
      events.current = undefined
      clearTimeout(retry)
      clearInterval(tick)
      document.removeEventListener("visibilitychange", visibility)
      window.removeEventListener("pagehide", hidden)
      for (const type of inputEvents) window.removeEventListener(type, input, { capture: true })
    }
  }, [])

  /** Install on request from the fallback button, explaining what blocks it. */
  const installNow = async () => {
    const current = state.current
    if (current.manual) return
    setError(undefined)
    const blocked = blocker()
    if (blocked) {
      setError(blocked)
      return
    }
    current.manual = !current.activated
    setUpdating(true)
    try {
      const stillBlocked = await install(current)
      if (!stillBlocked) return
      setError(stillBlocked)
    } catch {
      setError(failed)
    }
    current.manual = false
    current.requested = false
    setUpdating(false)
  }

  return offered ? (
    <aside
      aria-label="App update"
      className="bg-background fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-75 max-w-[calc(100vw-2rem)] rounded-lg border border-neutral-300 p-3 text-sm shadow-lg"
    >
      <div className="flex items-center gap-3">
        <p role="status">An update is ready.</p>
        <Button size="sm" disabled={updating} onClick={() => void installNow()}>
          <IconRefresh aria-hidden="true" size={16} />
          {updating ? "Updating…" : "Update now"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive mt-2 max-w-72">
          {error}
        </p>
      )}
    </aside>
  ) : null
}

/**
 * Save committed games, then activate the downloaded worker, or reload if another window already did.
 * Returns what blocks it if a move or hold appeared while saving.
 */
async function install(
  /** This window's update state. */
  current: UpdateState,
) {
  if (current.activated) return reload(current)
  await current.save?.()
  const blocked = blocker()
  if (blocked) return blocked
  current.requested = true
  await current.activate?.()
}

/** Save committed games, then reload unless a move or hold appeared meanwhile, which it returns. */
async function reload(
  /** This window's update state. */
  current: UpdateState,
) {
  await current.save?.()
  const blocked = blocker()
  if (blocked) return blocked
  location.reload()
}

/** What a reload now would lose, from update holds or the leave guards of moves and entries in progress. */
function blocker() {
  const [hold] = updateHolds
  if (hold) return hold.message
  const leaving = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented ? finishFirst : undefined
}

const hiddenRetries = 30
const tickEvery = 60_000
const finishFirst = "Finish or cancel your changes, then try again."
const failed = "Could not install the update. Try again."
const inputEvents = ["pointerdown", "keydown", "touchstart", "wheel"] as const

type UpdateState = {
  /** Send the waiting worker its skip-waiting message. */
  activate?: (reloadPage?: boolean) => Promise<void>
  /** Finish writing committed games to IndexedDB. */
  save?: () => Promise<void>
  /** The registration whose worker script is checked for changes. */
  registration?: ServiceWorkerRegistration
  /** New workers whose progress this window follows. */
  watched: Set<ServiceWorker>
  /** When this window first learned of the update. */
  pendingSince?: number
  /** Whether the new worker already controls this window, so only a reload remains. */
  activated: boolean
  /** Whether this window activated the worker at a moment it chose. */
  requested: boolean
  /** Whether the fallback button is activating the worker. */
  manual: boolean
  /** When the update was last checked for. */
  lastCheck: number
  /** When the page was last hidden. */
  hiddenAt?: number
  /** Until when a start or return counts as unnoticed; input ends it early. */
  freshUntil: number
}

type UpdateEvents = {
  /** A new worker is waiting. */
  ready: () => void
  /** A new worker took control of this window. */
  activated: () => void
}

declare global {
  interface Window {
    /** The service worker that served this page, recorded in index.html before the app loads. */
    pageController?: ServiceWorker | null
  }
}

type Props = {
  /** Finish writing committed games to IndexedDB before activating an update and before reloading. */
  beforeReload: () => Promise<void>
}

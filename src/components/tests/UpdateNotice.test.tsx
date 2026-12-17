// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest"
import { StrictMode } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { RegisterSWOptions } from "vite-plugin-pwa/types"

vi.mock("virtual:pwa-register", () => ({ registerSW }))
import { UpdateNotice } from "../UpdateNotice"
import { updateTiming } from "../updateTiming"

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("location", { reload: vi.fn() })
  save.mockReset().mockResolvedValue(undefined)
  update.mockReset().mockResolvedValue(undefined)
  check.mockReset().mockResolvedValue(undefined)
  registerSW.mockReset().mockImplementation((next: RegisterSWOptions) => {
    options = next
    next.onRegisteredSW?.("/sw.js", { update: check } as unknown as ServiceWorkerRegistration)
    return update
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, "visibilityState")
  Reflect.deleteProperty(document, "hidden")
})

it("registers the worker once under Strict Mode", () => {
  render(
    <StrictMode>
      <UpdateNotice beforeReload={save} />
    </StrictMode>,
  )
  expect(registerSW).toHaveBeenCalledOnce()
})

it("checks for a new version on return to the foreground and while open", () => {
  renderNotice()
  expect(check).not.toHaveBeenCalled()
  hide()
  show()
  expect(check).toHaveBeenCalledOnce()
  act(() => vi.advanceTimersByTime(updateTiming.checkEvery))
  expect(check).toHaveBeenCalledTimes(2)
})

it("installs a waiting update silently once the page is hidden, saving games first", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  expect(screen.queryByRole("complementary", { name: "App update" })).not.toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
  await act(async () => hide())
  expect(save).toHaveBeenCalledOnce()
  expect(update).toHaveBeenCalledOnce()
  await act(async () => options.onNeedReload?.())
  expect(save).toHaveBeenCalledTimes(2)
  expect(location.reload).toHaveBeenCalledOnce()
})

it("waits while an unfinished move would be lost, then installs while still hidden", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  const guard = (event: Event) => event.preventDefault()
  window.addEventListener("beforeunload", guard)
  try {
    await act(async () => hide())
    expect(update).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener("beforeunload", guard)
  }
  await act(async () => vi.advanceTimersByTime(updateTiming.hiddenRetry))
  expect(update).toHaveBeenCalledOnce()
})

it("keeps trying for an update found while hidden and saving", async () => {
  startInUse()
  hide()
  const guard = (event: Event) => event.preventDefault()
  window.addEventListener("beforeunload", guard)
  try {
    act(() => options.onNeedRefresh?.())
    expect(update).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener("beforeunload", guard)
  }
  await act(async () => vi.advanceTimersByTime(updateTiming.hiddenRetry))
  expect(update).toHaveBeenCalledOnce()
})

it("does not activate when a move appears while games are saving", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  const guard = (event: Event) => event.preventDefault()
  save.mockImplementationOnce(async () => window.addEventListener("beforeunload", guard))
  try {
    await act(async () => hide())
    expect(save).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener("beforeunload", guard)
  }
})

it("does not reload a hidden window when saving games fails", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  await act(async () => hide())
  save.mockRejectedValueOnce(new Error("Storage unavailable"))
  await act(async () => options.onNeedReload?.())
  expect(location.reload).not.toHaveBeenCalled()
})

it("installs on return after a long absence, before any input", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  // A frozen iPhone page runs no timers, so only its return can apply a blocked update.
  hideWhileSaving()
  freeze(updateTiming.longAbsence - 1)
  await act(async () => show())
  expect(update).not.toHaveBeenCalled()
  hideWhileSaving()
  freeze(updateTiming.longAbsence)
  await act(async () => show())
  expect(update).toHaveBeenCalledOnce()
})

it("installs an update found right after the app returns, until the first input", async () => {
  startInUse()
  hide()
  freeze(updateTiming.longAbsence)
  show()
  await act(async () => options.onNeedRefresh?.())
  expect(update).toHaveBeenCalledOnce()
})

it("does not interrupt input after a long absence", async () => {
  startInUse()
  hide()
  freeze(updateTiming.longAbsence)
  show()
  fireEvent.keyDown(window, { key: "a" })
  await act(async () => options.onNeedRefresh?.())
  expect(update).not.toHaveBeenCalled()
})

it("installs a waiting update as the app starts, before any input", async () => {
  renderNotice()
  await act(async () => options.onNeedRefresh?.())
  expect(update).toHaveBeenCalledOnce()
})

it("leaves this window open when another window activates an update", async () => {
  startInUse()
  await act(async () => options.onNeedReload?.())
  expect(update).not.toHaveBeenCalled()
  expect(location.reload).not.toHaveBeenCalled()
  await act(async () => hide())
  expect(save).toHaveBeenCalledOnce()
  expect(location.reload).toHaveBeenCalledOnce()
})

it("offers the update button after a long wait in the foreground", async () => {
  startInUse()
  act(() => options.onNeedRefresh?.())
  act(() => vi.advanceTimersByTime(updateTiming.offerAfter - 1))
  expect(screen.queryByRole("button", { name: "Update now" })).not.toBeInTheDocument()
  act(() => vi.advanceTimersByTime(updateTiming.checkEvery))
  expect(screen.getByRole("status")).toHaveTextContent("An update is ready.")
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(save).toHaveBeenCalledOnce()
  expect(update).toHaveBeenCalledOnce()
  expect(screen.getByRole("button", { name: "Updating…" })).toBeDisabled()
  await act(async () => options.onNeedReload?.())
  expect(save).toHaveBeenCalledTimes(2)
  expect(location.reload).toHaveBeenCalledOnce()
})

it("keeps an unfinished move open until its leave guard clears", async () => {
  offerUpdate()
  const guard = (event: Event) => event.preventDefault()
  window.addEventListener("beforeunload", guard)
  try {
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
    expect(update).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Finish or cancel your changes, then try again.",
    )
  } finally {
    window.removeEventListener("beforeunload", guard)
  }
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(update).toHaveBeenCalledOnce()
})

it("keeps a new unfinished move open if it appears while the worker activates", async () => {
  offerUpdate()
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  const guard = (event: Event) => event.preventDefault()
  window.addEventListener("beforeunload", guard)
  try {
    await act(async () => options.onNeedReload?.())
    expect(location.reload).not.toHaveBeenCalled()
    expect(screen.getByRole("alert")).toHaveTextContent("Finish or cancel your changes")
  } finally {
    window.removeEventListener("beforeunload", guard)
  }
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(location.reload).toHaveBeenCalledOnce()
  expect(update).toHaveBeenCalledOnce()
})

it("offers a retry when activating the update fails", async () => {
  update.mockRejectedValueOnce(new Error("Update unavailable"))
  offerUpdate()
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(screen.getByRole("alert")).toHaveTextContent("Could not install the update. Try again.")
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(update).toHaveBeenCalledTimes(2)
})

it("keeps the app open and offers a retry when saving games fails", async () => {
  save.mockRejectedValueOnce(new Error("Storage unavailable"))
  offerUpdate()
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(update).not.toHaveBeenCalled()
  expect(location.reload).not.toHaveBeenCalled()
  expect(screen.getByRole("alert")).toHaveTextContent("Could not install the update. Try again.")
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Update now" })))
  expect(update).toHaveBeenCalledOnce()
})

// HELPERS

/** Render the notice with a mocked save of committed game changes. */
function renderNotice() {
  render(<UpdateNotice beforeReload={save} />)
}

/** Render the notice as an app that someone has already started using. */
function startInUse() {
  renderNotice()
  fireEvent.pointerDown(window)
}

/** Reach the fallback button for an update that never found a quiet moment. */
function offerUpdate() {
  startInUse()
  act(() => options.onNeedRefresh?.())
  act(() => vi.advanceTimersByTime(updateTiming.offerAfter + updateTiming.checkEvery))
}

/** Background the page, as a browser that keeps running it would. */
function hide() {
  setVisibility("hidden")
  document.dispatchEvent(new Event("visibilitychange"))
}

/** Background the page while a move is still unfinished. */
function hideWhileSaving() {
  const guard = (event: Event) => event.preventDefault()
  window.addEventListener("beforeunload", guard)
  hide()
  window.removeEventListener("beforeunload", guard)
}

/** Let wall-clock time pass without running timers, as on a frozen page. */
function freeze(
  /** Milliseconds that pass. */
  duration: number,
) {
  vi.setSystemTime(Date.now() + duration)
}

/** Bring the page back to the foreground. */
function show() {
  setVisibility("visible")
  document.dispatchEvent(new Event("visibilitychange"))
}

/** Override the document's reported visibility. */
function setVisibility(
  /** Visibility to report. */
  state: DocumentVisibilityState,
) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state })
  Object.defineProperty(document, "hidden", { configurable: true, value: state === "hidden" })
}

// MOCKS

const { registerSW, update, check, save } = vi.hoisted(() => ({
  registerSW: vi.fn(),
  update: vi.fn(),
  check: vi.fn(),
  save: vi.fn(),
}))

let options: RegisterSWOptions

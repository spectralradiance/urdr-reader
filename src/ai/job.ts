interface Running {
  doing?: string
  error?: string
}

/**
 * Something a model takes a while over. One at a time, and kept outside the page that shows it, so
 * that it goes on while the user looks at something else.
 */
export class Job<S extends Running> {
  protected state: S
  private readonly empty: S
  private readonly listeners = new Set<() => void>()
  private stopping: AbortController | undefined

  constructor(empty: S) {
    this.state = this.empty = empty
  }

  readonly now = () => this.state
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  protected set(patch: Partial<S>) {
    this.put({ ...this.state, ...patch })
  }
  private put(state: S) {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  stop = () => this.stopping?.abort()
  clear = () => {
    this.stop()
    this.put(this.empty)
  }

  protected async run(begin: Partial<S>, work: (signal: AbortSignal) => Promise<void>) {
    if (this.state.doing) return
    const stopping = (this.stopping = new AbortController())
    this.put({ ...this.empty, ...begin })
    try {
      await work(stopping.signal)
    } catch (e) {
      if (!stopping.signal.aborted)
        this.set({ error: e instanceof Error ? e.message : String(e) } as Partial<S>)
    } finally {
      // Cleared and begun anew, it's another's by now.
      if (this.stopping === stopping) this.set({ doing: undefined } as Partial<S>)
    }
  }
}

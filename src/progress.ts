/** Progress and status lines on stderr. Animates only when stderr is a terminal. */
export interface Reporter {
  /** A status line (always printed). */
  step(message: string): void
  /** Byte progress for one file; redraws in place on a terminal, prints quarter marks otherwise. */
  bytes(label: string, done: number, total: number): void
  /** Ends a progress line. */
  done(): void
}

/** Decimal units (1 MB = 1,000,000 bytes), as file sizes are usually quoted. */
export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`
  if (n < 1e6) return `${(n / 1e3).toFixed(1)} kB`
  if (n < 1e9) return `${(n / 1e6).toFixed(1)} MB`
  return `${(n / 1e9).toFixed(2)} GB`
}

export function stderrReporter(stream: NodeJS.WriteStream = process.stderr): Reporter {
  const tty = Boolean(stream.isTTY)
  let open = false
  let lastQuarter = -1
  return {
    step(message) {
      if (open) {
        stream.write('\n')
        open = false
      }
      lastQuarter = -1
      stream.write(`${message}\n`)
    },
    bytes(label, done, total) {
      const pct = total > 0 ? Math.floor((done / total) * 100) : 100
      if (tty) {
        stream.write(`\r  ${label}: ${formatBytes(done)} of ${formatBytes(total)} (${pct}%)\u001b[K`)
        open = true
        return
      }
      const quarter = Math.floor(pct / 25)
      if (quarter !== lastQuarter) {
        lastQuarter = quarter
        stream.write(`  ${label}: ${pct}%\n`)
      }
    },
    done() {
      if (open) stream.write('\n')
      open = false
      lastQuarter = -1
    },
  }
}

/** Silent reporter for library callers that do not want output. */
export const silentReporter: Reporter = { step() {}, bytes() {}, done() {} }

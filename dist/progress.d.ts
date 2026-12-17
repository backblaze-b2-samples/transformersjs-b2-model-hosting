/** Progress and status lines on stderr. Animates only when stderr is a terminal. */
export interface Reporter {
    /** A status line (always printed). */
    step(message: string): void;
    /** Byte progress for one file; redraws in place on a terminal, prints quarter marks otherwise. */
    bytes(label: string, done: number, total: number): void;
    /** Ends a progress line. */
    done(): void;
}
/** Decimal units (1 MB = 1,000,000 bytes), as file sizes are usually quoted. */
export declare function formatBytes(n: number): string;
export declare function stderrReporter(stream?: NodeJS.WriteStream): Reporter;
/** Silent reporter for library callers that do not want output. */
export declare const silentReporter: Reporter;

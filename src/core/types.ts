/** A file that was actually read during the scan (path is relative to the project root). */
export interface ScannedFile { path: string; size: number }

/** A folder we deliberately did NOT walk into (node_modules, .git, ...). Size is a sampled estimate. */
export interface SkippedDir {
  path: string
  size: number
  files: number
  /** true when the whole folder was measured; false when the probe hit its budget (size is a lower bound). */
  exact: boolean
}

export interface ScanResult {
  rootName: string
  files: ScannedFile[]
  skipped: SkippedDir[]
  errors: string[]
}

export interface ScanProgress { files: number; bytes: number; current: string }

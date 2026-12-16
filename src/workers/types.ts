import { fileMapSource, handleSource, type ZipSource } from '../core'

/** How a worker reaches the user's files. Handles and File objects are both structured-cloneable. */
export type SourceRef =
  | { kind: 'handle'; handle: FileSystemDirectoryHandle }
  | { kind: 'files'; files: Map<string, File> }

export const toZipSource = (s: SourceRef): ZipSource => (s.kind === 'handle' ? handleSource(s.handle) : fileMapSource(s.files))

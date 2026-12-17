import type { ProjectIndex } from './detect'

export interface Preset {
  id: string
  name: string
  description: string
  patterns: string[]
  /** true when the project looks like this type. Only filenames are inspected, never file contents. */
  detect: (ix: ProjectIndex) => boolean
}

/** Always-on clutter: OS files, editor folders, logs, coverage. */
export const JUNK_PATTERNS = [
  '.DS_Store', 'Thumbs.db', 'desktop.ini', '*.log', '*.swp', '*.tmp',
  '.idea/', '.vscode/', 'coverage/', '.nyc_output/',
]

/** Lock files are large and carry little meaning for an AI. Optional toggle. */
export const LOCK_PATTERNS = [
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'composer.lock', 'Cargo.lock',
  'poetry.lock', 'Pipfile.lock', 'go.sum', 'Gemfile.lock', 'pubspec.lock', 'Podfile.lock', 'packages.lock.json',
]

/** Uploads and database files can contain personal data rather than useful source. */
export const PRIVATE_DATA_PATTERNS = [
  'uploads/', '*.sql', '*.sql.gz', '*.dump', '*.dump.gz', '*.sqlite', '*.sqlite3', '*.db',
]

const hasNext = (ix: ProjectIndex) => ix.hasPrefix('next.config')
const hasNuxt = (ix: ProjectIndex) => ix.hasPrefix('nuxt.config')

export const PRESETS: Preset[] = [
  { id: 'vue', name: 'Vue', description: 'Build output and caches',
    patterns: ['dist/', '.vite/', '.cache/'],
    detect: (ix) => !hasNuxt(ix) && (ix.has('vue.config.js') || (ix.has('package.json') && ix.count('vue') > 0)) },
  { id: 'react', name: 'React', description: 'Build output and caches',
    patterns: ['build/', 'dist/', '.cache/'],
    detect: (ix) => !hasNext(ix) && ix.has('package.json') && ix.count('jsx') + ix.count('tsx') > 0 },
  { id: 'next', name: 'Next.js', description: '.next, static export, Vercel cache',
    patterns: ['.next/', 'out/', '.vercel/'], detect: hasNext },
  { id: 'nuxt', name: 'Nuxt', description: '.nuxt and .output',
    patterns: ['.nuxt/', '.output/', 'dist/'], detect: hasNuxt },
  { id: 'angular', name: 'Angular', description: 'dist and .angular cache',
    patterns: ['dist/', '.angular/', 'out-tsc/'], detect: (ix) => ix.has('angular.json') },
  { id: 'laravel', name: 'Laravel', description: 'vendor, logs, framework caches, built assets',
    patterns: ['vendor/', 'storage/logs/', 'storage/framework/cache/', 'storage/framework/sessions/',
      'storage/framework/views/', 'bootstrap/cache/', 'public/build/', 'public/hot'],
    detect: (ix) => ix.has('artisan') && ix.has('composer.json') },
  { id: 'python', name: 'Django / Python', description: 'virtualenvs, bytecode, tool caches, local database',
    patterns: ['venv/', '.venv/', '__pycache__/', '*.pyc', '.pytest_cache/', '.mypy_cache/', '.ruff_cache/',
      '.tox/', '*.egg-info/', 'staticfiles/', 'db.sqlite3'],
    detect: (ix) => ix.has('manage.py') ||
      (ix.count('py') >= 3 && (ix.has('requirements.txt') || ix.has('pyproject.toml') || ix.has('setup.py') || ix.has('Pipfile'))) },
  { id: 'flutter', name: 'Flutter', description: 'build, .dart_tool, platform build folders',
    patterns: ['build/', '.dart_tool/', '.pub-cache/', '.flutter-plugins', '.flutter-plugins-dependencies',
      'ios/Pods/', 'android/.gradle/', '*.iml'],
    detect: (ix) => ix.has('pubspec.yaml') },
  { id: 'node', name: 'Node / Express', description: 'dist, build, coverage, caches',
    patterns: ['dist/', 'build/', 'coverage/', '.cache/', '.turbo/', '*.tsbuildinfo'],
    detect: (ix) => ix.has('package.json') },
  { id: 'android', name: 'Android', description: 'build outputs, .gradle, APKs',
    patterns: ['build/', '.gradle/', '*.apk', '*.aab', 'local.properties', '*.iml', 'captures/'],
    detect: (ix) => ix.has('AndroidManifest.xml', 8) && (ix.hasPrefix('build.gradle', 8) || ix.hasPrefix('settings.gradle', 8)) },
  { id: 'ios', name: 'iOS', description: 'Pods, DerivedData, user state',
    patterns: ['Pods/', 'build/', 'DerivedData/', '*.xcuserstate', 'xcuserdata/', '*.ipa', '*.dSYM/'],
    detect: (ix) => ix.hasDirSuffix('.xcodeproj') || ix.hasDirSuffix('.xcworkspace') || ix.has('Podfile') || ix.has('Package.swift') },
  { id: 'dotnet', name: '.NET', description: 'bin, obj, packages, .vs',
    patterns: ['bin/', 'obj/', 'packages/', '.vs/', '*.user', 'TestResults/', '*.nupkg'],
    detect: (ix) => ix.hasSuffix('.csproj') || ix.hasSuffix('.fsproj') || ix.hasSuffix('.sln') },
  { id: 'go', name: 'Go', description: 'vendor, compiled binaries, test binaries',
    patterns: ['vendor/', 'bin/', '*.test', '*.out'], detect: (ix) => ix.has('go.mod') },
  { id: 'rust', name: 'Rust', description: 'target directory',
    patterns: ['target/'], detect: (ix) => ix.has('Cargo.toml') },
]

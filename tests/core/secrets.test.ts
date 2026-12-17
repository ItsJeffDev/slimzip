import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import {
  classifyFile, fileFinding, findMatches, isScannable, maskSecret, redactText, redactingSource, scanText, shannonEntropy,
  zipFiles, REDACTED, type ZipSource,
} from '../../src/core'

// Fake credentials assembled from pieces so no scanner flags this test file itself.
const AWS = 'AKIA' + 'IOSFODNN7EXAMPLE'
const GH = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
const STRIPE = 'sk_' + 'live_' + '4eC39HqLyjWDarjtT1zdp7dc'
const JWT = 'eyJhbGciOiJIUzI1NiJ9' + '.' + 'eyJzdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'
const PW = 'Zx9!kQ' + '2mPw7vL'

describe('entropy', () => {
  it('scores random strings above words', () => {
    expect(shannonEntropy('aaaaaaaa')).toBe(0)
    expect(shannonEntropy('Password')).toBeLessThan(3)
    expect(shannonEntropy('q8Zk2Lx9Vm4Tn7Pw1Rb5Yc3Hd6Jf0Gs')).toBeGreaterThan(4.5)
  })
})

describe('detectors: vendor patterns', () => {
  it.each([
    ['AWS access key ID', `key = "${AWS}"`],
    ['GitHub token', `GITHUB_TOKEN=${GH}`],
    ['Stripe secret key', `const k = '${STRIPE}'`],
    ['JSON Web Token', `Authorization: Bearer ${JWT}`],
    ['Private key', '-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY-----'],
  ])('finds %s', (label, text) => {
    expect(findMatches(text).map((m) => m.label)).toContain(label)
  })
  it('finds a password inside a database URL and redacts only the password', () => {
    const t = `DATABASE_URL=postgres://app:${PW}@db.internal:5432/main`
    expect(findMatches(t)[0].label).toBe('Database connection string')
    expect(redactText('config.ts', t).text).toBe(`DATABASE_URL=postgres://app:${REDACTED}@db.internal:5432/main`)
  })
  it('finds secret-looking assignments by name plus entropy', () => {
    expect(findMatches(`const apiKey = "${PW}"`).map((m) => m.ruleId)).toContain('secret-assignment')
    expect(findMatches(`password: "${PW}"`).length).toBe(1)
  })
  it('finds high-entropy quoted strings', () => {
    const t = `const blob = "q8Zk2Lx9Vm4Tn7Pw1Rb5Yc3Hd6Jf0GsAe"`
    expect(findMatches(t).map((m) => m.ruleId)).toContain('high-entropy')
  })
})

describe('detectors: false positives stay quiet', () => {
  it.each([
    'password: "your-password-here"', 'const password = process.env.DB_PASSWORD', 'token = "${GITHUB_TOKEN}"',
    'api_key: "<YOUR_API_KEY>"', 'password: "Password"', 'secret = config.secret.value', 'password: "xxxxxxxxxxxx"',
    'showLoginPassword: !showLoginPassword', 'password: showLoginPassword', 'password: config.password',
    'const sha = "da39a3ee5e6b4b0d3255bfef95601890afd80709"',               // git hash
    'integrity: "sha512-Zm9v1WgQ0lH5nXz2aKq8y7Rb3TcPdYw4Ue6JhNsFi1Mo9Lk0Av"', // npm integrity
    'const label = "ThisIsJustAVeryLongCamelCaseIdentifierName"',
    `password: "${REDACTED}"`,
  ])('ignores %s', (text) => {
    expect(findMatches(text)).toEqual([])
  })
  it('ignores minified bundles', () => {
    expect(scanText('app.js', 'var a="' + 'q8Zk2Lx9Vm4Tn7Pw1Rb5Yc3Hd6Jf0GsAe'.repeat(1000) + '";')).toEqual([])
  })
})

describe('scanText', () => {
  it('reports 1-based line numbers and masked previews, never the full secret', () => {
    const text = `line one\nline two\nconst k = "${AWS}"\n`
    const [f] = scanText('src/a.ts', text)
    expect(f.line).toBe(3)
    expect(f.kind).toBe('content')
    expect(JSON.stringify(f)).not.toContain(AWS)
    expect(f.preview).toBe('AKI\u2022\u2022\u2022\u2022 (20 chars)')
  })
  it('masks short values completely and private keys as a block', () => {
    expect(maskSecret('abc123')).toBe('\u2022\u2022\u2022\u2022')
    expect(maskSecret('whatever', 'private-key')).toBe('private key block')
  })
  it('never leaks a secret in any finding field', () => {
    const text = `A=${GH}\nDB=postgres://u:${PW}@h/d\nk=${STRIPE}`
    const dump = JSON.stringify(scanText('x.ts', text))
    for (const secret of [GH, PW, STRIPE]) expect(dump).not.toContain(secret)
  })
})

describe('file classification', () => {
  it('flags .env files and key files by name', () => {
    expect(classifyFile('.env')?.redact).toBe('env')
    expect(classifyFile('apps/api/.env.production')?.id).toBe('env-file')
    expect(classifyFile('config/prod.env')?.id).toBe('env-file')
    expect(classifyFile('home/.ssh/id_rsa')?.id).toBe('ssh-key-file')
    expect(classifyFile('certs/server.p12')?.id).toBe('key-file')
    expect(fileFinding('.env')?.severity).toBe('high')
  })
  it('does not flag templates or normal files', () => {
    for (const p of ['.env.example', '.env.sample', '.env.local.template', 'src/env.ts', 'README.md', 'dotenv.d.ts'])
      expect(classifyFile(p), p).toBeNull()
  })
  it('only scans text-like files', () => {
    expect(isScannable('src/a.ts')).toBe(true)
    expect(isScannable('Dockerfile')).toBe(true)
    for (const p of ['logo.png', 'dist/app.min.js', 'bundle.js.map', 'package-lock.json'.replace('.json', '.lock'), '.env']) expect(isScannable(p), p).toBe(false)
  })
})

describe('redaction', () => {
  it('replaces every value in an .env file but keeps the keys and comments', () => {
    const env = '# db\nPORT=3000\nexport API_KEY="abc"\nEMPTY=\r\n'
    const r = redactText('.env', env)
    expect(r.text).toBe(`# db\nPORT=${REDACTED}\nexport API_KEY=${REDACTED}\nEMPTY=\r\n`)
    expect(r.count).toBe(2)
  })
  it('is idempotent', () => {
    const once = redactText('a.ts', `const k = "${AWS}"; const g = "${GH}"`).text
    expect(once).toBe(`const k = "${REDACTED}"; const g = "${REDACTED}"`)
    expect(redactText('a.ts', once)).toEqual({ text: once, count: 0 })
    const env = redactText('.env', 'A=1').text
    expect(redactText('.env', env).count).toBe(0)
  })
  it('replaces a whole private key block', () => {
    const t = 'before\n-----BEGIN PRIVATE KEY-----\nABCDEF\nGHIJKL\n-----END PRIVATE KEY-----\nafter'
    expect(redactText('k.txt', t).text).toBe(`before\n${REDACTED}\nafter`)
  })
})

describe('redactingSource', () => {
  const enc = new TextEncoder()
  const base: ZipSource = {
    async open(path) {
      const body = path === 'secret.ts' ? `const k = "${AWS}"` : `const k = "${AWS}"`
      return { chunks: (async function* () { yield enc.encode(body) })() }
    },
  }
  it('redacts only the chosen files inside the zip', async () => {
    const out = await zipFiles(['secret.ts', 'other.ts'], redactingSource(base, new Set(['secret.ts'])))
    const buf = new Uint8Array(out.size); let o = 0
    for (const c of out.chunks) { buf.set(c, o); o += c.length }
    const files = unzipSync(buf)
    expect(strFromU8(files['secret.ts'])).toBe(`const k = "${REDACTED}"`)
    expect(strFromU8(files['other.ts'])).toContain(AWS)   // not chosen, left as is
  })
})

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const cli = join(root, 'dist', 'cli.js')
const empty = mkdtempSync(join(tmpdir(), 'cli-test-'))
const cleanEnv = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }

function run(args: string[], env: Record<string, string> = cleanEnv) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: empty, env, encoding: 'utf8' })
}

beforeAll(() => {
  execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', join(root, 'tsconfig.build.json')])
  return () => rmSync(empty, { recursive: true, force: true })
})

describe('cli', () => {
  it('prints help and version', () => {
    expect(run(['--help']).stdout).toContain('b2-model-hosting upload')
    expect(run(['--help']).stdout).toContain('not part of the official B2 CLI')
    expect(run(['--version']).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('exits 2 with usage when no command is given', () => {
    const r = run([])
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('Usage:')
  })

  it('requires --prefix for commands that read B2', () => {
    const r = run(['verify'])
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('--prefix is required')
  })

  it('names the missing variable without B2 credentials', () => {
    const r = run(['upload', '--prefix', 'x/'])
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('B2_APPLICATION_KEY_ID is not set')
  })

  it('rejects an unpinned revision for run and an unsafe prefix', () => {
    expect(run(['run', '--prefix', 'x/', '--revision', 'main']).stderr).toContain('not a pinned commit hash')
    expect(run(['verify', '--prefix', '../x']).stderr).toContain('must be a relative path')
  })

  it('rejects unknown commands and options', () => {
    expect(run(['deploy']).status).toBe(2)
    expect(run(['upload', '--nope']).status).toBe(2)
  })

  it('rejects options the command does not use', () => {
    const r = run(['verify', '--prefix', 'x/', '--pooling', 'cls'])
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('verify does not take --pooling')
    expect(run(['upload', '--source', 'hub']).stderr).toContain('upload does not take --source')
    expect(run(['run', '--source', 'hub', '--prefix', 'x/']).stderr).toContain('does not take --prefix')
    expect(run(['browser', '--prefix', 'x/', '--pooling', 'cls']).stderr).not.toContain('does not take')
  })
  it('validates options before any network call', () => {
    const dtype = run(['upload', '--dtype', 'bogus', '--prefix', 'x/'])
    expect(dtype.status).toBe(2)
    expect(dtype.stderr).toContain('Unknown dtype')
    expect(dtype.stderr).not.toContain('Connecting')
    const ttl = run(['run', '--prefix', 'x/', '--token-ttl', '0'])
    expect(ttl.status).toBe(2)
    expect(ttl.stderr).toContain('--token-ttl must be between')
    expect(run(['run', '--prefix', 'x/', '--pooling', 'max']).stderr).toContain('--pooling must be mean or cls')
  })

  it('rejects stray arguments and URL-special prefixes', () => {
    expect(run(['verify', '--prefix', 'x/', 'extra']).stderr).toContain('takes no positional arguments')
    expect(run(['verify', '--prefix', 'my run?/']).stderr).toContain('must be a relative path')
  })
})

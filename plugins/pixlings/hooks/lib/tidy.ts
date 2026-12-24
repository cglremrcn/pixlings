// What a session started and has not taken down: containers, Compose stacks and git worktrees, read
// from the commands Claude ran. Nothing is run or looked up here, so it knows only what it saw.

import { commandsOf } from './detect.ts'

export type LeftKind = 'container' | 'stack' | 'worktree'
export type Left = { kind: LeftKind; name: string; at: number; isAutoRemoved: boolean }

const program = (argv: readonly string[]): string => (argv[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()

/** The value of `--name x`, `--name=x` or `-n x`. */
const valueOf = (args: readonly string[], names: readonly string[]): string | null => {
  for (const [i, a] of args.entries()) {
    if (names.includes(a)) return args[i + 1] ?? null
    const eq = a.indexOf('=')
    if (eq > 0 && names.includes(a.slice(0, eq))) return a.slice(eq + 1)
  }
  return null
}

// Options of these commands that take the next word, so it is not read as a name or a path.
const GIT_VALUES = new Set(['-C', '-c', '--git-dir', '--work-tree', '-b', '-B', '--reason', '--orphan'])
const DOCKER_VALUES = new Set(['-t', '--time', '-s', '--signal', '-H', '--host', '--context'])
const COMPOSE_VALUES = new Set(['-H', '--host', '--context', '-f', '--file', '-p', '--project-name', '--env-file', '--profile', '--project-directory', '-t', '--timeout'])

const words = (args: readonly string[], takesValue: ReadonlySet<string>): string[] => {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? ''
    if (takesValue.has(a)) i += 1
    else if (!a.startsWith('-')) out.push(a)
  }
  return out
}

const drop = (left: readonly Left[], kind: LeftKind, name: string): Left[] =>
  left.filter(l => !(l.kind === kind && (l.name === name || (kind === 'container' && l.name.length >= 12 && name.startsWith(l.name)))))

const add = (left: readonly Left[], item: Left): Left[] => [...drop(left, item.kind, item.name), item]

/** `/a/b/../fix/` and `C:\a\fix` name the same kind of thing: a folder, by its last part. */
const folder = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path

/** What is left once `command` has run and succeeded; `output` names a container run without a name. */
export const afterCommand = (left: readonly Left[], command: string, output: string, at: number): Left[] => {
  let now = [...left]
  // A script full of variables names nothing that can be shown or found again.
  const isPlain = (s: string | null): s is string => s !== null && s !== '' && !/[$`*]/.test(s)
  for (const argv of commandsOf(command)) {
    const args = argv.slice(1)
    const prog = program(argv)
    if (prog === 'git') {
      const [verb, action, path] = words(args, GIT_VALUES)
      if (verb !== 'worktree' || !isPlain(path ?? null)) continue
      if (action === 'add') now = add(now, { kind: 'worktree', name: folder(path!), at, isAutoRemoved: false })
      if (action === 'remove') now = drop(now, 'worktree', folder(path!))
      continue
    }
    const isOldCompose = prog === 'docker-compose'
    if (prog !== 'docker' && prog !== 'podman' && !isOldCompose) continue
    // `-f` is a file to Compose and "force" to `docker rm`.
    const all = words(args, DOCKER_VALUES)
    if (isOldCompose || all[0] === 'compose') {
      const verb = words(args, COMPOSE_VALUES)[isOldCompose ? 0 : 1]
      const file = valueOf(args, ['-f', '--file'])
      const name = valueOf(args, ['-p', '--project-name']) ?? file ?? 'compose'
      const isDetached = args.includes('-d') || args.includes('--detach') || args.includes('--wait')
      if (verb === 'up' && isDetached && isPlain(name)) now = add(now, { kind: 'stack', name, at, isAutoRemoved: false })
      if (verb === 'down') now = drop(now, 'stack', name)
      continue
    }
    const rest = all[0] === 'container' ? all.slice(1) : all
    const [verb, ...names] = rest
    if (verb === 'run') {
      // Only a container put in the background outlives the command that ran it.
      const flags = args.slice(args.indexOf('run') + 1)
      const isDetached = flags.some(a => a === '--detach' || /^-[a-zA-Z]*d[a-zA-Z]*$/.test(a))
      const name = valueOf(flags, ['--name']) ?? output.match(/^([0-9a-f]{64})\s*$/m)?.[1]?.slice(0, 12) ?? null
      if (isDetached && isPlain(name)) now = add(now, { kind: 'container', name, at, isAutoRemoved: flags.includes('--rm') })
    } else if (verb === 'rm') {
      for (const n of names) now = drop(now, 'container', n)
    } else if (verb === 'stop' || verb === 'kill') {
      for (const n of names) if (now.some(l => l.kind === 'container' && l.name === n && l.isAutoRemoved)) now = drop(now, 'container', n)
    }
  }
  return now
}

/** The command that takes one down; a worktree with changes in it is refused by git itself. */
export const takeDown = (l: Left): string => {
  if (l.kind === 'worktree') return `git worktree remove ${l.name}`
  if (l.kind === 'container') return l.isAutoRemoved ? `docker stop ${l.name}` : `docker rm -f ${l.name}`
  return l.name === 'compose' ? 'docker compose down' : /\.ya?ml$/i.test(l.name) ? `docker compose -f ${l.name} down` : `docker compose -p ${l.name} down`
}

const PLURAL: Readonly<Record<LeftKind, string>> = { container: 'containers', stack: 'stacks', worktree: 'worktrees' }

/** "pg-test and 2 more", "the worktree fix-1": short enough for a bubble. */
export const leftLabel = (left: readonly Left[]): string => {
  const [first] = left
  if (!first) return ''
  if (left.length === 1) return `the ${first.kind} ${first.name}`
  const isOneKind = left.every(l => l.kind === first.kind)
  return isOneKind ? `${left.length} ${PLURAL[first.kind]}` : `${first.name} and ${left.length - 1} more`
}

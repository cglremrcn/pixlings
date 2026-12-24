import { describe, expect } from 'claude-code/testing'

import { CANVAS_W, renderFrame, snowWidth, TRANSPARENT } from '../hooks/lib/canvas.ts'
import type { Pixels } from '../hooks/lib/canvas.ts'
import { gearOf, hatchPixling, roll, UNLOCKS } from '../hooks/lib/progress.ts'
import { isWinter, newYear, snowStage } from '../hooks/lib/season.ts'
import { speciesById, SPECIES } from '../hooks/lib/sprites.ts'
import { afterCommand, leftLabel, takeDown } from '../hooks/lib/tidy.ts'
import type { Left } from '../hooks/lib/tidy.ts'
import { test } from './kit.ts'

const at = (month: number, day: number, hour = 12): number => new Date(2026, month - 1, day, hour).getTime()
const inked = (p: Pixels, from: number, to: number): number => {
  let n = 0
  for (let y = 0; y < p.h; y++) for (let x = from; x < to; x++) if (p.px[y * p.w + x] !== TRANSPARENT) n += 1
  return n
}

describe('the calendar', () => {
  test('winter is December through February by the local clock', () => {
    expect([at(11, 30), at(12, 1), at(1, 15), at(2, 28), at(3, 1), at(7, 1)].map(isWinter)).toEqual([false, true, true, true, false, false])
  })
  test('the year begins on January 1 and on no other day', () => {
    expect(newYear(new Date(2027, 0, 1, 0, 0, 1).getTime())).toBe(2027)
    expect(newYear(new Date(2026, 11, 31, 23, 59, 59).getTime())).toBeNull()
    expect(newYear(new Date(2027, 0, 2).getTime())).toBeNull()
  })
  test('winter species hatch only in winter; the odds of a rarity never change', () => {
    let seed = 7
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    const met = (isIn: boolean) => new Set(Array.from({ length: 4000 }, () => roll(random, isIn).species.id))
    expect([...met(false)].filter(id => speciesById(id)?.season)).toEqual([])
    expect(met(true).size).toBe(SPECIES.length)
    const legendary = Array.from({ length: 8000 }, () => roll(random, true).species.rarity).filter(r => r === 'legendary').length
    expect(legendary / 8000).toBeLessThan(0.03)
  })
  test('the winter hats are for everyone, and never put on by themselves', () => {
    const p = hatchPixling(() => 0.2, at(12, 24))
    expect(UNLOCKS.filter(u => u.isAsked).map(u => u.hat)).toEqual(['beanie', 'santa'])
    expect(gearOf(p).hat).toBeNull()
    expect(gearOf({ ...p, hat: 'santa' }).hat).toBe('santa')
    expect(gearOf({ ...p, xp: 100_000 }).hat).toBe('wizard')
  })
})

describe('the snowman', () => {
  test('grows with the day’s commits and is done at eight', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 30].map(snowStage)).toEqual([0, 1, 2, 3, 3, 4, 4, 5, 6, 6])
  })
  test('stands on a strip of its own beside the pixling, taller at every stage', () => {
    const species = speciesById('cat')!
    const bare = renderFrame({ species, isShiny: false, mood: 'idle', t: 0 })
    expect(bare.w).toBe(CANVAS_W)
    let before = 0
    for (let snow = 1; snow <= 6; snow++) {
      const f = renderFrame({ species, isShiny: false, mood: 'idle', t: 0, snow })
      expect(f.w).toBe(CANVAS_W + snowWidth(snow))
      expect(inked(f, 0, CANVAS_W)).toBe(inked(bare, 0, CANVAS_W))
      const now = inked(f, CANVAS_W, f.w)
      expect(now).toBeGreaterThan(before)
      before = now
    }
  })
  test('the fireworks stay on the canvas, narrow or wide, and leave the confetti out', () => {
    for (const width of [CANVAS_W, 40, 70]) {
      for (let t = 0; t < 12_000; t += 170) {
        const f = renderFrame({ species: speciesById('duck')!, isShiny: false, mood: 'celebrate', t, width, fireworksT: t })
        expect([f.w, f.px.length]).toEqual([width, f.w * f.h])
      }
    }
  })
})

describe('what a session leaves behind', () => {
  const run = (...commands: (string | [string, string])[]): Left[] =>
    commands.reduce<Left[]>((left, c, i) => afterCommand(left, typeof c === 'string' ? c : c[0], typeof c === 'string' ? '' : c[1], i), [])
  const names = (left: Left[]): string[] => left.map(l => `${l.kind}:${l.name}`)

  test('containers in the background, stacks and worktrees are kept until they are taken down', () => {
    expect(names(run('docker run -d --name pg-test -p 5432:5432 postgres:17'))).toEqual(['container:pg-test'])
    expect(names(run('docker run -d --name=pg postgres', 'docker rm -f pg'))).toEqual([])
    expect(names(run('cd api && docker compose -p shop -f dev.yml up -d'))).toEqual(['stack:shop'])
    expect(names(run('docker compose -f dev.yml up -d', 'docker compose -f dev.yml down -v'))).toEqual([])
    expect(names(run('git -C /r worktree add -b fix .worktrees/fix main'))).toEqual(['worktree:fix'])
    expect(names(run('git worktree add ../fix', 'git worktree remove ../fix/'))).toEqual([])
  })
  test('one without a name goes by its id', () => {
    const id = 'ab12'.repeat(16)
    expect(names(run(['docker run -d redis', `${id}\n`]))).toEqual(['container:ab12ab12ab12'])
    expect(names(run(['docker run -d redis', `${id}\n`], `docker rm -f ${id}`))).toEqual([])
  })
  test('what ends by itself, is only mentioned or cannot be named is not kept', () => {
    expect(names(run('docker run --rm alpine true', 'echo "docker run -d --name x y"', 'docker ps', 'git worktree list', 'docker run -d --name "$N" redis', 'docker compose up'))).toEqual([])
    expect(names(run('docker run -d --rm --name tmp redis', 'docker stop -t 1 tmp'))).toEqual([])
    expect(names(run('docker run -d --name keep redis', 'docker stop keep'))).toEqual(['container:keep'])
  })
  test('each comes with the command that takes it down, and a label short enough to say', () => {
    const left = run('docker run -d --name a x', 'docker run -d --rm --name b x', 'docker compose -f dev.yml up -d', 'git worktree add ../c')
    expect(left.map(takeDown)).toEqual(['docker rm -f a', 'docker stop b', 'docker compose -f dev.yml down', 'git worktree remove c'])
    expect(leftLabel(left)).toBe('a and 3 more')
    expect(leftLabel(left.slice(0, 2))).toBe('2 containers')
    expect(leftLabel(left.slice(3))).toBe('the worktree c')
  })
})

// Renders the README animations, frame by frame, with the plugin's own canvas code.
// Writes raw frames for tools/make_gifs.py to label and assemble.
// Usage: node tools/media.ts <frames-dir>

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { renderFrame, renderHatch, TRANSPARENT } from '../plugins/pixlings/hooks/lib/canvas.ts'
import type { Hat, Mood, Pixels } from '../plugins/pixlings/hooks/lib/canvas.ts'
import { snowStage } from '../plugins/pixlings/hooks/lib/season.ts'
import { RARITY_COLOR, SPECIES } from '../plugins/pixlings/hooks/lib/sprites.ts'

const BG = 0x1a1b26

type Clip = { name: string; frames: number; ms: number; /** Columns of a cell's canvas; 22 unless given. */ cellW?: number; cells: { label: string; at: (t: number) => Pixels }[]; columns: number }

const species = (id: string) => SPECIES.find(s => s.id === id)!

const MOODS: { mood: Mood; label: string }[] = [
  { mood: 'idle', label: 'idle' },
  { mood: 'working', label: 'working' },
  { mood: 'happy', label: 'tests pass' },
  { mood: 'celebrate', label: 'bug squashed' },
  { mood: 'sad', label: 'tests fail' },
  { mood: 'alarmed', label: 'rm -rf?!' },
  { mood: 'attention', label: 'needs you' },
  { mood: 'sleep', label: 'rate limit nap' },
  { mood: 'love', label: 'petted' },
  { mood: 'dizzy', label: 'API error' },
  { mood: 'unimpressed', label: '"absolutely right"' },
  { mood: 'walk', label: 'strolling' },
]

const GEAR: { hat: Hat | null; label: string; shades?: boolean }[] = [
  { hat: 'sprout', label: 'Lv 2' },
  { hat: 'shroom', label: 'Lv 4' },
  { hat: null, label: 'Lv 6', shades: true },
  { hat: 'party', label: 'Lv 9' },
  { hat: 'crown', label: 'Lv 12', shades: true },
  { hat: 'halo', label: 'Lv 18' },
  { hat: 'wizard', label: 'Lv 25' },
]

const clips: Clip[] = [
  {
    name: 'moods',
    frames: 40,
    ms: 100,
    columns: 6,
    cells: MOODS.map(({ mood, label }) => ({
      label,
      at: t => renderFrame({ species: species('blip'), isShiny: false, mood, t }),
    })),
  },
  {
    name: 'roster',
    frames: 30,
    ms: 100,
    columns: 7,
    cells: SPECIES.map(s => ({
      label: s.name,
      at: t => renderFrame({ species: s, isShiny: false, mood: 'idle', t: t + s.id.length * 300 }),
    })),
  },
  {
    name: 'shiny',
    frames: 30,
    ms: 100,
    columns: 7,
    cells: SPECIES.map(s => ({
      label: s.name,
      at: t => renderFrame({ species: s, isShiny: true, mood: 'happy', t: t + s.id.length * 130 }),
    })),
  },
  {
    name: 'gear',
    frames: 30,
    ms: 100,
    columns: 7,
    cells: GEAR.map(({ hat, label, shades }) => ({
      label,
      at: t => renderFrame({ species: species('duck'), isShiny: false, mood: 'idle', t, hat, face: shades ? 'shades' : null }),
    })),
  },
  {
    // Eight commits, one snowman: each stage held a moment, the last one celebrated.
    name: 'snowman',
    frames: 84,
    ms: 100,
    columns: 1,
    cellW: 40,
    cells: [
      {
        label: 'eight commits in a winter day',
        at: t => {
          const commits = Math.min(8, Math.floor(t / 800))
          const isDone = commits === 8
          const since = t - commits * 800
          return renderFrame({
            species: species('arcticfox'),
            isShiny: false,
            mood: isDone ? 'celebrate' : commits > 0 && since < 420 ? 'happy' : 'idle',
            t: since,
            hat: 'beanie',
            snow: snowStage(commits),
            width: 28,
            x: 5,
          })
        },
      },
    ],
  },
  {
    name: 'newyear',
    frames: 68,
    ms: 80,
    columns: 1,
    cellW: 40,
    cells: [{ label: 'January 1, 00:00', at: t => renderFrame({ species: species('penguin'), isShiny: false, mood: 'celebrate', t, hat: 'party', width: 40, x: 12, fireworksT: t }) }],
  },
  {
    name: 'hatch',
    frames: 75,
    ms: 100,
    columns: 1,
    cells: [
      {
        label: 'LEGENDARY',
        at: t => renderHatch({ species: species('dragon'), isShiny: false, mood: 'celebrate', t }, RARITY_COLOR.legendary),
      },
    ],
  },
]

const main = (): void => {
  const out = process.argv[2] ?? 'frames'
  for (const clip of clips) {
    const dir = join(out, clip.name)
    mkdirSync(dir, { recursive: true })
    const w = clip.cellW ?? 22
    const meta = { ms: clip.ms, columns: clip.columns, labels: clip.cells.map(c => c.label), frames: clip.frames }
    writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta))
    for (let f = 0; f < clip.frames; f++) {
      const t = f * clip.ms
      const pictures = clip.cells.map(c => c.at(t))
      const h = Math.max(18, ...pictures.map(p => p.h))
      const buf = Buffer.alloc(8 + pictures.length * w * h * 3)
      buf.writeUInt32LE(w, 0)
      buf.writeUInt32LE(h, 4)
      pictures.forEach((p, i) => {
        const base = 8 + i * w * h * 3
        const top = h - p.h
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const c = y >= top && x < p.w ? (p.px[(y - top) * p.w + x] ?? TRANSPARENT) : TRANSPARENT
            const color = c === TRANSPARENT ? BG : c
            const o = base + (y * w + x) * 3
            buf[o] = (color >> 16) & 255
            buf[o + 1] = (color >> 8) & 255
            buf[o + 2] = color & 255
          }
        }
      })
      writeFileSync(join(dir, `${String(f).padStart(3, '0')}.bin`), buf)
    }
    console.log(`${clip.name}: ${clip.frames} frames`)
  }
}

main()

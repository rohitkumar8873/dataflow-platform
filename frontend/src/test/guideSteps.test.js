import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { guideSections } from '../config/guideSteps'

// The guide's screenshots live in public/guide/. A missing file would show a broken image.
// Vitest runs from the frontend folder (locally and in CI). Not new URL(): jsdom replaces URL.
const guideDir = join(process.cwd(), 'public', 'guide')
const shots = guideSections.flatMap((s) => s.blocks.filter((b) => b.type === 'shot'))

describe('guide content', () => {
  it('has sections with unique ids', () => {
    const ids = guideSections.map((s) => s.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has a screenshot file for every shot', () => {
    for (const b of shots) {
      expect(existsSync(join(guideDir, b.img)), b.img).toBe(true)
    }
  })

  it('gives every screenshot alt text and numbered items', () => {
    for (const b of shots) {
      expect(b.alt.length, b.img).toBeGreaterThan(0)
      expect(b.items.length, b.img).toBeGreaterThan(0)
    }
  })
})

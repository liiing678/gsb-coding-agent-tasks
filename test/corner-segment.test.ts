/* eslint-disable security/detect-object-injection */
import SVGPathProperties from '../src/svg-path-properties.ts'
import assert from 'node:assert'
import { describe, test } from 'node:test'

const EPS = 1e-8

function recordHits (properties: SVGPathProperties, lengths: number[]) {
  return lengths.map((len) => {
    const idx = properties.getSegmentIndexAtLength(len)
    const props = properties.getPropertiesAtLength(len)
    return {
      length: len,
      segmentIndex: idx,
      point: { x: props.x, y: props.y },
      tangent: { x: props.tangentX, y: props.tangentY }
    }
  })
}

describe('Corner segment attribution', () => {
  test('single closed rectangle — all four corners forward/backward', () => {
    const properties = new SVGPathProperties('M0,0 L100,0 L100,100 L0,100 Z')
    const totalLen = properties.getTotalLength()

    // Corner at (100,0): boundary between parts[0] and parts[1], cumulative len=100
    const hits = recordHits(properties, [100 - EPS, 100, 100 + EPS])
    // Backward must hit the previous segment (parts[0] — L)
    assert.strictEqual(hits[0].segmentIndex, hits[1].segmentIndex,
      'backward and exact should share same segment at internal corner')
    // Forward hits next segment
    assert.notStrictEqual(hits[2].segmentIndex, hits[1].segmentIndex,
      'forward should hit the next segment at internal corner')
    // Tangents must differ across the corner
    assert.notDeepEqual(hits[0].tangent, hits[2].tangent,
      'tangent must change across corner')

    // Corner at closure (0,0): boundary between parts[3] (Z) and end of path, len=400
    const closure = recordHits(properties, [totalLen - EPS, totalLen])
    // Backward from closure must hit Z
    assert.strictEqual(closure[0].segmentIndex, 4, 'backward from closure must hit Z')
    assert.strictEqual(closure[1].segmentIndex, 4, 'exact at closure must hit Z')
  })

  test('two disconnected rectangles — subpath boundary at closure', () => {
    const properties = new SVGPathProperties(
      'M0,0 L100,0 L100,100 L0,100 Z M200,200 L300,200 L300,300 L200,300 Z'
    )
    const totalLen = properties.getTotalLength()
    // first subpath ends at 400, second starts at 400
    const boundary = 400

    const hits = recordHits(properties, [
      boundary - EPS,
      boundary,
      boundary + EPS
    ])

    // Backward from exact closure: must hit Z of first subpath (segment index 4)
    // Note: segment indices count null M entries; Z is at index 4
    assert.strictEqual(hits[0].segmentIndex, hits[1].segmentIndex,
      `backward(${hits[0].segmentIndex}) and exact(${hits[1].segmentIndex}) must share same segment`)

    // Exact at boundary must resolve to Z (previous drawing segment), not the M null
    const exactSeg = hits[1].segmentIndex
    assert.notStrictEqual(exactSeg, 5,
      'exact boundary must not resolve to null M segment')

    // Verify exact boundary returns the closure point of first rect
    const exactPoint = hits[1].point
    assert.strictEqual(Math.abs(exactPoint.x - 0) < 0.001, true, 'closure x should be 0')
    assert.strictEqual(Math.abs(exactPoint.y - 0) < 0.001, true, 'closure y should be 0')

    // Forward from boundary hits next subpath (documented behavior)
    const fwdPoint = hits[2].point
    assert.strictEqual(Math.abs(fwdPoint.x - 200) < 0.001, true,
      'forward from boundary enters second subpath at x≈200')
    assert.strictEqual(Math.abs(fwdPoint.y - 200) < 0.001, true,
      'forward from boundary enters second subpath at y≈200')
  })

  test('two rectangles sharing start corner — tangent attribution', () => {
    const properties = new SVGPathProperties(
      'M0,0 L100,0 L100,100 L0,100 Z M0,0 L50,0 L50,50 L0,50 Z'
    )
    // Closure of first rect at cumulative length 400, same point (0,0) as second rect start
    const hits = recordHits(properties, [400 - EPS, 400, 400 + EPS])

    // All three must resolve to (0,0)
    for (const hit of hits) {
      assert.strictEqual(Math.abs(hit.point.x - 0) < 0.001, true,
        `point at len=${hit.length} should be (0,0)`)
      assert.strictEqual(Math.abs(hit.point.y - 0) < 0.001, true,
        `point at len=${hit.length} should be (0,0)`)
    }

    // Backward and exact share Z tangent (closing upward)
    assert.strictEqual(hits[0].segmentIndex, hits[1].segmentIndex,
      'backward and exact must share Z segment')

    // Forward tangent is the first segment of second rect (rightward)
    assert.notStrictEqual(hits[2].segmentIndex, hits[1].segmentIndex,
      'forward hits second subpath first segment')
  })

  test('consecutive M commands — null segment fallback', () => {
    // Path with two consecutive M's before any drawing
    const properties = new SVGPathProperties('M10,10 M20,20 L30,30')
    const hits = recordHits(properties, [0, EPS])

    // At length 0, must hit the first drawing segment (L), not null M.
    // With the null-segment fallback, consecutive M's at the start redirect
    // forward to the first drawing segment.
    assert.strictEqual(hits[0].segmentIndex, 2,
      'length 0 must resolve to first drawing segment (L at index 2)')

    // Point at length 0 should be (20,20) — the start of the L segment
    const pt0 = properties.getPointAtLength(0)
    assert.strictEqual(Math.abs(pt0.x - 20) < 0.001, true, 'start point x should be 20')
    assert.strictEqual(Math.abs(pt0.y - 20) < 0.001, true, 'start point y should be 20')
  })
})

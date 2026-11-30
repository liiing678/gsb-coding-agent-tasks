/* eslint-disable security/detect-object-injection */
import SVGPathProperties from '../src/svg-path-properties'
import { inDelta } from './inDelta'
import assert from 'node:assert'
import { describe, test } from 'node:test'

describe('Quadratic smooth reflection after move', () => {
  test('T/t after M/m must not inherit control point from before the move', () => {
    // Path: two waves (Q→T), then a move, then relative smooth quadratics + arc.
    // After the move, prevPoint must be reset so t does not reflect the old
    // Q control point.
    const path = 'M0,100 Q50,-50 100,100 T200,100 M250,100 t50,25 t50,-25 A25,25 0 0,1 400,100'
    const props = new SVGPathProperties(path)

    // Segment breakdown
    // [0] Q:  (0,100)→(100,100)   cp=(50,-50)
    // [1] T:  (100,100)→(200,100) refl cp=(150,250)
    // [2] M:  move to (250,100)   — prevPoint must reset here
    // [3] t1: (250,100)→(300,125) no prev Q/q/T/t → line, tangent=(0.8944,0.4472)
    // [4] t2: (300,125)→(350,100) prev was t → smooth quadratic,
    //         cp=2*(300,125)-(250,100)=(350,150), start tan=(0.8944,0.4472), end tan=(0,-1)
    // [5] A:  (350,100)→(400,100) arc rx=25,ry=25 sweep=1

    const parts = props.getParts()
    assert.strictEqual(parts.length, 5, 'should have 5 drawable segments')

    const [qSeg, tAbsSeg, tRel1Seg, tRel2Seg, aSeg] = parts

    // ═══════════════════════════════════
    // Table 1 — Before the move (Q, T)
    // ═══════════════════════════════════
    const qLen = qSeg.length
    const tAbsLen = tAbsSeg.length
    assert.strictEqual(inDelta(qLen, 188.42, 0.1), true, `Q length: ${qLen}`)
    assert.strictEqual(inDelta(tAbsLen, 188.42, 0.1), true, `T length: ${tAbsLen}`)

    const qTan0 = qSeg.getTangentAtLength(0)
    const qTan1 = qSeg.getTangentAtLength(qLen)
    assert.strictEqual(inDelta(qTan0.x,  0.3162, 1e-3), true)
    assert.strictEqual(inDelta(qTan0.y, -0.9487, 1e-3), true)
    assert.strictEqual(inDelta(qTan1.x,  0.3162, 1e-3), true)
    assert.strictEqual(inDelta(qTan1.y,  0.9487, 1e-3), true)

    const tAbsTan0 = tAbsSeg.getTangentAtLength(0)
    const tAbsTan1 = tAbsSeg.getTangentAtLength(tAbsLen)
    assert.strictEqual(inDelta(tAbsTan0.x,  0.3162, 1e-3), true)
    assert.strictEqual(inDelta(tAbsTan0.y,  0.9487, 1e-3), true)
    assert.strictEqual(inDelta(tAbsTan1.x,  0.3162, 1e-3), true)
    assert.strictEqual(inDelta(tAbsTan1.y, -0.9487, 1e-3), true)

    // ═══════════════════════════════════
    // Table 2 — After the move (t1, t2, A)
    // ═══════════════════════════════════
    const tRel1Len = tRel1Seg.length
    assert.strictEqual(inDelta(tRel1Len, 55.90, 0.1), true, `t1 length: ${tRel1Len}`)

    const tRel1Tan0 = tRel1Seg.getTangentAtLength(0)
    assert.strictEqual(inDelta(tRel1Tan0.x, 0.8944, 1e-3), true)
    assert.strictEqual(inDelta(tRel1Tan0.y, 0.4472, 1e-3), true)

    // Critical check: t2 must NOT reflect the old Q control point.
    // With the fix: cp = (350,150), start tangent = (0.8944, 0.4472).
    // Without the fix: prevPoint was stale, producing a bogus tangent.
    const tRel2Len = tRel2Seg.length
    assert.strictEqual(inDelta(tRel2Len, 74.69, 1), true, `t2 length: ${tRel2Len}`)

    const tRel2Tan0 = tRel2Seg.getTangentAtLength(0)
    const tRel2Tan1 = tRel2Seg.getTangentAtLength(tRel2Len)
    assert.strictEqual(inDelta(tRel2Tan0.x, 0.8944, 1e-3), true,
      `t2 start tanX ${tRel2Tan0.x} — must NOT be bogus (-0.2747 from stale prevPoint)`)
    assert.strictEqual(inDelta(tRel2Tan0.y, 0.4472, 1e-3), true)
    assert.strictEqual(inDelta(tRel2Tan1.x, 0.0, 1e-3), true)
    assert.strictEqual(inDelta(tRel2Tan1.y, -1.0, 1e-3), true)

    const aLen = aSeg.length
    assert.strictEqual(inDelta(aLen, 78.54, 0.5), true, `A length: ${aLen}`)

    const aTan0 = aSeg.getTangentAtLength(0)
    assert.strictEqual(inDelta(aTan0.x, 0.0, 1e-2), true)
    assert.strictEqual(inDelta(aTan0.y, 1.0, 1e-2), true)

    // ── Print the two tables ──
    console.log('')
    console.log('Table 1 — Before the move (absolute reflection)')
    console.log('Segment │ Length       │ Start tangent         │ End tangent')
    console.log(`Q       │ ${qLen.toFixed(4).padStart(10)}  │ (${qTan0.x.toFixed(4)}, ${qTan0.y.toFixed(4)})  │ (${qTan1.x.toFixed(4)}, ${qTan1.y.toFixed(4)})`)
    console.log(`T       │ ${tAbsLen.toFixed(4).padStart(10)}  │ (${tAbsTan0.x.toFixed(4)}, ${tAbsTan0.y.toFixed(4)})  │ (${tAbsTan1.x.toFixed(4)}, ${tAbsTan1.y.toFixed(4)})`)

    console.log('')
    console.log('Table 2 — After the move (relative reflection + arc)')
    console.log('Segment │ Length       │ Start tangent         │ End tangent')
    console.log(`t (1st) │ ${tRel1Len.toFixed(4).padStart(10)}  │ (${tRel1Tan0.x.toFixed(4)}, ${tRel1Tan0.y.toFixed(4)})  │ (${tRel1Tan0.x.toFixed(4)}, ${tRel1Tan0.y.toFixed(4)})`)
    console.log(`t (2nd) │ ${tRel2Len.toFixed(4).padStart(10)}  │ (${tRel2Tan0.x.toFixed(4)}, ${tRel2Tan0.y.toFixed(4)})  │ (${tRel2Tan1.x.toFixed(4)}, ${tRel2Tan1.y.toFixed(4)})`)
    console.log(`A       │ ${aLen.toFixed(4).padStart(10)}  │ (${aTan0.x.toFixed(4)}, ${aTan0.y.toFixed(4)})  │ …`)
  })
})

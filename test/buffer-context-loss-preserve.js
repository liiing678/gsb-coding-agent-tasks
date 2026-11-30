var tape = require('tape')
var createContext = require('./util/create-context')
var createREGL = require('../regl')

tape('buffer persistentData preservation for context loss', function (t) {
  var gl = createContext(16, 16)
  var regl = createREGL(gl)

  function toFloat32Bytes (arr) {
    return new Uint8Array(new Float32Array(arr).buffer)
  }

  function bytesToFloat32 (bytes, offset, count) {
    var result = []
    var view = new Float32Array(bytes.buffer, bytes.byteOffset + (offset || 0), count || (bytes.byteLength / 4))
    for (var i = 0; i < view.length; i++) {
      result.push(view[i])
    }
    return result
  }

  function checkPersistentData (t, buffer, expectedBytes, description) {
    var internal = buffer._buffer || (buffer._elements && buffer._elements.buffer)
    var pd = internal.persistentData
    t.ok(pd, description + ': persistentData exists')
    t.equal(pd.byteLength, expectedBytes.byteLength, description + ': persistentData byteLength matches')
    if (pd.byteLength === expectedBytes.byteLength) {
      for (var i = 0; i < pd.byteLength; i++) {
        if (pd[i] !== expectedBytes[i]) {
          t.fail(description + ': byte mismatch at index ' + i +
            ', expected ' + expectedBytes[i] + ' got ' + pd[i])
          return
        }
      }
      t.pass(description + ': all bytes match')
    }
  }

  // Test 1: Buffer created with data, never modified
  var bufA = regl.buffer([0, 0, 1, 0, 0, 1])
  checkPersistentData(t, bufA, toFloat32Bytes([0, 0, 1, 0, 0, 1]),
    'bufA: init [0,0,1,0,0,1]')

  // Test 2: Buffer created with initial data, then fully updated via subdata
  var bufB = regl.buffer(32)
  bufB(new Float32Array([0, 0, 1, 0, 0, 1]))
  bufB(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]))
  checkPersistentData(t, bufB, toFloat32Bytes([-1, 0, 1, 0, 1, 1, -1, 1]),
    'bufB: init [0,0,1,0,0,1] then subdata [-1,0,1,0,1,1,-1,1]')

  // Test 3: Buffer created with data, then partial subdata at byte offset
  var bufC = regl.buffer([2, 2, 3, 3, 4, 4])
  bufC.subdata(new Float32Array([0.25, 0.5, 0.75, 1.0]), 8)
  checkPersistentData(t, bufC, toFloat32Bytes([2, 2, 0.25, 0.5, 0.75, 1.0]),
    'bufC: init [2,2,3,3,4,4] then subdata at byte 8 [0.25,0.5,0.75,1.0]')

  // Test 4: Elements buffer init then update
  var elem = regl.elements({ data: [0, 1, 2, 0], type: 'uint8' })
  elem.subdata(new Uint8Array([0, 2, 1, 3]), 0)
  checkPersistentData(t, elem, new Uint8Array([0, 2, 1, 3]),
    'elem: init [0,1,2] then subdata [0,2,1,3]')

  // Test 5: Buffer created with subdata from array of numbers
  var bufD = regl.buffer([1, 1, 2, 2])
  bufD.subdata([3, 3], 4)
  checkPersistentData(t, bufD, toFloat32Bytes([1, 3, 3, 2]),
    'bufD: init [1,1,2,2] then subdata([3,3], 4)')

  // Test 6: Buffer created with just a length (no data), then subdata
  var bufE = regl.buffer({ length: 16 })
  t.equal(bufE._buffer.persistentData, null,
    'bufE: persistentData is null for length-only buffer before subdata')
  bufE.subdata(new Float32Array([5, 6, 7, 8]))
  t.ok(bufE._buffer.persistentData, 'bufE: persistentData created after subdata')
  t.equal(bufE._buffer.persistentData.byteLength, 16,
    'bufE: persistentData byteLength is 16')
  // Check first 16 bytes contain [5,6,7,8] as floats
  var bufEBytes = bytesToFloat32(bufE._buffer.persistentData, 0, 4)
  t.same(bufEBytes, [5, 6, 7, 8], 'bufE: subdata bytes correct')

  // Test 7: Multiple subdata calls accumulate correctly
  var bufF = regl.buffer([9, 9, 9, 9, 9, 9, 9])
  bufF.subdata(new Float32Array([1, 2]), 0)
  bufF.subdata(new Float32Array([3, 4]), 8)
  bufF.subdata(new Float32Array([5, 6]), 16)
  checkPersistentData(t, bufF, toFloat32Bytes([1, 2, 3, 4, 5, 6, 9]),
    'bufF: multiple subdata calls accumulate')

  // Test 8: Full re-init via buffer() call overwrites persistentData
  var bufG = regl.buffer([0, 0, 0, 0])
  bufG([5, 5, 5, 5])
  checkPersistentData(t, bufG, toFloat32Bytes([5, 5, 5, 5]),
    'bufG: full reinit via buffer() overwrites persistentData')

  // Test 9: Verify buffer destruction still works
  var bufH = regl.buffer([0, 0, 0, 0])
  t.ok(bufH._buffer.persistentData, 'bufH: persistentData set')
  bufH.destroy()
  t.equal(bufH._buffer.buffer, null, 'bufH: buffer handle null after destroy')

  regl.destroy()
  t.equals(gl.getError(), 0, 'error ok')
  createContext.destroy(gl)
  t.end()
})

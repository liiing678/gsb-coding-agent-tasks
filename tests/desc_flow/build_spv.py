#!/usr/bin/env python3
"""Generate desc_flow.spv from first principles.

This script produces a minimal SPIR-V binary that exercises:
  - A fixed-size descriptor array (texture2D[4] at binding 0)
  - A runtime descriptor array  (texture2D[]  at binding 4)
  - A non-array descriptor       (sampler      at binding 5)
  - Two entry points (vert_main, frag_main) that use different subsets

The binary is hand-crafted so no external compiler (glslc) is required.
"""
import struct, sys, os

def u32(x):
    return struct.pack('<I', x & 0xFFFFFFFF)

SPV_MAGIC = 0x07230203
SPV_VERSION = 0x00010000
GENERATOR = 0x00080001

_next_id = [1]
def new_id():
    vid = _next_id[0]; _next_id[0] += 1; return vid

def encode_string(s):
    b = s.encode('utf-8') + b'\x00'
    while len(b) % 4: b += b'\x00'
    return [struct.unpack('<I', b[i:i+4])[0] for i in range(0, len(b), 4)]

def make_op(opcode, operands):
    return [((1 + len(operands)) << 16) | opcode] + operands

def op_name(target, name):
    return make_op(5, [target] + encode_string(name))

# ── Build instruction stream ──────────────────────────────────────────
code = []
code.extend(make_op(17, [1]))        # OpCapability Shader
code.extend(make_op(14, [0, 0]))     # OpMemoryModel Logical Simple

# Types
id_void          = new_id(); id_void_fn     = new_id()
id_float         = new_id(); id_v2float     = new_id(); id_v4float = new_id()
id_int           = new_id(); id_int_0       = new_id(); id_int_4   = new_id()
id_image_type    = new_id(); id_sampled_img = new_id(); id_sampler = new_id()
id_arr_image_4   = new_id(); id_rta_image   = new_id()
id_ptr_in_v2     = new_id(); id_ptr_out_v4  = new_id()
id_ptr_uc_arr    = new_id(); id_ptr_uc_rta  = new_id(); id_ptr_uc_samp = new_id()
id_ptr_uc_img    = new_id(); id_ptr_uc_si   = new_id()

# Variables
id_tex_arr  = new_id(); id_rt_tex  = new_id(); id_samp   = new_id()
id_input    = new_id(); id_output  = new_id()
id_vert_fn  = new_id(); id_frag_fn = new_id()
id_vert_lbl = new_id(); id_frag_lbl = new_id()

# Access chain / load temps
id_vert_ac  = new_id(); id_vert_ld  = new_id()
id_frag_ac  = new_id(); id_frag_ld  = new_id(); id_frag_si = new_id()

code.extend(make_op(19, [id_void]))
code.extend(make_op(33, [id_void_fn, id_void]))
code.extend(make_op(22, [id_float, 32]))
code.extend(make_op(23, [id_v2float, id_float, 2]))
code.extend(make_op(23, [id_v4float, id_float, 4]))
code.extend(make_op(21, [id_int, 32, 1]))
code.extend(make_op(43, [id_int, id_int_0, 0]))
code.extend(make_op(43, [id_int, id_int_4, 4]))
code.extend(make_op(25, [id_image_type, id_float, 1, 0, 0, 0, 1, 0]))
code.extend(make_op(27, [id_sampled_img, id_image_type]))
code.extend(make_op(26, [id_sampler]))
code.extend(make_op(28, [id_arr_image_4, id_image_type, id_int_4]))
code.extend(make_op(29, [id_rta_image, id_image_type]))

code.extend(make_op(32, [id_ptr_in_v2,  1, id_v2float]))
code.extend(make_op(32, [id_ptr_out_v4, 3, id_v4float]))
code.extend(make_op(32, [id_ptr_uc_arr,  0, id_arr_image_4]))
code.extend(make_op(32, [id_ptr_uc_rta,  0, id_rta_image]))
code.extend(make_op(32, [id_ptr_uc_samp, 0, id_sampler]))
code.extend(make_op(32, [id_ptr_uc_img,  0, id_image_type]))
code.extend(make_op(32, [id_ptr_uc_si,   0, id_sampled_img]))

# Decorations
for var, binding in [(id_tex_arr, 0), (id_rt_tex, 4), (id_samp, 5)]:
    code.extend(make_op(71, [var, 34, 0]))        # DescriptorSet 0
    code.extend(make_op(71, [var, 33, binding]))  # Binding
code.extend(make_op(71, [id_input,  30, 0]))      # Location 0
code.extend(make_op(71, [id_output, 30, 0]))

# Names
for vid, name in [(id_tex_arr, 'texArr'), (id_rt_tex, 'rtTex'),
                   (id_samp, 'samp'), (id_input, 'input'), (id_output, 'output'),
                   (id_vert_fn, 'vert_main'), (id_frag_fn, 'frag_main')]:
    code.extend(op_name(vid, name))

# Variables
code.extend(make_op(59, [id_ptr_uc_arr,  id_tex_arr, 0]))
code.extend(make_op(59, [id_ptr_uc_rta,  id_rt_tex,  0]))
code.extend(make_op(59, [id_ptr_uc_samp, id_samp,    0]))
code.extend(make_op(59, [id_ptr_in_v2,   id_input,   1]))
code.extend(make_op(59, [id_ptr_out_v4,  id_output,  3]))

# Entry points
code.extend(make_op(15, [0, id_vert_fn] + encode_string('vert_main') + [id_input, id_output, id_tex_arr]))
code.extend(make_op(15, [4, id_frag_fn] + encode_string('frag_main') + [id_input, id_output, id_rt_tex, id_samp]))
code.extend(make_op(35, [2, 450]))  # GLSL 450

# ── vert_main: load texArr[0] ──────────────────────────────────────
code.extend(make_op(54, [id_void, id_vert_fn, 0, id_void_fn]))
code.extend(make_op(248, [id_vert_lbl]))
code.extend(make_op(65, [id_ptr_uc_img, id_vert_ac, id_tex_arr, id_int_0]))
code.extend(make_op(61, [id_image_type, id_vert_ld, id_vert_ac]))
vid = new_id(); code.extend(make_op(61, [id_v2float, vid, id_input]))
code.extend(make_op(253, [])); code.extend(make_op(56, []))

# ── frag_main: OpSampledImage rtTex[0], samp ──────────────────────
code.extend(make_op(54, [id_void, id_frag_fn, 0, id_void_fn]))
code.extend(make_op(248, [id_frag_lbl]))
code.extend(make_op(65, [id_ptr_uc_img, id_frag_ac, id_rt_tex, id_int_0]))
code.extend(make_op(61, [id_image_type, id_frag_ld, id_frag_ac]))
code.extend(make_op(86, [id_sampled_img, id_frag_si, id_frag_ld, id_samp]))
vid = new_id(); code.extend(make_op(61, [id_v2float, vid, id_input]))
code.extend(make_op(253, [])); code.extend(make_op(56, []))

# ── Write ──────────────────────────────────────────────────────────
bound = _next_id[0]
header = [SPV_MAGIC, SPV_VERSION, GENERATOR, bound, 0]
out = os.path.join(os.path.dirname(__file__), 'desc_flow.spv')
with open(out, 'wb') as f:
    for w in header + code:
        f.write(u32(w))
print(f'Wrote {out}  ({len(header) + len(code)} words, bound={bound})')

#version 450
// Test: desc-flow=array4;runtime-array;descriptor3;two-entrypoints
// Purpose: Verify that fixed-size descriptor arrays, runtime descriptor arrays,
//          and non-array descriptors get correct binding counts, and that
//          per-entry-point descriptor enumeration is isolated.
//
// Binding layout:
//   set=0, binding=0: texture2D texArr[4]   (fixed array of 4)
//   set=0, binding=4: texture2D rtTex[]     (runtime array)
//   set=0, binding=5: sampler samp          (non-array descriptor)

layout(set=0, binding=0) uniform texture2D texArr[4];
layout(set=0, binding=4) uniform texture2D rtTex[];
layout(set=0, binding=5) uniform sampler samp;

layout(location=0) in vec2 input;
layout(location=0) out vec4 output;

// Entry point 1: vertex - uses texArr
void vert_main() {
    vec4 val = texture(sampler2D(texArr[0], samp), input);
    output = val;
}

// Entry point 2: fragment - uses rtTex and samp
void frag_main() {
    vec4 val = texture(sampler2D(rtTex[0], samp), input);
    output = val;
}

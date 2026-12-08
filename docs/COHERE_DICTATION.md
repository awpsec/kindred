# Cohere Nano local dictation

Cohere Nano is an optional on-device dictation model next to Whisper and Whistle.
It is Cohere Transcribe 2.0 Nano (Apache-2.0, 14 languages) running in
transcribe.cpp (MIT, ggml), pinned to v0.6.0 commit
fcdf11ce393741db1bf7a84c9d3b6d74c6684866. Selecting it changes nothing for
existing Whisper, Whistle or macOS Native users.

The 334,728,224-byte Q4_K_M GGUF downloads on request from Hugging Face
handy-computer/cohere-transcribe-2.0-nano-gguf at revision
e964315c3683c5c767418452ccce0819f455ac11 and is verified by size and SHA-256
before it loads. Upstream reports 1.59% LibriSpeech test-clean WER for this
quantization, the same as Q8_0 and within 0.01 pp of BF16.

The engine installs with Kindred. Every desktop build bundles its workers in the
same runtime archive as Whisper, so users need no compiler, Python, driver
download or separate installer:

- macOS: `cohere-metal` (Metal, Apple GPU) with `cohere-cpu` as fallback.
- Windows x64: `cohere-vulkan.exe` with `cohere-cpu.exe` as fallback.
- Linux x64: `cohere-cpu-avx2`, chosen only when the CPU reports AVX2, FMA,
  F16C, SSE4.2 and BMI2, otherwise the baseline `cohere-cpu`.

On Windows, `runtime.zip` stores the two Vulkan workers as `NAME.br` (brotli,
`desktop/dictation/brotli-runtime.py`); the app installs them as `NAME`. Their
SPIR-V shaders compress about 2.4x better than with deflate, which keeps the
signed Windows update under the installed updater's 64 MiB limit.

The worker uses the Whisper process protocol: a resident, killable child that
reads framed 16 kHz WAV audio on stdin and writes bounded JSON lines. Audio and
transcripts stay in memory. It runs auto language detection and the clean
transcript style, which removes fillers and false starts for dictation. Silence
and clips under 20 ms return empty text. Recordings up to the 60-second limit
are decoded in the model's internal 35-second chunks; a decoder that reaches
its 512-token cap returns the text decoded so far.

Measured on an Intel N150 (4 cores, Linux, AVX2 worker): an 11-second clip
takes 1.7 s and a 35-second clip about 7 s, against 18.9 s and 69 s for
Whisper Small on the same machine and worker protocol. The baseline worker,
used on CPUs without AVX2, is about five times slower than the AVX2 worker.
Upstream publishes 49x realtime on an M1 (Metal) and 32x on a Ryzen 4750U
integrated GPU (Vulkan).

Validation: `desktop/dictation/test-cohere.py WORKER MODEL WAV [WORD]` runs the
real worker through silence, short clips, speech, a full 60-second request and
reuse. `test-linux.py` covers both Linux CPU workers from the packaged archive.
`scripts/release/test-native-cohere.py` runs the packaged Mac or Windows
workers on their native CI runners. Hosted runners have no usable GPU, so the
Metal and Vulkan workers run there on their CPU; GPU speed is not measured.

"""Build-time only: fetch pinned transcribe.cpp and compile the Cohere Transcribe worker.

Installed apps need no compiler, Python or network access for inference. The
model is downloaded on request and checksum-verified like the Whisper models.
Windows workers are cross-built in the Docker image (build-runtime.sh).
"""
from pathlib import Path
import os, shutil, subprocess, sys

COMMIT = 'fcdf11ce393741db1bf7a84c9d3b6d74c6684866'  # transcribe.cpp v0.6.0
SOURCE_FILES = ['cohere/worker.cpp', 'cohere/CMakeLists.txt', 'build-cohere.py']


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


def fetch(folder):
    source = Path(folder) / 'transcribe'
    if not source.exists():
        run('git', 'init', source)
        run('git', '-C', source, 'remote', 'add', 'origin', 'https://github.com/handy-computer/transcribe.cpp.git')
    present = subprocess.run(['git', '-C', str(source), 'cat-file', '-e', COMMIT + '^{commit}'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if not present:
        run('git', '-C', source, 'fetch', '--depth=1', 'origin', COMMIT)
    run('git', '-C', source, 'checkout', '--detach', COMMIT)
    if subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip() != COMMIT:
        raise SystemExit('Unexpected transcribe.cpp source revision.')
    return source


def build(folder, package, target, variants, jobs=2):
    """variants: names among cpu, cpu-avx2 and metal; returns packaged files."""
    folder, package = Path(folder), Path(package)
    package.mkdir(parents=True, exist_ok=True)
    source = fetch(folder)
    project = Path(__file__).resolve().parent / 'cohere'
    mac = 'apple' in target
    members = []
    for variant in variants:
        directory = folder / ('cohere-' + variant)
        args = ['cmake', '-S', project, '-B', directory, '-DCMAKE_BUILD_TYPE=Release',
                '-DTRANSCRIBE_SOURCE=' + str(source),
                '-DKINDRED_CPU_AVX2=' + ('ON' if variant == 'cpu-avx2' else 'OFF'),
                '-DTRANSCRIBE_METAL=' + ('ON' if variant == 'metal' else 'OFF'),
                '-DTRANSCRIBE_VULKAN=OFF', '-DTRANSCRIBE_CUDA=OFF', '-DTRANSCRIBE_HIP=OFF', '-DGGML_CCACHE=OFF']
        if mac:
            arch = {'aarch64-apple-darwin': 'arm64', 'x86_64-apple-darwin': 'x86_64'}[target]
            args += ['-DCMAKE_OSX_ARCHITECTURES=' + arch, '-DCMAKE_OSX_DEPLOYMENT_TARGET=11.0',
                     '-DGGML_METAL_EMBED_LIBRARY=ON']
        run(*args)
        run('cmake', '--build', directory, '--target', 'kindred-cohere', '--config', 'Release', '--parallel', jobs)
        destination = package / ('cohere-' + variant)
        shutil.copy2(directory / 'kindred-cohere', destination)
        destination.chmod(0o755)
        if mac:
            run('codesign', '--force', '--sign', '-', destination)
        members.append(destination)
    for name, upstream in [('TRANSCRIBE-LICENSE.txt', 'LICENSE'), ('TRANSCRIBE-THIRD-PARTY.txt', 'THIRD-PARTY-LICENSES.md')]:
        shutil.copy2(source / upstream, package / name)
        members.append(package / name)
    return members


if __name__ == '__main__':
    print(build(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(','), int(os.environ.get('KINDRED_DICTATION_BUILD_JOBS', '2'))))

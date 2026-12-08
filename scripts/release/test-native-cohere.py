"""Run the packaged Cohere Nano dictation workers on their native platform.

CI evidence only: downloads the pinned public model and a pinned public speech
sample, extracts the exact runtime archive the app embeds, then runs
desktop/dictation/test-cohere.py against each Cohere worker. The CPU worker
must pass. The GPU worker result is recorded either way, because hosted runners
may have no usable Metal or Vulkan device; the app falls back to the CPU worker.
"""
import argparse, hashlib, json, os, pathlib, platform, subprocess, sys, tempfile, time, urllib.request, zipfile

MODEL = ('https://huggingface.co/handy-computer/cohere-transcribe-2.0-nano-gguf/resolve/'
         'e964315c3683c5c767418452ccce0819f455ac11/cohere-transcribe-2.0-nano-Q4_K_M.gguf',
         334728224, '96685bb54510d43e6cd7c729d02931a232466721cc4de3cec5d5d4f3438bcf81')
SPEECH = ('https://raw.githubusercontent.com/ggml-org/whisper.cpp/'
          '371b5a7561823ab2bb32142d2751e35e7534727b/samples/jfk.wav',
          352078, '59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e')


def fetch(spec, destination):
    url, size, digest = spec
    with urllib.request.urlopen(url, timeout=120) as response, destination.open('wb') as out:
        while chunk := response.read(1 << 20):
            out.write(chunk)
    actual = hashlib.file_digest(destination.open('rb'), 'sha256').hexdigest()
    if destination.stat().st_size != size or actual != digest:
        raise SystemExit(f'{destination.name} did not match its pinned size and SHA-256')


def runtime_archive(source, target):
    if 'windows' in target:
        return source / 'desktop/dictation/runtime.zip'
    build = source / 'desktop/target' / target / 'release/build'
    found = [p for p in build.rglob('runtime.zip') if 'kindred-desktop' in str(p) and p.parent.name == 'dictation']
    if not found:
        raise SystemExit('No embedded dictation runtime archive found in the build output')
    return max(found, key=lambda p: p.stat().st_mtime)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', required=True)
    parser.add_argument('--target', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--archive', help='Runtime archive override for local testing')
    args = parser.parse_args()
    source, output = pathlib.Path(args.source).resolve(), pathlib.Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    windows = 'windows' in args.target
    workers = (['cohere-cpu.exe', 'cohere-vulkan.exe'] if windows else ['cohere-cpu', 'cohere-metal']
               if 'apple' in args.target else ['cohere-cpu', 'cohere-cpu-avx2'])
    archive = pathlib.Path(args.archive) if args.archive else runtime_archive(source, args.target)
    result = {'target': args.target, 'machine': platform.machine(), 'platform': platform.platform(),
              'runtime_archive_sha256': hashlib.file_digest(archive.open('rb'), 'sha256').hexdigest(),
              'source_commit': subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip(),
              'workers': {}}
    with tempfile.TemporaryDirectory() as temp:
        temp = pathlib.Path(temp)
        with zipfile.ZipFile(archive) as z:
            for name in workers:
                if name + '.br' in z.namelist():
                    import brotli  # Windows stores the large Vulkan workers brotli-compressed.
                    data = brotli.decompress(z.read(name + '.br'))
                else:
                    data = z.read(name)
                (temp / name).write_bytes(data)
                (temp / name).chmod(0o755)
                result['workers'][name] = {'sha256': hashlib.sha256(data).hexdigest()}
        model, speech = temp / 'model.gguf', temp / 'jfk.wav'
        fetch(MODEL, model)
        fetch(SPEECH, speech)
        for name in workers:
            started = time.monotonic()
            run = subprocess.run([sys.executable, str(source / 'desktop/dictation/test-cohere.py'), str(temp / name),
                                  str(model), str(speech), 'country'], capture_output=True, text=True, timeout=900)
            row = result['workers'][name]
            row.update(exit=run.returncode, seconds=round(time.monotonic() - started, 2), stderr=run.stderr[-3000:])
            try:
                row['result'] = json.loads(run.stdout.strip().splitlines()[-1])
            except (ValueError, IndexError):
                row['stdout'] = run.stdout[-2000:]
    cpu = result['workers'][workers[0]]
    result['passed'] = cpu['exit'] == 0 and cpu.get('result', {}).get('passed') is True
    result['gpu_worker_passed'] = result['workers'][workers[1]]['exit'] == 0
    (output / 'cohere-native.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

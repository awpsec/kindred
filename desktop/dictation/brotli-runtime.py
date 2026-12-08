"""Store the large Vulkan workers in runtime.zip as NAME.br (brotli, quality 11).

Their embedded SPIR-V shaders compress about 2.4x better with brotli than with
deflate, which keeps the signed Windows update under the installed updater's
64 MiB limit. The app installs NAME.br as NAME (dictation.rs). Other members
keep deflate. Member contents, order and timestamps are otherwise unchanged.

Usage: brotli-runtime.py runtime.zip   (requires the brotli module)
"""
import hashlib, json, sys, zipfile
import brotli

SUFFIX = '-vulkan.exe'


def convert(path):
    with zipfile.ZipFile(path) as z:
        members = [(i, z.read(i.filename)) for i in z.infolist()]
    out = []
    for info, data in members:
        if info.filename.endswith('.br'):
            raise SystemExit('Runtime archive is already converted')
        if info.filename.endswith(SUFFIX):
            packed = brotli.compress(data, quality=11, lgwin=24)
            assert brotli.decompress(packed) == data
            out.append((info.filename + '.br', zipfile.ZIP_STORED, packed, info.date_time))
        elif info.filename == 'BUILD.json':
            meta = json.loads(data)
            meta['brotli_members'] = sorted(i.filename for i, _ in members if i.filename.endswith(SUFFIX))
            out.append((info.filename, zipfile.ZIP_DEFLATED, (json.dumps(meta, indent=2) + '\n').encode(), info.date_time))
        else:
            out.append((info.filename, zipfile.ZIP_DEFLATED, data, info.date_time))
    with zipfile.ZipFile(path, 'w') as z:
        for name, method, data, when in out:
            info = zipfile.ZipInfo(name, date_time=when)
            info.compress_type = method
            z.writestr(info, data, compresslevel=9 if method == zipfile.ZIP_DEFLATED else None)
    return {'runtime_bytes': len(open(path, 'rb').read()),
            'runtime_sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest()}


if __name__ == '__main__':
    print(json.dumps(convert(sys.argv[1])))

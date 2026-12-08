"""Resident Cohere worker smoke test with a caller-supplied public speech fixture.
Usage: test-cohere.py WORKER MODEL WAV [EXPECTED_WORD]
"""
import io,json,struct,subprocess,sys,time,wave
worker,model,fixture,*expected=sys.argv[1:]
def wav(pcm):
    b=io.BytesIO()
    with wave.open(b,'wb') as w:w.setparams((1,2,16000,0,'NONE',''));w.writeframes(pcm)
    return b.getvalue()
started=time.monotonic()
p=subprocess.Popen([worker,model],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
try:
    ready=json.loads(p.stdout.readline());loaded=time.monotonic()-started
    assert ready['type']=='ready' and isinstance(ready['gpu'],bool) and ready['backend'] and ready['device'], ready
    def send(b):
        p.stdin.write(struct.pack('<I',len(b))+b);p.stdin.flush();return json.loads(p.stdout.readline())
    assert send(wav(bytes(32000)))=={'type':'transcript','text':''}, 'Silence must not produce captions'
    assert send(wav(b'\x00\x10'*100))['text']=='', 'Clips under 20 ms are empty, not errors'
    with wave.open(fixture) as w:
        assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(1,2,16000)
        pcm=w.readframes(w.getnframes())
    pcm=pcm[:1920000]
    start=time.monotonic();result=send(wav(pcm));elapsed=time.monotonic()-start
    assert result['type']=='transcript' and result['text'].strip() and result['text']==result['text'].lstrip(), result
    for word in expected:assert word.lower() in result['text'].lower(), (word,result['text'])
    # The full 60-second dictation limit decodes in internal chunks, without truncation.
    long=(pcm*(1920000//len(pcm)+1))[:1920000]
    assert len(send(wav(long))['text'])>len(result['text']), 'A 60-second clip must decode every chunk'
    assert send(wav(bytes(32000)))['text']=='', 'Worker stays reusable'
    print(json.dumps({'passed':True,'backend':ready['backend'],'device':ready['device'],'load_seconds':round(loaded,2),
                      'speech_seconds':len(pcm)/32000,'elapsed_seconds':round(elapsed,3),'text':result['text']}))
finally:
    p.terminate();p.wait(timeout=5)

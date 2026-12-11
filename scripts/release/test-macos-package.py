"""Launch an existing DMG on its native Mac architecture and inspect real windows.

Uses a fresh HOME, only local fixture traffic, and existing package bytes. It does
not rebuild/re-sign the app, clear quarantine, change Gatekeeper, start Docker,
use accounts, or publish. A passing launch is separate from Gatekeeper approval.
"""
from pathlib import Path
import argparse,hashlib,json,os,platform,plistlib,re,signal,subprocess,tempfile,time,urllib.request,zipfile

def validate_paste_capture(rows):
 labels=[re.sub(r'^\W+','',label.strip()).casefold() for row in rows for label in row['text']]
 assert any(label in ('paste','e paste') for label in labels),'Standalone visible Paste label missing from native screenshot'
 assert 'return control' in labels,'Visible Return control missing from native screenshot'
 assert 'disposable paste destination' in labels,'Disposable destination missing from native screenshot'

def validate_paste_receipt(expected,native,actual,reads=1,native_error=False):
 assert actual['text']==expected and actual['submits']==0,actual
 assert actual['enterDown']==expected.count('\n'),actual
 assert native['browserClipboardCalls']==0 and native['manualDialogOpen'] is False,native
 assert len(native['nativeCalls'])==reads,native
 assert all(call['command']=='read_clipboard_text' and call['completed'] is True and call['error'] is native_error for call in native['nativeCalls']),native
 if native_error:assert reads==1 and '16,000' in native['nativeCalls'][0]['errorMessage'],native
 keys=[]
 for character in expected:
  point=ord(character);key=0xff0d if character=='\n' else 0xff09 if character=='\t' else point if point<=255 else 0x01000000|point
  keys.extend([(key,True),(key,False)])
 assert actual['receivedSequence']==actual['processedSequence']==len(actual['events']),actual
 assert actual['inputSequence']==actual['processedInputSequence'],actual
 events=actual['events']
 assert actual['keyEvents']==len(keys)==len(events),actual
 assert [(event['key'],event['down']) for event in events]==keys,actual
 assert all(event['sequence']==i+1 and event['processed'] is not None and event['outcome']=='browser-dispatched' for i,event in enumerate(events)),actual
 assert len({event['connectionID'] for event in events})<=1,actual

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--directory',type=Path,required=True);p.add_argument('--source',type=Path,required=True)
p.add_argument('--version',required=True);p.add_argument('--source-commit',required=True)
p.add_argument('--target',choices=['aarch64-apple-darwin','x86_64-apple-darwin'],required=True)
p.add_argument('--output',type=Path,required=True)
p.add_argument('--reuse-native-validation',type=Path,help='Previous passing validation for the exact unchanged native executable; resource-only repacks')
p.add_argument('--reuse-installation-validation',type=Path,help='Completed installation subcheck for this exact DMG; rerun all GUI checks without recompiling tests')
a=p.parse_args()
assert not (a.reuse_native_validation and a.reuse_installation_validation)
assert platform.system()=='Darwin','Run on a Mac with a GUI session'
arch='arm64' if a.target.startswith('aarch64') else 'x86_64'
assert platform.machine()==arch,'Use a native runner for this package'
out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
tools=Path(__file__).resolve().parent
manifest=json.loads((a.directory/f'build-{a.target}.json').read_text())
assert manifest['target']==a.target and manifest['version']==a.version and manifest['source_commit']==a.source_commit
assert len(manifest['assets'])==1 and manifest['assets'][0]['kind']=='dmg'
entry=manifest['assets'][0];assert Path(entry['name']).name==entry['name']
dmg=(a.directory/entry['name']).resolve()
assert dmg.stat().st_size==entry['bytes'] and hashlib.sha256(dmg.read_bytes()).hexdigest()==entry['sha256']
assert subprocess.check_output(['git','-C',str(a.source),'rev-parse','HEAD'],text=True).strip()==a.source_commit
proof={'passed':False,'version':a.version,'target':a.target,'source_commit':a.source_commit,'dmg_sha256':entry['sha256'],'host_arch':platform.machine(),'macos':platform.mac_ver()[0],'no_security_settings_changed':True}
def command(args,name,required=True,**kwargs):
 r=subprocess.run([str(x) for x in args],capture_output=True,text=True,timeout=kwargs.pop("timeout",90),**kwargs)
 (out/name).write_text(r.stdout+r.stderr)
 if required:assert r.returncode==0,f'{name}: command failed ({r.returncode})'
 return r
def stop(child):
 if child is not None and child.poll() is None:
  os.killpg(child.pid,signal.SIGTERM)
  try:child.wait(timeout=8)
  except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
def wait_report(folder,phase,child):
 for _ in range(150):
  assert child.poll() is None,'Native app exited'
  path=folder/'reports.json'
  if path.exists():
   try:reports=json.loads(path.read_text())
   except json.JSONDecodeError:reports=[]
   assert all(r.get('passed') for r in reports),reports
   match=next((r for r in reports if r.get('phase')==phase),None)
   if match:return match
  time.sleep(.2)
 raise AssertionError('Native UI did not report '+phase)
def capture(child,name,required_words,render_wait=0,window_title=None,allow_transition=False):
 deadline=time.monotonic()+render_wait
 observations=[]
 while True:
  assert child.poll() is None,'Native app exited'
  r=command([out/'window-proof',child.pid,out/name]+([window_title] if window_title else []),name+'.log',required=False)
  if r.returncode==3 and allow_transition and render_wait>0:
   try:observation=json.loads(r.stdout)
   except json.JSONDecodeError:raise AssertionError(f'{name}: Invalid transition observation')
   assert set(observation)=={'observation','pid','window_id','status'} and observation['observation']=='test_app_window_capture_pending' and observation['pid']==child.pid and type(observation['window_id']) is int and observation['window_id']>0 and observation['status']==1 and not r.stderr.strip(),f'{name}: Invalid transition observation'
   rows=[]
  elif r.returncode==2:
   try:observation=json.loads(r.stdout)
   except json.JSONDecodeError:raise AssertionError(f'{name}: Invalid absent-window observation')
   assert observation=={'observation':'no_visible_test_app_window','pid':child.pid} and not r.stderr.strip(),f'{name}: Invalid absent-window observation'
   rows=[]
  else:
   assert r.returncode==0,f'{name}: command failed ({r.returncode})'
   rows=json.loads((out/name/'windows.json').read_text())
  observations.append({'returncode':r.returncode,'visible_windows':len(rows),'remaining_render_seconds':max(0,deadline-time.monotonic())})
  (out/(name+'-observations.json')).write_text(json.dumps(observations,indent=2))
  text=' '.join(s for row in rows if window_title is None or row['title']==window_title for s in row['text']).lower()
  rendered=bool(rows) and all(word.lower() in text for word in required_words)
  if rendered or time.monotonic()>=deadline:break
  time.sleep(min(.5,max(0,deadline-time.monotonic())))
 assert rendered,f'{name}: No visible test-app window by render deadline' if r.returncode in (2,3) else f'{name}: expected UI text missing from captured windows'
 return rows
child=server=None;mounted=False
try:
 command(['hdiutil','verify',dmg],'dmg-integrity.log')
 command(['swiftc',tools/'mac-window-proof.swift','-o',out/'window-proof'],'capture-compile.log')
 command(['swiftc',tools/'mac-app-focus.swift','-o',out/'app-focus'],'focus-compile.log')
 with tempfile.TemporaryDirectory(prefix='kindred-mac-validation-') as temp:
  temp=Path(temp);mount=temp/'volume';mount.mkdir()
  command(['hdiutil','attach','-readonly','-nobrowse','-mountpoint',mount,dmg],'mount.log');mounted=True
  try:
   apps=list(mount.glob('*.app'));assert len(apps)==1
   app=temp/'Applications'/apps[0].name;app.parent.mkdir()
   command(['ditto',apps[0],app],'copy-app.log')
  finally:
   command(['hdiutil','detach',mount],'unmount.log');mounted=False
  info=plistlib.loads((app/'Contents/Info.plist').read_bytes());assert info['CFBundleShortVersionString']==a.version
  if (a.source/'branding/team-shadows.json').is_file():
   icon_name=info.get('CFBundleIconFile','')
   assert icon_name and Path(icon_name).name==icon_name,'Missing or invalid packaged Mac icon'
   icon=app/'Contents/Resources'/(icon_name if icon_name.endswith('.icns') else icon_name+'.icns')
   approved=a.source/'desktop/icons/macos.icns'
   assert icon.read_bytes()==approved.read_bytes(),'Packaged Mac icon differs from approved light artwork'
   command(['swift',tools/'mac-brand-proof.swift',app,out],'macos-brand.log')
   brand=json.loads((out/'macos-brand.json').read_text());assert brand['passed'] is True
   proof['approved_light_branding']={**brand,'icns_sha256':hashlib.sha256(icon.read_bytes()).hexdigest()}
  assert isinstance(info.get('NSMicrophoneUsageDescription'),str) and info['NSMicrophoneUsageDescription'].strip(),'Mac app is missing its microphone purpose declaration'
  executable=app/'Contents/MacOS'/info['CFBundleExecutable']
  assert arch in command(['lipo','-archs',executable],'architecture.log').stdout.split()
  resource=app/'Contents/Resources/standalone.zip'
  assert resource.read_bytes()==(a.source/'desktop/standalone.zip').read_bytes()
  with zipfile.ZipFile(resource) as z:assert z.testzip() is None
  proof['minimum_macos']=info.get('LSMinimumSystemVersion')
  proof['standalone_payload_exact']=True
  proof['codesign_verify_exit']=command(['codesign','--verify','--deep','--strict','--verbose=2',app],'codesign-verify.log',False).returncode
  assert proof['codesign_verify_exit']==0,'Mac app bundle signature is invalid or missing'
  command(['codesign','-dv','--verbose=4',app],'codesign-details.log',False)
  entitlements=plistlib.loads(command(['codesign','--display','--entitlements',':-',app],'codesign-entitlements.log').stdout.encode())
  assert entitlements.get('com.apple.security.device.audio-input') is True,'Mac app signature is missing the audio-input entitlement'
  proof['microphone_usage_declared']=True;proof['audio_input_entitlement']=True
  assessment=command(['spctl','--assess','--type','execute','--verbose=4',app],'gatekeeper.log',False)
  proof['gatekeeper_accepted']=assessment.returncode==0
  proof['gatekeeper_note']='Unsigned/unnotarized acceptance remains separate from direct launch. No security override was applied.'
  env={k:v for k,v in os.environ.items() if not k.startswith('KINDRED_')}
  home=temp/'home';home.mkdir();env.update(HOME=str(home),CFFIXED_USER_HOME=str(home))
  with (out/'onboarding-process.log').open('w') as log:
   child=subprocess.Popen([str(executable),'--profiles'],env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   time.sleep(12);capture(child,'onboarding',(['Welcome to Kindred','On this computer','Connect to a server'] if tuple(map(int,a.version.split('.'))) >= (0,80,0) else ['Accounts','Add account','Standalone']))
   stop(child);child=None
  data=home/'Library/Application Support/Kindred';data.mkdir(parents=True,exist_ok=True)
  test_env={**os.environ,'KINDRED_TEST_MAC_APP':str(app),'KINDRED_TEST_MAC_DMG':str(dmg),'KINDRED_TEST_MAC_DATA':str(data)}
  if a.reuse_installation_validation:
   prior=json.loads(a.reuse_installation_validation.read_text())
   for key in ['version','target','source_commit','dmg_sha256']:assert prior[key]==proof[key],key
   assert prior['native_client_replacement_and_failure_preservation'] is True
   assert prior['standalone_payload_exact'] is True and prior['codesign_verify_exit']==0
   proof['native_client_replacement_and_failure_preservation']=True
   proof['exact_package_installation_validation_reused_from']=prior
   (data/'standalone-preservation-marker').write_bytes(b'Existing standalone data')
  elif a.reuse_native_validation:
   prior=json.loads(a.reuse_native_validation.read_text());repack=manifest['packaging']
   assert repack['operation']=='standalone-resource-refresh' and repack['application_recompiled'] is False
   assert prior['passed'] and prior['native_client_replacement_and_failure_preservation']
   assert prior['source_commit']==manifest['native_source_commit']==repack['input_manifest']['source_commit']
   assert prior['dmg_sha256']==repack['input_manifest']['assets'][0]['sha256']
   assert any(c.get('native_code_unchanged') and c.get('bundle_resealed') for c in repack['checks'])
   proof['unchanged_native_installation_validation_reused_from']=prior
   (data/'standalone-preservation-marker').write_bytes(b'Existing standalone data')
  else:
   command(['cargo','test','--release','--locked','--manifest-path',a.source.resolve()/'desktop/Cargo.toml','--target',a.target,'mac_update::tests::native_candidate_installation','--','--ignored','--exact','--nocapture'],'native-client-install.log',env=test_env,timeout=900)
   proof['native_client_replacement_and_failure_preservation']=True
  before_marker=(data/'standalone-preservation-marker').read_bytes()
  fixture=out/'fixture';fixture.mkdir()
  with (out/'fixture-server.log').open('w') as server_log,(out/'connected-process.log').open('w') as app_log:
   paste_selected=os.environ.get('KINDRED_TEST_MAC_PASTE_SELECTED')=='1'
   server=subprocess.Popen(['node',str(tools/'native-smoke-server.cjs'),str(a.source.resolve()),str(fixture)],env=os.environ.copy(),stdout=server_log,stderr=subprocess.STDOUT,start_new_session=True)
   for _ in range(300 if paste_selected else 100):
    if (fixture/'fixture.json').exists():break
    assert server.poll() is None,'Fixture server exited';time.sleep(.1)
   url=json.loads((fixture/'fixture.json').read_text())['url']
   env['KINDRED_CLIENT_ONLY']='1'
   # Keep public-feed discovery local and deterministic; signatures are still verified.
   env.update(HTTPS_PROXY=url,https_proxy=url,NO_PROXY='localhost,127.0.0.1,::1',no_proxy='localhost,127.0.0.1,::1')
   env['KINDRED_UPDATE_SESSION']=json.dumps({'server':url,'profile_id':'legacy','token':'native-test-token-only','remember':False,'expires':int(time.time())+300})
   child=subprocess.Popen([str(executable)],env=env,stdout=app_log,stderr=subprocess.STDOUT,start_new_session=True)
   chat=wait_report(fixture,'chat',child);assert chat['clientVersion']==a.version and chat['errors']==[],chat
   assert chat.get('secureContext') and chat.get('microphoneCaptureAvailable') and chat.get('audioContextAvailable'),'Native WKWebView does not expose microphone capture and WebAudio: '+str(chat)
   assert (data/'standalone-preservation-marker').read_bytes()==before_marker
   proof['native_client_launch_and_session_handoff' if a.reuse_native_validation else 'native_updated_client_launch_and_session_handoff']=True
   proof['native_microphone_api_available']=True
   # The fixture already asserted the exact response in the rendered chat DOM.
   # Its image can scroll that response out of view; OCR of a tiny sidebar preview
   # is not a reliable second text assertion. Verify the native chat shell here.
   capture(child,'chat',['Piper','Message Piper'])
   if paste_selected:
    assert json.loads((fixture/'fixture.json').read_text())['pasteDestination'] is True
    writer=out/'clipboard-fixture'
    command(['swiftc',tools/'mac-paste-smoke/clipboard-fixture.swift','-o',writer],'clipboard-compile.log',timeout=60)
    def paste_phase(phase):
     request=urllib.request.Request(url+'/fixture/phase',data=json.dumps({'phase':phase}).encode(),headers={'Content-Type':'application/json'},method='POST')
     with urllib.request.urlopen(request,timeout=5) as response:response.read()
     return wait_report(fixture,phase,child)
    def paste_oracle(action,**body):
     request=urllib.request.Request(url+'/fixture/mac-paste/oracle/'+action,data=json.dumps(body).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer native-test-token-only'},method='POST')
     with urllib.request.urlopen(request,timeout=15) as response:result=json.load(response)
     if action=='snapshot':
      binding=result['sourceBinding']
      assert binding=={'sourceCommit':a.source_commit,'appSha256':hashlib.sha256((a.source/'ui/app.js').read_bytes()).hexdigest(),'vendorSha256':hashlib.sha256((a.source/'ui/vendor.js').read_bytes()).hexdigest(),'adapterSha256':hashlib.sha256((tools/'mac-paste-smoke/rfb-browser.cjs').read_bytes()).hexdigest(),'dependencyLockSha256':hashlib.sha256((tools/'mac-paste-smoke/package-lock.json').read_bytes()).hexdigest()},binding
     return result
    paste_phase('mac-paste-open')
    observations=[]
    for mode,expected in [('text','Aé中😀\nZ'),('empty',''),('nontext',''),('oversized','')]:
     paste_oracle('clear')
     command([writer,mode],'clipboard-'+mode+'.log',input=expected,timeout=10)
     phase='mac-paste-'+mode
     native=paste_phase(phase)
     actual=paste_oracle('snapshot',label=phase)
     validate_paste_receipt(expected,native,actual,native_error=mode=='oversized')
     paste_windows=capture(child,phase,['Paste','Return control','Disposable Paste destination'])
     validate_paste_capture(paste_windows)
     observations.append({'phase':phase,'native':native,'destination':actual})
    for phase in ['mac-paste-reconnect','mac-paste-control-loss']:
     paste_oracle('clear')
     command([writer,'text'],phase+'-clipboard.log',input='Aé中😀\nZ',timeout=10)
     native=paste_phase(phase);actual=paste_oracle('snapshot',label=phase)
     assert native['uiCancellationAfterNativeRead'] is True
     validate_paste_receipt('',native,actual)
     observations.append({'phase':phase,'native':native,'destination':actual,'scope':'UI cancellation after a completed native read'})
    paste_oracle('clear')
    command([writer,'text'],'clipboard-no-control.log',input='Aé中😀\nZ',timeout=10)
    native=paste_phase('mac-paste-no-control');actual=paste_oracle('snapshot',label='mac-paste-no-control')
    validate_paste_receipt('',native,actual,reads=0)
    observations.append({'phase':'mac-paste-no-control','native':native,'destination':actual})
    proof['native_paste_smoke']={'passed':True,'native_executable_sha256':hashlib.sha256(executable.read_bytes()).hexdigest(),'fixture_sha256':hashlib.sha256((tools/'native-smoke-server.cjs').read_bytes()).hexdigest(),'adapter_hashes':{name:hashlib.sha256((tools/'mac-paste-smoke'/name).read_bytes()).hexdigest() for name in ['package.json','package-lock.json','rfb-browser.cjs','clipboard-fixture.swift']},'tools_source_commit':subprocess.check_output(['git','-C',str(tools),'rev-parse','HEAD'],text=True).strip(),'cases':observations,'destination':'synthetic loopback RFB to actual Chromium textarea','physical_mouse_verified':False,'installed_guest_vnc_verified':False,'pending_native_read_races_verified':False,'os_privacy_prompts_verified':False,'sound_audibility_verified':False}
    paste_phase('mac-paste-close')
   if tuple(map(int,a.version.split('.'))) >= (0,59,0):
    frames=[]
    for mode in ['light','dark','maximize','restore','fullscreen','windowed','local-access']:
     phase='frame-'+mode
     request=urllib.request.Request(url+'/fixture/phase',data=json.dumps({'phase':phase}).encode(),headers={'Content-Type':'application/json'},method='POST')
     with urllib.request.urlopen(request) as response:response.read()
     frame=wait_report(fixture,phase,child)
     assert frame['nativeControls'] and frame['width']>=640 and frame['height']>=400
     windows=capture(child,phase,['Piper'],render_wait=3 if mode in ['fullscreen','windowed','maximize','restore'] else 0,allow_transition=mode in ['fullscreen','windowed','maximize','restore'])
     frames.append({'phase':phase,'width':frame['width'],'height':frame['height'],'windows':windows})
    proof['native_window_frame_checks']=frames
   gui_failures=[]
   try:
    command([out/'app-focus','foreground',child.pid],'notch-foreground-focus.log')
    request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"notch-foreground"}',headers={'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(request) as response:response.read()
    wait_report(fixture,'notch-foreground',child);time.sleep(.5)
    windows=capture(child,'notch-foreground',['Piper'])
    assert not any(w['title']=='Kindred notification' for w in windows),'Foreground app must suppress notch notifications'
    proof['native_notch_foreground_suppressed']=True
    request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"notch-preview"}',headers={'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(request) as response:response.read()
    wait_report(fixture,'notch-preview',child);time.sleep(.25)
    windows=capture(child,'notch-preview',['Kindred notifications'],render_wait=1.5,window_title='Kindred notification')
    preview_banner=next(w for w in windows if w['title']=='Kindred notification')
    proof['native_notch_preview_visible_while_foreground']=True
    focus=json.loads(command([out/'app-focus','background',child.pid],'notch-background-focus.log').stdout)
    # Start outside the known notification frame, then enter its visible card
    # immediately after presentation. OCR of two windows can consume most of the
    # three-second dismissal timer; do not put it in front of the hover action.
    bounds=preview_banner['bounds']
    if focus['canPostEvents']:
     command([out/'app-focus','move',child.pid,bounds['X']+bounds['Width']/2,bounds['Y']+bounds['Height']+30],'notch-hover-outside.log')
    request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"notch"}',headers={'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(request) as response:response.read()
    wait_report(fixture,'notch',child);time.sleep(.25)
    hover_started=None
    if focus['canPostEvents']:
     command([out/'app-focus','move',child.pid,bounds['X']+bounds['Width']/2,bounds['Y']+60],'notch-hover-move.log')
     hover_started=time.monotonic()
    windows=capture(child,'notch',['Kindred notifications'],render_wait=1.5,window_title='Kindred notification')
    # The island is one transparent frame under the camera (440x162 without a notch);
    # only the drawn card, the top ~94 pt around the centre, takes the pointer.
    banner=next(w for w in windows if w['title']=='Kindred notification' and w['bounds']['Width']<=500 and w['bounds']['Height']<=250)
    proof['native_notch_notification_rendered']=True
    focus=json.loads(command([out/'app-focus','status',child.pid],'notch-background-preserved.log').stdout)
    assert focus['active'] is False,'Notch presentation stole focus'
    bounds=banner['bounds']
    if focus['canPostEvents']:
     assert hover_started is not None
     time.sleep(max(0,5-(time.monotonic()-hover_started)))
     hovered=capture(child,'notch-hover',['Kindred notifications'],window_title='Kindred notification')
     assert any(w['title']=='Kindred notification' for w in hovered),'Hover must keep the native notch notification visible beyond its watchdog deadline'
     proof['native_notch_hover_extends_deadline']=True
     proof['native_notch_hover_seconds']=time.monotonic()-hover_started
     command([out/'app-focus','click',child.pid,bounds['X']+bounds['Width']/2+100,bounds['Y']+60],'notch-surface-click.log')
     proof['native_notch_surface_click_activated_app']=True
    else:
     proof['native_notch_surface_click_unverified_reason']='GUI runner does not grant event-posting permission; no OS security setting changed'
     command([out/'app-focus','foreground',child.pid],'notch-return-focus.log')
   except Exception as error:
    # Independent updater evidence must still be collected when the transient
    # notch preview fails. The release remains blocked by the deferred failure.
    import traceback
    gui_failures.append('Notch validation: '+str(error))
    proof['native_gui_failures']=gui_failures
    (out/'notch-validation-error.txt').write_text(traceback.format_exc())
   request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"updater"}',headers={'Content-Type':'application/json'},method='POST')
   with urllib.request.urlopen(request) as response:response.read()
   wait_report(fixture,'updater',child);time.sleep(3)
   # Preserve the initial window and activation evidence before foregrounding.
   command([out/'window-proof',child.pid,out/'client-updater-before-focus'],'client-updater-before-focus.log')
   command([out/'app-focus','status',child.pid],'client-updater-focus-before.log')
   # Inspect this interactive panel with Kindred active, as a user opens it.
   command([out/'app-focus','foreground',child.pid],'client-updater-foreground.log')
   command([out/'app-focus','status',child.pid],'client-updater-focus-after.log')
   # Chat performs its own feed checks; preserve phase and user-agent evidence
   # even when the native updater never loads far enough to request the feed.
   feed=fixture/'signed-feed.json'
   proof['updater_feed_requests_before_capture']=json.loads(feed.read_text()) if feed.exists() else {'served':False}
   capture(child,'client-updater',['up to date','Kindred update'],render_wait=15,window_title='Kindred update')
   assert json.loads((fixture/'signed-feed.json').read_text())['served']
   proof['native_client_update_window_and_signed_feed']=True
   request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"accounts"}',headers={'Content-Type':'application/json'},method='POST')
   with urllib.request.urlopen(request) as response:response.read()
   wait_report(fixture,'accounts',child);time.sleep(3)
   capture(child,'accounts',['Accounts','Add account'])
   stop(child);child=None
   request=urllib.request.Request(url+'/fixture/phase',data=b'{"phase":"native-dictation"}',headers={'Content-Type':'application/json'},method='POST')
   with urllib.request.urlopen(request) as response:response.read()
   child=subprocess.Popen([str(executable)],env=env,stdout=app_log,stderr=subprocess.STDOUT,start_new_session=True)
   proof['native_system_dictation_bridge']=wait_report(fixture,'native-dictation',child)
   stop(child);child=None
   command(['node',a.source.resolve()/'tools/frontend/test-native-workspace-artifacts.cjs'],'native-artifact-rendering.log',env={**env,'KINDRED_NATIVE_EXE':str(executable),'KINDRED_NATIVE_WINDOW_PROBE':str(out/'window-proof')},timeout=90)
   proof['native_sandboxed_artifact_rendering']=True
   command(['node',tools/'native-foreground-smoke.cjs','--source',a.source.resolve(),'--exe',executable,'--focus',out/'app-focus','--output',out/'native-foreground'],'native-foreground.log',env=env,timeout=60)
   proof['native_foreground_refresh']=json.loads((out/'native-foreground/result.json').read_text())
   assert not gui_failures,'; '.join(gui_failures)


   stop(child);child=None;stop(server);server=None
  proof.update(passed=True,onboarding_rendered=True,hosted_chat_rendered=True,native_account_ipc=True,bundled_accounts_window_rendered=True,external_accounts_used=False,standalone_server_started=False)
except Exception:
 # Keep the actual native window on failure, including chat-loading diagnostics.
 if child is not None and child.poll() is None:
  try:command([out/'window-proof',child.pid,out/'failure'],'failure-capture.log',False)
  except Exception as capture_error:(out/'failure-capture-error.txt').write_text(str(capture_error))
 raise
finally:
 stop(child);stop(server)
 if mounted:subprocess.run(['hdiutil','detach',str(mount)],capture_output=True)
 (out/'macos-validation.json').write_text(json.dumps(proof,indent=2))
print(json.dumps(proof,indent=2))

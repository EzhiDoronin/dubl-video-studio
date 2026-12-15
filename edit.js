function theatre(on){
 document.body.classList.toggle('theatre',on)
 document.body.classList.remove('clear')
 if(!on&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{})
}
$('#leave').onclick=()=>theatre(false)
$('#expand').onclick=()=>theatre(true)
$('#quickCam').onclick=toggleCamera
$('#native').hidden=!document.documentElement.requestFullscreen
$('#native').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{ $('#native').hidden=true }
}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))theatre(false)})
const paths={
 scissors:'M9 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 9l12 10M9 16 21 5',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 undo:'M9 4 3 10l6 6M3 10h11q7 0 7 9',redo:'M15 4l6 6-6 6M21 10H10q-7 0-7 9',
 prev:'M15 5l-7 7 7 7',plus:'M4 12h16M12 4v16',minus:'M4 12h16',home:'M5 4v16M19 5 8 12l11 7Z',
 trim:'M8 4H4v16h4M16 4h4v16h-4M8 12h8m-6-2-2 2 2 2m4-4 2 2-2 2',
 cutL:'M14 3v18M10 7H3v10h7m-6-7 5 4m0-4-5 4M18 7h3v10h-3',
 cutR:'M10 3v18M14 7h7v10h-7m6-7-5 4m0-4 5 4M6 7H3v10h3'
}
Object.assign(icons,paths)
document.body.insertAdjacentHTML('beforeend',`
<dialog id="editor">
<div id="editHead"><button id="done" aria-label="Назад">${icon('prev')}</button><h2 id="heading">Монтаж</h2><button id="render" class="primary">${icon('download')}Сохранить</button></div>
<div id="screenEdit"><video id="viewer" playsinline preload="auto"></video><canvas id="framed" hidden></canvas><div id="mask" hidden><div id="box"></div></div></div>
<div id="cutUI" hidden>
<div id="transport"><div><strong id="stamp"></strong><span id="duration"></span></div><button id="watch" aria-label="Смотреть">${icon('play')}</button><div><button id="undo" aria-label="Отменить">${icon('undo')}</button><button id="redo" aria-label="Повторить">${icon('redo')}</button></div></div>
<div id="normal">
<div id="timeline"><div id="reel"><div id="ticks"></div><div id="clips"></div></div><div id="needle"></div></div>
<div id="scale"><button id="rewind" aria-label="В начало">${icon('home')}</button><small id="selected"></small><button id="minus" aria-label="Уменьшить">${icon('minus')}</button><button id="plus" aria-label="Увеличить">${icon('plus')}</button></div>
<p id="message" aria-live="polite"></p>
<div id="actions">
<button id="split">${icon('scissors')}Разделить</button>
<button id="remove">${icon('trash')}Удалить</button>
<button id="trimTab">${icon('trim')}Обрезать</button>
<button id="frameTab">${icon('crop')}Кадр</button></div>
<div id="trimTools" hidden><button id="cutL">${icon('cutL')}Убрать слева</button><button id="cutR">${icon('cutR')}Убрать справа</button><button id="finishTrim">Готово</button></div>
</div>
<div id="frameTools" hidden><p>Двигайте рамку пальцем. В ролике останется только область внутри.</p><div class="tools" id="ratios"><button data-r="0">Исходный</button><button data-r="1">1:1</button><button data-r="1.7777777778">16:9</button><button data-r="0.5625">9:16</button></div>
<label>Зум<input type="range" id="magnify" min="100" max="350" value="100"><output id="mag"></output></label>
<div class="tools"><button id="cancelFrame">Отмена</button><button class="primary" id="applyFrame">Применить</button></div></div>
</div>
<div id="working" hidden><p>Загружаем видео…</p><progress id="percent" max="1"></progress><button id="cancelRender">Отмена</button></div>
<div id="saveUI" hidden><h2>Видео готово</h2><p id="hint"></p><div class="tools"><button id="share" class="primary">Сохранить в «Фото»</button><a id="download">Скачать файл</a></div><div class="tools"><button id="resume">Продолжить монтаж</button><button id="back">К оригиналу</button></div></div>
</dialog>`)
const editor=$('#editor'),viewer=$('#viewer'),line=$('#timeline'),reel=$('#reel')
let sourceFile,videoFile,total=0,parts=[],historyCuts=[],session,mediaNode,editorBus,editorAudio,version=0
let cursor=0,active=0,zoomFactor=1,unit=1,redoList=[],dragging=null,playID=0,running=false,shots=[],sample,ready=false
const sum=()=>parts.reduce((n,[a,b])=>n+b-a,0)
const startAt=i=>parts.slice(0,i).reduce((n,[a,b])=>n+b-a,0)
const fmt=t=>time(Math.max(t,0))+'.'+Math.floor(Math.max(t,0)*10%10)
function hint(msg){$('#message').textContent=msg}
function guidance(){
 hint(tool==='edges'?'Передвиньте ленту к месту обрезки. Выберите, какую сторону выделенного клипа убрать.':parts.length===1?'Двигайте ленту под черту и нажмите «Разделить». Чтобы укоротить клип, тяните его края.':'Коснитесь ненужного клипа и нажмите «Удалить». Для вырезания середины разделите ещё раз.')
}
function snapshot(){return {parts:parts.map(a=>a.slice()),frame:{...cropState},cursor,active}}
function remember(state=snapshot()){historyCuts.push(state);redoList=[]}
function restore(from,to){
 if(!from.length)return
 stopPreview();to.push(snapshot());const state=from.pop()
 parts=state.parts;cropState=state.frame;active=state.active;cursor=state.cursor
 paintTrack();seekClip(cursor,active);guidance()
}
$('#undo').onclick=()=>restore(historyCuts,redoList)
$('#redo').onclick=()=>restore(redoList,historyCuts)
function buttons(){
 $('#undo').disabled=!historyCuts.length;$('#redo').disabled=!redoList.length
 $('#remove').disabled=parts.length<2
 $('#selected').textContent='Клип '+(active+1)+' из '+parts.length
 $('#stamp').textContent=fmt(cursor);$('#duration').textContent=' / '+fmt(sum())
 $('#minus').disabled=zoomFactor<=.5;$('#plus').disabled=zoomFactor>=16
}
function moveReel(){
 reel.style.transform='translate3d('+(-cursor*unit)+'px,0,0)'
 buttons()
}
function paintTrack(){
 if(!ready||!line.clientWidth)return
 unit=Math.max(line.clientWidth*.8/sum(),Math.min(70,30000/sum()))*zoomFactor
 const step=[.1,.25,.5,1,2,5,10,15,30,60,120,300,600,1200,3600].find(n=>n*unit>58)||7200
 let ticks=''
 for(let t=0;t<=sum();t+=step)ticks+='<span style="left:'+t*unit+'px">'+(step<1?fmt(t):time(t))+'</span>'
 $('#ticks').innerHTML=ticks
 const lane=$('#clips');lane.replaceChildren()
 parts.forEach(([a,b],i)=>{
  const clip=document.createElement('div')
  clip.dataset.index=i;clip.className='clip'+(active===i?' picked':'')
  clip.style.width=(b-a)*unit+'px'
  const strip=document.createElement('div');strip.className='strip';clip.append(strip)
  const count=Math.min(160,Math.max(1,Math.round((b-a)*unit/108)))
  for(let j=0;j<count;j++){
   const tile=document.createElement('div'),t=a+(b-a)*(j+.5)/count
   tile.dataset.t=t;strip.append(tile)
  }
  if(active===i)clip.insertAdjacentHTML('beforeend','<span data-side="0"></span><span data-side="1"></span>')
  lane.append(clip)
 })
 paintShots();moveReel()
}
function paintShots(){
 if(!shots.length)return
 for(const tile of document.querySelectorAll('.strip div')){
  const t=+tile.dataset.t
  const s=shots.reduce((p,q)=>Math.abs(p.t-t)<Math.abs(q.t-t)?p:q)
  if(tile.dataset.pic!==s.url){tile.dataset.pic=s.url;tile.style.backgroundImage='url('+s.url+')'}
 }
}
function thumbnails(id){
 const v=sample=document.createElement('video')
 v.muted=true;v.playsInline=true;v.preload='auto';document.body.append(v)
 const c=document.createElement('canvas');c.width=144;c.height=108
 const g=c.getContext('2d')
 const count=Math.min(50,Math.max(10,Math.ceil(total/2)))
 let n=0
 function next(){
  if(id!==version||v!==sample)return
  if(n>=count){releaseSample();return}
  v.currentTime=Math.min(total*.999,(n+.5)/count*total)
 }
 v.onloadedmetadata=next
 v.onseeked=()=>{
  if(version!==id||v!==sample)return
  let k=Math.min(144/v.videoWidth,108/v.videoHeight);g.fillStyle="#e1e1f4";g.fillRect(0,0,144,108)
  g.drawImage(v,(144-v.videoWidth*k)/2,(108-v.videoHeight*k)/2,v.videoWidth*k,v.videoHeight*k)
  shots.push({t:v.currentTime,url:c.toDataURL('image/jpeg',.7)})
  n++;paintShots();setTimeout(next,35)
 }
 v.src=result
}
function releaseSample(){if(sample){sample.onseeked=sample.onloadedmetadata=null;sample.removeAttribute('src');sample.load();sample.remove();sample=null}}
function currentIndex(t){let pos=0;for(let i=0;i<parts.length;i++){pos+=parts[i][1]-parts[i][0];if(t<pos-.00001)return i}return parts.length-1}
function setActive(i){
 if(i===active)return
 active=i;paintTrack()
}
function seekClip(t,i){
 cursor=clamp(t,0,sum());setActive(i??currentIndex(cursor))
 const [a,b]=parts[active]
 viewer.currentTime=clamp(a+cursor-startAt(active),a,Math.max(a,b-.015))
 moveReel()
}
function showCrop(){
 if(!ready||session||tool==='frame')return
 const c=$('#framed'),rect=frameRect(cropState)
 c.hidden=cropState.r===0&&cropState.z===1
 if(c.hidden||viewer.readyState<2)return
 const k=Math.min(1,1200/Math.max(rect.w,rect.h))
 if(c.width!==Math.round(rect.w*k)||c.height!==Math.round(rect.h*k)){c.width=Math.round(rect.w*k);c.height=Math.round(rect.h*k)}
 c.getContext('2d').drawImage(viewer,rect.x,rect.y,rect.w,rect.h,0,0,c.width,c.height)
}
viewer.onseeked=showCrop;viewer.onloadeddata=showCrop
function stopPreview(){running=false;playID++;viewer.pause();$('#watch').innerHTML=icon('play')}
function togglePlay(){
 if(!ready||session||tool==='frame')return
 if(running)return stopPreview()
 if(cursor>=sum()-.025)seekClip(0)
 const id=++playID;running=true;$('#watch').innerHTML=icon('pause')
 editorAudio?.resume()
 function segment(){
  const [a,b]=parts[active],base=startAt(active)
  viewer.play().then(()=>{
   function loop(){
    if(id!==playID)return
    const t=viewer.currentTime;cursor=base+clamp(t-a,0,b-a);moveReel();showCrop()
    if(viewer.ended||(!viewer.seeking&&t>=b-.012)){
     if(active===parts.length-1){cursor=sum();moveReel();stopPreview();return}
     seekClip(base+b-a,active+1);segment();return
    }
    requestAnimationFrame(loop)
   }
   loop()
  }).catch(()=>{if(id===playID){stopPreview();hint('Не удалось запустить видео. Попробуйте ещё раз.')}})
 }
 segment()
}
$('#watch').onclick=togglePlay
$('#screenEdit').onclick=()=>{if(!$('#cutUI').hidden)togglePlay()}
$('#rewind').onclick=()=>{stopPreview();seekClip(0)}
for(const sign of ['plus','minus'])$('#'+sign).onclick=()=>{zoomFactor=clamp(zoomFactor*(sign==='plus'?2:.5),.5,16);paintTrack()}
new ResizeObserver(()=>{if(ready&&!session)paintTrack()}).observe(line)
line.onpointerdown=e=>{
 if(dragging||!ready)return
 stopPreview();line.setPointerCapture(e.pointerId)
 dragging={x:e.clientX,side:e.target.dataset.side,unit,state:snapshot(),hit:e.target.closest('.clip')?.dataset.index}
}
line.onpointermove=e=>{
 const d=dragging;if(!d||!line.hasPointerCapture(e.pointerId))return
 const dx=e.clientX-d.x
 if(!d.moved&&Math.abs(dx)<3)return
 d.moved=true
 if(d.side==null){seekClip(d.state.cursor-dx/d.unit);return}
 const [a,b]=d.state.parts[active]
 if(d.side==='0')parts[active][0]=clamp(a+dx/d.unit,parts[active-1]?.[1]||0,b-.08)
 else parts[active][1]=clamp(b+dx/d.unit,a+.08,parts[active+1]?.[0]??total)
 const edge=parts[active][+d.side]
 cursor=startAt(active)+edge-parts[active][0]
 viewer.currentTime=Math.max(parts[active][0],edge-(+d.side?.015:0))
 paintTrack();reel.style.transform='translateX('+(d.x+dx-line.getBoundingClientRect().left-line.clientWidth/2-cursor*unit)+'px)';hint('Отпустите край, чтобы сохранить обрезку.')
}
function endDrag(e){
 const d=dragging;if(!d)return
 dragging=null
 if(d.moved&&d.side!=null){remember(d.state);paintTrack();guidance()}
 if(!d.moved&&e.type==='pointerup'){
  const box=line.getBoundingClientRect()
  let t=cursor+(e.clientX-box.left-box.width/2)/unit
  if(d.hit!=null){const i=+d.hit;t=clamp(t,startAt(i),startAt(i+1));seekClip(t,i)}else seekClip(t)
 }
}
line.onpointerup=line.onpointercancel=endDrag
line.onwheel=e=>{e.preventDefault();stopPreview();seekClip(cursor+(e.deltaX||e.deltaY)/unit)}
$('#split').onclick=()=>{
 stopPreview();const [a,b]=parts[active],t=a+cursor-startAt(active)
 if(t-a<.08||b-t<.08)return hint('Подведите середину клипа под белую черту и нажмите «Разделить».')
 remember();parts.splice(active,1,[a,t],[t,b]);active++;paintTrack()
 hint(parts.length===2?'Для вырезания середины передвиньте ленту до конца ненужной части и разделите ещё раз.':'Коснитесь ненужного клипа и нажмите «Удалить».')
}
$('#remove').onclick=()=>{
 if(parts.length<2)return
 stopPreview();remember();cursor=startAt(active);parts.splice(active,1);active=Math.min(active,parts.length-1)
 paintTrack();seekClip(cursor,active);hint('Клип удалён. Нажмите ▶, чтобы проверить склейку.')
}
function setTool(id){
 stopPreview();tool=id;draft={...cropState}
 $('#normal').hidden=id==='frame';$('#transport').hidden=id==='frame'
 $('#frameTools').hidden=id!=='frame';$('#actions').hidden=id==='edges';$('#trimTools').hidden=id!=='edges'
 $('#magnify').value=draft.z*100;$('#framed').hidden=true
 $('#render').disabled=id==='frame'
 positionMask();showCrop();paintTrack();guidance()
}
$('#trimTab').onclick=()=>setTool('edges')
$('#finishTrim').onclick=$('#cancelFrame').onclick=()=>setTool('normal')
$('#frameTab').onclick=()=>setTool('frame')
$('#applyFrame').onclick=()=>{remember();cropState={...draft};setTool('normal');hint('Кадр применён ко всему ролику.')}
for(const key of ['cutL','cutR'])$('#'+key).onclick=()=>{
 stopPreview();const [a,b]=parts[active],t=a+cursor-startAt(active)
 if(t-a<.08||b-t<.08)return hint('Передвиньте ленту так, чтобы черта оказалась внутри клипа.')
 remember();parts[active][key==='cutL'?0:1]=t
 if(key==='cutL')cursor=startAt(active)
 setTool('normal');seekClip(cursor,active)
}


function openEditor(file,edited=false,restore=false){
 if(dlg.open)dlg.close()
 stop();if(live||starting)closeCamera()
 theatre(false)
 if(!edited)sourceFile=file
 videoFile=file;enterLibrary();setLatest(file,!restore);cropState=emptyFrame();draft={...cropState};tool='normal';ready=false;stopPreview();releaseSample();shots=[];cursor=active=0;zoomFactor=1;redoList=[];$('#mask').hidden=$('#framed').hidden=true;$('#render').disabled=true;$('#render').hidden=false;viewer.controls=false
 const id=++version
 viewer.pause()
 if(result)URL.revokeObjectURL(result)
 result=URL.createObjectURL(file)
 $('#download').href=result;$('#download').download=file.name
 $('#share').hidden=!navigator.canShare?.({files:[file]})
 $('#heading').textContent=edited?'Видео готово':'Монтаж'
 $('#hint').textContent=$('#share').hidden?'Скачайте файл. На iPad откройте его в «Файлах» и выберите «Поделиться» → «Сохранить видео».':'В меню «Поделиться» выберите «Сохранить видео».'
 $('#saveUI').hidden=true
 $('#recent').hidden=false
 $('#back').hidden=file===sourceFile
 $('#cutUI').hidden=true;$('#working').hidden=false;$('#working p').textContent='Открываем видео…';$('#saveUI').hidden=true
 viewer.onerror=()=>{savePanel();$('#hint').textContent='Не удалось воспроизвести файл. Попробуйте MP4 с кодеком H.264.'}
 viewer.ondurationchange=viewer.onloadedmetadata=()=>{
  if(id!==version||!isFinite(viewer.duration)||viewer.duration<=0||ready)return
  total=viewer.duration;parts=[[0,total]];historyCuts=[]
  $('#cutUI').hidden=false
  if(viewer.currentTime===0)viewer.currentTime=Math.min(.03,total/2)
  ready=true;$('#working').hidden=true;setTool('normal');seekClip(0);thumbnails(id);if(edited)savePanel()
 }
 viewer.src=result;viewer.load()
 viewer.onloadedmetadata=()=>{
  viewer.ondurationchange()
  if(viewer.duration===Infinity){
   viewer.currentTime=1e8
   viewer.addEventListener('seeked',()=>{if(version===id)viewer.currentTime=0},{once:true})
  }
 }
 if(!editor.open)editor.showModal()
 editor.scrollTop=0
}
$('#recent').onclick=()=>{if(videoFile===latest){editor.showModal();positionMask();paintTrack()}else if(latest)openEditor(latest,false,true)}
$('#import').onclick=()=>{$('#localVideo').value='';$('#localVideo').click()}
$('#localVideo').onchange=e=>{if(e.target.files.length)openEditor(e.target.files[0])}
$('#share').onclick=()=>navigator.share({files:[videoFile]}).catch(e=>{if(e.name!=='AbortError')$('#hint').textContent='Не удалось поделиться. Нажмите «Скачать».'})
$('#back').onclick=()=>openEditor(sourceFile)
$('#done').onclick=()=>{if(!session){if(!$('#saveUI').hidden&&ready)resumeEdit();else editor.close()}else terminate()}
editor.oncancel=e=>{if(session){e.preventDefault();terminate()}}
editor.onclose=()=>{if(editor.open)return;stopPreview();if(session)terminate()}
function terminate(success=false,msg=''){
 const job=session;if(!job)return
 session=null;job.ok=success
 cancelAnimationFrame(job.frame);clearTimeout(job.timeout)
 viewer.pause();viewer.controls=false;job.wake?.release();$('#framed').hidden=true;viewer.style.opacity='1'
 if(job.rec?.state&&job.rec.state!=='inactive')job.rec.stop()
 else job.stream?.getTracks().forEach(t=>t.stop())
 $('#working').hidden=true;$('#cutUI').hidden=false;$('#saveUI').hidden=false
 $('#done').innerHTML=icon('prev');$('#saveUI').hidden=true;$('#render').hidden=false;positionMask();seekClip(cursor,active)
 if(success&&job.rec){$('#cutUI').hidden=true;$('#saveUI').hidden=true;$('#working').hidden=false;$('#working p').textContent='Сохраняем результат…'}
 if(msg)$('#message').textContent=msg
}
function runCuts(write){
 if(session)return
 const job=session={index:0,done:0,chunks:[]};$('#mask').hidden=true
 $('#cutUI').hidden=$('#saveUI').hidden=true
 $('#working').hidden=false;$('#percent').value=0
 $('#working p').textContent=write?'Собираем видео в реальном времени. Не закрывайте вкладку.':'Просмотр с учётом правок'
 $('#done').innerHTML=icon('prev');$('#render').hidden=true
 viewer.pause();viewer.controls=false;editor.scrollTop=0
 function fail(){if(session===job)terminate(false,'Не удалось завершить обработку. Проверьте воспроизведение оригинала и повторите попытку.')}
 try{
  const rect=frameRect(cropState)
  const frame=job.canvas=$('#framed')
  let k=Math.min(1,1280/Math.max(rect.w,rect.h))
  frame.width=Math.max(2,2*Math.round(rect.w*k/2));frame.height=Math.max(2,2*Math.round(rect.h*k/2))
  job.ctx=frame.getContext('2d',{alpha:false})
  frame.hidden=false;viewer.style.opacity='.01'
  if(write){
   if(!editorAudio){
    editorAudio=new AudioContext()
    editorBus=editorAudio.createMediaStreamDestination()
    mediaNode=editorAudio.createMediaElementSource(viewer)
    mediaNode.connect(editorBus);mediaNode.connect(editorAudio.destination)
   }
   job.stream=frame.captureStream(30)
   job.stream.addTrack(editorBus.stream.getAudioTracks()[0].clone())
   const type=recordType()
   const r=job.rec=new MediaRecorder(job.stream,{mimeType:type,videoBitsPerSecond:4000000})
   r.ondataavailable=e=>{if(e.data.size)job.chunks.push(e.data)}
   r.onerror=fail
   r.onstop=()=>{
    job.stream.getTracks().forEach(t=>t.stop())
    if(job.ok&&job.chunks.length){
     const out=new File(job.chunks,['Монтаж-'+Date.now()+(type.includes('mp4')?'.mp4':'.webm')],{type:type.split(';')[0]})
     openEditor(out,true)
    }else if(job.ok){$('#working').hidden=true;$('#cutUI').hidden=false;$('#message').textContent='Запись пуста. Повторите обработку.'}
   }
  }
  editorAudio?.resume().catch(fail)
  navigator.wakeLock?.request('screen').then(l=>{if(session===job)job.wake=l;else l.release()}).catch(()=>{})
  function segment(){
   if(session!==job)return
   const [a,b]=parts[job.index]
   viewer.currentTime=a
   job.timeout=setTimeout(fail,13000)
   viewer.play().then(()=>{
    if(session!==job)return
    clearTimeout(job.timeout)
    if(write){if(job.rec.state==='inactive')job.rec.start(1000);else if(job.rec.state==='paused')job.rec.resume()}
    let prev=-1,last=performance.now()
    function loop(){
     if(session!==job)return
     const t=viewer.currentTime
     if(t!==prev){prev=t;last=performance.now()}
     if(performance.now()-last>9000)return fail()
     if(viewer.readyState>=2)job.ctx.drawImage(viewer,rect.x,rect.y,rect.w,rect.h,0,0,job.canvas.width,job.canvas.height)
     $('#percent').value=(job.done+clamp(t-a,0,b-a))/sum()
     if((!viewer.seeking&&t>=b-.008)||viewer.ended){
      viewer.pause()
      if(++job.index===parts.length)return terminate(true)
      if(write)job.rec.pause()
      job.done+=b-a;segment();return
     }
     job.frame=requestAnimationFrame(loop)
    }
    loop()
   }).catch(fail)
  }
  segment()
 }catch{fail()}
}
$('#cancelRender').onclick=()=>{if(session)terminate();else editor.close()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&session)terminate(false,'Обработка прервана. Оставьте вкладку открытой и повторите попытку.')})


let latest,thumbURL,tool='trim',pending=false,cropState,draft,grab
function enterLibrary(){
 if(recording||loading)return
 stop();if(live||starting)closeCamera()
 document.body.classList.add('editing')
 $('#slidesMode').classList.remove('on');$('#movieMode').classList.remove('on');$('#editMode').classList.add('on')
}
$('#editMode').onclick=enterLibrary
for(const [key,isSlides] of [['slidesMode',true],['movieMode',false]]){
 $('#'+key).onclick=()=>{
  document.body.classList.remove('editing')
  $('#editMode').classList.remove('on')
  $('#slidesMode').classList.toggle('on',isSlides);$('#movieMode').classList.toggle('on',!isSlides)
  mode(isSlides)
 }
}
function libraryStore(action,file){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('ezhi-movies',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('clips')
  req.onerror=req.onblocked=()=>reject()
  req.onsuccess=()=>{
   const db=req.result
   try{
    const tx=db.transaction('clips',action==='read'?'readonly':'readwrite'),store=tx.objectStore('clips')
    let op=action==='read'?store.get('last'):action==='save'?store.put(file,'last'):store.delete('last')
    tx.oncomplete=()=>{db.close();resolve(op.result)}
    tx.onabort=tx.onerror=()=>{db.close();reject()}
   }catch(e){db.close();reject(e)}
  }
 })
}
function setLatest(file,save){
 latest=file
 if(thumbURL)URL.revokeObjectURL(thumbURL)
 $('#thumb').src=thumbURL=URL.createObjectURL(file)
 $('#thumb').onloadedmetadata=()=>{$('#thumb').currentTime=Math.min(.1,$('#thumb').duration/2)}
 $('#empty').hidden=true;$('#recent').hidden=$('#forget').hidden=false
 $('#recentTitle').textContent=/^(Ежи крутой|Монтаж)-[0-9]{13}/.test(file.name)?'Видео · '+new Date(file.lastModified).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}):file.name
 $('#recentInfo').textContent=(file.size/1048576).toFixed(1)+' МБ · '+new Date(file.lastModified).toLocaleDateString('ru')
 const note=$('#storage')
 note.textContent='Последнее видео хранится только в этом браузере. Новый ролик заменит его.'
 if(save)libraryStore('save',file).catch(()=>{if(latest===file)note.textContent='Не удалось сохранить в браузере. Скачайте видео до закрытия вкладки.'})
}
libraryStore('read').then(file=>{if(file&&!latest&&!videoFile)setLatest(file,false)}).catch(()=>{})
$('#forget').onclick=async()=>{
 if(!confirm('Убрать последнюю запись из редактора и браузера? Скачанные копии останутся.'))return
 try{await libraryStore('delete')}catch{$('#storage').textContent='Не удалось очистить хранилище браузера.';return}
 latest=sourceFile=videoFile=null
 for(const el of [viewer,$('#thumb')]){el.removeAttribute('src');el.load()}
 if(result)URL.revokeObjectURL(result);if(thumbURL)URL.revokeObjectURL(thumbURL)
 $('#recent').hidden=$('#forget').hidden=true;$('#empty').hidden=false;$('#storage').textContent=''
}
function emptyFrame(){return {r:0,z:1,x:.5,y:.5}}
function frameRect(f){
 const W=viewer.videoWidth,H=viewer.videoHeight,r=f.r||W/H
 const w=Math.min(W,H*r)/f.z,h=Math.min(H,W/r)/f.z
 return {x:(W-w)*f.x,y:(H-h)*f.y,w,h}
}
function positionMask(){
 const mask=$('#mask'),box=$('#box')
 mask.hidden=tool!=='frame'||!!session||!viewer.videoWidth||!draft
 if(mask.hidden)return
 const W=viewer.videoWidth,H=viewer.videoHeight,k=Math.min(viewer.clientWidth/W,viewer.clientHeight/H)
 const f=frameRect(draft)
 Object.assign(mask.style,{width:W*k+'px',height:H*k+'px'})
 Object.assign(box.style,{left:f.x*k+'px',top:f.y*k+'px',width:f.w*k+'px',height:f.h*k+'px'})
 $('#mag').textContent=Math.round(draft.z*100)+'%';paint($('#magnify'))
 document.querySelectorAll('#ratios button').forEach(b=>b.classList.toggle('chosen',+b.dataset.r===draft.r))
}
new ResizeObserver(positionMask).observe(viewer)
function moveFrame(){positionMask()}
$('#magnify').oninput=e=>{draft.z=+e.target.value/100;moveFrame()}
document.querySelectorAll('#ratios button').forEach(b=>b.onclick=()=>{draft.r=+b.dataset.r;moveFrame()})
$('#box').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);grab={x:e.clientX,y:e.clientY,u:draft.x,v:draft.y}}
$('#box').onlostpointercapture=()=>grab=null
$('#box').onpointermove=e=>{
 if(!grab)return
 const dx=$('#mask').clientWidth-$('#box').offsetWidth,dy=$('#mask').clientHeight-$('#box').offsetHeight
 if(dx>0)draft.x=clamp(grab.u+(e.clientX-grab.x)/dx)
 if(dy>0)draft.y=clamp(grab.v+(e.clientY-grab.y)/dy)
 moveFrame()
}

function savePanel(){
 stopPreview();$('#working').hidden=$('#cutUI').hidden=$('#render').hidden=true
 $('#saveUI').hidden=false;viewer.controls=true;$('#heading').textContent='Результат'
 $('#resume').disabled=!ready
}
function resumeEdit(){
 viewer.controls=false;$('#saveUI').hidden=true
 $('#cutUI').hidden=$('#render').hidden=false;$('#heading').textContent='Монтаж'
 setTool('normal');seekClip(0)
}
$('#resume').onclick=resumeEdit
$('#render').onclick=()=>{
 stopPreview()
 if(!ready||session)return
 if(parts.length===1&&parts[0][0]===0&&parts[0][1]===total&&!cropState.r&&cropState.z===1){viewer.currentTime=0;savePanel();return}
 releaseSample();runCuts(true)
}

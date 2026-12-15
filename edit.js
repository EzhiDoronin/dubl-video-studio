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
document.body.insertAdjacentHTML('beforeend',`
<dialog id="editor">
<div class="row"><h2 id="heading">Монтаж</h2><button id="done">Закрыть</button></div>
<div id="screenEdit"><video id="viewer" controls playsinline preload="auto"></video><canvas id="framed" hidden></canvas><div id="mask" hidden><div id="box"></div></div></div>
<div id="cutUI">
<div class="row"><b id="length">Загрузка…</b><button id="undo">↶ Отменить</button></div>
<div id="toolset"><button id="trimTab">Обрезать</button><button id="cutTab">Вырезать</button><button id="frameTab">Кадрировать</button></div>
<p id="message" aria-live="polite"></p>
<div id="timeTools">
<div id="bar"></div>
<label>От, с<input type="range" id="left" min="0" step=".01"><input type="number" inputmode="decimal" aria-label="Начало в секундах" id="leftNum" min="0" step=".01"></label>
<label>До, с<input type="range" id="right" min="0" step=".01"><input type="number" inputmode="decimal" aria-label="Конец в секундах" id="rightNum" min="0" step=".01"></label>
</div>
<div id="frameTools" hidden><div class="tools" id="ratios"><button data-r="0">Исходный</button><button data-r="1">1:1</button><button data-r="1.7777777778">16:9</button><button data-r="0.5625">9:16</button></div>
<label>Зум<input type="range" id="magnify" min="100" max="350" value="100"><output id="mag"></output></label></div>
<div class="tools" id="actions"><button id="keep">Оставить отрезок</button><button id="remove">Удалить отрезок</button><button id="applyFrame">Применить кадр</button></div>
<div class="tools" id="finishTools"><button id="watch">▷ Просмотр</button><button id="render" class="primary">Собрать видео</button><button id="back">К оригиналу</button></div>
</div>
<div id="working" hidden><p>Собираем видео в реальном времени. Оставьте вкладку открытой.</p><progress id="percent" max="1"></progress><button id="cancelRender">Отмена</button></div>
<div id="saveUI"><hr><div class="tools"><button id="share" class="primary">Сохранить в «Фото»</button><a id="download">Скачать файл</a></div>
<p id="hint">Сохраните видео до перезагрузки страницы.</p></div>
</dialog>`)
const editor=$('#editor'),viewer=$('#viewer'),left=$('#left'),right=$('#right')
let sourceFile,videoFile,total=0,parts=[],historyCuts=[],session,mediaNode,editorBus,editorAudio,version=0
const sum=()=>parts.reduce((n,[a,b])=>n+b-a,0)
const fmt=t=>time(t)+'.'+Math.floor(t*10%10)
function openEditor(file,edited=false,restore=false){
 if(dlg.open)dlg.close()
 stop();if(live||starting)closeCamera()
 theatre(false)
 if(!edited)sourceFile=file
 videoFile=file;enterLibrary();setLatest(file,!restore);cropState=emptyFrame();draft={...cropState};tool="trim";pending=false
 const id=++version
 viewer.pause()
 if(result)URL.revokeObjectURL(result)
 result=URL.createObjectURL(file)
 $('#download').href=result;$('#download').download=file.name
 $('#share').hidden=!navigator.canShare?.({files:[file]})
 $('#heading').textContent=edited?'Видео готово':'Монтаж'
 $('#hint').textContent=$('#share').hidden?'Скачайте файл. На iPad откройте его в «Файлах» и выберите «Поделиться» → «Сохранить видео».':'В меню «Поделиться» выберите «Сохранить видео».'
 $('#saveUI').hidden=false
 $('#recent').hidden=false
 $('#back').hidden=file===sourceFile
 $('#cutUI').hidden=true;$('#working').hidden=true;$('#saveUI').hidden=false
 viewer.onerror=()=>{$('#hint').textContent='Не удалось воспроизвести файл. Попробуйте MP4 с кодеком H.264.'}
 viewer.ondurationchange=viewer.onloadedmetadata=()=>{
  if(id!==version||!isFinite(viewer.duration)||viewer.duration<=0||!$('#cutUI').hidden)return
  total=viewer.duration;parts=[[0,total]];historyCuts=[]
  $('#cutUI').hidden=false
  if(viewer.currentTime===0)viewer.currentTime=Math.min(.03,total/2)
  resetRange();selectTool('trim')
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
$('#recent').onclick=()=>{if(videoFile===latest){editor.showModal();positionMask()}else if(latest)openEditor(latest,false,true)}
$('#import').onclick=()=>{$('#localVideo').value='';$('#localVideo').click()}
$('#localVideo').onchange=e=>{if(e.target.files.length)openEditor(e.target.files[0])}
$('#share').onclick=()=>navigator.share({files:[videoFile]}).catch(e=>{if(e.name!=='AbortError')$('#hint').textContent='Не удалось поделиться. Нажмите «Скачать».'})
$('#back').onclick=()=>openEditor(sourceFile)
$('#done').onclick=()=>{if(!session)editor.close();else terminate()}
editor.oncancel=e=>{if(session){e.preventDefault();terminate()}}
editor.onclose=()=>{viewer.pause();if(session)terminate()}
function resetRange(){
 for(const el of [left,right]){
  el.max=total;el.value=el===left?0:total
  $('#'+el.id+'Num').max=total
 }
 showRange()
}
function showRange(){
 for(const el of [left,right]){paint(el);$('#'+el.id+'Num').value=Number((+el.value).toFixed(2))}
 $('#length').textContent='Итог '+fmt(sum())+' из '+fmt(total)
 $('#undo').disabled=!historyCuts.length
 $('#render').hidden=$('#watch').hidden=!historyCuts.length
 updateTools()
 let edge=0,html=''
 for(const [a,b] of [...parts,[total,total]]){
  if(edge<a)html+='<span style="left:'+100*edge/total+'%;width:'+100*(a-edge)/total+'%"></span>'
  edge=b
 }
 $('#bar').innerHTML=html+'<b style="left:'+100*left.value/total+'%;width:'+100*(right.value-left.value)/total+'%"></b>'+'<i id="marker"></i>'
 mark()
}
function mark(){if($('#marker'))$('#marker').style.left=clamp(viewer.currentTime/total)*100+'%'}
viewer.ontimeupdate=mark
$('#bar').onclick=e=>{if(!session)viewer.currentTime=total*clamp((e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth)}
for(const el of [left,right]){
 const num=$('#'+el.id+'Num')
 num.onchange=()=>{el.value=num.value;el.oninput()}
 el.oninput=()=>{
  viewer.pause();pending=true
  if(+left.value>+right.value)el.value=el===left?right.value:left.value
  pending=+left.value>0||+right.value<total-.011;viewer.currentTime=Math.min(+el.value,total-.001)
  showRange()
 }
}
function cut(keep){
 const from=+left.value,to=+right.value>=total-.011?total:+right.value
 const next=parts.flatMap(([a,b])=>keep?[[Math.max(from,a),Math.min(to,b)]]:[[a,Math.min(b,from)],[Math.max(a,to),b]]).filter(([a,b])=>b-a>=.08)
 if(to-from<.08||!next.length||JSON.stringify(next)===JSON.stringify(parts)){$('#message').textContent='Измените границы. В результате должен остаться хотя бы один фрагмент.';return}
 viewer.pause();remember();parts=next;pending=false;viewer.currentTime=parts[0][0];resetRange()
}
$('#keep').onclick=()=>cut(true)
$('#remove').onclick=()=>cut(false)
$('#undo').onclick=()=>{viewer.pause();const last=historyCuts.pop();if(!last)return;parts=last.parts;cropState=last.frame;viewer.currentTime=parts[0][0];resetRange();selectTool(tool)}
function terminate(success=false,msg=''){
 const job=session;if(!job)return
 session=null;job.ok=success
 cancelAnimationFrame(job.frame);clearTimeout(job.timeout)
 viewer.pause();viewer.controls=tool!=='frame';job.wake?.release();$('#framed').hidden=true;viewer.style.opacity='1'
 if(job.rec?.state&&job.rec.state!=='inactive')job.rec.stop()
 else job.stream?.getTracks().forEach(t=>t.stop())
 $('#working').hidden=true;$('#cutUI').hidden=false;$('#saveUI').hidden=false
 $('#done').textContent='Закрыть';updateTools();positionMask()
 if(success&&job.rec){$('#cutUI').hidden=true;$('#saveUI').hidden=true;$('#working').hidden=false;$('#working p').textContent='Сохраняем результат…'}
 if(msg)$('#message').textContent=msg
}
function runCuts(write){
 if(session)return
 const job=session={index:0,done:0,chunks:[]};$('#mask').hidden=true
 $('#cutUI').hidden=$('#saveUI').hidden=true
 $('#working').hidden=false;$('#percent').value=0
 $('#working p').textContent=write?'Собираем видео в реальном времени. Не закрывайте вкладку.':'Просмотр с учётом правок'
 $('#done').textContent=write?'Отмена':'Закончить просмотр'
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
    }else if(job.ok){$('#working').hidden=true;$('#cutUI').hidden=false;updateTools();$('#message').textContent='Запись пуста. Повторите обработку.'}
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
$('#cancelRender').onclick=()=>terminate()
$('#watch').onclick=()=>runCuts(false)
$('#render').onclick=()=>runCuts(true)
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
 $('#recentTitle').textContent=file.name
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
function remember(){historyCuts.push({parts,frame:{...cropState}})}
function selectTool(id){
 viewer.pause();tool=id;pending=false;draft={...cropState}
 viewer.controls=tool!=='frame'
 $('#timeTools').hidden=tool==='frame';$('#frameTools').hidden=tool!=='frame'
 $('#toolset').querySelectorAll('button').forEach(b=>b.classList.toggle('chosen',b.id===id+'Tab'))
 $('#magnify').value=draft.z*100
 resetRange();positionMask()
}
for(const id of ['trim','cut','frame'])$('#'+id+'Tab').onclick=()=>selectTool(id)
function updateTools(){
 const changed=historyCuts.length>0,framing=tool==='frame'
 $('#saveUI').hidden=changed||pending
 $('#finishTools').hidden=pending||(!changed&&sourceFile===videoFile)
 $('#keep').hidden=tool!=='trim';$('#remove').hidden=tool!=='cut';$('#applyFrame').hidden=!framing
 $('#actions').hidden=!pending&&changed
 $('#keep').disabled=$('#remove').disabled=$('#applyFrame').disabled=!pending
 $('#bar').classList.toggle('red',tool==='cut')
 $('#message').textContent=changed&&!pending?'Правка применена. Можно продолжить монтаж или собрать видео для сохранения.':framing?'Выберите формат и зум. Перетащите рамку пальцем. В видео останется только то, что внутри.':tool==='trim'?'Задайте начало и конец ползунками. Останется только выделенная часть.':'Выделите ненужный отрезок ползунками. Края видео соединятся без него.'
 if(framing)positionMask()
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
function moveFrame(){pending=JSON.stringify(draft)!==JSON.stringify(cropState);updateTools()}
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
$('#applyFrame').onclick=()=>{remember();cropState={...draft};pending=false;showRange()}



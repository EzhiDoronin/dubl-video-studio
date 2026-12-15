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
<div class="row"><h2>Монтаж</h2><button id="done">Закрыть</button></div>
<video id="viewer" controls playsinline preload="auto"></video>
<div id="cutUI">
<div class="row"><b id="length">Загрузка…</b><small>Границы в секундах</small></div>
<div id="bar"></div>
<label>От<input type="range" id="left" min="0" step=".01"><input type="number" aria-label="Начало в секундах" id="leftNum" min="0" step=".01"></label>
<label>До<input type="range" id="right" min="0" step=".01"><input type="number" aria-label="Конец в секундах" id="rightNum" min="0" step=".01"></label>
<div class="tools"><button id="keep">Оставить выделенное</button><button id="remove">Вырезать</button><button id="undo">Отменить</button></div>
<p id="message"></p>
<div class="tools"><button id="watch">▷ Просмотр</button><button id="render" class="primary">Собрать видео</button><button id="back">К оригиналу</button></div>
</div>
<div id="working" hidden><p>Собираем видео в реальном времени. Оставьте вкладку открытой.</p><progress id="percent" max="1"></progress><button id="cancelRender">Отмена</button></div>
<div id="saveUI"><hr><div class="tools"><a id="download" class="primary">Скачать</a><button id="share">Поделиться</button></div>
<p id="hint">Сохраните видео до перезагрузки страницы.</p></div>
</dialog>`)
const editor=$('#editor'),viewer=$('#viewer'),left=$('#left'),right=$('#right')
let sourceFile,videoFile,total=0,parts=[],historyCuts=[],session,mediaNode,editorBus,editorAudio,version=0
const sum=()=>parts.reduce((n,[a,b])=>n+b-a,0)
const fmt=t=>time(t)+'.'+Math.floor(t*10%10)
function openEditor(file,edited=false){
 if(dlg.open)dlg.close()
 stop();if(live||starting)closeCamera()
 theatre(false)
 if(!edited)sourceFile=file
 videoFile=file
 const id=++version
 viewer.pause()
 if(result)URL.revokeObjectURL(result)
 result=URL.createObjectURL(file)
 $('#download').href=result;$('#download').download=file.name
 $('#share').hidden=!navigator.canShare?.({files:[file]})
 $('#hint').textContent='Сохраните видео до перезагрузки страницы. '+(edited?'Исходник доступен по кнопке «К оригиналу».':'')
 $('#recent').hidden=false
 $('#back').hidden=file===sourceFile
 $('#cutUI').hidden=true;$('#working').hidden=true;$('#saveUI').hidden=false
 viewer.onerror=()=>{$('#hint').textContent='Не удалось воспроизвести файл. Попробуйте MP4 с кодеком H.264.'}
 viewer.ondurationchange=viewer.onloadedmetadata=()=>{
  if(id!==version||!isFinite(viewer.duration)||viewer.duration<=0||!$('#cutUI').hidden)return
  total=viewer.duration;parts=[[0,total]];historyCuts=[]
  $('#cutUI').hidden=false
  if(viewer.currentTime===0)viewer.currentTime=Math.min(.03,total/2)
  resetRange()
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
$('#recent').onclick=()=>{stop();if(live)closeCamera();editor.showModal()}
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
 $('#download').textContent=historyCuts.length?'Скачать без новых правок':'Скачать видео'
 $('#share').hidden=!!historyCuts.length||!navigator.canShare?.({files:[videoFile]})
 $('#message').textContent=historyCuts.length?'Серые участки будут пропущены. Проверьте результат и нажмите «Собрать видео».':'Выделите фрагмент двумя ползунками или введите время в секундах.'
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
  viewer.pause()
  if(+left.value>+right.value)el.value=el===left?right.value:left.value
  viewer.currentTime=Math.min(+el.value,total-.001)
  showRange()
 }
}
function cut(keep){
 const from=+left.value,to=+right.value>=total-.011?total:+right.value
 const next=parts.flatMap(([a,b])=>keep?[[Math.max(from,a),Math.min(to,b)]]:[[a,Math.min(b,from)],[Math.max(a,to),b]]).filter(([a,b])=>b-a>=.08)
 if(to-from<.08||!next.length||JSON.stringify(next)===JSON.stringify(parts)){$('#message').textContent='Измените границы. В результате должен остаться хотя бы один фрагмент.';return}
 viewer.pause();historyCuts.push(parts);parts=next;viewer.currentTime=parts[0][0];resetRange()
}
$('#keep').onclick=()=>cut(true)
$('#remove').onclick=()=>cut(false)
$('#undo').onclick=()=>{viewer.pause();parts=historyCuts.pop()||parts;viewer.currentTime=parts[0][0];resetRange()}
function terminate(success=false,msg=''){
 const job=session;if(!job)return
 session=null;job.ok=success
 cancelAnimationFrame(job.frame);clearTimeout(job.timeout)
 viewer.pause();viewer.controls=true;job.wake?.release()
 if(job.rec?.state&&job.rec.state!=='inactive')job.rec.stop()
 else job.stream?.getTracks().forEach(t=>t.stop())
 $('#working').hidden=true;$('#cutUI').hidden=false;$('#saveUI').hidden=false
 $('#done').textContent='Закрыть'
 if(success&&job.rec){$('#cutUI').hidden=true;$('#saveUI').hidden=true;$('#working').hidden=false;$('#working p').textContent='Сохраняем результат…'}
 if(msg)$('#message').textContent=msg
}
function runCuts(write){
 if(session)return
 const job=session={index:0,done:0,chunks:[]}
 $('#cutUI').hidden=$('#saveUI').hidden=true
 $('#working').hidden=false;$('#percent').value=0
 $('#working p').textContent=write?'Собираем видео в реальном времени. Не закрывайте вкладку.':'Просмотр с учётом правок'
 $('#done').textContent=write?'Отмена':'Закончить просмотр'
 viewer.pause();viewer.controls=false;editor.scrollTop=0
 function fail(){if(session===job)terminate(false,'Не удалось завершить обработку. Проверьте воспроизведение оригинала и повторите попытку.')}
 try{
  if(write){
   if(!editorAudio){
    editorAudio=new AudioContext()
    editorBus=editorAudio.createMediaStreamDestination()
    mediaNode=editorAudio.createMediaElementSource(viewer)
    mediaNode.connect(editorBus);mediaNode.connect(editorAudio.destination)
   }
   const frame=job.canvas=document.createElement('canvas')
   let k=Math.min(1,1280/Math.max(viewer.videoWidth,viewer.videoHeight))
   frame.width=2*Math.round(viewer.videoWidth*k/2);frame.height=2*Math.round(viewer.videoHeight*k/2)
   job.ctx=frame.getContext('2d',{alpha:false})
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
    }else if(job.ok){$('#working').hidden=true;$('#cutUI').hidden=false;$('#saveUI').hidden=false;$('#message').textContent='Запись пуста. Повторите обработку.'}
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
     if(write&&viewer.readyState>=2)job.ctx.drawImage(viewer,0,0,job.canvas.width,job.canvas.height)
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


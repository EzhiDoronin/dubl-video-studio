let deck=null,page=0,loading=false,cameraRequest=0,starting=false,film=null,started=0,swipe
const picker=$('#deck'),record=$('#record')
function mode(on){
 if(recording||loading||presenting===on)return
 stop();closeCamera();presenting=on;edit=false
 document.body.classList.toggle('present',on)
 $('#slidesMode').classList.toggle('on',on);$('#movieMode').classList.toggle('on',!on)
 $('#add').innerHTML=icon('upload')+(on?'Загрузить слайды':'Загрузить экран')
 let v=!on&&videos[0],k=v?Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight),720/Math.min(v.videoWidth,v.videoHeight)):1
 canvas.width=v?2*Math.round(v.videoWidth*k/2):1280
 canvas.height=v?2*Math.round(v.videoHeight*k/2):720
 update();refresh()
}
$('#slidesMode').onclick=()=>mode(true)
$('#movieMode').onclick=()=>mode(false)
function update(){
 $('#prev').disabled=loading||page<=1
 $('#next').disabled=loading||!deck||page>=deck.length
 $('#count').textContent=loading?'…':deck?page+' / '+deck.length:'— / —'
 $('#deckBtn').disabled=loading||recording
 $('#camBtn').disabled=starting||recording
 $('#camTitle').textContent=starting?'Ожидание…':live?'Выключить':'Включить'
 $('#mic').textContent=live?'Камера и звук вкл.':'Камера и микрофон'
 $('#expand').hidden=!slide
 $('#quickCam').classList.toggle('ready',!!live)
 $('#quickCam').disabled=starting
 if(!recording)$('#clock').textContent='00:00'
 record.textContent=recording?'■ Стоп':'● Запись'
 record.classList.toggle('active',recording)
 record.disabled=!recording&&(loading||starting||!!film)
 document.body.classList.toggle('recording',recording)
}
function chooseDeck(){if(!recording&&!loading){picker.value='';picker.click()}}
$('#deckBtn').onclick=chooseDeck
async function renderSlide(source,n){
 const out=document.createElement('canvas');out.width=1280;out.height=720
 const g=out.getContext('2d')
 g.fillStyle='#f5f6ff';g.fillRect(0,0,1280,720)
 if(source.pdf){
  const p=await source.pdf.getPage(n),box=p.getViewport({scale:1})
  const viewport=p.getViewport({scale:Math.min(1280/box.width,720/box.height)})
  const tmp=document.createElement('canvas');tmp.width=Math.ceil(viewport.width);tmp.height=Math.ceil(viewport.height)
  await p.render({canvasContext:tmp.getContext('2d'),viewport}).promise
  g.drawImage(tmp,(1280-tmp.width)/2,(720-tmp.height)/2)
  tmp.width=tmp.height=0;p.cleanup()
 }else{
  const img=new Image(),url=URL.createObjectURL(source.files[n-1])
  try{img.src=url;await img.decode()
   let k=Math.min(1280/img.width,720/img.height),w=img.width*k,h=img.height*k
   g.drawImage(img,(1280-w)/2,(720-h)/2,w,h)
  }finally{URL.revokeObjectURL(url)}
 }
 return out
}
picker.onchange=async()=>{
 const files=Array.from(picker.files);if(!files.length)return
 loading=true;update()
 let source={files,length:files.length}
 try{
  if(files.some(f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf')){
   if(files.length!==1)throw Error()
   const lib=await import('./pdf.min.mjs')
   lib.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',location.href).href
   source.pdf=await lib.getDocument({data:await files[0].arrayBuffer(),isEvalSupported:false,useSystemFonts:true}).promise
   source.length=source.pdf.numPages
  }
  const first=await renderSlide(source,1)
  deck?.pdf?.destroy();deck=source;slide=first;page=1
  $('#deckname').textContent=files.length===1?files[0].name:'Изображений: '+files.length
  refresh();theatre(true)
 }catch(e){console.error(e);source.pdf?.destroy();modal('Не удалось открыть слайды','Выберите один PDF без пароля или несколько изображений. Скачайте файлы из iCloud заранее.')}
 finally{loading=false;update()}
}
async function turn(delta){
 const n=page+delta
 if(!presenting||loading||!deck||n<1||n>deck.length)return
 loading=true;update()
 try{slide=await renderSlide(deck,n);page=n;draw()}
 catch{if(recording)endFilm();modal('Ошибка слайда','Не удалось прочитать страницу '+n)}
 finally{loading=false;update()}
}
$('#prev').onclick=()=>turn(-1);$('#next').onclick=()=>turn(1)
window.addEventListener('keydown',e=>{
 if(document.body.classList.contains('editing')||!presenting||dlg.open||document.querySelector('#editor[open]')||e.target.tagName==='INPUT')return
 if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();turn(e.key==='ArrowLeft'?-1:1)}
})
canvas.onpointerdown=e=>{if(presenting){swipe=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)}}
canvas.onpointerup=e=>{if(!swipe)return
 const dx=e.clientX-swipe[0],dy=e.clientY-swipe[1];swipe=null
 if(Math.abs(dx)<8&&Math.abs(dy)<8&&document.body.classList.contains('theatre'))document.body.classList.toggle('clear')
 if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))turn(dx<0?1:-1)}
canvas.onpointercancel=()=>swipe=null
function closeCamera(){
 ++cameraRequest;starting=false
 if(live){live.srcObject?.getTracks().forEach(t=>t.stop());live.srcObject=null;live.remove();live=null}
 edit=false;update();refresh()
}
function animate(id){
 if(!live||id!==cameraRequest)return
 draw()
 if(recording)$('#clock').textContent=time((performance.now()-started)/1000)
 requestAnimationFrame(()=>animate(id))
}
async function toggleCamera(){
 if(recording||starting)return
 if(live)return closeCamera()
 let id=++cameraRequest,stream
 starting=true;update()
 try{
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:true})
  if(id!==cameraRequest){stream.getTracks().forEach(t=>t.stop());return}
  let v=live=document.createElement('video')
  v.playsInline=true;v.autoplay=true;v.muted=true;document.body.append(v);v.srcObject=stream
  for(let t of stream.getTracks())t.onended=()=>{if(id===cameraRequest){if(recording)endFilm();closeCamera()}}
  await v.play()
  if(id!==cameraRequest)return
  starting=false;update();refresh();animate(id)
 }catch(e){
  stream?.getTracks().forEach(t=>t.stop())
  if(id!==cameraRequest)return
  closeCamera();modal('Камера недоступна','Откройте сайт в Safari и разрешите доступ к камере и микрофону в настройках сайта. Закройте другие приложения, использующие камеру.')
 }
}
$('#camBtn').onclick=toggleCamera
function endFilm(){
 if(!recording)return
 theatre(false);recording=false;lock?.release();lock=null
 if(film.state!=='inactive')film.stop()
 closeCamera()
}
record.onclick=async()=>{
 if(recording)return endFilm()
 if(!slide)return chooseDeck()
 if(!live){await toggleCamera();if(!live||starting||!presenting)return}
 const type=recordType()
 if(!type)return modal('Запись недоступна','Откройте сайт в обновлённом Safari.')
 let stream
 try{
  edit=false;refresh();theatre(true)
  stream=canvas.captureStream(25)
  stream.addTrack(live.srcObject.getAudioTracks()[0].clone())
  const r=film=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:3500000}),chunks=[]
  r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  r.onerror=()=>{r.failed=true;endFilm()}
  r.onstop=()=>{
   if(recording)endFilm()
   stream.getTracks().forEach(t=>t.stop());film=null;update()
   if(r.failed&&!chunks.length)return modal('Ошибка записи','Проверьте свободное место на устройстве.')
   saveMovie(chunks,type.includes('mp4')?'mp4':'webm')
  }
  r.start(1000);recording=true;started=performance.now();update();draw()
  navigator.wakeLock?.request('screen').then(l=>{if(recording&&film===r)lock=l;else l.release()}).catch(()=>{})
  $('#stage').scrollIntoView({block:'nearest'})
 }catch(e){stream?.getTracks().forEach(t=>t.stop());film=null;recording=false;update();modal('Не удалось начать запись','Обновите Safari и проверьте разрешения камеры и микрофона.')}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&presenting){if(recording)endFilm();else if(live)closeCamera()}})
window.addEventListener('pagehide',()=>{if(recording)endFilm();else if(live||starting)closeCamera()})
mode(true)

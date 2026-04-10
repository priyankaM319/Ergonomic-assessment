// ═══════════════════════════════════════════════════════════
//  ERGONOMIC ASSESSMENT — app.js
//  All 5 feature views: AI Coaching, Analytics, Risk,
//  Reports, Stretch Tips — fully functional
// ═══════════════════════════════════════════════════════════

// ── Landmarks ──────────────────────────────────────────────
const LANDMARKS = {
  NOSE: 0, LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13, LEFT_WRIST: 15, LEFT_INDEX: 19,
  LEFT_HIP: 23, LEFT_KNEE: 25, LEFT_ANKLE: 27,
};

// ── State ───────────────────────────────────────────────────
const state = {
  mode: null, recording: false, showLandmarks: true,
  recordedData: [], recordStart: null, latestResult: null,
  timerId: null, lastPose: null,
  sessionHistory: JSON.parse(localStorage.getItem('ergo-sessions') || '[]'),
  aiCoachInterval: null, recProgressInterval: null,
  recElapsed: 0, recDuration: 30,
  sessionTimerInterval: null, sessionElapsed: 0,
  coachMode: 'general',
  generatedReportHTML: '',
};

// ── DOM refs ────────────────────────────────────────────────
const el = {
  homeView:         document.getElementById('homeView'),
  analysisView:     document.getElementById('analysisView'),
  openRula:         document.getElementById('openRula'),
  openReba:         document.getElementById('openReba'),
  backHome:         document.getElementById('backHome'),
  analysisTitle:    document.getElementById('analysisTitle'),
  statusChip:       document.getElementById('statusChip'),
  camera:           document.getElementById('camera'),
  overlay:          document.getElementById('overlay'),
  line1:            document.getElementById('line1'),
  line2:            document.getElementById('line2'),
  line3:            document.getElementById('line3'),
  scoreLabel:       document.getElementById('scoreLabel'),
  durationSelect:   document.getElementById('durationSelect'),
  recordBtn:        document.getElementById('recordBtn'),
  showLandmarks:    document.getElementById('showLandmarks'),
  cautionBox:       document.getElementById('cautionBox'),
  aiCoachTip:       document.getElementById('aiCoachTip'),
  aiCoachActions:   document.getElementById('aiCoachActions'),
  aiBadge:          document.getElementById('aiBadge'),
  riskPanel:        document.getElementById('riskPanel'),
  riskBars:         document.getElementById('riskBars'),
  recProgressWrap:  document.getElementById('recProgressWrap'),
  recProgressFill:  document.getElementById('recProgressFill'),
  recPct:           document.getElementById('recPct'),
  miniHistory:      document.getElementById('miniHistory'),
  miniHistoryList:  document.getElementById('miniHistoryList'),
  aiModalOverlay:   document.getElementById('aiModalOverlay'),
  aiModalBody:      document.getElementById('aiModalBody'),
  videoScoreOverlay:document.getElementById('videoScoreOverlay'),
  liveScoreBadge:   document.getElementById('liveScoreBadge'),
  sessionTimer:     document.getElementById('sessionTimer'),
  timerDisplay:     document.getElementById('timerDisplay'),
};

// ═══════════════════════════════════════════════════════════
//  VIEW NAVIGATION
// ═══════════════════════════════════════════════════════════
const ALL_VIEWS = ['homeView','analysisView','aiCoachView','analyticsView','riskView','reportsView','stretchView'];

function showView(id) {
  ALL_VIEWS.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.classList.toggle('hidden', v !== id);
  });
  // Initialise view-specific content
  if (id === 'analyticsView')  initAnalytics();
  if (id === 'riskView')       initRiskView();
  if (id === 'reportsView')    initReportsView();
  if (id === 'stretchView')    initStretchView();
  if (id === 'aiCoachView')    initCoachView();
  // Stop camera if leaving analysis
  if (id !== 'analysisView' && el.camera.srcObject) {
    stopRecordingInternal();
    el.camera.srcObject.getTracks().forEach(t => t.stop());
    el.camera.srcObject = null;
    state.mode = null;
  }
}

// ═══════════════════════════════════════════════════════════
//  MEDIAPIPE POSE
// ═══════════════════════════════════════════════════════════
const pose = new Pose({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
});
pose.setOptions({ modelComplexity:1, smoothLandmarks:true, enableSegmentation:false, minDetectionConfidence:0.5, minTrackingConfidence:0.5 });
pose.onResults(onPoseResults);

el.openRula.addEventListener('click', () => openMode('RULA'));
el.openReba.addEventListener('click', () => openMode('REBA'));
el.backHome.addEventListener('click', () => showView('homeView'));
el.recordBtn.addEventListener('click', toggleRecording);
el.showLandmarks.addEventListener('change', (e) => (state.showLandmarks = e.target.checked));

async function openMode(mode) {
  state.mode = mode; state.latestResult = null;
  el.analysisTitle.textContent = `${mode} Analysis`;
  el.scoreLabel.textContent = `${mode} Score: N/A`;
  el.scoreLabel.className = 'score';
  showView('analysisView');
  renderMiniHistory();
  setCoachTip('Position yourself in front of the camera and start recording for real-time AI coaching.');
  await startCamera();
}

async function startCamera() {
  if (el.camera.srcObject) return;
  const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  el.camera.srcObject = stream;
  await el.camera.play();
  requestAnimationFrame(processFrame);
}

async function processFrame() {
  if (!el.camera.srcObject || state.mode === null) return;
  await pose.send({ image: el.camera });
  requestAnimationFrame(processFrame);
}

function onPoseResults(results) {
  const canvas = el.overlay;
  canvas.width  = el.camera.videoWidth  || 640;
  canvas.height = el.camera.videoHeight || 480;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!results.poseLandmarks) return;
  state.lastPose = results.poseLandmarks;
  if (state.showLandmarks) {
    drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color:'#00bfff', lineWidth:3 });
    drawLandmarks(ctx, results.poseLandmarks, { color:'#1e40af', lineWidth:1, radius:4 });
  }
  const framingCheck = validateBodyFraming(results.poseLandmarks, state.mode);
  if (!framingCheck.ok) { setCaution(framingCheck.message); if (state.recording) { el.statusChip.textContent = 'Adjust posture'; return; } }
  else setCaution('');
  if (state.recording) el.statusChip.textContent = 'Recording';
  const data = state.mode === 'RULA' ? calculateRulaInputs(results.poseLandmarks) : calculateRebaInputs(results.poseLandmarks);
  el.line1.textContent = data.line1; el.line2.textContent = data.line2; el.line3.textContent = data.line3;
  if (state.recording) { state.recordedData.push(data.metrics); updateRiskBars(data.metrics); }
}

// ── Geometry ────────────────────────────────────────────────
function calculateAngle(p1, p2, p3) {
  const ba = [p1.x-p2.x, p1.y-p2.y], bc = [p3.x-p2.x, p3.y-p2.y];
  const dot = ba[0]*bc[0]+ba[1]*bc[1];
  const n = Math.hypot(...ba)*Math.hypot(...bc);
  if (!n) return 0;
  return (Math.acos(Math.min(1,Math.max(-1,dot/n)))*180)/Math.PI;
}
function isVisible(lm, min=0.55) { return lm && lm.visibility !== undefined && lm.visibility >= min; }

function validateBodyFraming(lm, mode) {
  const ub = isVisible(lm[11])&&isVisible(lm[13])&&isVisible(lm[15])&&isVisible(lm[23])&&isVisible(lm[0]);
  const fb = ub&&isVisible(lm[25])&&isVisible(lm[27]);
  if (mode==='RULA') {
    if (!ub) return {ok:false,message:'RULA needs upper body visibility. Please move into frame.'};
    if (fb)  return {ok:false,message:'For RULA, show only upper body. Do not include full lower body.'};
    return {ok:true};
  }
  if (mode==='REBA') {
    if (ub&&!fb) return {ok:false,message:'For REBA, show entire body (including legs).'};
    if (!fb)     return {ok:false,message:'REBA requires full body visibility. Please step back.'};
    return {ok:true};
  }
  return {ok:true};
}
function setCaution(msg) {
  if (!msg) { el.cautionBox.textContent=''; el.cautionBox.classList.add('hidden'); return; }
  el.cautionBox.textContent=`⚠️ ${msg}`; el.cautionBox.classList.remove('hidden');
}

function calculateRulaInputs(lm) {
  const upper=calculateAngle(lm[11],lm[13],lm[15]);
  const lower=calculateAngle(lm[13],lm[15],lm[11]);
  const wristA=calculateAngle(lm[13],lm[15],lm[19]);
  const trunk=calculateAngle(lm[11],lm[23],lm[25]);
  const neck=calculateAngle(lm[11],lm[0],lm[23]);
  const hipKneeDist=Math.abs(lm[23].y-lm[25].y);
  const position=hipKneeDist<0.2&&trunk<120?'Sitting':'Standing';
  const posture=position==='Sitting'?(trunk>90?'Straight':'Bent'):trunk>150?'Straight':'Bent';
  return {
    line1:`Position: ${position} (${posture})`,
    line2:`Upper Arm: ${upper>150?'Straight':'Bent'}`,
    line3:`Lower Arm: ${lower>120?'Straight':'Bent'}`,
    metrics:{upper,lower,wristA,trunk,neck,posture},
  };
}
function calculateRebaInputs(lm) {
  const trunk=calculateAngle(lm[11],lm[23],lm[25]);
  const neck=calculateAngle(lm[11],lm[0],lm[23]);
  const knee=calculateAngle(lm[23],lm[25],lm[27]);
  const upperArm=calculateAngle(lm[23],lm[11],lm[13]);
  const lowerArm=calculateAngle(lm[11],lm[13],lm[15]);
  return {
    line1:`Trunk: ${Math.round(trunk)}°`,
    line2:`Neck: ${Math.round(neck)}°`,
    line3:`Knee: ${Math.round(knee)}°`,
    metrics:{trunk,neck,knee,upperArm,lowerArm},
  };
}

// ═══════════════════════════════════════════════════════════
//  RECORDING
// ═══════════════════════════════════════════════════════════
function toggleRecording() {
  if (!state.recording) {
    if (!state.lastPose) { setCaution('No pose detected. Stand in front of the camera first.'); return; }
    const fc = validateBodyFraming(state.lastPose, state.mode);
    if (!fc.ok) { setCaution(fc.message); return; }
    setCaution('');
    state.recording=true; state.recordedData=[]; state.recordStart=new Date();
    state.recElapsed=0; state.recDuration=Number(el.durationSelect.value);
    el.recordBtn.textContent='⬛ Stop Recording';
    el.statusChip.textContent='Recording'; el.statusChip.className='chip recording';
    el.recProgressWrap.classList.remove('hidden');
    el.recProgressFill.style.width='0%'; el.recPct.textContent='0%';
    el.videoScoreOverlay.style.display='block'; el.liveScoreBadge.textContent='Score: —';
    el.riskPanel.style.display='block'; el.aiCoachActions.style.display='none';
    startSessionTimer();
    setCoachTip('🔴 Recording started — analysing your posture in real time…');
    state.aiCoachInterval = setInterval(rotateAICoachTip, 5000);
    state.recProgressInterval = setInterval(() => {
      state.recElapsed++;
      const pct = Math.round((state.recElapsed/state.recDuration)*100);
      el.recProgressFill.style.width=pct+'%'; el.recPct.textContent=pct+'%';
    }, 1000);
    state.timerId = setTimeout(stopRecordingInternal, state.recDuration*1000);
  } else {
    stopRecordingInternal();
  }
}

function stopRecordingInternal() {
  if (!state.recording) return;
  state.recording=false;
  clearTimeout(state.timerId); clearInterval(state.aiCoachInterval); clearInterval(state.recProgressInterval);
  stopSessionTimer();
  el.recordBtn.textContent='⬤ Start Recording';
  el.statusChip.textContent='Ready'; el.statusChip.className='chip';
  el.recProgressWrap.classList.add('hidden');
  if (!state.recordedData.length) return;
  state.latestResult = state.mode==='RULA' ? scoreRula(state.recordedData) : scoreReba(state.recordedData);
  const {score,category} = state.latestResult;
  el.scoreLabel.textContent=`${state.mode} Score: ${score} (${category})`;
  el.scoreLabel.className = score<=2?'score score-good':score<=5?'score score-medium':'score score-bad';
  el.liveScoreBadge.textContent=`Final: ${score} — ${category}`;
  el.aiCoachActions.style.display='flex';
  setCoachTip(buildPostSessionTip(state.latestResult, state.mode));
  saveSession(score, category);
  renderMiniHistory();
  saveReport();
  showToast(`✅ Session saved — Score: ${score} (${category})`);
}

// ── Scoring (original unchanged) ───────────────────────────
function scoreRula(rows) {
  const avg=k=>rows.reduce((a,r)=>a+r[k],0)/rows.length;
  const au=avg('upper'),al=avg('lower'),aw=avg('wristA'),at=avg('trunk'),an=avg('neck');
  const br=rows.filter(r=>r.posture==='Bent').length/rows.length;
  let upper=1; if(au<45)upper=4; else if(au<90)upper=3; else if(au<120)upper=2;
  const lower=al<60||al>120?2:1;
  let wrist=1; if(aw<10)wrist=3; else if(aw<20)wrist=2;
  let trunk=1; if(br>0.5)trunk=at<60?4:at<90?3:at<120?2:1;
  let neck=1; if(an<20)neck=4; else if(an<45)neck=3; else if(an<60)neck=2;
  const a=Math.min(upper+lower+wrist-2,7), b=Math.min(neck+trunk-1,7);
  const score=Math.min(a+b-1,7);
  const category=score<=2?'Excellent':score<=4?'Good':'Not Good';
  const note=score<=2?'No changes required':score<=4?'Monitor periodically':'Immediate action recommended';
  return {score,category,note,upper,lower,wrist,trunk,neck};
}
function scoreReba(rows) {
  const avg=k=>rows.reduce((a,r)=>a+r[k],0)/rows.length;
  const t=avg('trunk'),n=avg('neck'),k=avg('knee'),ua=avg('upperArm'),la=avg('lowerArm');
  const trunkS=t>160?1:t>120?2:t>90?3:4;
  const neckS=n>160?1:2;
  const legS=k>150?1:k>120?2:4;
  const uArmS=ua<30?1:ua<60?2:3;
  const lArmS=la>60&&la<100?1:2;
  const score=Math.min(trunkS+neckS+legS+uArmS+lArmS,15);
  let category='Very High',note='Immediate action required';
  if(score<=1)[category,note]=['Negligible','No action needed'];
  else if(score<=3)[category,note]=['Low','Change may be necessary'];
  else if(score<=7)[category,note]=['Medium','Further study, change soon'];
  else if(score<=11)[category,note]=['High','Investigate and implement change'];
  return {score,category,note,trunkS,neckS,legS,uArmS,lArmS};
}

// ── Report download (original) ──────────────────────────────
async function saveReport() {
  if (!state.latestResult) return;
  const now=new Date(), stamp=now.toISOString().replace(/[:.]/g,'-'), mode=state.mode;
  const imageFile=mode==='RULA'?'rapid-upper-limb-assessment-rula-1.png':'rapid-entire-body-assessment-reba-1.png';
  try {
    const blob=await (await fetch(imageFile)).blob();
    const reader=new FileReader();
    reader.onload=e=>{
      const html=`<!doctype html><html><head><meta charset="utf-8"/><title>${mode} Report</title><style>body{font-family:Arial;padding:20px;background:#f5f7fb}.card{max-width:840px;margin:auto;background:#fff;padding:20px;border-radius:12px}table{width:100%;border-collapse:collapse}td,th{padding:10px;border:1px solid #ddd}h1{color:#1f6fb2}.report-image{margin-top:30px;text-align:center}.report-image img{max-width:100%;height:auto}</style></head><body><div class="card"><h1>${mode} Ergonomic Report</h1><p><b>Time:</b>${now.toLocaleString()}</p><p><b>Score:</b>${state.latestResult.score}(${state.latestResult.category})</p><p><b>Note:</b>${state.latestResult.note}</p><table><tr><th>Metric</th><th>Value</th></tr>${Object.entries(state.latestResult).filter(([k])=>!['score','category','note'].includes(k)).map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table><div class="report-image"><img src="${e.target.result}" alt="${mode} Guide"/></div></div></body></html>`;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));
      link.download=`${mode}_Report_${stamp}.html`; link.click(); URL.revokeObjectURL(link.href);
    };
    reader.readAsDataURL(blob);
  } catch(e) { console.error('Report error',e); }
}

// ── AI coach tips ───────────────────────────────────────────
const TIPS = {
  RULA:['💡 Keep upper arm close to body — elevated arms increase strain quickly.','💡 Lower arm should stay between 60°–100° at a desk.','💡 Keep wrists neutral — deviations are a leading cause of carpal tunnel.','💡 Neck should angle no more than 10–20° forward. Raise your monitor.','💡 Sit upright — leaning forward adds significant trunk load over time.','💡 Take a micro-break every 20–30 minutes and roll your shoulders.','💡 RULA score above 4? Schedule an ergonomic workstation review.'],
  REBA:['💡 Bent trunk during manual handling is the top cause of back injury.','💡 Keep loads close to your body — reach distance multiplies spinal force.','💡 Bend knees, not your back, when lifting from floor level.','💡 Avoid twisting while carrying — reposition your feet instead.','💡 Upper arms above 60° dramatically increase shoulder injury risk.','💡 REBA score above 5 requires task redesign or mechanical aids.','💡 Rest between heavy lifts — fatigue silently multiplies injury risk.'],
};
let coachTipIdx=0;
function rotateAICoachTip() {
  const tips=TIPS[state.mode]||TIPS.RULA;
  coachTipIdx=(coachTipIdx+1)%tips.length;
  setCoachTip(tips[coachTipIdx]);
}
function setCoachTip(text) {
  el.aiCoachTip.classList.add('updating');
  setTimeout(()=>{ el.aiCoachTip.textContent=text; el.aiCoachTip.classList.remove('updating'); },200);
}
function buildPostSessionTip(r,mode) {
  const s=r.score;
  if(mode==='RULA'){
    if(s<=2) return '✅ Excellent posture! No immediate changes needed.';
    if(s<=4) return `⚠️ Score ${s}: Monitor periodically. Focus on ${r.neck>2?'neck angle and monitor height':'arm position and wrist neutrality'}.`;
    return `🔴 Score ${s}: Immediate review needed — ${r.neck>2?'neck flexion':''} ${r.upper>2?'upper arm elevation':''} ${r.wrist>1?'wrist deviation':''}.`;
  } else {
    if(s<=1) return '✅ Negligible risk. Posture within safe limits.';
    if(s<=3) return `⚠️ Low risk (${s}). Adjust trunk angle or knee position.`;
    if(s<=7) return `⚠️ Medium risk (${s}). Focus on trunk flexion and load position.`;
    return `🔴 High risk (${s}). Immediate intervention required.`;
  }
}

// ── Live risk bars ──────────────────────────────────────────
function updateRiskBars(metrics) {
  let segs=[];
  if(state.mode==='RULA'){
    segs=[
      {label:'Upper Arm',val:Math.min(100,Math.round(((180-(metrics.upper||90))/90)*100))},
      {label:'Lower Arm', val:metrics.lower<60||metrics.lower>120?70:25},
      {label:'Wrist',     val:Math.min(100,Math.round(((30-Math.min(metrics.wristA||15,30))/30)*100))},
      {label:'Neck',      val:Math.min(100,Math.round(((90-Math.min(metrics.neck||45,90))/90)*100))},
      {label:'Trunk',     val:metrics.posture==='Bent'?65:15},
    ];
  } else {
    segs=[
      {label:'Trunk',     val:Math.min(100,Math.round(((160-Math.min(metrics.trunk||120,160))/60)*100))},
      {label:'Neck',      val:Math.min(100,Math.round(((160-Math.min(metrics.neck||130,160))/60)*100))},
      {label:'Knees',     val:metrics.knee>150?15:metrics.knee>120?45:80},
      {label:'Upper Arm', val:Math.min(100,Math.round((Math.min(metrics.upperArm||30,90)/90)*100))},
      {label:'Lower Arm', val:(metrics.lowerArm<60||metrics.lowerArm>100)?60:20},
    ];
  }
  el.riskBars.innerHTML=segs.map(({label,val})=>`<div class="risk-row"><span class="risk-label">${label}</span><div class="risk-bar-wrap"><div class="risk-bar-fill" style="width:${val}%;background:${val<35?'#16a34a':val<65?'#d97706':'#dc2626'}"></div></div><span class="risk-val">${val}%</span></div>`).join('');
}

// ── Timers ──────────────────────────────────────────────────
function startSessionTimer() {
  state.sessionElapsed=0;
  el.sessionTimer.classList.remove('hidden');
  el.timerDisplay.textContent='0:00';
  state.sessionTimerInterval=setInterval(()=>{
    state.sessionElapsed++;
    const m=Math.floor(state.sessionElapsed/60),s=state.sessionElapsed%60;
    el.timerDisplay.textContent=`${m}:${s<10?'0':''}${s}`;
  },1000);
}
function stopSessionTimer() { clearInterval(state.sessionTimerInterval); el.sessionTimer.classList.add('hidden'); }

// ── Session history ─────────────────────────────────────────
function saveSession(score,category) {
  const entry={mode:state.mode,score,category,date:new Date().toLocaleDateString(),time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})};
  state.sessionHistory.unshift(entry);
  if(state.sessionHistory.length>50) state.sessionHistory=state.sessionHistory.slice(0,50);
  localStorage.setItem('ergo-sessions',JSON.stringify(state.sessionHistory));
}
function renderMiniHistory() {
  if(!state.sessionHistory.length) return;
  el.miniHistory.style.display='block';
  el.miniHistoryList.innerHTML=state.sessionHistory.slice(0,5).map(s=>{
    const cls=s.score<=2?'good':s.score<=5?'medium':'bad';
    return `<div class="mini-session-row"><span class="mini-session-type">${s.mode}</span><span style="color:#6b7280;font-size:11px">${s.date}</span><span class="mini-session-score ${cls}">${s.score} — ${s.category}</span></div>`;
  }).join('');
}

// ── AI Modal ────────────────────────────────────────────────
function openAiModal() { el.aiModalBody.innerHTML='<div class="ai-loading">Generating<span class="dots"></span></div>'; el.aiModalOverlay.classList.remove('hidden'); }
function closeAiModal() { el.aiModalOverlay.classList.add('hidden'); }
el.aiModalOverlay.addEventListener('click',e=>{ if(e.target===el.aiModalOverlay)closeAiModal(); });

// ── YOUR OPENROUTER API KEY ────────────────────────────────
// Get your key from: https://openrouter.ai/keys
// Paste it below between the quotes
const OPENROUTER_API_KEY = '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';

// ── MODEL SELECTION ────────────────────────────────────────
// 'openrouter/free' = auto-picks a working free model always (recommended)
// Other free options (may change — check openrouter.ai/models?q=free):
//   'meta-llama/llama-4-scout:free'
//   'meta-llama/llama-4-maverick:free'
//   'google/gemini-2.0-flash-exp:free'
//   'deepseek/deepseek-chat-v3-0324:free'
//   'mistralai/mistral-small-3.1-24b-instruct:free'
const OPENROUTER_MODEL = 'openrouter/free';

async function callClaude(prompt, maxTokens=1000) {
  if (!OPENROUTER_API_KEY || OPENROUTER_API_KEY.includes('REPLACE_WITH_YOUR_OPENROUTER_KEY')) {
    throw new Error('OpenRouter API key not set. Open app.js and replace OPENROUTER_API_KEY with your key from openrouter.ai/keys');
  }
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + OPENROUTER_API_KEY,
      'HTTP-Referer': window.location.href,
      'X-Title': 'Ergonomic Assessment App',
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!r.ok) {
    const errBody = await r.json().catch(() => ({}));
    const errMsg = errBody?.error?.message || ('HTTP ' + r.status);
    console.error('OpenRouter API error:', errMsg, errBody);
    throw new Error(errMsg);
  }
  const d = await r.json();
  return d.choices?.[0]?.message?.content || '';
}

function formatAIText(text) {
  return text
    .replace(/^#{1,3}\s+(.+)/gm,'<h4>$1</h4>')
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/^[•\-]\s+(.+)/gm,'<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)/g,'<ul>$1</ul>')
    .replace(/\n{2,}/g,'<br><br>');
}

async function requestDetailedAnalysis() {
  if (!state.latestResult) { showToast('⚠️ Complete a recording first.'); return; }
  openAiModal();
  const r=state.latestResult, mode=state.mode;
  const metrics=Object.entries(r).filter(([k])=>!['category','note'].includes(k)).map(([k,v])=>`${k}:${v}`).join(', ');
  try {
    const text=await callClaude(`You are an occupational health ergonomics expert. Analyse this ${mode} assessment.\nScore:${r.score}(${r.category})\nMetrics:${metrics}\n\nProvide:\n1. Summary\n2. Key risk factors (bullets)\n3. Corrective actions (3-5 specific steps)\n4. Injury risk prediction\n5. Long-term recommendations\n\nBe concise and professional. Use ## for section headers.`);
    el.aiModalBody.innerHTML=`<div class="ai-output-box">${formatAIText(text)}</div>`;
  } catch { el.aiModalBody.innerHTML=`<div class="ai-output-box"><h4>Summary</h4><p>Score ${r.score} (${r.category}) — ${r.note}</p><h4>Recommendation</h4><p>${buildPostSessionTip(r,mode)}</p></div>`; }
}

async function requestStretchTips() {
  if (!state.latestResult) { showToast('⚠️ Complete a recording first.'); return; }
  openAiModal();
  try {
    const text=await callClaude(`You are a physiotherapist. Based on this ${state.mode} assessment (Score:${state.latestResult.score}, ${state.latestResult.category}), recommend 5 targeted workplace stretches. For each: name, 2-3 steps, duration/reps, body part targeted. Use ## for each exercise name.`,800);
    el.aiModalBody.innerHTML=`<div class="ai-output-box">${formatAIText(text)}</div>`;
  } catch { el.aiModalBody.innerHTML=`<div class="ai-output-box"><h4>Recommended Stretches</h4><ul><li><strong>Neck rolls</strong> — 5 reps each direction. Every 45 min.</li><li><strong>Shoulder shrugs</strong> — Hold 5s, 10 reps hourly.</li><li><strong>Wrist flexion</strong> — Hold 15s, 3 sets per side.</li><li><strong>Thoracic extension</strong> — Lean over rolled towel, 30s.</li><li><strong>Hip flexor stretch</strong> — Lunge, 30s each side.</li></ul></div>`; }
}

// ── Toast ────────────────────────────────────────────────────
function showToast(msg) {
  let t=document.getElementById('toastNotif');
  if(!t){t=document.createElement('div');t.id='toastNotif';t.className='toast-notif';document.body.appendChild(t);}
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3500);
}


// ═══════════════════════════════════════════════════════════
//  ▌ 1. AI COACHING VIEW
// ═══════════════════════════════════════════════════════════\
const QUICK_QUESTIONS = {
  general:    ['How should I set up my monitor?', 'What is a good sitting posture?', 'How often should I take breaks?', 'What causes lower back pain at a desk?'],
  workstation:['What is the ideal monitor height?', 'Where should my keyboard be?', 'Should I use a standing desk?', 'How far should I sit from the screen?'],
  posture:    ['What does a neutral spine mean?', 'Is crossing legs bad for posture?', 'How do I stop slouching?', 'What is forward head posture?'],
  injury:     ['How do I prevent carpal tunnel?', 'What causes repetitive strain injury?', 'How do I avoid back injury when lifting?', 'What are early signs of ergonomic injury?'],
};

function initCoachView() {
  setCoachMode('general', document.querySelector('.coach-tab'));
  if (document.getElementById('chatArea').children.length === 0) {
    appendChatMsg('ai', '👋 Hi! I\'m your AI ergonomics coach Chatbot. Ask me anything about posture, workstation setup, or injury prevention.');
  }
}

function setCoachMode(mode, btn) {
  state.coachMode = mode;
  document.querySelectorAll('.coach-tab').forEach(t=>t.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const chips = document.getElementById('quickQChips');
  chips.innerHTML = (QUICK_QUESTIONS[mode]||[]).map(q=>`<button class="quick-q-chip" onclick="askQuick('${q.replace(/'/g,"\\'")}')">${q}</button>`).join('');
}

function askQuick(q) {
  document.getElementById('coachInput').value = q;
  sendCoachMessage();
}

async function sendCoachMessage() {
  const input = document.getElementById('coachInput');
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  appendChatMsg('user', msg);
  const typingId = appendTyping();

  const modeContext = {
    general:    'Provide clear, practical ergonomics advice.',
    workstation:'Focus on workstation and desk setup best practices.',
    posture:    'Focus on posture correction and body mechanics.',
    injury:     'Focus on injury prevention and early warning signs.',
  };

  const lastSession = state.sessionHistory[0];
  const sessionCtx = lastSession ? `The user's latest assessment was ${lastSession.mode} with score ${lastSession.score} (${lastSession.category}).` : '';

  try {
    const text = await callClaude(`You are a friendly, expert ergonomics coach. ${modeContext[state.coachMode]} ${sessionCtx}\n\nUser question: ${msg}\n\nAnswer concisely in 2-4 sentences. Be practical and specific.`, 400);
    removeTyping(typingId);
    appendChatMsg('ai', text);
  } catch(err) {
    removeTyping(typingId);
    const userMsg = err.message && !err.message.includes('fetch')
      ? '⚠️ ' + err.message
      : '⚠️ Could not reach AI. Check: (1) your API key is set in app.js, (2) you have credits at console.anthropic.com, (3) no browser extension is blocking the request.';
    appendChatMsg('ai', userMsg);
  }
}

function appendChatMsg(role, text) {
  const area = document.getElementById('chatArea');
  const div = document.createElement('div');
  div.className = `chat-msg ${role}`;
  div.innerHTML = `<div class="chat-avatar">${role==='ai'?'🤖':'👤'}</div><div class="chat-bubble">${text}</div>`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}
function appendTyping() {
  const area = document.getElementById('chatArea');
  const id = 'typing-'+Date.now();
  const div = document.createElement('div');
  div.className='chat-msg ai'; div.id=id;
  div.innerHTML=`<div class="chat-avatar">🤖</div><div class="chat-typing">Thinking<span class="dots"></span></div>`;
  area.appendChild(div); area.scrollTop=area.scrollHeight;
  return id;
}
function removeTyping(id) { const el=document.getElementById(id); if(el)el.remove(); }


// ═══════════════════════════════════════════════════════════
//  ▌ 2. SESSION ANALYTICS VIEW
// ═══════════════════════════════════════════════════════════
let trendChart=null, riskChart=null;

function initAnalytics() {
  const history = state.sessionHistory;
  if (!history.length) {
    document.getElementById('noSessionsMsg').style.display='block';
    document.getElementById('sessionsTable').style.display='none';
    document.getElementById('statsRow').innerHTML='';
    return;
  }
  document.getElementById('noSessionsMsg').style.display='none';
  document.getElementById('sessionsTable').style.display='block';

  // Stats cards
  const avg = (history.reduce((a,s)=>a+s.score,0)/history.length).toFixed(1);
  const best = Math.min(...history.map(s=>s.score));
  const worst = Math.max(...history.map(s=>s.score));
  const highRisk = history.filter(s=>s.score>=7).length;
  document.getElementById('statsRow').innerHTML=`
    <div class="stat-card"><div class="s-label">Total Sessions</div><div class="s-value">${history.length}</div><div class="s-sub">All time</div></div>
    <div class="stat-card"><div class="s-label">Avg Score</div><div class="s-value">${avg}</div><div class="s-sub">Lower is better</div></div>
    <div class="stat-card"><div class="s-label">Best Score</div><div class="s-value" style="color:#16a34a">${best}</div><div class="s-sub">Personal best</div></div>
    <div class="stat-card"><div class="s-label">High Risk</div><div class="s-value" style="color:#dc2626">${highRisk}</div><div class="s-sub">Score ≥ 7</div></div>`;

  // Table
  document.getElementById('sessionsTableBody').innerHTML = history.map(s=>{
    const cls=s.score<=2?'good':s.score<=5?'medium':'bad';
    return `<div class="table-row"><span><strong>${s.mode}</strong></span><span><span class="score-pill ${cls}">${s.score}</span></span><span>${s.category}</span><span>${s.date}</span><span style="color:#9ca3af">${s.time}</span></div>`;
  }).join('');

  // Charts
  const last10 = [...history].reverse().slice(-10);
  if (trendChart) trendChart.destroy();
  trendChart = new Chart(document.getElementById('trendCanvas').getContext('2d'),{
    type:'line',
    data:{labels:last10.map(s=>s.date),datasets:[{label:'Score',data:last10.map(s=>s.score),borderColor:'#1f6fb2',backgroundColor:'rgba(31,111,178,0.1)',borderWidth:2,fill:true,tension:0.4,pointBackgroundColor:'#1f6fb2',pointRadius:4}]},
    options:{responsive:true,plugins:{legend:{display:false}},scales:{y:{min:0,max:Math.max(7,...last10.map(s=>s.score))+1,ticks:{color:'#6b7280'},grid:{color:'rgba(0,0,0,0.04)'}},x:{ticks:{color:'#6b7280',maxRotation:30},grid:{display:false}}}}
  });

  const cats={Excellent:0,Good:0,'Not Good':0,Negligible:0,Low:0,Medium:0,High:0,'Very High':0};
  history.forEach(s=>{ if(cats[s.category]!==undefined)cats[s.category]++; });
  const filled=Object.entries(cats).filter(([,v])=>v>0);
  if (riskChart) riskChart.destroy();
  riskChart = new Chart(document.getElementById('riskCanvas').getContext('2d'),{
    type:'doughnut',
    data:{labels:filled.map(([k])=>k),datasets:[{data:filled.map(([,v])=>v),backgroundColor:['#16a34a','#65a30d','#ca8a04','#d97706','#ea580c','#dc2626','#991b1b'],borderWidth:0}]},
    options:{responsive:true,cutout:'60%',plugins:{legend:{labels:{color:'#374151',font:{size:11}}}}}
  });
}

function clearHistory() {
  if (!confirm('Clear all session history?')) return;
  state.sessionHistory=[];
  localStorage.removeItem('ergo-sessions');
  initAnalytics();
  showToast('🗑 History cleared');
}


// ═══════════════════════════════════════════════════════════
//  ▌ 3. RISK PREDICTION VIEW
// ═══════════════════════════════════════════════════════════
function initRiskView() {
  const last = state.latestResult;
  const lastSession = state.sessionHistory[0];

  // Risk profile from session history
  const profileEl = document.getElementById('riskProfileContent');
  if (!lastSession) {
    profileEl.innerHTML='<div class="no-data-msg">Complete an assessment to see your personalised risk profile.</div>';
    document.getElementById('bodyRiskBars').innerHTML='';
    return;
  }

  const history = state.sessionHistory;
  const avgScore = (history.reduce((a,s)=>a+s.score,0)/history.length).toFixed(1);
  const trend = history.length>1 ? (history[0].score-history[history.length-1].score) : 0;
  const trendText = trend<0?'📈 Worsening':trend>0?'📉 Improving':'➡️ Stable';
  const riskColor = lastSession.score<=2?'#16a34a':lastSession.score<=4?'#d97706':lastSession.score<=6?'#ea580c':'#dc2626';

  profileEl.innerHTML=`<div class="risk-profile-card">
    <div class="rp-item"><div class="rp-label">Latest Score</div><div class="rp-value" style="color:${riskColor}">${lastSession.score}</div></div>
    <div class="rp-item"><div class="rp-label">Avg Score</div><div class="rp-value" style="color:#1f6fb2">${avgScore}</div></div>
    <div class="rp-item"><div class="rp-label">Trend</div><div class="rp-value" style="font-size:1rem">${trendText}</div></div>
  </div>`;

  // Body region bars from last recorded session metrics
  const bodyBarsEl = document.getElementById('bodyRiskBars');
  if (last) {
    let segs=[];
    if (lastSession.mode==='RULA') {
      segs=[
        {label:'Neck',      val:Math.min(100,Math.round(((last.neck||1)/4)*100))},
        {label:'Upper Arm', val:Math.min(100,Math.round(((last.upper||1)/4)*100))},
        {label:'Lower Arm', val:Math.min(100,Math.round(((last.lower||1)/2)*100))},
        {label:'Wrist',     val:Math.min(100,Math.round(((last.wrist||1)/3)*100))},
        {label:'Trunk',     val:Math.min(100,Math.round(((last.trunk||1)/4)*100))},
      ];
    } else {
      segs=[
        {label:'Trunk',     val:Math.min(100,Math.round(((last.trunkS||1)/4)*100))},
        {label:'Neck',      val:Math.min(100,Math.round(((last.neckS||1)/2)*100))},
        {label:'Legs',      val:Math.min(100,Math.round(((last.legS||1)/4)*100))},
        {label:'Upper Arm', val:Math.min(100,Math.round(((last.uArmS||1)/3)*100))},
        {label:'Lower Arm', val:Math.min(100,Math.round(((last.lArmS||1)/2)*100))},
      ];
    }
    bodyBarsEl.innerHTML=segs.map(({label,val})=>`<div class="brisk-row">
      <span class="brisk-label">${label}</span>
      <div class="brisk-bar-wrap"><div class="brisk-bar-fill" style="width:${val}%;background:${val<35?'#16a34a':val<65?'#d97706':'#dc2626'}"></div></div>
      <span class="brisk-pct">${val}%</span>
    </div>`).join('');
  } else {
    bodyBarsEl.innerHTML='<div class="no-data-msg">Run an assessment to see body region risk breakdown.</div>';
  }
}

async function generateRiskPrediction() {
  const lastSession = state.sessionHistory[0];
  if (!lastSession) { showToast('⚠️ Complete an assessment first.'); return; }
  const outEl = document.getElementById('riskPredictionOutput');
  outEl.style.display='block';
  outEl.innerHTML='<div class="ai-loading">Generating prediction<span class="dots"></span></div>';

  const history = state.sessionHistory.slice(0,10);
  const scores = history.map(s=>s.score).join(', ');
  const avgScore = (history.reduce((a,s)=>a+s.score,0)/history.length).toFixed(1);

  try {
    const text = await callClaude(`You are an occupational health specialist. Analyse this worker's ergonomic assessment history.\n\nRecent scores (newest first): ${scores}\nAverage score: ${avgScore}\nLatest session type: ${lastSession.mode}, Score: ${lastSession.score} (${lastSession.category})\n\nProvide:\n## Injury Risk Prediction\nPredict specific musculoskeletal disorders this pattern could cause and in what timeframe.\n\n## Contributing Factors\nKey postural risk factors from the scores.\n\n## Prevention Priority\nTop 3 actions to reduce risk immediately.\n\nBe specific and professional. Keep under 250 words.`,700);
    outEl.innerHTML=`<div>${formatAIText(text)}</div>`;
  } catch {
    outEl.innerHTML=`<h4>Risk Prediction</h4><p>Based on a score of ${lastSession.score} (${lastSession.category}), ${lastSession.score>=5?'there is significant risk of musculoskeletal disorders including lower back pain, shoulder impingement, and carpal tunnel syndrome if posture is not corrected. Immediate ergonomic intervention is recommended.':'the risk of injury is low. Continue monitoring and maintaining good posture habits.'}</p>`;
  }
}


// ═══════════════════════════════════════════════════════════
//  ▌ 4. AUTO REPORTS VIEW
// ═══════════════════════════════════════════════════════════
function initReportsView() {
  const lastSession = state.sessionHistory[0];
  const cardEl = document.getElementById('latestSessionCard');
  if (!lastSession) {
    cardEl.innerHTML='<div class="no-data-msg">No session yet. Run an assessment first.</div>';
    return;
  }
  const color = lastSession.score<=2?'#16a34a':lastSession.score<=5?'#d97706':'#dc2626';
  cardEl.innerHTML=`
    <div class="lsc-row"><span class="lsc-label">Assessment Type</span><span class="lsc-value">${lastSession.mode}</span></div>
    <div class="lsc-row"><span class="lsc-label">Score</span><span class="lsc-value" style="color:${color}">${lastSession.score} / ${lastSession.mode==='RULA'?7:15}</span></div>
    <div class="lsc-row"><span class="lsc-label">Category</span><span class="lsc-value">${lastSession.category}</span></div>
    <div class="lsc-row"><span class="lsc-label">Date</span><span class="lsc-value">${lastSession.date} at ${lastSession.time}</span></div>`;
}

async function generateFullReport() {
  const lastSession = state.sessionHistory[0];
  if (!lastSession) { showToast('⚠️ Complete an assessment first.'); return; }
  const outEl = document.getElementById('reportOutput');
  outEl.style.display='block';
  outEl.innerHTML='<div class="ai-loading">Generating report<span class="dots"></span></div>';

  const opts = {
    summary:    document.getElementById('rpt-summary').checked,
    risks:      document.getElementById('rpt-risks').checked,
    actions:    document.getElementById('rpt-actions').checked,
    exercises:  document.getElementById('rpt-exercises').checked,
    history:    document.getElementById('rpt-history').checked,
  };

  const sections=[];
  if(opts.summary)   sections.push('## Executive Summary\n2-3 sentence overview of the assessment result and what it means.');
  if(opts.risks)     sections.push('## Risk Analysis\nDetail the specific ergonomic risk factors identified, using bullet points.');
  if(opts.actions)   sections.push('## Corrective Actions\nList 5 specific, actionable steps to improve posture and reduce risk immediately.');
  if(opts.exercises) sections.push('## Exercise Plan\nRecommend 4 targeted stretches or exercises with instructions.');

  const historyCtx = opts.history && state.sessionHistory.length>1
    ? `\nSession history (last ${Math.min(5,state.sessionHistory.length)} sessions): ${state.sessionHistory.slice(0,5).map(s=>`${s.date}:${s.mode}Score${s.score}`).join(', ')}`
    : '';

  try {
    const text = await callClaude(`You are an occupational health ergonomics specialist. Write a professional ergonomic assessment report.\n\nAssessment: ${lastSession.mode}\nScore: ${lastSession.score} (${lastSession.category})\nDate: ${lastSession.date}${historyCtx}\n\nInclude these sections:\n${sections.join('\n')}\n\nUse ## for section headers. Be specific, professional, and actionable.`,1200);
    state.generatedReportHTML = text;
    outEl.innerHTML = `<div>${formatAIText(text)}</div>`;
    document.getElementById('downloadReportBtn').style.display='block';
  } catch {
    const fallback=`<h3>Executive Summary</h3><p>${lastSession.mode} assessment on ${lastSession.date} returned a score of ${lastSession.score} (${lastSession.category}). ${lastSession.score<=4?'Posture is within an acceptable range with minor improvements recommended.':'Immediate ergonomic intervention is required to prevent musculoskeletal injury.'}</p><h3>Corrective Actions</h3><ul><li>Raise monitor to eye level</li><li>Keep feet flat on the floor with knees at 90°</li><li>Position keyboard so elbows are at desk height</li><li>Take a 2-minute movement break every 30 minutes</li><li>Schedule a full ergonomic workstation review</li></ul>`;
    outEl.innerHTML=fallback;
    state.generatedReportHTML=fallback;
    document.getElementById('downloadReportBtn').style.display='block';
  }
}

function downloadReport() {
  if (!state.generatedReportHTML) return;
  const lastSession = state.sessionHistory[0] || {};
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>Ergonomic Report</title><style>body{font-family:Arial;padding:30px;background:#f5f7fb;color:#1f2937}.card{max-width:800px;margin:auto;background:#fff;padding:30px;border-radius:12px;box-shadow:0 3px 10px rgba(0,0,0,0.08)}h1{color:#1f6fb2}h3{color:#1f6fb2;border-bottom:1px solid #e5e7eb;padding-bottom:6px;margin-top:24px}ul{padding-left:20px}li{margin-bottom:6px}p{line-height:1.7}.meta{background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin-bottom:20px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.meta-item label{font-size:11px;color:#6b7280;text-transform:uppercase;display:block}.meta-item span{font-weight:700;font-size:16px}</style></head><body><div class="card"><h1>📄 Ergonomic Assessment Report</h1><div class="meta"><div class="meta-item"><label>Assessment</label><span>${lastSession.mode||'—'}</span></div><div class="meta-item"><label>Score</label><span>${lastSession.score||'—'} (${lastSession.category||'—'})</span></div><div class="meta-item"><label>Date</label><span>${lastSession.date||new Date().toLocaleDateString()}</span></div><div class="meta-item"><label>Generated</label><span>${new Date().toLocaleString()}</span></div></div>${state.generatedReportHTML.replace(/##\s+(.+)/g,'<h3>$1</h3>').replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/^[•\-]\s+(.+)/gm,'<li>$1</li>').replace(/(<li>[\s\S]*?<\/li>)/g,'<ul>$1</ul>')}</div></body></html>`;
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));
  link.download=`ErgoReport_${lastSession.mode||'Session'}_${new Date().toISOString().split('T')[0]}.html`;
  link.click(); URL.revokeObjectURL(link.href);
  showToast('📄 Report downloaded!');
}


// ═══════════════════════════════════════════════════════════
//  ▌ 5. STRETCH TIPS VIEW
// ═══════════════════════════════════════════════════════════
const STRETCHES = [
  {icon:'🤸',name:'Neck Rolls',region:'neck',   desc:'Slowly roll your head in a circle, leading with your chin. Pause at any tight spots.',duration:'5 reps each direction · Every 45 min'},
  {icon:'🙆',name:'Shoulder Shrugs',region:'shoulder',desc:'Raise both shoulders up toward your ears, hold for 5 seconds, then release completely.',duration:'10 reps · Every hour'},
  {icon:'🤲',name:'Wrist Flexion Stretch',region:'wrist',desc:'Extend arm forward, use other hand to gently pull fingers back toward you. Hold the stretch.',duration:'Hold 15s · 3 sets per side'},
  {icon:'💪',name:'Doorway Chest Stretch',region:'shoulder',desc:'Place forearms on a doorframe at 90°, step forward until you feel a stretch across your chest.',duration:'Hold 30s · 2 sets · Daily'},
  {icon:'🧘',name:'Seated Trunk Rotation',region:'back',  desc:'Sit upright, cross arms over chest. Rotate torso slowly left and right, keeping hips still.',duration:'10 reps each side · Every 2 hours'},
  {icon:'🏃',name:'Hip Flexor Lunge Stretch',region:'leg', desc:'Step one foot forward into a lunge. Push hips forward gently until you feel a stretch in front of the back hip.',duration:'Hold 30s · 2 sets each side'},
  {icon:'🦵',name:'Hamstring Stretch',region:'leg',   desc:'Sit on the edge of a chair, extend one leg with heel on floor. Lean slightly forward keeping back straight.',duration:'Hold 20s · 3 sets each side'},
  {icon:'👐',name:'Wrist Circles',region:'wrist', desc:'Make fists and rotate both wrists slowly in circles. Reverse direction. Keep forearms still.',duration:'10 circles each direction · Hourly'},
  {icon:'🧍',name:'Thoracic Extension',region:'back',  desc:'Roll a towel lengthwise. Place it behind your mid-back while sitting. Lean back gently over the roll.',duration:'Hold 30s · 2–3 times daily'},
  {icon:'😮',name:'Chin Tucks',region:'neck',   desc:'Look straight ahead. Gently pull your chin straight back (not down), creating a slight double chin. Hold.',duration:'Hold 5s · 10 reps · Every hour'},
  {icon:'🤷',name:'Upper Trap Stretch',region:'shoulder',desc:'Tilt your head to one side, bringing ear toward shoulder. Use same-side hand to gently add light pressure.',duration:'Hold 20s · 3 sets each side'},
  {icon:'🙏',name:'Prayer Stretch',region:'wrist', desc:'Press palms together in front of chest. Slowly lower hands toward waist while keeping palms together.',duration:'Hold 15s · 3 sets · Hourly'},
];

function initStretchView() {
  filterStretches('all', document.querySelector('.stretch-tab'));
}

function filterStretches(region, btn) {
  document.querySelectorAll('.stretch-tab').forEach(t=>t.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const filtered = region==='all' ? STRETCHES : STRETCHES.filter(s=>s.region===region);
  document.getElementById('stretchGrid').innerHTML = filtered.map(s=>`
    <div class="stretch-card">
      <div class="stretch-icon">${s.icon}</div>
      <div class="stretch-name">${s.name}</div>
      <span class="stretch-region">${s.region}</span>
      <div class="stretch-desc">${s.desc}</div>
      <div class="stretch-duration">⏱ ${s.duration}</div>
    </div>`).join('');
}

async function generatePersonalisedPlan() {
  const lastSession = state.sessionHistory[0];
  const outEl = document.getElementById('personalisedPlanOutput');
  outEl.style.display='block';
  outEl.innerHTML='<div class="ai-loading">Generating plan<span class="dots"></span></div>';

  if (!lastSession) {
    outEl.innerHTML='<p style="color:#6b7280;font-size:14px">No session data yet. Run a RULA or REBA assessment first, then come back here for a personalised plan.</p>';
    return;
  }

  try {
    const text = await callClaude(`You are a physiotherapist specialising in workplace ergonomics. Create a personalised daily exercise and stretch plan based on this assessment:\n\nType: ${lastSession.mode}, Score: ${lastSession.score} (${lastSession.category})\n\nCreate a structured plan with:\n## Morning Routine (5 min)\nList 3 stretches to do before work.\n\n## Desk Breaks (Every 30 min)\nList 2 quick stretches.\n\n## End of Day (5 min)\nList 3 recovery stretches.\n\nFor each stretch: name, how to do it (1-2 sentences), duration. Make it practical for a workplace setting.`,900);
    outEl.innerHTML=`<div>${formatAIText(text)}</div>`;
  } catch {
    outEl.innerHTML=`<h4>Morning Routine</h4><ul><li><strong>Neck rolls</strong> — 5 reps each direction, 30 seconds total.</li><li><strong>Shoulder shrugs</strong> — 10 reps, releases overnight tension.</li><li><strong>Wrist circles</strong> — 10 each direction before typing.</li></ul><h4>Desk Breaks (Every 30 min)</h4><ul><li><strong>Chin tucks</strong> — 10 reps, resets forward head posture.</li><li><strong>Stand and walk</strong> — 2 minutes, reduces hip flexor tightness.</li></ul><h4>End of Day</h4><ul><li><strong>Doorway chest stretch</strong> — 30s, opens chest after screen time.</li><li><strong>Hip flexor lunge</strong> — 30s each side, counters sitting.</li><li><strong>Thoracic extension over chair</strong> — 30s, restores mid-back mobility.</li></ul>`;
  }
}
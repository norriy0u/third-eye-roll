// ─── EYE LANDMARK INDICES (MediaPipe FaceMesh 468-point) ─────────────────────
// Right eye top/bottom: 159/145  Left eye top/bottom: 386/374
// Right eye corners: 33/133      Left eye corners: 362/263
const RE_TOP=159,RE_BOT=145,RE_L=33,RE_R=133;
const LE_TOP=386,LE_BOT=374,LE_L=362,LE_R=263;

// ─── STATE ───────────────────────────────────────────────────────────────────
let sassScore   = parseInt(localStorage.getItem('sass_score')||'0');
let personalBest= parseInt(localStorage.getItem('sass_best')||'0');
let lastRollTs  = 0;
let faceMesh    = null;
let camRunning  = false;
let frameSkip   = 0;
let earHistory  = [];   // rolling buffer of EAR values
let rollCooldown= false;
let isMuted     = true;
let challengeTarget = Math.floor(Math.random()*5+1)*10+45; // 55-95%
let consecutiveRolls= 0;

const TIERS=[
  [0,'Polite Skeptic'],
  [201,'Passive Aggressive Professional'],
  [501,'Full Drama Queen 💅'],
  [1001,'Certified Shade Thrower 🕶️'],
  [2001,'ABSOLUTE ROYALTY 👑']
];

// ─── LEADERBOARD ─────────────────────────────────────────────────────────────
let throne = JSON.parse(localStorage.getItem('sass_throne')||'null') || [
  {name:'Lady GagaBot',score:2840},
  {name:'The Queen',score:1650},
  {name:'Drama Llama',score:890},
  {name:'Side-Eye Sam',score:420},
  {name:'Eyebrow Earl',score:201}
];

function saveThrone(){ localStorage.setItem('sass_throne',JSON.stringify(throne)); }

function renderThrone(){
  const sorted=[...throne].sort((a,b)=>b.score-a.score).slice(0,5);
  document.getElementById('throne-list').innerHTML=sorted.map((e,i)=>`
    <div class="throne-entry">
      <div class="throne-rank ${i===0?'first':''}">${i===0?'👑':i+1}</div>
      <span class="throne-name">${e.name}</span>
      <span class="throne-score">${e.score}</span>
    </div>`).join('');
  // Champion banner
  const top=sorted[0];
  if(top){document.getElementById('champ-name').textContent=top.name;document.getElementById('champ-score').textContent=top.score;}
}
renderThrone();

document.getElementById('btn-claim').addEventListener('click',()=>{
  const name=document.getElementById('throne-name').value.trim()||'Anonymous Royalty';
  const existing=throne.find(e=>e.name===name);
  if(existing){existing.score=Math.max(existing.score,sassScore);}
  else{throne.push({name,score:sassScore});}
  throne.sort((a,b)=>b.score-a.score);
  if(throne.length>10) throne.length=10;
  saveThrone();renderThrone();
  document.getElementById('throne-name').value='';
});

// ─── AUDIO ───────────────────────────────────────────────────────────────────
let aCtx, mGain;
function getACtx(){
  if(!aCtx){aCtx=new(window.AudioContext||window.webkitAudioContext)();mGain=aCtx.createGain();mGain.gain.value=0.15;mGain.connect(aCtx.destination);}
  return aCtx;
}
function playTaDa(){
  if(isMuted) return;
  const ctx=getACtx();
  [{f:784,t:0},{f:1046.5,t:0.18}].forEach(({f,t})=>{
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type='sine';o.frequency.value=f;
    g.gain.setValueAtTime(0.3,ctx.currentTime+t);
    g.gain.exponentialRampToValueAtTime(0.01,ctx.currentTime+t+0.2);
    o.connect(g);g.connect(mGain);o.start(ctx.currentTime+t);o.stop(ctx.currentTime+t+0.25);
  });
}
function playFanfare(){
  if(isMuted) return;
  const ctx=getACtx();
  const o=ctx.createOscillator(),g=ctx.createGain(),bpf=ctx.createBiquadFilter();
  o.type='sawtooth';bpf.type='bandpass';bpf.frequency.value=800;bpf.Q.value=2;
  o.frequency.value=130;
  g.gain.setValueAtTime(0.06,ctx.currentTime);g.gain.linearRampToValueAtTime(0,ctx.currentTime+2);
  o.connect(bpf);bpf.connect(g);g.connect(mGain);o.start();o.stop(ctx.currentTime+2);
}
document.getElementById('btn-mute').addEventListener('click',()=>{
  isMuted=!isMuted;
  document.getElementById('btn-mute').textContent=isMuted?'🔇':'🔊';
  if(!isMuted){getACtx();if(aCtx.state==='suspended')aCtx.resume();playFanfare();}
});

// ─── EAR CALC ────────────────────────────────────────────────────────────────
function ear(lm,top,bot,l,r){
  const v=Math.abs(lm[top].y-lm[bot].y);
  const h=Math.abs(lm[l].x-lm[r].x);
  return h>0?v/h:0;
}

// ─── MEDIAPIPE SETUP ─────────────────────────────────────────────────────────
function initFaceMesh(){
  faceMesh=new FaceMesh({locateFile:f=>`https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${f}`});
  faceMesh.setOptions({maxNumFaces:1,refineLandmarks:false,minDetectionConfidence:0.5,minTrackingConfidence:0.5});
  faceMesh.onResults(onResults);
}

function onResults(results){
  const canvas=document.getElementById('overlay-canvas');
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);

  if(!results.multiFaceLandmarks||!results.multiFaceLandmarks.length) return;
  const lm=results.multiFaceLandmarks[0];

  // Draw eye dots
  [[RE_TOP,RE_BOT,RE_L,RE_R],[LE_TOP,LE_BOT,LE_L,LE_R]].forEach(([t,b,l,r])=>{
    [t,b,l,r].forEach(idx=>{
      ctx.beginPath();
      ctx.arc(lm[idx].x*canvas.width, lm[idx].y*canvas.height, 3, 0, Math.PI*2);
      ctx.fillStyle='rgba(245,158,11,0.8)';ctx.fill();
    });
  });

  // Calculate EAR for both eyes
  const rEAR=ear(lm,RE_TOP,RE_BOT,RE_L,RE_R);
  const lEAR=ear(lm,LE_TOP,LE_BOT,LE_L,LE_R);
  const avgEAR=(rEAR+lEAR)/2;

  // Push to history
  earHistory.push({ear:avgEAR,ts:Date.now()});
  const cutoff=Date.now()-1500;
  earHistory=earHistory.filter(e=>e.ts>cutoff);

  // EAR analysis:
  // Normal open EAR ~ 0.25-0.35
  // Eyes looking up → EAR decreases (iris goes under lid)
  // We detect: local maxima followed by sharp dip
  if(earHistory.length>10){
    const vals=earHistory.map(e=>e.ear);
    const max=Math.max(...vals);
    const min=Math.min(...vals);
    const range=max-min;
    // Update sass-o-meter with current "eye openness deviation"
    const normalEAR=0.28;
    const diff=Math.max(0,(normalEAR-avgEAR)/normalEAR)*200;
    const intensity=Math.min(100,Math.round(diff));
    document.getElementById('sasso-fill').style.height=intensity+'%';

    // Detect roll: significant range in last 1.5s
    if(!rollCooldown && range>0.06 && earHistory.length>12){
      const rollIntensity=Math.min(100,Math.round(range*600));
      if(rollIntensity>=30) triggerRoll(rollIntensity);
    }
  }
}

// ─── ROLL TRIGGER ────────────────────────────────────────────────────────────
async function triggerRoll(intensity){
  rollCooldown=true;earHistory=[];
  setTimeout(()=>rollCooldown=false,2000);

  // Indicator
  const ind=document.getElementById('roll-indicator');
  ind.classList.add('show');setTimeout(()=>ind.classList.remove('show'),1500);

  // Glitter if >90
  if(intensity>90) spawnGlitter(30);
  else if(intensity>60) spawnGlitter(10);

  playTaDa();

  // Scoring
  const now=Date.now();
  const streak=now-lastRollTs<30000;
  if(streak) consecutiveRolls++; else consecutiveRolls=1;
  lastRollTs=now;
  const mult=streak?1.5:1;
  const pts=Math.round(intensity*10*mult);
  sassScore+=pts;
  localStorage.setItem('sass_score',sassScore);
  if(sassScore>personalBest){personalBest=sassScore;localStorage.setItem('sass_best',sassScore);}

  // Check royal challenge
  const diff=Math.abs(intensity-challengeTarget);
  if(diff<=5){
    sassScore+=500;
    document.getElementById('challenge-target').textContent='⭐ ACHIEVED! +500 BONUS';
    setTimeout(()=>{
      challengeTarget=Math.floor(Math.random()*5+1)*10+45;
      document.getElementById('challenge-target').textContent=challengeTarget+'% SASS';
    },3000);
  }

  updateScoreUI(pts,streak);
  await fetchSarcasm(intensity,pts);
}

function updateScoreUI(pts,streak){
  document.getElementById('score-num').textContent=sassScore;
  const tier=TIERS.filter(t=>sassScore>=t[0]).pop();
  document.getElementById('tier-badge').textContent=tier[1];
  document.getElementById('streak-badge').classList.toggle('show',streak&&consecutiveRolls>1);
  renderThrone();
}

// ─── AI SARCASM ──────────────────────────────────────────────────────────────
async function fetchSarcasm(intensity,pts){
  const prompt=`You are the Royal Sarcasm Oracle, a theatrical drama-queen AI. Someone just rolled their eyes at ${intensity}% intensity. Give a devastatingly sarcastic, funny comment (max 25 words). Be theatrical, royally condescending, use eye/vision metaphors. No JSON, just the comment.`;
  let comment='*fans self dramatically* The audacity... the sheer, unparalleled audacity of those orbital gymnastics.';
  try{
    const res=await fetch(`https://text.pollinations.ai/${encodeURIComponent(prompt)}`);
    const t=await res.text();
    if(t&&t.length>10) comment=t.trim();
  }catch(e){}
  renderProclamation(comment,intensity,pts);
}

function renderProclamation(comment,intensity,pts){
  const streak=consecutiveRolls>1;
  document.getElementById('proclamation-area').innerHTML=`
  <div class="proclamation">
    <div class="proc-header">✦ BY ROYAL DECREE OF THE THIRD EYE 👁️ ✦</div>
    <p class="proc-text">"${comment}"</p>
    <div class="proc-seal">👑</div>
    <div class="proc-footer">
      <span class="sass-intensity-badge">${intensity}% SASS INTENSITY</span>
      <span class="sass-pts">+${pts} sass pts${streak?' 🔥×1.5':''}</span>
    </div>
  </div>`;
}

// ─── GLITTER ─────────────────────────────────────────────────────────────────
function spawnGlitter(n){
  const stars=['✨','⭐','💫','🌟','✦','◈'];
  const cols=['#f59e0b','#fbbf24','#fde047','#db2777','#a78bfa'];
  for(let i=0;i<n;i++){
    setTimeout(()=>{
      const el=document.createElement('div');
      el.className='sparkle';
      el.style.left=Math.random()*100+'vw';
      el.style.top='-20px';
      el.style.color=cols[Math.floor(Math.random()*cols.length)];
      el.style.animationDuration=(1.5+Math.random()*2)+'s';
      el.textContent=stars[Math.floor(Math.random()*stars.length)];
      document.body.appendChild(el);
      setTimeout(()=>el.remove(),4000);
    },i*60);
  }
}

// ─── CAMERA START ────────────────────────────────────────────────────────────
document.getElementById('btn-start').addEventListener('click',async()=>{
  if(camRunning) return;
  const dot=document.getElementById('status-dot');
  const statusText=document.getElementById('status-text');
  statusText.textContent='Requesting camera...';

  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:280,height:280},audio:false});
    const video=document.getElementById('webcam');
    video.srcObject=stream;
    await video.play();

    const canvas=document.getElementById('overlay-canvas');
    canvas.width=280;canvas.height=280;

    if(!faceMesh) initFaceMesh();

    // Show tutorial briefly
    const tut=document.getElementById('tutorial-overlay');
    tut.classList.add('show');
    setTimeout(()=>tut.classList.remove('show'),3000);

    // Camera loop
    let fCount=0;
    const processFrame=async()=>{
      if(!camRunning) return;
      fCount++;
      // Mobile: skip every other frame
      if(fCount%2===0||window.innerWidth>600){
        await faceMesh.send({image:video});
      }
      requestAnimationFrame(processFrame);
    };

    camRunning=true;
    dot.className='status-dot ready';
    statusText.textContent='Face detection active';
    document.getElementById('btn-start').textContent='👁️ ROLLING...';
    document.getElementById('btn-start').disabled=true;
    processFrame();
    if(!isMuted) playFanfare();
  }catch(e){
    statusText.textContent='Camera denied — click to retry';
    dot.className='status-dot';
  }
});

// ─── INIT SCORE DISPLAY ──────────────────────────────────────────────────────
document.getElementById('score-num').textContent=sassScore;
document.getElementById('challenge-target').textContent=challengeTarget+'% SASS';
const initTier=TIERS.filter(t=>sassScore>=t[0]).pop();
document.getElementById('tier-badge').textContent=initTier[1];

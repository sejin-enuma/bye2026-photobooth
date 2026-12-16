(() => {
  'use strict';

  const C = window.APP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const els = {
    btnStart: $('btn-start'),
    startError: $('start-error'),
    video: $('video'),
    countdown: $('countdown'),
    flash: $('flash'),
    shotLabel: $('shot-label'),
    thumbs: [...document.querySelectorAll('#thumbs .thumb')],
    doneOverlay: $('done-overlay'),
    selectPreview: $('select-preview'),
    frameOptions: $('frame-options'),
    btnDone: $('btn-done'),
    resultImg: $('result-img'),
    qrLoading: $('qr-loading'),
    qr: $('qr'),
    qrText: $('qr-text'),
    btnRetry: $('btn-retry'),
    btnHome: $('btn-home'),
  };

  let stream = null;       // 카메라 스트림은 한 번 열면 계속 유지 (권한 재요청 방지)
  let shots = [];          // 촬영된 사진 canvas 4장
  let session = 0;         // 처음으로 돌아가면 증가 → 진행 중이던 비동기 작업 무효화
  let selectedFrame = 0;
  let resultBlob = null;
  let resultUrl = null;
  let timerTick = null;

  // ---------- 이미지 미리 불러오기 ----------
  const loadImg = (src) => {
    const img = new Image();
    img.src = src;
    return { img, ready: img.decode().catch(() => {}) };
  };
  const frames = C.FRAMES.map(loadImg);
  loadImg(C.DONE_IMAGE);

  // ---------- 화면 전환 ----------
  function show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $('screen-' + name).classList.add('active');
    if (name === 'select') {
      // 제한 시간이 지나면 기본 프레임(첫 번째)으로 자동 완료
      startTimer('select', C.SELECT_TIMEOUT_SEC, '초 후 자동으로 완료됩니다', () => {
        selectFrame(0);
        finishSelect();
      });
    } else if (name === 'result') {
      startTimer('result', C.RESULT_TIMEOUT_SEC, '초 후 처음 화면으로 돌아갑니다', resetToStart);
    } else {
      stopTimer();
    }
  }

  function resetToStart() {
    session++;
    stopTimer();
    shots = [];
    selectedFrame = 0;
    resultBlob = null;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    els.resultImg.removeAttribute('src');
    els.countdown.textContent = '';
    els.doneOverlay.hidden = true;
    els.thumbs.forEach((t) => { t.style.backgroundImage = ''; t.className = 'thumb'; });
    els.btnStart.disabled = false;
    els.btnDone.disabled = false;
    show('start');
  }

  // ---------- 카메라 ----------
  async function ensureCamera() {
    if (stream && stream.getVideoTracks().some((t) => t.readyState === 'live')) return;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } },
    });
    els.video.srcObject = stream;
    await els.video.play();
    if (!els.video.videoWidth) {
      await new Promise((r) => els.video.addEventListener('loadedmetadata', r, { once: true }));
    }
  }

  // 비디오 중앙을 3:4 세로로 잘라 거울 모드로 캡처
  function capture() {
    const v = els.video;
    const vw = v.videoWidth, vh = v.videoHeight;
    const target = 3 / 4;
    let sw, sh;
    if (vw / vh > target) { sh = vh; sw = vh * target; } else { sw = vw; sh = vw / target; }
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;

    const c = document.createElement('canvas');
    c.width = Math.round(sw);
    c.height = Math.round(sh);
    const ctx = c.getContext('2d');
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 셔터음 (Web Audio로 합성, 파일 불필요) ----------
  let audioCtx = null;

  // iOS는 사용자 터치 안에서 오디오를 한 번 깨워야 이후 자동 재생 가능
  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const b = audioCtx.createBuffer(1, 1, 22050);
      const s = audioCtx.createBufferSource();
      s.buffer = b;
      s.connect(audioCtx.destination);
      s.start(0);
    } catch (_) { /* 소리 없이 진행 */ }
  }

  // "찰-칵": 짧은 노이즈 버스트 두 번
  function playShutter() {
    if (!audioCtx) return;
    const ctx = audioCtx;
    const now = ctx.currentTime;
    const burst = (at, dur, freq, vol) => {
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, now + at);
      g.gain.exponentialRampToValueAtTime(0.001, now + at + dur);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(now + at);
      src.stop(now + at + dur);
    };
    burst(0, 0.045, 3200, 1.0);    // 찰
    burst(0.085, 0.07, 1800, 0.8); // 칵
  }

  // ---------- 촬영 ----------
  async function runShooting() {
    const my = session;
    shots = [];
    show('shoot');

    for (let i = 0; i < C.SHOT_COUNT; i++) {
      els.shotLabel.textContent = `${i + 1} / ${C.SHOT_COUNT}`;
      els.thumbs.forEach((t, k) => t.classList.toggle('current', k === i));

      for (let s = C.SHOT_INTERVAL_SEC; s > 0; s--) {
        if (my !== session) return;
        els.countdown.textContent = s;
        await sleep(1000);
      }
      if (my !== session) return;
      els.countdown.textContent = '';

      playShutter();
      const shot = capture();
      shots.push(shot);
      els.flash.classList.remove('on'); void els.flash.offsetWidth; els.flash.classList.add('on');

      const t = els.thumbs[i];
      t.classList.remove('current');
      t.classList.add('filled');
      t.style.backgroundImage = `url(${shot.toDataURL('image/jpeg', 0.6)})`;
      await sleep(600);
    }
    if (my !== session) return;

    // 촬영 완료 이미지 → 프레임 선택 화면
    els.shotLabel.textContent = '완료!';
    els.doneOverlay.hidden = false;
    await sleep(C.DONE_SHOW_MS);
    if (my !== session) return;
    els.doneOverlay.hidden = true;
    await openSelect();
  }

  // ---------- 합성 ----------
  // 지정한 캔버스 크기에 맞춰 사진 4장 + 프레임을 그린다
  function drawComposite(canvas, frameIndex) {
    const { width, height } = C.FRAME;
    const s = canvas.width / width;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    C.SLOTS.forEach((slot, i) => {
      const img = shots[i];
      if (!img) return;
      // 슬롯 경계 틈 방지를 위해 2px 여유
      ctx.drawImage(img, (slot.x - 2) * s, (slot.y - 2) * s, (slot.w + 4) * s, (slot.h + 4) * s);
    });
    ctx.drawImage(frames[frameIndex].img, 0, 0, canvas.width, canvas.height);
  }

  function sizeCanvas(canvas, w) {
    canvas.width = Math.round(w);
    canvas.height = Math.round(w * C.FRAME.height / C.FRAME.width);
  }

  // ---------- 프레임 선택 ----------
  async function openSelect() {
    const my = session;
    await Promise.all(frames.map((f) => f.ready));
    if (my !== session) return;

    selectedFrame = 0;
    els.frameOptions.innerHTML = '';
    C.FRAMES.forEach((_, i) => {
      const btn = document.createElement('button');
      btn.className = 'frame-option';
      const cv = document.createElement('canvas');
      sizeCanvas(cv, 240);
      drawComposite(cv, i);
      btn.setAttribute('aria-label', `프레임 ${i + 1}`);
      const check = document.createElement('span');
      check.className = 'frame-check';
      check.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      btn.append(cv, check);
      btn.addEventListener('click', () => selectFrame(i));
      els.frameOptions.appendChild(btn);
    });

    sizeCanvas(els.selectPreview, 1040); // 미리보기는 절반 해상도
    selectFrame(0);
    show('select');
  }

  function selectFrame(i) {
    selectedFrame = i;
    [...els.frameOptions.children].forEach((b, k) => b.classList.toggle('selected', k === i));
    drawComposite(els.selectPreview, i);
  }

  function composeFinal() {
    const c = $('work');
    sizeCanvas(c, C.FRAME.width);
    drawComposite(c, selectedFrame);
    return new Promise((r) => c.toBlob(r, 'image/jpeg', C.JPEG_QUALITY));
  }

  // ---------- 업로드 ----------
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  async function upload(blob) {
    const url = C.APPS_SCRIPT_URL;
    if (!url || url.startsWith('PASTE_')) {
      // 백엔드 미설정 시 데모 모드
      await sleep(800);
      return 'DEMO';
    }
    const image = await blobToBase64(blob);
    // text/plain 으로 보내야 CORS preflight 없이 Apps Script에 전달됨
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ image }) });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'upload failed');
    return json.id;
  }

  function renderQr(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    els.qr.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
  }

  async function uploadAndShowQr() {
    const my = session;
    els.qr.hidden = true;
    els.qrLoading.hidden = false;
    els.btnRetry.hidden = true;
    els.qrText.textContent = '사진을 저장하는 중…';
    try {
      const id = await upload(resultBlob);
      if (my !== session) return;
      const viewUrl = new URL('view.html', location.href);
      viewUrl.search = '';
      viewUrl.searchParams.set('id', id);
      renderQr(viewUrl.toString());
      els.qrLoading.hidden = true;
      els.qr.hidden = false;
      els.qrText.innerHTML = id === 'DEMO'
        ? '데모 모드<br>(Apps Script URL 미설정)'
        : '휴대폰 카메라로 스캔해서<br>사진을 저장하세요';
    } catch (err) {
      console.error(err);
      if (my !== session) return;
      els.qrLoading.hidden = true;
      els.qrText.textContent = '저장에 실패했어요. 인터넷 연결을 확인해 주세요.';
      els.btnRetry.hidden = false;
    }
  }

  // ---------- 화면 제한 시간 (프레임 선택·결과 화면) ----------
  // 화면 진입 시 한 번 시작되고, 터치해도 연장되지 않는다.
  function startTimer(name, seconds, suffix, onExpire) {
    stopTimer();
    const label = $('screen-' + name).querySelector('[data-idle]');
    const endAt = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      if (label) label.textContent = `${left}${suffix}`;
      if (left <= 0) { stopTimer(); onExpire(); }
    };
    tick();
    timerTick = setInterval(tick, 250);
  }
  function stopTimer() {
    clearInterval(timerTick);
    timerTick = null;
    document.querySelectorAll('[data-idle]').forEach((el) => { el.textContent = ''; });
  }

  // ---------- 이벤트 ----------
  els.btnStart.addEventListener('click', async () => {
    els.btnStart.disabled = true;
    els.startError.hidden = true;
    unlockAudio();
    try {
      await ensureCamera();
      runShooting();
    } catch (err) {
      console.error(err);
      els.startError.textContent = '카메라를 열 수 없어요. 카메라 권한을 허용했는지 확인해 주세요.';
      els.startError.hidden = false;
      els.btnStart.disabled = false;
    }
  });

  // [완료] 버튼 또는 제한 시간 만료 시
  async function finishSelect() {
    if (els.btnDone.disabled) return; // 중복 실행 방지
    els.btnDone.disabled = true;
    stopTimer();
    const my = session;
    resultBlob = await composeFinal();
    if (my !== session) return;
    els.btnDone.disabled = false;
    resultUrl = URL.createObjectURL(resultBlob);
    els.resultImg.src = resultUrl;
    show('result');
    uploadAndShowQr();
  }

  els.btnDone.addEventListener('click', finishSelect);

  document.querySelectorAll('[data-action="home"]').forEach((b) => b.addEventListener('click', resetToStart));
  els.btnRetry.addEventListener('click', uploadAndShowQr);
  els.btnHome.addEventListener('click', resetToStart);
})();

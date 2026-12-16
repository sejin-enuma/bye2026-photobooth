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
    btnNext: $('btn-next'),
    resultImg: $('result-img'),
    qrLoading: $('qr-loading'),
    qr: $('qr'),
    qrText: $('qr-text'),
    btnRetry: $('btn-retry'),
    btnHome: $('btn-home'),
    idleText: $('idle-text'),
  };

  let stream = null;       // 카메라 스트림은 한 번 열면 계속 유지 (권한 재요청 방지)
  let shots = [];          // 촬영된 사진 canvas 4장
  let session = 0;         // 처음으로 돌아가면 증가 → 진행 중이던 비동기 작업 무효화
  let resultBlob = null;
  let resultUrl = null;
  let idleTimer = null;
  let idleTick = null;

  const frameImg = new Image();
  frameImg.src = 'assets/frame.png';
  const frameReady = frameImg.decode().catch(() => {});

  // ---------- 화면 전환 ----------
  function show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $('screen-' + name).classList.add('active');
  }

  function resetToStart() {
    session++;
    stopIdle();
    shots = [];
    resultBlob = null;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    els.resultImg.removeAttribute('src');
    els.countdown.textContent = '';
    els.btnNext.hidden = true;
    els.thumbs.forEach((t) => { t.style.backgroundImage = ''; t.className = 'thumb'; });
    els.btnStart.disabled = false;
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
    // 첫 프레임 크기가 잡힐 때까지 대기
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

    els.shotLabel.textContent = '완료!';
    els.btnNext.hidden = false;
  }

  // ---------- 합성 ----------
  async function compose() {
    await frameReady;
    const { width, height } = C.FRAME;
    const c = $('work');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';

    C.SLOTS.forEach((slot, i) => {
      const img = shots[i];
      if (!img) return;
      // 슬롯 경계 틈 방지를 위해 2px 여유
      ctx.drawImage(img, slot.x - 2, slot.y - 2, slot.w + 4, slot.h + 4);
    });
    ctx.drawImage(frameImg, 0, 0, width, height);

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

  // ---------- 결과 화면 무조작 타이머 ----------
  function startIdle() {
    stopIdle();
    let left = C.IDLE_RESET_SEC;
    const render = () => { els.idleText.textContent = `${left}초 후 처음 화면으로 돌아갑니다`; };
    render();
    idleTick = setInterval(() => {
      left--;
      if (left <= 0) { resetToStart(); return; }
      render();
    }, 1000);
    idleTimer = true;
  }
  function stopIdle() {
    clearInterval(idleTick);
    idleTick = null;
    idleTimer = null;
    els.idleText.textContent = '';
  }
  $('screen-result').addEventListener('pointerdown', () => { if (idleTimer) startIdle(); });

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

  els.btnNext.addEventListener('click', async () => {
    els.btnNext.disabled = true;
    resultBlob = await compose();
    els.btnNext.disabled = false;
    resultUrl = URL.createObjectURL(resultBlob);
    els.resultImg.src = resultUrl;
    show('result');
    startIdle();
    uploadAndShowQr();
  });

  els.btnRetry.addEventListener('click', uploadAndShowQr);
  els.btnHome.addEventListener('click', resetToStart);
})();

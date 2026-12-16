// 배포 후 Apps Script 웹 앱 URL을 여기에 넣으세요 (…/exec 로 끝나는 주소)
window.APP_CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyGtl2T7lHMaITzRt2LrWwEcyCeDF4DNwpXaX1adHn8mm49P2bCVQEg9ddgWkj6Iu31rg/exec',

  SHOT_COUNT: 4,
  SHOT_INTERVAL_SEC: 3,    // 한 장당 카운트다운
  DONE_SHOW_MS: 2000,      // 촬영 완료 이미지 표시 시간
  SELECT_TIMEOUT_SEC: 30,  // 프레임 선택 제한 시간 → 지나면 현재 선택된 프레임으로 자동 완료
  RESULT_TIMEOUT_SEC: 60,  // 결과 화면 표시 시간 → 지나면 처음으로
  // (두 타이머 모두 화면을 터치해도 연장되지 않음)

  DONE_IMAGE: 'assets/done.png',

  // 프레임 목록 (순서대로 표시, 첫 번째가 기본 선택). 모두 2080x3048, 슬롯 위치 동일
  FRAMES: [
    'assets/frame_1.png',
    'assets/frame_2.png?v=2',
    'assets/frame_3.png',
    'assets/frame_4.png',
  ],
  FRAME: { width: 2080, height: 3048 },
  SLOTS: [
    { x: 100,  y: 182,  w: 900, h: 1200 },
    { x: 1080, y: 182,  w: 900, h: 1200 },
    { x: 100,  y: 1452, w: 900, h: 1200 },
    { x: 1080, y: 1452, w: 900, h: 1200 },
  ],
  JPEG_QUALITY: 0.9,
};

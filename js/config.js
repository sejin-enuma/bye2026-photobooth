// 배포 후 Apps Script 웹 앱 URL을 여기에 넣으세요 (…/exec 로 끝나는 주소)
window.APP_CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyGtl2T7lHMaITzRt2LrWwEcyCeDF4DNwpXaX1adHn8mm49P2bCVQEg9ddgWkj6Iu31rg/exec',

  SHOT_COUNT: 4,
  SHOT_INTERVAL_SEC: 5,    // 한 장당 카운트다운
  IDLE_RESET_SEC: 60,      // 결과 화면에서 무조작 시 처음으로

  // 프레임(assets/frame.png, 2080x3048)의 투명 슬롯 좌표
  FRAME: { width: 2080, height: 3048 },
  SLOTS: [
    { x: 100,  y: 182,  w: 900, h: 1200 },
    { x: 1080, y: 182,  w: 900, h: 1200 },
    { x: 100,  y: 1452, w: 900, h: 1200 },
    { x: 1080, y: 1452, w: 900, h: 1200 },
  ],
  JPEG_QUALITY: 0.9,
};

/**
 * Photo Booth 백엔드 (Google Apps Script)
 *
 * - POST: iPad가 보낸 완성본(JPEG base64)을 Drive 폴더에 저장하고 파일 ID를 반환
 * - GET ?id=…: 해당 파일을 base64로 반환 (휴대폰 저장 페이지에서 사용)
 *
 * 파일은 Drive에서 "링크 공유"하지 않습니다. 이 스크립트를 통해서만, 그리고
 * 아래 폴더 안의 파일만 읽을 수 있습니다.
 */

// 사진을 저장할 Drive 폴더 ID (폴더 URL의 /folders/ 뒤 부분)
const FOLDER_ID = '1orV6TxQ5RfVFK1wnI_AgG2NRCWYd9zLa';

const MAX_BYTES = 15 * 1024 * 1024; // 15MB

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const bytes = Utilities.base64Decode(body.image || '');

    if (bytes.length === 0 || bytes.length > MAX_BYTES) return json_({ ok: false, error: 'bad size' });
    // JPEG 시그니처 확인 (FF D8 FF)
    if ((bytes[0] & 0xff) !== 0xff || (bytes[1] & 0xff) !== 0xd8 || (bytes[2] & 0xff) !== 0xff) {
      return json_({ ok: false, error: 'not jpeg' });
    }

    const stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmmss');
    const blob = Utilities.newBlob(bytes, 'image/jpeg', 'photo_' + stamp + '.jpg');
    const file = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
    return json_({ ok: true, id: file.getId() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    const id = (e.parameter && e.parameter.id) || '';
    if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return json_({ ok: false, error: 'bad id' });

    const file = DriveApp.getFileById(id);
    if (!isInFolder_(file)) return json_({ ok: false, error: 'not found' });

    const blob = file.getBlob();
    return json_({
      ok: true,
      mime: blob.getContentType(),
      data: Utilities.base64Encode(blob.getBytes()),
    });
  } catch (err) {
    return json_({ ok: false, error: 'not found' });
  }
}

// 지정한 폴더 안의 파일인지 확인 (다른 Drive 파일 노출 방지)
function isInFolder_(file) {
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === FOLDER_ID) return true;
  }
  return false;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// 배포 전에 편집기에서 한 번 실행해 Drive 권한을 승인하세요.
function authorize() {
  Logger.log(DriveApp.getFolderById(FOLDER_ID).getName());
}

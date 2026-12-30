/* 從 Google Drive 開報告的設定。
   GOOGLE_CLIENT_ID 和 ortho_db/config.js 是同一個。它本來就是公開的，可以放在這裡；
   「用戶端密鑰」（Client secret）用不到，絕對不要貼進來。也不要寫病人姓名。 */
window.ORTHO_REPORT_CONFIG = {
  GOOGLE_CLIENT_ID: '235195176072-b9ouvuljoskpjkuqh68ok39k2lhlo4fp.apps.googleusercontent.com',
  REPORTS_FOLDER_NAME: 'reports',                      // Google Drive「我的雲端硬碟」最外層的資料夾名稱
};

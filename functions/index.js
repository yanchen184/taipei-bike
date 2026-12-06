const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { createLobbyVerifier } = require('./lobbyAuth');
const { lobbyLogin, LobbyLoginError } = require('./lobbyLogin');

initializeApp();

const LOBBY_GAME_ID = 'taipei-bike';
let lobbyVerifier = null;

/** 驗證遊戲王大廳票證，回傳對應 lobby-<帳號 id> 的 Firebase 自訂 token。 */
exports.lobbyLogin = onCall(async (request) => {
  lobbyVerifier = lobbyVerifier || createLobbyVerifier(LOBBY_GAME_ID);
  try {
    return await lobbyLogin(request.data, { verifier: lobbyVerifier, auth: getAuth() });
  } catch (error) {
    if (error instanceof LobbyLoginError) {
      throw new HttpsError('unauthenticated', error.message);
    }
    throw error;
  }
});

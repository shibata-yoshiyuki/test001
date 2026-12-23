// ================================================================================================
// js/main.js — 起動
// start everything once all the files above are loaded
// (loaded 17/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   記録を表示し、はじめの島のマップを作って、frame()（render.js）を1秒に60回動かし始める
//   PeerJS（通信の部品）が読み込めなかったときは、部屋のボタンを押せなくしてお知らせを出す
// ================================================================================================
renderSaveInfo();
buildWorld('island');
requestAnimationFrame(frame);
if (typeof Peer === 'undefined') {
  $('create').disabled = $('create-coop').disabled = $('create-story').disabled = $('join').disabled = true;
  lobbyMsg('通信用の部品を読み込めませんでした。ページを再読み込みしてください。', true);
}

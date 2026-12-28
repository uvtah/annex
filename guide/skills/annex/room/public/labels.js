// 한글 닉네임. 내부 이름(영문)은 그대로 두고 화면에 보이는 이름만 따로 둔다. 화면과 서버가 같은 규칙을 쓴다.
// labels = { 내부 이름: 닉네임 }. 저장하는 글에는 항상 @내부 이름이 들어간다
(() => {
  const ID_CHAR = '(?![A-Za-z0-9_-])';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 닉네임: 한글이 한 글자 이상, 빈칸 없이 1~32자(@로 부를 수 있어야 한다)
  const valid = (s) => typeof s === 'string' && /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_-]{1,32}$/.test(s) && /[가-힣]/.test(s);
  // @닉네임 → @내부 이름. 긴 닉네임부터 맞춰서, 뒤에 붙은 조사(야, 에게)는 남는다
  const toIds = (text, labels) => Object.entries(labels).sort((a, b) => b[1].length - a[1].length)
    .reduce((t, [id, label]) => t.replace(new RegExp('@' + esc(label) + ID_CHAR, 'g'), () => '@' + id), String(text).normalize('NFC'));
  const toLabels = (text, labels) => String(text).replace(/@([A-Za-z0-9][A-Za-z0-9_-]*)/g, (m, id) => (Object.hasOwn(labels, id) ? '@' + labels[id] : m));
  globalThis.AnnexLabels = { valid, toIds, toLabels };
})();

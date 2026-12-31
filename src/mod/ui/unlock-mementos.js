// 잠긴 기념물과 기념물 칸을 열린 것으로 보고하게 한다. 메인 메뉴·로비(shell)와 본게임(game) 양쪽에서 실행된다.
// 게임은 log를 버리고 warn부터 UI.log에 남기므로 기록은 모두 warn으로 한다.
const MARK = "unlockMementosPatched";
const RETRY_MS = 100;

function report(message) {
  console.warn(`[unlock-mementos] ${message}`);
}

function wrap(owner, name, makeReplacement) {
  const original = owner[name];
  if (typeof original != "function") return report(`${name} not found`);
  if (original[MARK]) return;
  const replacement = makeReplacement(original);
  replacement[MARK] = true;
  owner[name] = replacement;
  if (owner[name] !== replacement) report(`${name} could not be replaced`);
}

const unlockEntries = (original) => function (...args) {
  const entries = original.apply(this, args);
  entries?.forEach((entry) => {
    if (entry.displayType == DisplayType.DISPLAY_LOCKED) entry.displayType = DisplayType.DISPLAY_UNLOCKED;
  });
  return entries;
};

// 시대 전환에서 고른 기념물을 엔진이 실제로 받아들였는지 남긴다. 화면만 풀리고 선택이 거부되는 경우를 구분하기 위해서다.
const reportAgeTransitionChoice = (original) => function (playerId, parameterId, value) {
  const result = original.apply(this, arguments);
  if (/^AgeTransitionPlayerMemento/.test(String(parameterId))) {
    try {
      const actual = GameSetup.findPlayerParameter(playerId, parameterId)?.value?.value;
      report(`${parameterId}: requested ${value}, now ${actual}`);
    } catch (error) {
      report(`${parameterId}: requested ${value}, could not read back: ${error}`);
    }
  }
  return result;
};

function install() {
  if (typeof Online == "undefined" || !Online.Metaprogression || !Online.UserProfile || typeof DisplayType == "undefined" || typeof GameSetup == "undefined") {
    setTimeout(install, RETRY_MS);
    return;
  }
  wrap(Online.Metaprogression, "getMementosData", unlockEntries);
  wrap(Online.Metaprogression, "getMementoSlotData", unlockEntries);
  // 게임에서 이 함수는 로비의 지도자 카드가 장착한 기념물을 보여 줄지 정할 때만 쓴다
  wrap(Online.UserProfile, "isRewardUnlocked", () => () => true);
  wrap(GameSetup, "setPlayerParameterValue", reportAgeTransitionChoice);
  report(`installed (${UI.isInGame() ? "game" : "shell"})`);
}

install();

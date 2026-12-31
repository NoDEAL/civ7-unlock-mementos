// 저장된 게임 설정(.Civ7Cfg)을 불러오면 저장 당시의 모드 목록까지 적용되어, 지금 켜 둔 모드가 본게임에서 빠진다.
// 기본 게임은 추가 콘텐츠 탭을 열었을 때만 방을 만들기 전에 refreshEnabledMods()를 부른다(mp-create-game.js).
// 방 만들기 직전에 나오는 이벤트에서 항상 부르게 한다. 세이브를 불러올 때는 이 이벤트가 나오지 않는다.
const FLAG = "unlockMementosKeepsMods";

if (!window[FLAG]) {
  window[FLAG] = true;
  window.addEventListener("mp-game-create-attempt", () => {
    try {
      Configuration.editGame()?.refreshEnabledMods();
      const game = Configuration.getGame();
      const ids = Array.from({ length: game.enabledModCount }, (_, i) => game.getEnabledModId(i));
      console.warn(`[unlock-mementos] hosting with ${ids.length} mods, this mod ${ids.includes("unlock-mementos") ? "included" : "MISSING"}`);
    } catch (error) {
      console.error(`[unlock-mementos] could not refresh the mod list: ${error}`);
    }
  });
}

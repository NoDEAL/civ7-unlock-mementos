// 만든 모드를 설치된 게임의 실제 UI 코드(기념물 모델, 방 만들기 함수)와 모의 엔진으로 돌려 본다. 사용법: node tools/test.mjs
// 엔진이 잠긴 기념물을 실제로 받아들이는지는 게임에서만 확인할 수 있다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modules = path.join(process.env.CIV7_GAME_ROOT ?? "C:/Program Files (x86)/Steam/steamapps/common/Sid Meier's Civilization VII", 'Base/modules');
const game = (file) => fs.readFileSync(path.join(modules, file), 'utf8');
const mod = (file) => fs.readFileSync(path.join(root, 'mod', file), 'utf8');

function cut(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert(from >= 0 && to > from, `게임 코드가 바뀌었습니다: ${start}`);
  return source.slice(from, to);
}

function world({ inGame }) {
  const LOCKED = 1, UNLOCKED = 2;
  const values = { PlayerMementoMajorSlot: 'NONE', PlayerMementoMinorSlot1: 'NONE', AgeTransitionPlayerMementoMajorSlot: 'NONE', AgeTransitionPlayerMementoMinorSlot1: 'NONE' };
  const param = (ID) => ({ ID, hidden: false, invalidReason: 0, value: { value: values[ID], name: '', description: '', icon: '' }, domain: { possibleValues: [] } });
  const listeners = {};
  const warnings = [];
  const saved = ['base-standard', 'core']; // 설정 파일에 저장된 목록
  const enabled = [...saved, 'unlock-mementos', 'resource-replacement'];
  let config = [...saved];
  const hosted = [];
  const context = {
    console: { log() {}, warn: (m) => warnings.push(m), error: (m) => { throw new Error(m); } }, setTimeout,
    CustomEvent: class { constructor(type) { this.type = type; } },
    DisplayType: { DISPLAY_LOCKED: LOCKED, DISPLAY_UNLOCKED: UNLOCKED, DISPLAY_HIDDEN: 0 },
    GameSetupParameterInvalidReason: { Valid: 0 }, GameContext: { localPlayerID: 0 }, UI: { isInGame: () => inGame },
    Online: {
      Metaprogression: {
        getMementosData: () => [['A', LOCKED], ['B', LOCKED], ['C', UNLOCKED], ['H', 0]].map(([mementoTypeId, displayType]) => ({ mementoTypeId, displayType, functionalTextDesc: '', mementoName: '' })),
        getMementoSlotData: () => ['PlayerMementoMajorSlot', 'PlayerMementoMinorSlot1'].map((mementoTypeId) => ({ mementoTypeId, displayType: LOCKED })),
      },
      UserProfile: { isRewardUnlocked: () => false },
    },
    GameSetup: {
      findString: (s) => s, resolveString: (s) => s,
      getMementoFilteredPlayerParameters: () => ['PlayerMementoMajorSlot', 'PlayerMementoMinorSlot1'].map(param),
      getPlayerParameters: () => Object.keys(values).map(param),
      findPlayerParameter: (_, id) => param(id),
      setPlayerParameterValue: (_, id, value) => { values[id] = value; },
    },
    Configuration: {
      editGame: () => ({ refreshEnabledMods: () => { config = [...enabled]; } }),
      getGame: () => ({ enabledModCount: config.length, getEnabledModId: (i) => config[i] }),
    },
    Network: { hostMultiplayerGame: () => { hosted.push([...config]); return 0; } },
    NetworkResult: { NETWORKRESULT_OK: 0, NETWORKRESULT_PENDING: 1 },
    // 게임의 solid-js·검색 모듈 대신 쓰는 최소 구현
    createSignal: (v) => [() => v, (n) => { v = n; }], createMutable: (v) => v,
    modifyMutable: (target, next) => next.forEach((n, i) => Object.assign(target[i], n)), reconcile: (v) => v,
    FullTextSearch: class { addSearchData() {} find() {} }, Locale: { plainText: (s) => s, compose: (s) => s, toLower: (s) => s },
  };
  context.window = context;
  context.addEventListener = (type, f) => (listeners[type] ??= []).push(f);
  context.dispatchEvent = (event) => (listeners[event.type] ?? []).forEach((f) => f(event));
  vm.createContext(context);
  return { run: (code) => vm.runInContext(`{${code}\n}`, context), context, values, warnings, hosted, listeners };
}

const model = cut(game('core/ui-next/screens/create-game/memento-select-model.js'), 'var MementoSlotType', 'const MementoSelectModel = ') + '\nglobalThis.model = createMementoModel();';
const shell = game('core/ui/shell/mp-shell-logic/mp-shell-logic.js');
const host = `
${cut(shell, 'const MultiplayerCreateAttemptEventName', '\n}\n') + '\n}'}
const ScreenProfilePageExternalStatus = {}, DialogBoxManager = { createDialog_Cancel: () => 1 };
class SuspendCloseListenerEvent { type = 'suspend'; }
class MultiplayerCreateFailEvent { type = 'fail'; }
const shell = { ${cut(shell, 'hostMultiplayerGame(eServerType) {', '  onLobbyCreated() {')} };
shell.hostMultiplayerGame(0);`;

const tests = {
  '모드가 없으면 시대 전환에서 잠겨 있다(증상 재현)'() {
    const w = world({ inGame: true });
    w.run(model);
    assert(w.context.model.slots.every((s) => s.isLocked));
    assert.equal(w.context.model.mementos.filter((m) => m.displayType == 1).length, 2);
  },
  '시대 전환에서 모든 기념물과 칸이 열리고 선택이 시대 전환 값으로 들어간다'() {
    const w = world({ inGame: true });
    w.run(mod('ui/unlock-mementos.js'));
    w.run(model);
    const m = w.context.model;
    assert(m.slots.every((s) => !s.isLocked));
    assert.deepEqual([...m.mementos.map((x) => x.displayType)], [2, 2, 2, 0]);
    m.equipMemento(m.mementos[0]);
    m.setSelectedSlot(1);
    m.equipMemento(m.mementos[1]);
    assert.deepEqual(w.values, { PlayerMementoMajorSlot: 'NONE', PlayerMementoMinorSlot1: 'NONE', AgeTransitionPlayerMementoMajorSlot: 'A', AgeTransitionPlayerMementoMinorSlot1: 'B' });
    assert(w.warnings.some((x) => x.includes('requested A, now A')));
  },
  '모드가 없으면 불러온 설정의 모드 목록으로 방이 만들어진다(원인 재현)'() {
    const w = world({ inGame: false });
    w.run(host);
    assert.deepEqual(w.hosted, [['base-standard', 'core']]);
  },
  '방을 만들기 전에 켜 둔 모드가 목록에 돌아온다'() {
    const w = world({ inGame: false });
    w.run(mod('ui/keep-mods-when-hosting.js'));
    w.run(host);
    assert.deepEqual(w.hosted, [['base-standard', 'core', 'unlock-mementos', 'resource-replacement']]);
    assert(w.warnings.some((x) => x.includes('included')));
  },
  '스크립트가 두 번 실행되어도 한 번만 적용된다'() {
    const w = world({ inGame: false });
    for (let i = 0; i < 2; i++) { w.run(mod('ui/unlock-mementos.js')); w.run(mod('ui/keep-mods-when-hosting.js')); }
    assert.equal(w.listeners['mp-game-create-attempt'].length, 1);
    w.context.GameSetup.setPlayerParameterValue(0, 'AgeTransitionPlayerMementoMajorSlot', 'A');
    assert.equal(w.warnings.filter((x) => x.includes('requested')).length, 1);
  },
  'modinfo가 가리키는 파일이 모두 있다'() {
    const info = mod('unlock-mementos.modinfo');
    assert.match(info, /version="\d+"/);
    for (const [, file] of info.matchAll(/<(?:Item|File)>([^<]+)</g)) assert(fs.existsSync(path.join(root, 'mod', file)), file);
  },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try { test(); console.log(`통과: ${name}`); } catch (error) { failed++; console.log(`실패: ${name}\n${error.stack}`); }
}
process.exitCode = failed ? 1 : 0;

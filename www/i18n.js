/* Ball x Pit Evolution Helper -- UI text layer.
   Interface chrome only. Game content names (balls / passives) live in data.js as a
   `zh` field on each item, never here; characters / buildings / trophies are not
   translated yet and always render in English.
   Rules: every key must exist in every locale block (scripts/check-data.ps1 asserts it),
   keys are read through app.js's t(), and after editing this file bump VERSION in sw.js. */
const I18N = {
    en: {
        // --- header ---
        docTitle: 'Ball x Pit Evolution Helper',
        h1: 'Ball x Pit Evos',
        searchPh: 'Search balls, passives...',
        infoTip: 'Info mode: tap any item to read about it',
        gameInfo: 'Game Info',
        share: 'Share',
        shareTip: 'Copy a link to this build',
        undo: 'Undo',
        redo: 'Redo',
        reset: 'Reset',
        langBtn: '中文',

        // --- game info modal ---
        tabChars: 'Characters',
        tabBuilds: 'Buildings',
        close: '✕ Close',
        addBallTip: 'Add starting ball to inventory',
        add: '+ ADD',
        noStartBall: 'No starting ball',
        buildNote: 'Buildings that affect your balls, passives and battles. Build them in your base — resource & harvest buildings are not listed here.',
        trophyNote: 'Trophies — permanent bonuses that grow with each character you finish a stage with.',
        blueprint: 'Blueprint',

        // --- inventory columns ---
        secBaseBalls: 'Base Balls',
        secBasePassives: 'Base Passives',
        colWeapons: 'Weapons',
        colPassives: 'Passives',

        // --- results column ---
        emptyTitle: 'No evolutions yet.',
        emptyLine1: 'Click balls & passives on the left to fill your inventory —',
        emptyLine2: 'possible evolutions appear here automatically.',
        emptyTipA: 'Tip: click an icon in the library below to',
        emptyTipWord: 'target',
        emptyTipB: 'an evolution and see exactly what you still need.',
        libTitle: 'Evolution Targets Library',
        badgeTarget: 'Target',
        btnTarget: 'TARGET',
        btnUntarget: 'UNTARGET',
        btnEvolve: 'Evolve',
        needFor: 'Need for',
        needForEnd: ':',
        conflictA: 'in your inventory',
        conflictBsg: 'is already reserved by another target — you need an extra copy.',
        conflictBpl: 'are already reserved by another target — you need an extra copy.',

        // --- tooltip / info sheet ---
        fusedItem: 'FUSED ITEM',
        or: 'OR',
        evolvesInto: 'Evolves further into',
        buildsInto: 'Builds into',

        // --- messages ---
        toastCopied: '🔗 Build link copied!',
        toastLoaded: '📥 Build loaded from link',
        confirmReset: 'Reset run?',
        promptCopy: 'Copy this link:',

        // --- formatting ---
        listSep: ', '
    },
    zh: {
        // --- header ---
        docTitle: 'Ball x Pit 进化助手',
        h1: 'Ball x Pit 进化图鉴',
        searchPh: '搜索球体、被动…',
        infoTip: '信息模式：点击任意道具查看详情',
        gameInfo: '游戏资料',
        share: '分享',
        shareTip: '复制当前构筑的链接',
        undo: '撤销',
        redo: '重做',
        reset: '重置',
        langBtn: 'EN',

        // --- game info modal ---
        tabChars: '角色',
        tabBuilds: '建筑',
        close: '✕ 关闭',
        addBallTip: '将初始球加入库存',
        add: '+ 添加',
        noStartBall: '没有初始球',
        buildNote: '影响你的球、被动与战斗的建筑——在基地中建造；资源与收获类建筑不在此列出。',
        trophyNote: '奖杯——永久加成，随每个通关该关卡的角色累积增长。',
        blueprint: '蓝图',

        // --- inventory columns ---
        secBaseBalls: '基础球',
        secBasePassives: '基础被动',
        colWeapons: '弹珠',
        colPassives: '被动',

        // --- results column ---
        emptyTitle: '暂无可进化的组合。',
        emptyLine1: '点击左侧的球与被动填满你的库存——',
        emptyLine2: '可进化的组合会自动出现在这里。',
        emptyTipA: '提示：点击下方进化库中的图标可',
        emptyTipWord: '标记目标',
        emptyTipB: '，查看你具体还缺哪些材料。',
        libTitle: '进化目标库',
        badgeTarget: '目标',
        btnTarget: '设为目标',
        btnUntarget: '取消目标',
        btnEvolve: '进化',
        needFor: '合成',
        needForEnd: '需要：',
        conflictA: '在你的库存中',
        conflictBsg: '已被其他目标占用——你需要额外一个。',
        conflictBpl: '已被其他目标占用——你需要额外一些。',

        // --- tooltip / info sheet ---
        fusedItem: '融合道具',
        or: '或',
        evolvesInto: '可进一步进化为',
        buildsInto: '可用于进化',

        // --- messages ---
        toastCopied: '🔗 构筑链接已复制！',
        toastLoaded: '📥 已从链接载入构筑',
        confirmReset: '重置本次构筑？',
        promptCopy: '请复制这个链接：',

        // --- formatting ---
        listSep: '、'
    }
};

// Language preference gets its own key: the save blob under 'ballxpit_vue_v1'
// must keep its existing shape so old archives and shared links stay valid.
const LANG_KEY = 'bxp_lang';

function detectLang() {
    try {
        const saved = localStorage.getItem(LANG_KEY);
        if (saved && I18N[saved]) return saved;
    } catch (e) { /* storage blocked (private mode / WebView) */ }
    return (navigator.language || 'en').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
}

function storeLang(lang) {
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
}

// Explicit globals, same convention as data.js.
Object.assign(window, { I18N, LANG_KEY, detectLang, storeLang });

    // --- CONFIG ---
    // Share links always point at the hosted web version, so a link copied from
    // the packaged app (whose own origin is the local WebView) still opens for others.
    const SHARE_BASE_URL = 'https://xxxmoneycatxxx.github.io/bxp/';

    // Content-pack (DLC) visibility is a display preference, so it gets its own key --
    // the save blob under 'ballxpit_vue_v1' must keep its shape (same reasoning as the
    // LANG_KEY pattern in i18n.js). Hidden by default: a base-game player has no use for
    // entries they cannot obtain, and a wrong-but-plausible recipe is worse than none.
    const DLC_KEY = 'bxp_dlc';
    function detectDlc() {
        try { return localStorage.getItem(DLC_KEY) === '1'; } catch (e) { /* storage blocked (private mode / WebView) */ }
        return false;
    }
    function storeDlc(on) {
        try { localStorage.setItem(DLC_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    }

    // Fallback: any missing icon renders as a generated initials tile instead of a broken image
    document.addEventListener('error', (e) => {
        const img = e.target;
        if (img && img.tagName === 'IMG' && !img.dataset.fbk) {
            img.dataset.fbk = '1';
            const raw = decodeURIComponent((img.getAttribute('src') || '').split('/').pop().split('.')[0]).replace(/_/g, ' ').replace(/[()]/g, '');
            const initials = raw.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
            let h = 0; for (const c of raw) h = (h * 31 + c.charCodeAt(0)) % 360;
            img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="62" height="62" x="1" y="1" rx="12" fill="hsl(${h},45%,20%)" stroke="hsl(${h},60%,45%)" stroke-width="2"/><text x="32" y="41" font-family="Segoe UI,sans-serif" font-size="24" font-weight="900" fill="hsl(${h},70%,78%)" text-anchor="middle">${initials}</text></svg>`);
        }
    }, true);

    const { createApp } = Vue;

    createApp({
        data() {
            return {
                baseBalls, basePassives, evoBalls, evoPassives, characters, buildings, trophies,
                showChars: false, modalTab: 'chars',
                infoMode: false, sheetItem: null,
                locale: detectLang(),
                showDlc: detectDlc(),
                toasts: [], redoStack: [],
                myWeapons: [null, null, null, null],
                myPassives: [{data:null, locked:false}, {data:null, locked:false}, {data:null, locked:false}, {data:null, locked:false}],
                maxSlotsW: 4, maxSlotsP: 4,
                targetedIds: [],
                historyStack: [],
                hoveredItem: null,
                searchQuery: '', 
                ttX: -999, ttY: -999, 
                dragSource: null, dragOverIndex: null, dragOverType: null, selectedSlot: null
            }
        },
        mounted() {
            if (!this.loadFromHash()) this.loadState();
            this.revealDlcIfNeeded();
            this.applyLocale();
            window.addEventListener('mousemove', this.updateMousePos);
            window.addEventListener('mouseup', this.onDragEnd);
            window.addEventListener('keydown', this.onKeyDown);
        },
        unmounted() {
            window.removeEventListener('mousemove', this.updateMousePos);
            window.removeEventListener('mouseup', this.onDragEnd);
            window.removeEventListener('keydown', this.onKeyDown);
        },
        watch: {
            locale() { this.applyLocale(); }
        },
        computed: {
            // --- CONTENT-PACK (DLC) VISIBILITY ---
            // The header toggle only appears once data.js actually marks something, so
            // shipping the mechanism without DLC entries leaves the UI untouched.
            hasDlcContent() {
                const lists = [this.baseBalls, this.basePassives, this.evoBalls, this.evoPassives, this.characters, this.buildings, this.trophies];
                return lists.some((list) => list.some((i) => i.dlc));
            },
            visibleCharacters() { return this.visible(this.characters); },
            visibleBuildings() { return this.visible(this.buildings); },
            visibleTrophies() { return this.visible(this.trophies); },

            // Filter Left Selection: Balls
            filteredBalls() {
                if(!this.searchQuery) return this.visible(this.baseBalls);
                const q = this.searchQuery.toLowerCase();
                return this.visible(this.baseBalls).filter(i => this.matchesQuery(i, q));
            },
            // Filter Left Selection: Passives
            filteredPassives() {
                if(!this.searchQuery) return this.visible(this.basePassives);
                const q = this.searchQuery.toLowerCase();
                return this.visible(this.basePassives).filter(i => this.matchesQuery(i, q));
            },

            // --- LIBRARY LOGIC START ---
            // Filter Library (Targets) Balls based on Search
            filteredLibraryBalls() {
                const q = this.searchQuery.toLowerCase();
                if(!q) return this.visible(this.evoBalls);
                return this.visible(this.evoBalls).filter(i => this.matchesQuery(i, q));
            },
            
            // Split Library Balls into exactly 2 arrays for layout
            libraryRowsBalls() {
                const list = this.filteredLibraryBalls;
                const mid = Math.ceil(list.length / 2);
                return [ list.slice(0, mid), list.slice(mid) ];
            },
            
            // Filter Library (Targets) Passives
            filteredLibraryPassives() {
                const q = this.searchQuery.toLowerCase();
                if(!q) return this.visible(this.evoPassives);
                return this.visible(this.evoPassives).filter(i => this.matchesQuery(i, q));
            },
            // --- LIBRARY LOGIC END ---

            // LOGIC: Calculate possible evolutions based on inventory
            sortedSuggestions() {
                let simW = this.myWeapons.map((w, i) => w && !w.fused ? {id: w.id, idx: i} : null).filter(x=>x);
                let simP = this.myPassives.map((p, i) => p.data && !p.data.fused ? {id: p.data.id, idx: i} : null).filter(x=>x);
                // Snapshot the untouched inventory for conflict detection between targets
                const fullW = [...simW], fullP = [...simP];

                let results = [];
                const allEvos = [...this.visible(this.evoBalls).map(x=>({...x, type:'ball'})), ...this.visible(this.evoPassives).map(x=>({...x, type:'passive'}))];

                const targets = allEvos.filter(e => this.targetedIds.includes(e.id));
                const others = allEvos.filter(e => !this.targetedIds.includes(e.id));

                const checkEvo = (evo, pool) => {
                    // Analyze all variants
                    let analyzed = evo.req.map(recipe => {
                        let currentMissing = [];
                        let currentUsedIndices = [];
                        let tempPool = [...pool];
                        let ownedCount = 0;
                        
                        recipe.forEach(ing => {
                            const foundIndex = tempPool.findIndex(x => x.id === ing);
                            if(foundIndex !== -1) {
                                currentUsedIndices.push(tempPool[foundIndex].idx);
                                tempPool.splice(foundIndex, 1);
                                ownedCount++;
                            } else {
                                currentMissing.push(ing);
                            }
                        });
                        
                        return { 
                            parts: recipe, missing: currentMissing, 
                            missingCount: currentMissing.length, 
                            usedIndices: currentUsedIndices, ownedCount 
                        };
                    });

                    // Sort: Most complete first
                    analyzed.sort((a, b) => a.missingCount - b.missingCount);
                    
                    // Best single recipe logic
                    let best = analyzed[0];

                    // Filter Logic:
                    // If we have partial progress, show ONLY the recipes we have progress in.
                    // Otherwise, show ALL recipes.
                    let displayRecipes = analyzed;
                    if (analyzed.some(r => r.ownedCount > 0)) {
                        displayRecipes = analyzed.filter(r => r.ownedCount > 0);
                    }
                    
                    return { best, displayRecipes };
                };
                
                // For a missing evo ingredient, pick the recipe variant closest to completion
                const getSubRecipes = (missingList, pool) => {
                    let subs = [];
                    missingList.forEach(mid => {
                         if(this.isEvolution(mid)) {
                             const subItem = this.findItem(mid);
                             if(subItem && subItem.req) {
                                let bestReq = subItem.req[0], bestMiss = Infinity;
                                subItem.req.forEach(recipe => {
                                    let temp = [...pool], miss = 0;
                                    recipe.forEach(ing => {
                                        const i = temp.findIndex(x => x.id === ing);
                                        if(i !== -1) temp.splice(i, 1); else miss++;
                                    });
                                    if(miss < bestMiss) { bestMiss = miss; bestReq = recipe; }
                                });
                                subs.push({ id: mid, req: bestReq });
                             }
                         }
                    });
                    return subs;
                };

                // Prioritize Targets
                targets.forEach(evo => {
                    let pool = evo.type === 'ball' ? simW : simP;
                    const { best, displayRecipes } = checkEvo(evo, pool);

                    if (best.usedIndices.length > 0) {
                        if(evo.type === 'ball') {
                            simW = simW.filter(item => !best.usedIndices.includes(item.idx));
                        } else {
                            simP = simP.filter(item => !best.usedIndices.includes(item.idx));
                        }
                    }

                    // Conflict: the ingredient exists in the live inventory but an
                    // earlier target already reserved it
                    const fullPool = evo.type === 'ball' ? fullW : fullP;
                    const conflictIds = best.missing.filter(mid => fullPool.some(x => x.id === mid));

                    results.push({
                        evo, match: best, displayRecipes, subRecipes: getSubRecipes(best.missing, pool),
                        ready: best.missingCount === 0,
                        target: true, conflict: conflictIds.length > 0, conflictIds, score: 999
                    });
                });

                // Calculate others
                others.forEach(evo => {
                    let pool = evo.type === 'ball' ? simW : simP;
                    const { best, displayRecipes } = checkEvo(evo, pool);
                    
                    const isReady = best.missingCount === 0;
                    const hasProgress = displayRecipes.some(r => r.ownedCount > 0);

                    if (isReady || hasProgress) {
                        results.push({
                            evo, match: best, displayRecipes, subRecipes: getSubRecipes(best.missing, pool),
                            ready: isReady, target: false, conflict: false, score: isReady ? 100 : 10
                        });
                    }
                });

                return results.sort((a,b) => b.score - a.score);
            },
            
            // Logic to calculate which items are "reserved" for a target (visual styling)
            reservedIndices() {
                let resW = [], resP = [];
                let simW = this.myWeapons.map((w, i) => w && !w.fused ? {id: w.id, idx: i} : null).filter(x=>x);
                let simP = this.myPassives.map((p, i) => p.data && !p.data.fused ? {id: p.data.id, idx: i} : null).filter(x=>x);
                const allEvos = [...this.evoBalls.map(x=>({...x, type:'ball'})), ...this.evoPassives.map(x=>({...x, type:'passive'}))];
                const targets = allEvos.filter(e => this.targetedIds.includes(e.id));

                targets.forEach(evo => {
                    let bestReq = null; 
                    let minMissing = 99;
                    
                    evo.req.forEach(recipe => {
                        let currentMissing = 0;
                        let currentUsed = [];
                        let tempPool = [...simW]; // rough check
                        if(evo.type !== 'ball') tempPool = [...simP];
                        
                        recipe.forEach(ing => {
                            const foundIndex = tempPool.findIndex(x => x.id === ing);
                            if(foundIndex !== -1) {
                                currentUsed.push(tempPool[foundIndex].idx);
                                tempPool.splice(foundIndex, 1);
                            } else currentMissing++;
                        });
                        
                        if(currentMissing < minMissing) {
                            minMissing = currentMissing;
                            bestReq = currentUsed;
                        }
                    });

                    if(bestReq) {
                        bestReq.forEach(idx => {
                            if(evo.type === 'ball') {
                                resW.push(idx);
                                simW = simW.filter(x => x.idx !== idx);
                            } else {
                                resP.push(idx);
                                simP = simP.filter(x => x.idx !== idx);
                            }
                        });
                    }
                });
                
                return { ball: resW, passive: resP };
            }
        },
        methods: {
            // --- content-pack helpers ---
            // Display-layer filter: never apply it to the source arrays themselves, since
            // findItem() / the saved inventory / shared links must keep resolving DLC ids.
            visible(list) {
                return this.showDlc ? list : list.filter(i => !i.dlc);
            },
            toggleDlc() {
                this.showDlc = !this.showDlc;
                storeDlc(this.showDlc);
            },
            // A build that already contains DLC entries belongs to someone who owns the
            // pack: show them instead of rendering blank slots. Session-only on purpose --
            // it must not overwrite the preference of a base-game visitor opening a link.
            revealDlcIfNeeded() {
                if(this.showDlc) return;
                const ids = [
                    ...this.myWeapons.filter(Boolean).map(w => w.id),
                    ...this.myPassives.filter(p => p.data).map(p => p.data.id),
                    ...this.targetedIds
                ];
                if(ids.some(id => this.findItem(id).dlc)) this.showDlc = true;
            },
            // --- i18n helpers (dictionary lives in i18n.js, item names in data.js) ---
            t(key) {
                const block = I18N[this.locale] || I18N.en;
                return block[key] !== undefined ? block[key] : (I18N.en[key] !== undefined ? I18N.en[key] : key);
            },
            // nm = short label (chips, badges); nmFull = title label (tooltip / sheet).
            // Keeping the two mirrors the pre-i18n English behaviour exactly.
            nm(item) {
                if (!item) return '';
                if (this.locale === 'zh' && item.zh) return item.zh;
                return item.name || item.id;
            },
            nmFull(item) {
                if (!item) return '';
                if (this.locale === 'zh' && item.zh) return item.zh;
                return item.full || item.name || item.id;
            },
            // Only the items whose Chinese text was proven number-equivalent carry
            // a descZh; everything else falls through to the English description.
            ds(item) {
                if (!item) return '';
                return (this.locale === 'zh' && item.descZh) ? item.descZh : item.desc;
            },
            // Localized metadata uses the same optional *Zh fallback as item names.
            localized(item, field) {
                if (!item) return '';
                return (this.locale === 'zh' && item[field + 'Zh']) ? item[field + 'Zh'] : (item[field] || '');
            },
            unlockName(item) {
                const text = this.localized(item, 'unlock');
                const clear = this.locale === 'zh' && text.match(/^Clear (The .+)$/);
                if (!clear) return text;
                const stages = I18N.zh.stages;
                return this.t('clearStage') + (stages[clear[1]] || clear[1]);
            },
            effectName(tag) {
                const effects = I18N[this.locale]?.effects || {};
                return effects[tag] || tag;
            },
            characterName(name) {
                if (this.locale !== 'zh') return name;
                return characters.find(c => c.name === name)?.zh || name;
            },
            characterNames(item) {
                return (item?.chars || []).map(name => this.characterName(name)).join(this.t('listSep'));
            },
            toggleLang() {
                this.locale = this.locale === 'zh' ? 'en' : 'zh';
            },
            applyLocale() {
                document.documentElement.lang = this.locale === 'zh' ? 'zh-CN' : 'en';
                document.title = this.t('docTitle');
                storeLang(this.locale);
            },
            matchesQuery(item, q) {
                if (item.id.toLowerCase().includes(q)) return true;
                if (item.name && item.name.toLowerCase().includes(q)) return true;
                if (item.full && item.full.toLowerCase().includes(q)) return true;
                if (item.zh && item.zh.includes(q)) return true;
                if (item.desc && item.desc.toLowerCase().includes(q)) return true;
                if (item.fx && item.fx.some(t => t.toLowerCase().includes(q))) return true;
                if (item.req && item.req.flat().some(r => r.toLowerCase().includes(q))) return true;
                return false;
            },
            // All evolutions that use this item as an ingredient
            usedIn(id) {
                return this.visible([...evoBalls, ...evoPassives]).filter(e => e.req.some(r => r.includes(id)));
            },
            isInInventory(id) {
                return this.myWeapons.some(w => w && !w.fused && w.id === id) || 
                       this.myPassives.some(p => p.data && !p.data.fused && p.data.id === id);
            },
            findItem(id) {
                return [...baseBalls, ...basePassives, ...evoBalls, ...evoPassives].find(x => x.id === id) || {id, img:'', name:id};
            },
            getType(id) {
                if (baseBalls.some(b => b.id === id) || evoBalls.some(b => b.id === id)) return 'ball';
                return 'passive';
            },
            isEvolution(id) {
                return [...evoBalls, ...evoPassives].some(e => e.id === id);
            },
            getIngredients(id) {
                const item = this.findItem(id);
                if(item && item.req) return item.req[0];
                return [];
            },
            getNeededCount(id) {
                let count = 0;
                const activeTargets = this.sortedSuggestions.filter(s => s.target);
                activeTargets.forEach(s => {
                     s.match.missing.forEach(missingId => { if (missingId === id) count++; });
                     (s.subRecipes || []).forEach(sub => {
                         sub.req.forEach(ing => { if (ing === id) count++; });
                     });
                });
                return count;
            },
            isNeededForTarget(id) {
                const activeTargets = this.sortedSuggestions.filter(s => s.target);
                if (activeTargets.some(s => s.match.missing.includes(id))) return true;
                return activeTargets.some(s => {
                    return s.match.missing.some(missingId => {
                        const missingItem = this.findItem(missingId);
                        if (missingItem && missingItem.req) {
                            return missingItem.req.some(r => r.includes(id));
                        }
                        return false;
                    });
                });
            },
            isSynergy(id) {
                if(!this.hoveredItem) return false;
                const hId = this.hoveredItem.id;
                const evo = this.evoBalls.find(e=>e.id===id) || this.evoPassives.find(e=>e.id===id);
                if(evo && evo.req.some(r => r.includes(hId))) return true;
                return false;
            },
            isReserved(index, type) {
                return this.reservedIndices[type].includes(index);
            },
            updateMousePos(e) {
                const offset = 15;
                const ttWidth = 280; 
                const ttHeight = 150; 
                let x = e.clientX + offset;
                let y = e.clientY + offset;
                const maxWidth = window.innerWidth - ttWidth - 10; 
                if (x > maxWidth) x = maxWidth;
                if (x < 10) x = 10;
                if(y + ttHeight > window.innerHeight) y = e.clientY - ttHeight - offset;
                this.ttX = x; 
                this.ttY = y;
            },
            setHover(item) { this.hoveredItem = item; },
            clearHover() { this.hoveredItem = null; },
            onKeyDown(e) {
                if (e.key === 'Escape') {
                    if (this.sheetItem) this.sheetItem = null;
                    else if (this.showChars) this.showChars = false;
                    else if (this.selectedSlot) { this.selectedSlot = null; this.clearHover(); }
                }
            },
            
            // Free slot count (1-10 balls, 0-8 passives) so special characters like
            // The Ballbearer (2x ball slots, no passives) or The Hoary Hoarder
            // (2 balls, extra passives) can be represented
            bumpSlots(type, delta) {
                this.pushHistory();
                if (type === 'ball') {
                    this.maxSlotsW = Math.min(10, Math.max(1, this.maxSlotsW + delta));
                } else {
                    this.maxSlotsP = Math.min(8, Math.max(0, this.maxSlotsP + delta));
                }
                this.compactInventory();
                this.saveState();
            },

            toast(msg) {
                const id = Date.now() + Math.random();
                this.toasts.push({ id, msg });
                setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, 2500);
            },
            openSheet(item) {
                if (item) { this.sheetItem = item; this.clearHover(); }
            },
            addItem(type, id) {
                if (this.infoMode) { this.openSheet(this.findItem(id)); return; }
                this.hoveredItem = null;
                if(type === 'ball') {
                    const idx = this.myWeapons.findIndex(w => w && !w.fused && w.id === id);
                    if(idx !== -1) { this.removeItem('ball', idx); return; }
                } else {
                    const idx = this.myPassives.findIndex(p => p.data && !p.data.fused && p.data.id === id);
                    if(idx !== -1) { this.removeItem('passive', idx); return; }
                }

                this.pushHistory();
                if(type === 'ball') {
                    const idx = this.myWeapons.indexOf(null);
                    if(idx !== -1 && idx < this.maxSlotsW) this.myWeapons[idx] = { id: id, fused: false };
                } else {
                    const idx = this.myPassives.findIndex(p => p.data === null && !p.locked);
                    if(idx !== -1 && idx < this.maxSlotsP) this.myPassives[idx].data = { id: id, fused: false };
                }
                this.saveState();
            },
            removeItem(type, index) {
                this.hoveredItem = null;
                this.pushHistory();
                if(type === 'ball') this.myWeapons[index] = null;
                else this.myPassives[index].data = null;
                this.compactInventory();
                this.saveState();
            },
            compactInventory() {
                if(this.myWeapons.length !== this.maxSlotsW) {
                    const activeW = this.myWeapons.filter(w => w);
                    this.myWeapons = [...activeW, ...Array(this.maxSlotsW).fill(null)].slice(0, this.maxSlotsW);
                } else {
                     const activeW = this.myWeapons.filter(w => w);
                     for(let i=0; i<this.maxSlotsW; i++) this.myWeapons[i] = activeW[i] || null;
                }

                while (this.myPassives.length < this.maxSlotsP) {
                     this.myPassives.push({data:null, locked:false});
                }
                if (this.myPassives.length > this.maxSlotsP) {
                     this.myPassives = this.myPassives.slice(0, this.maxSlotsP);
                }

                const activePassiveData = this.myPassives.map(p => p.data).filter(d => d !== null);
                let tempPassives = this.myPassives.map(p => ({...p, data: null}));
                let dataIndex = 0;
                for(let i=0; i<this.maxSlotsP; i++) {
                    if(!tempPassives[i].locked && dataIndex < activePassiveData.length) {
                        tempPassives[i].data = activePassiveData[dataIndex];
                        dataIndex++;
                    }
                }
                this.myPassives = tempPassives;
            },
            togglePassiveLock(index) {
                if(this.myPassives[index].data) return;
                this.pushHistory();
                this.myPassives[index].locked = !this.myPassives[index].locked;
                this.saveState();
            },
            toggleTarget(id) {
                if (this.infoMode) { this.openSheet(this.findItem(id)); return; }
                this.hoveredItem = null;
                this.pushHistory();
                if(this.targetedIds.includes(id)) this.targetedIds = this.targetedIds.filter(x => x !== id);
                else this.targetedIds.push(id);
                this.saveState();
            },
            toggleLock(id) { this.toggleTarget(id); },
            
            evolve(suggestion) {
                this.hoveredItem = null;
                this.pushHistory();
                // Consume best match parts
                let ingredients = [...suggestion.match.parts];
                
                if(suggestion.evo.type === 'ball') {
                    ingredients.forEach(ing => {
                        const idx = this.myWeapons.findIndex(w => w && w.id === ing);
                        if(idx !== -1) this.myWeapons[idx] = null;
                    });
                    this.compactInventory();
                    const empty = this.myWeapons.indexOf(null);
                    if(empty !== -1) this.myWeapons[empty] = { id: suggestion.evo.id, fused: false };
                } else {
                    ingredients.forEach(ing => {
                        const idx = this.myPassives.findIndex(p => p.data && p.data.id === ing);
                        if(idx !== -1) this.myPassives[idx].data = null;
                    });
                    this.compactInventory();
                    const empty = this.myPassives.findIndex(p => p.data === null && !p.locked);
                    if(empty !== -1) this.myPassives[empty].data = { id: suggestion.evo.id, fused: false };
                }

                this.targetedIds = this.targetedIds.filter(x => x !== suggestion.evo.id);
                this.saveState();
            },
            resetAll() {
                if(confirm(this.t('confirmReset'))) {
                    this.hoveredItem = null;
                    this.pushHistory();
                    this.myWeapons = Array(this.maxSlotsW).fill(null);
                    this.myPassives = Array(this.maxSlotsP).fill().map(()=>({data:null,locked:false}));
                    this.targetedIds = [];
                    this.historyStack = [];
                    this.saveState();
                }
            },
            snapshot() {
                return JSON.stringify({
                    w: this.myWeapons, p: this.myPassives, t: this.targetedIds, mw: this.maxSlotsW, mp: this.maxSlotsP
                });
            },
            applySnapshot(s) {
                const d = JSON.parse(s);
                this.myWeapons = d.w; this.myPassives = d.p;
                this.targetedIds = d.t;
                if(d.mw) this.maxSlotsW = d.mw;
                if(d.mp) this.maxSlotsP = d.mp;
            },
            pushHistory() {
                if(this.historyStack.length > 20) this.historyStack.shift();
                this.historyStack.push(this.snapshot());
                this.redoStack = [];
            },
            undo() {
                if(!this.historyStack.length) return;
                this.redoStack.push(this.snapshot());
                this.applySnapshot(this.historyStack.pop());
                this.saveState();
            },
            redo() {
                if(!this.redoStack.length) return;
                this.historyStack.push(this.snapshot());
                this.applySnapshot(this.redoStack.pop());
                this.saveState();
            },
            shareBuild() {
                const payload = JSON.stringify({
                    w: this.myWeapons, p: this.myPassives, t: this.targetedIds, mw: this.maxSlotsW, mp: this.maxSlotsP
                });
                const encoded = btoa(unescape(encodeURIComponent(payload))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
                const url = SHARE_BASE_URL + '#b=' + encoded;
                const done = () => this.toast(this.t('toastCopied'));
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).then(done, () => { prompt(this.t('promptCopy'), url); });
                } else {
                    prompt(this.t('promptCopy'), url);
                }
            },
            loadFromHash() {
                if (!location.hash.startsWith('#b=')) return false;
                try {
                    let b64 = location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
                    while (b64.length % 4) b64 += '=';
                    const d = JSON.parse(decodeURIComponent(escape(atob(b64))));
                    if (d.mw) this.maxSlotsW = d.mw;
                    if (d.mp) this.maxSlotsP = d.mp;
                    if (Array.isArray(d.w)) this.myWeapons = d.w;
                    if (Array.isArray(d.p)) this.myPassives = d.p;
                    if (Array.isArray(d.t)) this.targetedIds = d.t;
                    history.replaceState(null, '', location.pathname + location.search);
                    this.toast(this.t('toastLoaded'));
                    this.saveState();
                    return true;
                } catch(e) { return false; }
            },
            saveState() {
                localStorage.setItem('ballxpit_vue_v1', JSON.stringify({ 
                    w: this.myWeapons, p: this.myPassives, t: this.targetedIds, mw: this.maxSlotsW, mp: this.maxSlotsP
                }));
            },
            loadState() {
                const s = localStorage.getItem('ballxpit_vue_v1');
                if(s) {
                    try {
                        const d = JSON.parse(s);
                        if(d.mw) this.maxSlotsW = d.mw;
                        if(d.mp) this.maxSlotsP = d.mp;
                        
                        if(this.myWeapons.length !== this.maxSlotsW) this.myWeapons = Array(this.maxSlotsW).fill(null);
                        if(this.myPassives.length !== this.maxSlotsP) this.myPassives = Array(this.maxSlotsP).fill().map(()=>({data:null,locked:false}));

                        if(d.w) this.myWeapons = d.w;
                        if(d.p) {
                             d.p.forEach((saved, i) => {
                                 if(i < this.myPassives.length) this.myPassives[i] = saved;
                             });
                        }
                        if(d.t) this.targetedIds = d.t;
                    } catch(e) {}
                }
            },
            handleSlotClick(index, type) {
                if (this.infoMode) {
                    const item = type === 'ball' ? this.myWeapons[index] : this.myPassives[index].data;
                    if (item) this.openSheet(item.fused ? item : this.findItem(item.id));
                    return;
                }
                if (!this.selectedSlot) {
                    const item = type === 'ball' ? this.myWeapons[index] : this.myPassives[index].data;
                    if (item) {
                        this.selectedSlot = { index, type };
                        this.setHover(this.findItem(item.id));
                    } else if(type === 'passive') {
                        this.togglePassiveLock(index);
                    }
                    return;
                }
                if (this.selectedSlot.index === index && this.selectedSlot.type === type) {
                    this.selectedSlot = null;
                    this.clearHover();
                    return;
                }
                if (this.selectedSlot.type !== type) {
                     const item = type === 'ball' ? this.myWeapons[index] : this.myPassives[index].data;
                     if (item) {
                         this.selectedSlot = { index, type };
                         this.setHover(this.findItem(item.id));
                     } else {
                         this.selectedSlot = null;
                         this.clearHover();
                     }
                     return;
                }
                this.performMove(this.selectedSlot.index, index, type);
                this.selectedSlot = null;
                this.clearHover();
            },
            performMove(fromIndex, toIndex, type) {
                this.pushHistory();
                const srcItem = type === 'ball' ? this.myWeapons[fromIndex] : this.myPassives[fromIndex].data;
                const tgtItem = type === 'ball' ? this.myWeapons[toIndex] : this.myPassives[toIndex].data;

                if (type === 'passive' && this.myPassives[toIndex].locked) return;

                if (!tgtItem) {
                    if (type === 'ball') {
                        this.myWeapons[toIndex] = srcItem;
                        this.myWeapons[fromIndex] = null;
                    } else {
                        this.myPassives[toIndex].data = srcItem;
                        this.myPassives[fromIndex].data = null;
                    }
                    this.compactInventory();
                } else {
                    const canFuse = (type === 'ball') && !srcItem.fused && !tgtItem.fused;
                    if (canFuse) {
                        const fused = { id: 'FUSED', fused: true, parts: [srcItem.id, tgtItem.id] };
                        this.myWeapons[toIndex] = fused;
                        this.myWeapons[fromIndex] = null;
                        this.compactInventory();
                    } else {
                        if (type === 'ball') {
                            this.myWeapons[toIndex] = srcItem;
                            this.myWeapons[fromIndex] = tgtItem;
                        } else {
                            this.myPassives[toIndex].data = srcItem;
                            this.myPassives[fromIndex].data = tgtItem;
                        }
                    }
                }
                this.saveState();
            },
            onDragStart(index, type) {
                this.dragSource = { index, type };
            },
            onDragEnd() {
                this.dragSource = null;
                this.dragOverIndex = null;
            },
            onDragOver(index, type) {
                this.dragOverIndex = index;
                this.dragOverType = type;
            },
            onDrop(targetIndex, targetType) {
                this.dragOverIndex = null;
                this.dragOverType = null;
                const source = this.dragSource;
                this.dragSource = null; 

                if(!source || source.type !== targetType || source.index === targetIndex) return;
                this.performMove(source.index, targetIndex, targetType);
            }
        }
    }).mount('#app');

    // PWA: installable + offline once visited (needs https or localhost).
    // Skipped inside the Capacitor APK: every file is already bundled locally, so a
    // service worker only adds a redundant cache layer on top of the app assets.
    if ('serviceWorker' in navigator && !window.Capacitor && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }

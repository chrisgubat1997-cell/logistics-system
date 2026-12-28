/* Offline Scatter mini-game — entertainment credits only; no real-money wagering. */
(function () {
"use strict";
const SYMBOLS=["A","K","Q","J","10","♠","♦","♥","♣","👑"], PAY={A:8,K:6,Q:5,J:4,"10":3,"♠":3,"♦":3,"♥":3,"♣":3};
let credits=1800,bet=10,freeSpins=0,busy=false;
const money=n=>Math.max(0,Math.floor(n)).toLocaleString("en-PH"),pick=()=>SYMBOLS[Math.floor(Math.random()*SYMBOLS.length)];
function makeGrid(){return Array.from({length:4},()=>Array.from({length:5},pick))}
function renderGrid(grid){const b=document.getElementById("osgBoard");if(b)b.innerHTML=grid.flat().map((s,i)=>'<div class="osg-tile '+(s==="👑"?"is-scatter":"")+'" style="--i:'+i+'"><span>'+s+'</span></div>').join("")}
function update(){const c=document.getElementById("osgCredits"),b=document.getElementById("osgBet"),f=document.getElementById("osgFreeSpins"),s=document.getElementById("osgSpin");if(c)c.textContent=money(credits);if(b)b.textContent=money(bet);if(f)f.textContent=freeSpins;if(s)s.disabled=busy||(credits<bet&&freeSpins===0);const d=document.getElementById("osgBetDown"),u=document.getElementById("osgBetUp");if(d)d.disabled=busy||bet<=10||freeSpins>0;if(u)u.disabled=busy||bet>=100||freeSpins>0}
function say(t){const e=document.getElementById("osgMessage");if(e)e.textContent=t}
function openOfflineScatterGame(){
let overlay=document.getElementById("offlineScatterOverlay");
if(overlay){overlay.classList.add("is-open");return}
overlay=document.createElement("div");overlay.id="offlineScatterOverlay";overlay.className="osg-overlay is-open";
overlay.innerHTML=`<section class="osg-game" role="dialog" aria-modal="true" aria-label="Offline Scatter game">
<header class="osg-top"><div class="osg-brand"><div class="osg-crown">♛</div><div><small>OFFLINE ARCADE</small><h2>SCATTER ROYALE</h2></div></div><button type="button" class="osg-close" id="osgClose" aria-label="Close game">×</button></header>
<div class="osg-banner"><span>👑</span><div><strong>SCATTER BONUS</strong><small>3 or more crowns unlock 5 FREE SPINS</small></div><span>👑</span></div>
<div class="osg-stats"><div><small>FREE CREDITS</small><strong id="osgCredits">1,800</strong></div><div><small>BET</small><strong id="osgBet">10</strong></div><div><small>FREE SPINS</small><strong id="osgFreeSpins">0</strong></div></div>
<div class="osg-reels-wrap"><div class="osg-reels-title"><span>SUPER SCATTER</span><span>5 × 4 REELS</span></div><div class="osg-board" id="osgBoard"></div></div>
<div class="osg-message" id="osgMessage" aria-live="polite">Match symbols from left to right. Good luck!</div>
<div class="osg-controls"><div class="osg-bet-control"><button id="osgBetDown" type="button">−</button><span>BET</span><button id="osgBetUp" type="button">+</button></div><button id="osgSpin" class="osg-spin" type="button">SPIN <span>▶</span></button></div>
<footer class="osg-footer"><span>♛ SCATTER ROYALE</span><span>Offline • No internet required</span></footer><p class="osg-disclaimer">For entertainment only. Credits have no cash value and cannot be purchased, transferred, or redeemed.</p></section>`;
document.body.appendChild(overlay);renderGrid(makeGrid());update();
overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("#osgClose"))overlay.classList.remove("is-open")});
overlay.querySelector("#osgBetDown").addEventListener("click",()=>{bet=Math.max(10,bet-10);update()});
overlay.querySelector("#osgBetUp").addEventListener("click",()=>{bet=Math.min(100,bet+10);update()});
overlay.querySelector("#osgSpin").addEventListener("click",spin);
}
function spin(){if(busy||(credits<bet&&freeSpins===0))return;busy=true;const free=freeSpins>0;if(free)freeSpins--;else credits-=bet;update();say(free?"FREE SPIN — Good luck!":"Reels spinning…");
const grid=makeGrid();renderGrid(grid);const flat=grid.flat(),crowns=flat.filter(s=>s==="👑").length,counts={};flat.forEach(s=>{if(s!=="👑")counts[s]=(counts[s]||0)+1});
const best=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0],matches=best?counts[best]:0;let win=matches>=3?bet*(PAY[best]||2)*(matches>=5?3:matches>=4?2:1):0;
if(crowns>=3)freeSpins+=crowns>=5?10:5;
window.setTimeout(()=>{credits+=win;busy=false;let msg=win?"WIN +"+money(win)+" credits!":"No line win this round.";if(crowns>=3)msg+=" 👑 "+(crowns>=5?"MEGA SCATTER! 10":"SCATTER! 5")+" FREE SPINS!";else if(crowns)msg+=" "+crowns+" scatter.";say(msg);update()},350)}
window.openOfflineScatterGame=openOfflineScatterGame;
})();
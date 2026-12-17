/* Offline presentation engine. Public indexes are 1-based; no network calls. */
(() => {
  'use strict';
  function boot() {
    const slides = Array.from(document.querySelectorAll('#stage > .slide'));
    const stage = document.getElementById('stage');
    const viewport = document.getElementById('viewport');
    const counter = document.getElementById('page-counter');
    const progress = document.getElementById('progress');
    const notes = document.getElementById('notes-panel');
    const overview = document.getElementById('overview');
    if (!slides.length) return;
    const groups = slides.map(slide => [...new Set(Array.from(slide.querySelectorAll('[data-step]'),
      el => Number(el.dataset.step)).filter(n => Number.isFinite(n) && n > 0))].sort((a,b) => a-b));
    const revealed = slides.map(() => 0);
    let index = -1;
    let lastOverviewFocus;
    const emit = (type, extra = {}) => window.dispatchEvent(new CustomEvent(type, {
      detail:{index:index+1, slideEl:slides[index], step:revealed[index] || 0, total:slides.length, ...extra}
    }));
    const parseHash = () => {
      const match = /^#slide-(\d+)$/.exec(location.hash);
      const value = match ? Number(match[1]) : 1;
      return Math.max(1, Math.min(slides.length, Number.isSafeInteger(value) ? value : 1));
    };
    function fit() {
      const scale = Math.min(viewport.clientWidth/1920, viewport.clientHeight/1080);
      stage.style.setProperty('--stage-scale', String(scale));
      emit('presentationscale', {scale});
    }
    function syncNotes() {
      document.getElementById('notes-title').textContent = `${index+1}. ${slides[index].querySelector('h1').textContent}`;
      document.getElementById('notes-content').innerHTML = slides[index].querySelector('.speaker-notes')?.innerHTML || '';
      notes.scrollTop = 0;
    }
    function paintSteps() {
      for (const element of slides[index].querySelectorAll('[data-step]')) {
        const order = groups[index].indexOf(Number(element.dataset.step));
        const pending = order >= revealed[index] && order !== -1;
        element.classList.toggle('step-pending', pending);
        element.setAttribute('aria-hidden', String(pending));
        element.inert = pending;
      }
      counter.textContent = `${index+1} / ${slides.length} · ${revealed[index]}/${groups[index].length}`;
      document.getElementById('previous').disabled = index === 0 && revealed[index] === 0;
      document.getElementById('next').disabled = index === slides.length-1 && revealed[index] === groups[index].length;
    }
    function goTo(number, options = {}) {
      const target = Math.max(0,Math.min(slides.length-1,Math.trunc(Number(number))-1));
      if (!Number.isFinite(target)) return;
      const previousIndex = index;
      if (target !== index && index >= 0) emit('slideleave', {nextIndex:target+1});
      index = target;
      if (options.reveal === 'all') revealed[index] = groups[index].length;
      else if (options.reset) revealed[index] = 0;
      slides.forEach((slide, i) => {slide.hidden = i !== index; slide.inert = i !== index; slide.setAttribute('aria-hidden',String(i !== index));});
      paintSteps();
      syncNotes();
      progress.setAttribute('aria-valuemax', String(slides.length));
      progress.setAttribute('aria-valuenow',String(index+1));
      document.getElementById('progress-fill').style.width = `${100*(index+1)/slides.length}%`;
      if (options.hash !== false && location.hash !== `#slide-${index+1}`) location.hash = `slide-${index+1}`;
      if (target !== previousIndex) emit('slidechange', {previousIndex:previousIndex+1});
    }
    function next() {
      if (revealed[index] < groups[index].length) { revealed[index]++; paintSteps(); emit('stepchange'); }
      else if (index < slides.length-1) goTo(index+2,{reset:true});
    }
    function previous() {
      if (revealed[index] > 0) {revealed[index]--; paintSteps(); emit('stepchange');}
      else if (index > 0) goTo(index,{reveal:'all'});
    }
    function toggleNotes(force) {
      notes.hidden = typeof force === 'boolean' ? !force : !notes.hidden;
      document.getElementById('notes-toggle').setAttribute('aria-expanded', String(!notes.hidden));
    }
    function closeOverview() { overview.close(); }
    function showOverview() {
      if (overview.open) {closeOverview(); return;}
      lastOverviewFocus = document.activeElement;
      const grid = document.getElementById('overview-grid');
      grid.replaceChildren(...slides.map((slide,i) => {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'overview-card';
        button.setAttribute('aria-label', `第${i+1}页：${slide.querySelector('h1').textContent}`);
        if (i === index) button.setAttribute('aria-current','page');
        const box = document.createElement('div'); box.className = 'thumbnail'; box.setAttribute('aria-hidden','true');
        const clone = slide.cloneNode(true); clone.hidden = false; clone.removeAttribute('inert');
        clone.removeAttribute('id'); clone.removeAttribute('aria-labelledby');
        clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        clone.querySelectorAll('.speaker-notes').forEach(el => el.remove());
        clone.querySelectorAll('[data-step]').forEach(el => {el.removeAttribute('inert');el.removeAttribute('aria-hidden');});
        box.append(clone);
        const label = document.createElement('span');label.className='overview-title';
        label.textContent = `${i+1}. ${slide.querySelector('h1').textContent}`;
        button.append(box,label);button.addEventListener('click', () => {closeOverview();goTo(i+1,{reset:true});});
        return button;
      }));
      overview.showModal();
      grid.querySelector('[aria-current="page"]')?.focus();
    }
    async function toggleFullscreen() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        else throw Error('此浏览器未提供全屏接口');
      } catch (error) { document.getElementById('engine-status').textContent = `全屏未开启：${error.message}`; }
    }
    document.getElementById('next').addEventListener('click',next);
    document.getElementById('previous').addEventListener('click',previous);
    document.getElementById('notes-toggle').addEventListener('click',()=>toggleNotes());
    document.getElementById('notes-close').addEventListener('click',()=>toggleNotes(false));
    document.getElementById('overview-toggle').addEventListener('click',showOverview);
    document.getElementById('overview-close').addEventListener('click',closeOverview);
    document.getElementById('fullscreen-toggle').addEventListener('click',toggleFullscreen);
    overview.addEventListener('close',()=>lastOverviewFocus?.focus());
    document.addEventListener('keydown',event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (overview.open) { if (event.key.toLowerCase() === 'g') {event.preventDefault();closeOverview();} return; }
      if (event.code === 'Space' && event.target.closest('button,summary,a')) return;
      const key = event.key.toLowerCase();
      const action = event.code === 'Space' || key === 'arrowright' ? next
        : key === 'arrowleft' ? previous : key === 'n' ? ()=>toggleNotes()
        : key === 'g' ? showOverview : key === 'f' ? toggleFullscreen
        : key === 'escape' ? ()=>toggleNotes(false) : null;
      if (action) {event.preventDefault();action();}
    });
    window.addEventListener('hashchange',()=>{if (parseHash() !== index+1) goTo(parseHash(),{hash:false,reset:true});});
    window.addEventListener('resize',fit);
    document.addEventListener('fullscreenchange',fit);
    window.BearPiPresentation = Object.freeze({next,previous,goTo,toggleNotes,showOverview,toggleFullscreen,
      getState:()=>({index:index+1,step:revealed[index],total:slides.length}),
      revealAll:()=>{revealed[index]=groups[index].length;paintSteps();emit('stepchange');}});
    goTo(parseHash(),{hash:false,reset:true});fit();emit('presentationready');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true}); else boot();
})();


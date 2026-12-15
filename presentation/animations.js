/* ==========================================================================
   BearPi-Car · Spatial Cockpit Choreography & Telemetry Visuals (animations.js)
   Driven strictly by window.PRESENTATION_DIAGRAMS & engine.js lifecycle events.
   Zero network requests · 60fps active-only loops · Full SVG print/overview fallback.
   ========================================================================== */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const CHAPTER_META = [
    { code: 'SPATIAL HERO', mode: 'OFFLINE-FIRST', tone: 'cyan', titleHl: ['听懂', '走向目标'] },
    { code: 'CAPABILITY EVOLUTION', mode: '3-LANE MATRIX', tone: 'cyan', titleHl: ['三条主线'] },
    { code: 'SYSTEM ARCHITECTURE', mode: 'AP + GATEWAY', tone: 'cyan', titleHl: ['端侧控车', '上位机'] },
    { code: 'FIRMWARE & SAFETY', mode: 'DUAL WATCHDOG', tone: 'amber', titleHl: ['收敛到固件'] },
    { code: 'MULTI-END COCKPIT', mode: 'SHARED WHEELS', tone: 'cyan', titleHl: ['逻辑轮控'] },
    { code: 'EDGE VOICE RTOS', mode: '3-THREAD I²C', tone: 'cyan', titleHl: ['脱离电脑'] },
    { code: 'VOICE TASK GATEWAY', mode: 'MAILBOX → MAP', tone: 'amber', titleHl: ['映射为任务'] },
    { code: '3DGS & SEMANTICS', mode: 'SfM + DINO/SAM', tone: 'cyan', titleHl: ['几何与语义'] },
    { code: 'TACTICAL NAVIGATION', mode: 'CALIBRATED OPEN-LOOP', tone: 'cyan', titleHl: ['坐标变路线', '标定变时长'] },
    { code: 'EVIDENCE MATRIX', mode: '3-TIER AUDIT', tone: 'emerald', titleHl: ['按层分开'] },
    { code: 'CLOSING ROADMAP', mode: 'TOWARD FEEDBACK', tone: 'cyan', titleHl: ['运动反馈'] }
  ];

  const CARD_META = {
    1: [
      { chip: 'HM Nano', tone: 'cyan' },
      { chip: 'TB6612FNG', tone: 'amber' },
      { chip: 'DF2301Q + Web', tone: 'cyan' },
      { chip: 'SfM · GS · A*', tone: 'emerald' }
    ],
    2: [
      { chip: 'CONTROL LANE', tone: 'cyan' },
      { chip: 'VOICE LANE', tone: 'cyan' },
      { chip: 'SCENE LANE', tone: 'emerald' },
      { chip: 'CORE TENSION', tone: 'amber' }
    ],
    3: [
      { chip: '192.168.4.1:80', tone: 'amber' },
      { chip: 'I²C 0x64 + HTTP', tone: 'cyan' },
      { chip: '127.0.0.1:8766', tone: 'emerald' }
    ],
    4: [
      { chip: 'PWM1 · GPIO8', tone: 'amber' },
      { chip: 'PWM0 · GPIO7', tone: 'amber' },
      { chip: 'DUTY CEILING', tone: 'cyan' },
      { chip: 'SAFETY TIMERS', tone: 'emerald' }
    ],
    5: [
      { chip: '100ms TICK', tone: 'cyan' },
      { chip: 'AT+JOY / AT+CAR', tone: 'amber' },
      { chip: 'FAIL-SAFE STOP', tone: 'emerald' }
    ],
    6: [
      { chip: 'SEN0539 REG 0x02', tone: 'amber' },
      { chip: 'command.c', tone: 'cyan' },
      { chip: 'LEVEL 20 / 18', tone: 'cyan' },
      { chip: 'CMD 24 PRIORITY', tone: 'emerald' }
    ],
    7: [
      { chip: 'EVENT PIPELINE', tone: 'cyan' },
      { chip: 'TTL BOUNDED', tone: 'amber' },
      { chip: '9 INTENTS', tone: 'cyan' },
      { chip: 'PORT 8770', tone: 'emerald' }
    ],
    8: [
      { chip: 'GEOMETRY STREAM', tone: 'cyan' },
      { chip: ' ≤180k SPLATS', tone: 'amber' },
      { chip: 'SEMANTIC STREAM', tone: 'emerald' },
      { chip: '≥2 VIEWS · ≥6 PTS', tone: 'cyan' }
    ],
    9: [
      { chip: 'atan2 HEADING', tone: 'cyan' },
      { chip: 'PLANNING DIST', tone: 'amber' },
      { chip: 'SCENE_PUSH_CUP', tone: 'amber' },
      { chip: 'FOOTPRINT SWEEP', tone: 'emerald' }
    ],
    10: [
      { chip: 'SHA-256 + BOOT', tone: 'emerald' },
      { chip: 'WEB + SERIAL SIM', tone: 'cyan' },
      { chip: 'EPOCH + SWEEP', tone: 'emerald' },
      { chip: 'HW RETEST GATE', tone: 'amber' }
    ],
    11: [
      { chip: 'IMPLEMENTED', tone: 'emerald' },
      { chip: 'IMPLEMENTED', tone: 'emerald' },
      { chip: 'PENDING HW', tone: 'amber' },
      { chip: 'PROPOSED LOOP', tone: 'cyan' }
    ]
  };

  /* Active animation controllers (strictly stopped on slideleave) */
  const controllers = {
    gsHero: new Map(), // slideIndex -> { start, stop }
    navDemo: null,     // { replay, stop, syncStep }
    monitorClock: null,// interval/rAF id for slide 5 timecode
    countUps: new Set(),
    activeSlideIndex: 1
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else node.setAttribute(k, String(v));
    }
    for (const c of children) {
      if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function svgEl(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) node.setAttribute(k, String(v));
    }
    for (const c of children) {
      if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==========================================================================
     1. Header HUD Telemetry & Key-Point Card Structuring + Count-Up
     ========================================================================== */
  function enhanceHeadersAndCards(slides) {
    slides.forEach((slide, idx) => {
      const slideNum = idx + 1;
      const meta = CHAPTER_META[idx] || CHAPTER_META[0];
      const header = slide.querySelector('header');
      const eyebrow = header?.querySelector('.eyebrow');
      const h1 = header?.querySelector('h1');

      if (header && eyebrow && !header.querySelector('.hud-bar')) {
        const hudBar = el('div', { className: 'hud-bar' });
        eyebrow.parentNode.insertBefore(hudBar, eyebrow);
        hudBar.append(eyebrow);

        const rightCluster = el('div', { className: 'hud-telemetry', 'aria-hidden': 'true' }, [
          el('span', { className: 'hud-pill' }, [
            el('span', { className: 'hud-radar-icon' }),
            el('span', { text: `CH.${String(slideNum).padStart(2, '0')} // ${meta.code}` })
          ]),
          el('span', { className: `hud-pill ${meta.tone === 'amber' ? 'hud-pill-accent' : 'hud-pill-online'}` }, [
            el('span', { className: 'hud-signal-bars' }, [el('i'), el('i'), el('i'), el('i')]),
            el('span', { text: meta.mode })
          ]),
          el('span', { className: 'hud-pill', text: `${String(slideNum).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}` })
        ]);
        hudBar.append(rightCluster);
      }

      /* Highlight strategic phrase in H1 without changing h1.textContent */
      if (h1 && !h1.dataset.enhanced) {
        h1.dataset.enhanced = '1';
        let html = escapeHtml(h1.textContent);
        (meta.titleHl || []).forEach((kw, kIdx) => {
          const cls = kIdx === 1 || meta.tone === 'amber' ? 'title-hl-amber' : 'title-hl-cyan';
          html = html.replace(escapeHtml(kw), `<span class="${cls}">${escapeHtml(kw)}</span>`);
        });
        h1.innerHTML = html;
      }

      /* Enhance Key-Point Cards (preserving exact text semantics + adding Count-Up targets) */
      const cardDefs = CARD_META[slideNum] || [];
      const items = Array.from(slide.querySelectorAll('.key-points > li'));
      items.forEach((li, itemIdx) => {
        if (li.dataset.enhanced) return;
        li.dataset.enhanced = '1';
        li.style.setProperty('--step-delay', `${itemIdx * 55}ms`);
        const def = cardDefs[itemIdx] || { chip: `UNIT 0${itemIdx + 1}`, tone: 'cyan' };
        li.dataset.tone = def.tone;

        const raw = li.textContent.trim();
        const colonIdx = raw.indexOf('：');
        let prefix = '';
        let rest = raw;
        if (colonIdx > 0 && colonIdx <= 6) {
          prefix = raw.slice(0, colonIdx + 1);
          rest = raw.slice(colonIdx + 1).trim();
        }

        const topRow = el('div', { className: 'kp-top', 'aria-hidden': 'true' }, [
          el('span', { className: 'kp-step-tag', text: `0${itemIdx + 1} // STEP` }),
          el('span', { className: 'kp-chip', text: def.chip })
        ]);

        const mainRow = el('div', { className: 'kp-main' });
        if (prefix) {
          mainRow.append(el('span', { className: 'kp-prefix', text: prefix }));
        }
        const textSpan = el('span', { className: 'kp-text' });
        textSpan.innerHTML = formatRichTelemetryText(rest);
        mainRow.append(textSpan);

        li.replaceChildren(topRow, mainRow);
      });

      /* Add subtle architecture tag to footer without overflowing */
      const footer = slide.querySelector('.source-line');
      if (footer && !footer.dataset.enhanced) {
        footer.dataset.enhanced = '1';
        const rawFooter = footer.textContent;
        footer.replaceChildren(
          el('span', { text: rawFooter }),
          el('span', { 'aria-hidden': 'true', text: 'BEARPI-CAR AUDIT · COMMIT 47fdb39' })
        );
      }
    });
  }

  function formatRichTelemetryText(str) {
    /* Wrap arrows and standalone measurable numbers (excluding hex like 0x64 or identifiers like M1/M2/DIR12/PWM8/I²C1) for count-up */
    const tokens = str.split(/(→)/g);
    return tokens.map(part => {
      if (part === '→') return '<span class="kp-arrow">→</span>';
      const escaped = escapeHtml(part);
      return escaped.replace(
        /(?<![A-Za-z0-9_²xX])(\d+(?:\.\d+)?)(%|ms|cm|kHz|°|秒|条)/g,
        (_, num, unit) => {
          const decimals = num.includes('.') ? num.split('.')[1].length : 0;
          return `<span class="kp-num" data-count-target="${num}" data-count-decimals="${decimals}">${num}</span>${unit}`;
        }
      );
    }).join('');
  }

  function runCountUps(rootEl) {
    if (!rootEl || prefersReducedMotion()) return;
    const nums = rootEl.querySelectorAll('.kp-num[data-count-target], .metric-count[data-count-target]');
    nums.forEach(node => {
      const target = Number(node.dataset.countTarget);
      const decimals = Number(node.dataset.countDecimals || 0);
      if (!Number.isFinite(target) || target === 0) return;
      const duration = 680;
      const t0 = performance.now();
      const job = { cancelled: false };
      controllers.countUps.add(job);

      function tick(now) {
        if (job.cancelled) return;
        const p = Math.min(1, (now - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const current = target * eased;
        node.textContent = p >= 1 ? node.dataset.countTarget : current.toFixed(decimals);
        if (p < 1) {
          requestAnimationFrame(tick);
        } else {
          controllers.countUps.delete(job);
        }
      }
      requestAnimationFrame(tick);
    });
  }

  function cancelAllCountUps() {
    controllers.countUps.forEach(job => { job.cancelled = true; });
    controllers.countUps.clear();
  }

  /* ==========================================================================
     2. Cover (Slide 1) & Closing (Slide 11): 3D Gaussian Splatting Particle Field
     ========================================================================== */
  function mount3DGSBackdrop(slide, variant = 'hero') {
    if (!slide || slide.querySelector('.gs-backdrop')) return;
    const wrap = el('div', { className: 'gs-backdrop', 'aria-hidden': 'true' });

    /* Static SVG Gaussian Ellipsoid Nebula Fallback (for Overview clone & PDF Print) */
    const fallbackSvg = svgEl('svg', {
      class: 'gs-fallback-svg',
      viewBox: '0 0 1920 1080',
      preserveAspectRatio: 'xMidYMid slice'
    });
    const defs = svgEl('defs', {}, [
      svgEl('radialGradient', { id: `gs-cyan-${variant}`, cx: '50%', cy: '50%', r: '50%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#22D3EE', 'stop-opacity': '0.32' }),
        svgEl('stop', { offset: '55%', 'stop-color': '#0891B2', 'stop-opacity': '0.10' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#080C14', 'stop-opacity': '0' })
      ]),
      svgEl('radialGradient', { id: `gs-amber-${variant}`, cx: '50%', cy: '50%', r: '50%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#F59E0B', 'stop-opacity': '0.26' }),
        svgEl('stop', { offset: '60%', 'stop-color': '#B45309', 'stop-opacity': '0.07' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#080C14', 'stop-opacity': '0' })
      ]),
      svgEl('radialGradient', { id: `gs-emerald-${variant}`, cx: '50%', cy: '50%', r: '50%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#10B981', 'stop-opacity': '0.24' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#080C14', 'stop-opacity': '0' })
      ])
    ]);
    fallbackSvg.append(defs);

    const staticSplats = [
      [1380, 340, 220, 95, -18, `gs-cyan-${variant}`],
      [1520, 520, 180, 76, 24, `gs-amber-${variant}`],
      [1210, 660, 210, 88, -12, `gs-emerald-${variant}`],
      [1640, 260, 150, 62, 32, `gs-cyan-${variant}`],
      [980, 240, 170, 64, -8, `gs-cyan-${variant}`],
      [1440, 820, 195, 72, 15, `gs-cyan-${variant}`]
    ];
    staticSplats.forEach(([cx, cy, rx, ry, rot, grad]) => {
      fallbackSvg.append(svgEl('ellipse', {
        cx, cy, rx, ry,
        fill: `url(#${grad})`,
        transform: `rotate(${rot} ${cx} ${cy})`
      }));
    });

    const canvas = el('canvas', { width: '960', height: '540' });
    wrap.append(fallbackSvg, canvas);
    slide.insertBefore(wrap, slide.firstChild);

    /* Generate deterministic 3D anisotropic Gaussian splats */
    const splats = [];
    let seed = variant === 'hero' ? 4201 : 9107;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const palette = [
      [34, 211, 238],  // Telemetry Cyan
      [56, 189, 248],  // Sky Cyan
      [16, 185, 129],  // Verified Emerald
      [245, 158, 11],  // BearPi Amber
      [148, 163, 184]  // Slate Starlight
    ];

    const count = 145;
    for (let i = 0; i < count; i++) {
      const ring = i < 95 ? 1 : 2;
      const theta = rand() * Math.PI * 2;
      const radius = ring === 1 ? 90 + Math.pow(rand(), 0.75) * 250 : 260 + rand() * 320;
      const ySpread = ring === 1 ? (rand() - 0.5) * 140 : (rand() - 0.5) * 340;
      const cIdx = i % 11 === 0 ? 3 : i % 7 === 0 ? 2 : i % 3 === 0 ? 0 : i % 2 === 0 ? 1 : 4;
      splats.push({
        x: Math.cos(theta) * radius,
        y: ySpread,
        z: Math.sin(theta) * radius,
        rx: 8 + rand() * 24,
        ry: 3.5 + rand() * 10,
        tilt: (rand() - 0.5) * Math.PI,
        alpha: 0.14 + rand() * 0.34,
        rgb: palette[cIdx]
      });
    }

    /* Pre-bake tiny radial sprite per color for ultra-fast 60fps blit */
    const sprites = palette.map(([r, g, b]) => {
      const off = document.createElement('canvas');
      off.width = 64;
      off.height = 64;
      const octx = off.getContext('2d');
      const grad = octx.createRadialGradient(32, 32, 1, 32, 32, 31);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      grad.addColorStop(0.38, `rgba(${r},${g},${b},0.48)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      octx.fillStyle = grad;
      octx.fillRect(0, 0, 64, 64);
      return off;
    });

    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let running = false;
    let angle = variant === 'hero' ? 0.35 : -0.5;
    let targetPx = 0, targetPy = 0, curPx = 0, curPy = 0;

    const onPointerMove = (e) => {
      targetPx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 38;
      targetPy = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 24;
    };

    function renderFrame() {
      ctx.clearRect(0, 0, 960, 540);
      curPx += (targetPx - curPx) * 0.06;
      curPy += (targetPy - curPy) * 0.06;

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const tiltX = 0.32;
      const cosT = Math.cos(tiltX);
      const sinT = Math.sin(tiltX);
      const fov = 520;
      const centerX = variant === 'hero' ? 610 + curPx : 560 + curPx;
      const centerY = 275 + curPy;

      const projected = [];
      for (let i = 0; i < splats.length; i++) {
        const s = splats[i];
        const x1 = s.x * cosA - s.z * sinA;
        const z1 = s.x * sinA + s.z * cosA;
        const y2 = s.y * cosT - z1 * sinT;
        const z2 = s.y * sinT + z1 * cosT + 540;
        if (z2 < 110) continue;
        const scale = fov / z2;
        projected.push({
          sx: centerX + x1 * scale,
          sy: centerY + y2 * scale,
          z: z2,
          rx: s.rx * scale,
          ry: s.ry * scale,
          rot: s.tilt + angle * 0.35,
          alpha: s.alpha * Math.min(1.15, Math.max(0.18, (820 - z2) / 560)),
          sprite: sprites[palette.indexOf(s.rgb)]
        });
      }

      projected.sort((a, b) => b.z - a.z);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        if (p.sx < -80 || p.sx > 1040 || p.sy < -80 || p.sy > 620) continue;
        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(0.75, p.alpha);
        ctx.drawImage(p.sprite, -p.rx, -p.ry, p.rx * 2, p.ry * 2);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function loop() {
      if (!running) return;
      angle += 0.0022;
      renderFrame();
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      if (running) return;
      renderFrame();
      if (prefersReducedMotion()) return;
      running = true;
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      rafId = requestAnimationFrame(loop);
    }

    function stop() {
      running = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('pointermove', onPointerMove);
    }

    /* Draw one crisp frame immediately, then stay paused until active */
    renderFrame();
    const slideIdx = Number(slide.dataset.slideIndex);
    controllers.gsHero.set(slideIdx, { start, stop });
  }

  /* ==========================================================================
     3. Reusable SVG Graph Helpers (Defs, Nodes, Glowing Pulse Paths, Hover)
     ========================================================================== */
  function createDiagramDefs(prefix) {
    const mkArrow = (id, color) => svgEl('marker', {
      id: `${prefix}-${id}`,
      viewBox: '0 0 10 10',
      refX: '8.5',
      refY: '5',
      markerWidth: '6.5',
      markerHeight: '6.5',
      orient: 'auto-start-reverse'
    }, [
      svgEl('path', { d: 'M 0 1.5 L 9 5 L 0 8.5 z', fill: color })
    ]);

    return svgEl('defs', {}, [
      mkArrow('arr-cyan', '#22D3EE'),
      mkArrow('arr-amber', '#F59E0B'),
      mkArrow('arr-emerald', '#10B981'),
      mkArrow('arr-slate', '#94A3B8'),
      svgEl('linearGradient', { id: `${prefix}-card-bg`, x1: '0%', y1: '0%', x2: '0%', y2: '100%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#131E35', 'stop-opacity': '0.95' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#0B1222', 'stop-opacity': '0.95' })
      ])
    ]);
  }

  function accentPalette(tone) {
    if (tone === 'amber') return { stroke: '#F59E0B', soft: 'rgba(245,158,11,0.38)', text: '#FBBF24', arrow: 'arr-amber' };
    if (tone === 'emerald') return { stroke: '#10B981', soft: 'rgba(16,185,129,0.38)', text: '#34D399', arrow: 'arr-emerald' };
    if (tone === 'slate') return { stroke: '#94A3B8', soft: 'rgba(148,163,184,0.32)', text: '#CBD5E1', arrow: 'arr-slate' };
    return { stroke: '#22D3EE', soft: 'rgba(34,211,238,0.38)', text: '#67E8F9', arrow: 'arr-cyan' };
  }

  function drawNodeCard(prefix, cfg) {
    const {
      id, x, y, w, h, title, subtitle, file, tone = 'cyan', step = 0, badge = '', dashed = false
    } = cfg;
    const pal = accentPalette(tone);
    const g = svgEl('g', {
      class: 'svg-node',
      'data-node-id': id,
      'data-accent': tone,
      'data-step-bind': step || '',
      'data-info': `${title}｜${subtitle || ''}${file ? ` · [${file}]` : ''}`
    });

    const rectAttrs = {
      class: 'node-card',
      x, y, width: w, height: h, rx: 12,
      fill: `url(#${prefix}-card-bg)`,
      stroke: pal.soft,
      'stroke-width': '1.4'
    };
    if (dashed) rectAttrs['stroke-dasharray'] = '6 4';
    g.append(svgEl('rect', rectAttrs));

    /* Left accent bar */
    g.append(svgEl('rect', {
      x: x + 1, y: y + 10, width: 3.5, height: Math.max(12, h - 20), rx: 1.75,
      fill: pal.stroke
    }));

    if (badge) {
      g.append(svgEl('text', {
        x: x + w - 12, y: y + 20,
        'text-anchor': 'end',
        fill: pal.text,
        'font-family': 'JetBrains Mono, Consolas, monospace',
        'font-size': '10.5',
        'font-weight': '600',
        opacity: '0.9'
      }, [badge]));
    }

    const maxTextW = Math.max(60, w - 28);
    const estWidth = (str, cjkPx, ascPx) => {
      let sum = 0;
      for (const ch of String(str)) sum += ch.charCodeAt(0) > 127 ? cjkPx : ascPx;
      return sum;
    };

    const titleAttrs = {
      x: x + 15, y: y + (file ? 25 : subtitle ? 25 : Math.round(h / 2) + 5),
      fill: '#F8FAFC',
      'font-size': w < 210 ? '14.5' : '15.5',
      'font-weight': '700'
    };
    const titleMax = badge ? Math.max(60, w - 92) : maxTextW;
    if (estWidth(title, 15.5, 9) > titleMax) {
      titleAttrs.textLength = String(titleMax);
      titleAttrs.lengthAdjust = 'spacingAndGlyphs';
    }
    g.append(svgEl('text', titleAttrs, [title]));

    if (subtitle) {
      const subFontSize = subtitle.length > 22 || w < 210 ? 11 : 12;
      const subAttrs = {
        x: x + 15, y: y + (file ? 45 : 46),
        fill: '#CBD5E1',
        'font-size': String(subFontSize),
        opacity: '0.94'
      };
      if (estWidth(subtitle, subFontSize, subFontSize * 0.58) > maxTextW) {
        subAttrs.textLength = String(maxTextW);
        subAttrs.lengthAdjust = 'spacingAndGlyphs';
      }
      g.append(svgEl('text', subAttrs, [subtitle]));
    }

    if (file) {
      const fileFontSize = file.length > 26 || w < 210 ? 9.4 : 10.4;
      const fileAttrs = {
        x: x + 15, y: y + h - 10,
        fill: '#94A3B8',
        'font-family': 'JetBrains Mono, Consolas, monospace',
        'font-size': String(fileFontSize)
      };
      if (estWidth(file, fileFontSize, fileFontSize * 0.61) > maxTextW) {
        fileAttrs.textLength = String(maxTextW);
        fileAttrs.lengthAdjust = 'spacingAndGlyphs';
      }
      g.append(svgEl('text', fileAttrs, [file]));
    }

    return g;
  }

  function drawEdgePath(prefix, cfg) {
    const {
      source, target, d, label = '', lx, ly, tone = 'cyan', dashed = false, pulse = true, step = 0
    } = cfg;
    const pal = accentPalette(tone);
    const g = svgEl('g', {
      class: 'svg-edge',
      'data-source': source,
      'data-target': target,
      'data-step-bind': step || '',
      'data-protocol': label
    });

    const wireAttrs = {
      class: 'edge-wire',
      d,
      fill: 'none',
      stroke: pal.stroke,
      'stroke-opacity': dashed ? '0.52' : '0.42',
      'stroke-width': '1.8',
      'marker-end': `url(#${prefix}-${pal.arrow})`
    };
    if (dashed) wireAttrs['stroke-dasharray'] = '6 5';
    g.append(svgEl('path', wireAttrs));

    if (pulse && !dashed) {
      g.append(svgEl('path', {
        class: tone === 'amber' ? 'edge-pulse-fast' : 'edge-pulse',
        d,
        fill: 'none',
        stroke: pal.text,
        'stroke-width': '2.4',
        'stroke-linecap': 'round'
      }));
    }

    if (label && lx != null && ly != null) {
      let approxW = 14;
      for (const ch of String(label)) approxW += ch.charCodeAt(0) > 127 ? 11.2 : 6.4;
      approxW = Math.min(340, Math.max(44, Math.round(approxW)));
      g.append(svgEl('rect', {
        x: lx - approxW / 2,
        y: ly - 10.5,
        width: approxW,
        height: 18,
        rx: 5,
        fill: '#080C14',
        'fill-opacity': '0.92',
        stroke: pal.soft,
        'stroke-width': '0.9'
      }));
      g.append(svgEl('text', {
        x: lx,
        y: ly + 2.5,
        'text-anchor': 'middle',
        fill: pal.text,
        'font-family': 'JetBrains Mono, HarmonyOS Sans SC, Microsoft YaHei, monospace',
        'font-size': '10.4',
        'font-weight': '600'
      }, [label]));
    }

    return g;
  }

  function wireInteractiveGraph(svg, inspectorEl, defaultHint) {
    if (!svg) return;
    const nodes = Array.from(svg.querySelectorAll('.svg-node'));
    const edges = Array.from(svg.querySelectorAll('.svg-edge'));

    nodes.forEach(node => {
      const nid = node.dataset.nodeId;
      node.addEventListener('pointerenter', () => {
        svg.classList.add('has-hover');
        const relatedNodes = new Set([nid]);
        const protocols = [];
        edges.forEach(edge => {
          const hit = edge.dataset.source === nid || edge.dataset.target === nid;
          edge.classList.toggle('is-related', hit);
          if (hit) {
            relatedNodes.add(edge.dataset.source);
            relatedNodes.add(edge.dataset.target);
            if (edge.dataset.protocol) protocols.push(edge.dataset.protocol);
          }
        });
        nodes.forEach(n => {
          n.classList.toggle('is-related', relatedNodes.has(n.dataset.nodeId));
          n.classList.toggle('is-highlighted', n === node);
        });
        if (inspectorEl) {
          inspectorEl.classList.add('is-active');
          const protoStr = protocols.length ? ` ⇄ ${protocols.slice(0, 2).join(' / ')}` : '';
          inspectorEl.textContent = `${node.dataset.info || nid}${protoStr}`;
        }
      });

      node.addEventListener('pointerleave', () => {
        svg.classList.remove('has-hover');
        nodes.forEach(n => n.classList.remove('is-related', 'is-highlighted'));
        edges.forEach(e => e.classList.remove('is-related'));
        if (inspectorEl) {
          inspectorEl.classList.remove('is-active');
          inspectorEl.textContent = defaultHint;
        }
      });
    });
  }

  function buildStageShell(stageEl, title, hint, badges = []) {
    const inspector = el('div', { className: 'stage-inspector', text: hint });
    const top = el('div', { className: 'stage-hud-top' }, [
      el('div', { className: 'stage-hud-title' }, [
        el('span', { className: 'stage-hud-dot' }),
        el('span', { text: title })
      ]),
      inspector
    ]);
    const wrap = el('div', { className: 'diagram-svg-wrap' });
    const foot = el('div', { className: 'stage-footer-strip' }, badges.map(b =>
      el('span', { className: `stage-badge stage-badge-${b.tone || 'slate'}`, text: b.text })
    ));
    stageEl.replaceChildren(top, wrap, foot);
    return { wrap, inspector, top, foot };
  }

  /* ==========================================================================
     4. Slide-by-Slide Bespoke SVG Visual Stages (from PRESENTATION_DIAGRAMS)
     ========================================================================== */

  /* --- Slide 1: Capability Map (Spatial Hub around BearPi-Car) --- */
  function renderSlide1CapabilityMap(stageEl, spec) {
    if (!spec) return;
    const defaultHint = '悬停节点查看源码入口与链路协议';
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `CAPABILITY TOPOLOGY // ${spec.title}`,
      defaultHint,
      [
        { tone: 'cyan', text: '无必需云端服务 · 本地闭环链路' },
        { tone: 'amber', text: '标定开环执行 · 非实时SLAM雷达' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 920 560' });
    svg.append(createDiagramDefs('s1'));

    /* Subtle orbital rings & BearPi-Car core chassis emblem */
    const cx = 460, cy = 280;
    [195, 138, 86].forEach((r, idx) => {
      svg.append(svgEl('circle', {
        cx, cy, r,
        fill: 'none',
        stroke: idx === 1 ? 'rgba(34,211,238,0.20)' : 'rgba(148,163,184,0.10)',
        'stroke-dasharray': idx === 0 ? '4 8' : idx === 1 ? '10 6' : 'none',
        'stroke-width': '1.2'
      }));
    });

    /* Central BearPi-Car Chassis Emblem */
    const hub = svgEl('g', {}, [
      svgEl('rect', {
        x: cx - 72, y: cy - 52, width: 144, height: 104, rx: 18,
        fill: '#0D1729', stroke: '#F59E0B', 'stroke-width': '1.8'
      }),
      /* Left & right differential wheels */
      svgEl('rect', { x: cx - 84, y: cy - 34, width: 10, height: 28, rx: 4, fill: '#F59E0B' }),
      svgEl('rect', { x: cx - 84, y: cy + 6, width: 10, height: 28, rx: 4, fill: '#F59E0B' }),
      svgEl('rect', { x: cx + 74, y: cy - 34, width: 10, height: 28, rx: 4, fill: '#F59E0B' }),
      svgEl('rect', { x: cx + 74, y: cy + 6, width: 10, height: 28, rx: 4, fill: '#F59E0B' }),
      svgEl('text', {
        x: cx, y: cy - 10, 'text-anchor': 'middle',
        fill: '#F8FAFC', 'font-size': '15', 'font-weight': '700'
      }, ['BearPi-Car']),
      svgEl('text', {
        x: cx, y: cy + 12, 'text-anchor': 'middle',
        fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5'
      }, ['Hi3861 · RTOS2']),
      svgEl('text', {
        x: cx, y: cy + 31, 'text-anchor': 'middle',
        fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10.5'
      }, ['M2左 / M1右 差速'])
    ]);

    const byId = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const pos = {
      input:      { x: 52,  y: 62,  w: 248, h: 92, tone: 'cyan',    step: 3, badge: 'ENTRY' },
      perception: { x: 620, y: 62,  w: 248, h: 92, tone: 'emerald', step: 4, badge: 'VISION' },
      plan:       { x: 620, y: 404, w: 248, h: 92, tone: 'cyan',    step: 4, badge: 'ROUTE' },
      act:        { x: 52,  y: 404, w: 248, h: 92, tone: 'amber',   step: 2, badge: 'MOTOR' }
    };

    const edgeGeom = [
      { source: 'input', target: 'act', d: 'M 176 154 L 176 404', lx: 122, ly: 280, tone: 'amber', step: 2 },
      { source: 'input', target: 'plan', d: 'M 300 120 C 430 120, 490 432, 620 432', lx: 460, ly: 178, tone: 'cyan', step: 3 },
      { source: 'perception', target: 'plan', d: 'M 744 154 L 744 404', lx: 798, ly: 280, tone: 'emerald', step: 4 },
      { source: 'plan', target: 'act', d: 'M 620 462 L 300 462', lx: 460, ly: 462, tone: 'cyan', step: 4 }
    ];

    edgeGeom.forEach(eg => {
      const specEdge = spec.edges.find(e => e.source === eg.source && e.target === eg.target);
      svg.append(drawEdgePath('s1', { ...eg, label: specEdge?.protocol || '' }));
    });

    svg.append(hub);

    Object.entries(pos).forEach(([id, p]) => {
      const n = byId[id];
      if (!n) return;
      svg.append(drawNodeCard('s1', {
        id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, step: p.step, badge: p.badge
      }));
    });

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 2: Capability Evolution (3-Lane Matrix) --- */
  function renderSlide2Evolution(stageEl, spec) {
    if (!spec) return;
    const defaultHint = spec.note;
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `EVOLUTION LANES // ${spec.title}`,
      defaultHint,
      [
        { tone: 'cyan', text: '实线：当前源码已实现' },
        { tone: 'amber', text: '空心标记：左右转学习ID默认0需配置' },
        { tone: 'slate', text: '功能依赖叙事 · 不虚构版本日期' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 980 550' });
    svg.append(createDiagramDefs('s2'));

    const laneColors = ['cyan', 'amber', 'emerald'];
    spec.lanes.forEach((lane, lIdx) => {
      const y0 = 36 + lIdx * 142;
      const tone = laneColors[lIdx];
      const pal = accentPalette(tone);
      const laneGroup = svgEl('g', { 'data-step-bind': String(lIdx + 1) });

      /* Lane container */
      laneGroup.append(svgEl('rect', {
        x: 16, y: y0, width: 948, height: 120, rx: 14,
        fill: 'rgba(13, 22, 39, 0.72)',
        stroke: 'rgba(148, 163, 184, 0.14)',
        'stroke-width': '1.2'
      }));

      /* Lane header pill (widened to fit voice_remote/voice_control.c cleanly) */
      laneGroup.append(svgEl('rect', {
        x: 28, y: y0 + 22, width: 184, height: 76, rx: 10,
        fill: 'rgba(8, 12, 20, 0.85)',
        stroke: pal.soft,
        'stroke-width': '1.4'
      }));
      laneGroup.append(svgEl('text', {
        x: 120, y: y0 + 52, 'text-anchor': 'middle',
        fill: pal.text, 'font-size': '18.5', 'font-weight': '700'
      }, [`${lane.title}主线`]));
      laneGroup.append(svgEl('text', {
        x: 120, y: y0 + 77, 'text-anchor': 'middle',
        fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '9.6'
      }, [lane.source?.file || '']));

      /* Stage nodes & connecting rails */
      lane.stages.forEach((stText, sIdx) => {
        const sx = 238 + sIdx * 242;
        const sy = y0 + 22;
        const sw = 212;
        const sh = 76;

        if (sIdx > 0) {
          const xPrev = sx - 30;
          laneGroup.append(drawEdgePath('s2', {
            source: `${lane.id}-${sIdx - 1}`,
            target: `${lane.id}-${sIdx}`,
            d: `M ${xPrev} ${y0 + 60} L ${sx - 2} ${y0 + 60}`,
            tone,
            pulse: true
          }));
        }

        const isPartial = lane.id === 'voice' && sIdx === 2;
        const card = drawNodeCard('s2', {
          id: `${lane.id}-${sIdx}`,
          x: sx, y: sy, w: sw, h: sh,
          title: stText,
          subtitle: isPartial ? '前后默认启用 · 左右ID待配' : `STAGE 0${sIdx + 1} · 源码就绪`,
          tone,
          badge: `S${sIdx + 1}`,
          dashed: false
        });

        /* Status dot (solid vs hollow for pending config) */
        card.append(svgEl('circle', {
          cx: sx + sw - 16, cy: sy + sh - 16, r: 4.5,
          fill: isPartial ? 'none' : pal.stroke,
          stroke: pal.stroke,
          'stroke-width': '1.8'
        }));

        laneGroup.append(card);
      });

      svg.append(laneGroup);
    });

    /* Step 4: Cross-cutting Engineering Constraints Bar */
    const tensionGroup = svgEl('g', { 'data-step-bind': '4' });
    tensionGroup.append(svgEl('rect', {
      x: 16, y: 468, width: 948, height: 68, rx: 12,
      fill: 'rgba(245, 158, 11, 0.09)',
      stroke: 'rgba(245, 158, 11, 0.36)',
      'stroke-width': '1.4'
    }));
    const constraints = [
      ['01 控制权收敛', 'Web / 手持 HTTP 会话 vs USB 串口直通'],
      ['02 失联安全停车', '600ms 会话检查 + 700ms 电机看门狗'],
      ['03 空间尺度换算', '间隙输入 / 5cm ArUco 标定 → 动作时长']
    ];
    constraints.forEach(([head, desc], idx) => {
      const cx = 42 + idx * 312;
      tensionGroup.append(svgEl('text', {
        x: cx, y: 495, fill: '#FBBF24', 'font-size': '13.5', 'font-weight': '700'
      }, [head]));
      tensionGroup.append(svgEl('text', {
        x: cx, y: 518, fill: '#CBD5E1', 'font-size': '12'
      }, [desc]));
    });
    svg.append(tensionGroup);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 3: System Architecture (3-Swimlane Full Topology) --- */
  function renderSlide3SystemArch(stageEl, spec) {
    if (!spec) return;
    const defaultHint = '悬停任一模块高亮上下游协议与源文件';
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `3-SWIMLANE TOPOLOGY // ${spec.title}`,
      defaultHint,
      spec.boundaries.map((b, idx) => ({
        tone: idx === 1 ? 'amber' : idx === 0 ? 'emerald' : 'cyan',
        text: b
      }))
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1080 560' });
    svg.append(createDiagramDefs('s3'));

    /* 3 Vertical Swimlanes with wide clean corridors for protocol pills */
    const lanes = [
      { x: 12,  w: 264, title: '手持与移动触控端', sub: 'Web / SEN0539 / Hi3861', color: '#22D3EE' },
      { x: 356, w: 292, title: '车端核心 (BearPi-Car AP)', sub: '192.168.4.1:80 · OpenHarmony', color: '#F59E0B' },
      { x: 734, w: 334, title: '电脑上位机与感知规划', sub: '127.0.0.1:8766 · 无必需云端', color: '#10B981' }
    ];

    lanes.forEach(l => {
      svg.append(svgEl('rect', {
        x: l.x, y: 12, width: l.w, height: 536, rx: 16,
        fill: 'rgba(11, 18, 34, 0.66)',
        stroke: 'rgba(148, 163, 184, 0.14)',
        'stroke-width': '1.2'
      }));
      svg.append(svgEl('text', {
        x: l.x + 16, y: 38, fill: l.color, 'font-size': '13.5', 'font-weight': '700'
      }, [l.title]));
      svg.append(svgEl('text', {
        x: l.x + 16, y: 56, fill: '#64748B', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10.6'
      }, [l.sub]));
    });

    const nodeMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const layout = {
      web:       { x: 26,  y: 80,  w: 236, h: 80, tone: 'cyan',    step: 1, badge: 'WEB' },
      asr:       { x: 26,  y: 214, w: 236, h: 80, tone: 'cyan',    step: 2, badge: 'I²C 0x64' },
      remote:    { x: 26,  y: 348, w: 236, h: 84, tone: 'cyan',    step: 2, badge: 'HANDHELD' },

      http:      { x: 370, y: 96,  w: 264, h: 84, tone: 'amber',   step: 1, badge: 'HTTP :80' },
      mailbox:   { x: 370, y: 242, w: 264, h: 84, tone: 'amber',   step: 1, badge: 'TTL 2s' },
      motor:     { x: 370, y: 404, w: 264, h: 86, tone: 'amber',   step: 1, badge: 'PWM' },

      gateway:   { x: 748, y: 80,  w: 306, h: 78, tone: 'emerald', step: 3, badge: ':8766' },
      scene:     { x: 748, y: 194, w: 306, h: 78, tone: 'emerald', step: 3, badge: '3D + A*' },
      dashboard: { x: 748, y: 308, w: 306, h: 78, tone: 'cyan',    step: 3, badge: 'VIEWER' },
      desktop:   { x: 748, y: 422, w: 306, h: 78, tone: 'slate',   step: 3, badge: 'USB 115200' }
    };

    const edges = [
      { source: 'web', target: 'http', d: 'M 262 122 L 370 122', lx: 316, ly: 98, label: 'POST /control', tone: 'cyan', step: 1 },
      { source: 'asr', target: 'remote', d: 'M 144 294 L 144 348', lx: 144, ly: 321, label: 'I²C 0x02 ID', tone: 'cyan', step: 2 },
      { source: 'remote', target: 'http', d: 'M 262 370 C 316 370, 316 156, 370 156', lx: 316, ly: 214, label: '直控 /control', tone: 'cyan', step: 2 },
      { source: 'remote', target: 'mailbox', d: 'M 262 398 C 316 398, 316 284, 370 284', lx: 316, ly: 344, label: '/voice/command', tone: 'amber', step: 2 },
      { source: 'http', target: 'motor', d: 'M 398 180 L 398 404', lx: 438, ly: 368, label: 'CarSetWheels', tone: 'amber', step: 1 },
      { source: 'mailbox', target: 'gateway', d: 'M 634 276 C 691 276, 691 138, 748 138', lx: 691, ly: 220, label: 'GET /tasks/next', tone: 'amber', step: 3 },
      { source: 'gateway', target: 'http', d: 'M 748 106 L 634 106', lx: 691, ly: 84, label: 'arm/drive/stop', tone: 'emerald', step: 3 },
      { source: 'gateway', target: 'scene', d: 'M 901 158 L 901 194', lx: 966, ly: 176, label: '意图→规划', tone: 'emerald', step: 3 },
      { source: 'scene', target: 'dashboard', d: 'M 901 272 L 901 308', lx: 966, ly: 290, label: '同源模型/路线', tone: 'cyan', step: 3 },
      { source: 'desktop', target: 'motor', d: 'M 748 462 L 634 462', lx: 691, ly: 438, label: 'AT+JOY/CAR', tone: 'slate', dashed: true, step: 3 }
    ];

    edges.forEach(e => {
      const rawEdge = spec.edges.find(re => re.source === e.source && re.target === e.target);
      const EdgeNode = drawEdgePath('s3', e);
      if (rawEdge) EdgeNode.dataset.protocol = rawEdge.protocol;
      svg.append(EdgeNode);
    });

    Object.entries(layout).forEach(([id, p]) => {
      const n = nodeMap[id];
      if (!n) return;
      svg.append(drawNodeCard('s3', {
        id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, step: p.step, badge: p.badge
      }));
    });

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 4: Firmware Control (Session Loop + Pinout + Dual Timers) --- */
  function renderSlide4Firmware(stageEl, spec) {
    if (!spec) return;
    const defaultHint = spec.caveat;
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `FIRMWARE CONVERGENCE // ${spec.title}`,
      defaultHint,
      [
        { tone: 'cyan', text: `${spec.pwm.call}` },
        { tone: 'amber', text: '40000为周期参数（非40kHz）· 100%置GPIO高' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1060 555' });
    svg.append(createDiagramDefs('s4'));

    /* Top Zone: 4-Node Session State Machine */
    svg.append(svgEl('rect', {
      x: 14, y: 10, width: 1032, height: 188, rx: 14,
      fill: 'rgba(11, 18, 34, 0.68)', stroke: 'rgba(148,163,184,0.14)'
    }));
    svg.append(svgEl('text', {
      x: 32, y: 34, fill: '#22D3EE', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12', 'font-weight': '700'
    }, ['HTTP CONTROL SESSION LOOP · POST /control (X-Car-Control: 1 · 无效请求返回 409)']));

    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const sPos = [
      { id: 'idle',   x: 34,  y: 62, w: 204, h: 80, tone: 'slate',   badge: 'STATE 0' },
      { id: 'armed',  x: 296, y: 62, w: 208, h: 80, tone: 'cyan',    badge: 'SESSION' },
      { id: 'drive',  x: 564, y: 62, w: 214, h: 80, tone: 'cyan',    badge: 'SEQ++' },
      { id: 'wheels', x: 836, y: 62, w: 192, h: 80, tone: 'amber',   badge: 'TB6612' }
    ];

    svg.append(drawEdgePath('s4', { source: 'idle', target: 'armed', d: 'M 238 102 L 296 102', lx: 267, ly: 49, label: 'arm', tone: 'cyan' }));
    svg.append(drawEdgePath('s4', { source: 'armed', target: 'drive', d: 'M 504 102 L 564 102', lx: 534, ly: 49, label: 'drive L R', tone: 'cyan' }));
    svg.append(drawEdgePath('s4', { source: 'drive', target: 'wheels', d: 'M 778 102 L 836 102', lx: 807, ly: 49, label: 'SetWheels', tone: 'amber' }));
    svg.append(drawEdgePath('s4', {
      source: 'drive', target: 'idle',
      d: 'M 670 142 C 670 184, 136 184, 136 142',
      lx: 410, ly: 177,
      label: 'stop / 600ms会话检查过期 / 700ms看门狗主动停',
      tone: 'amber'
    }));

    sPos.forEach(p => {
      const n = nMap[p.id];
      svg.append(drawNodeCard('s4', {
        id: p.id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, badge: p.badge
      }));
    });

    /* Bottom-Left Zone: Pinout & PWM Mapping (Steps 1, 2, 3) */
    const pinBox = svgEl('g', { 'data-step-bind': '1' });
    pinBox.append(svgEl('rect', {
      x: 14, y: 214, width: 500, height: 248, rx: 14,
      fill: 'rgba(11, 18, 34, 0.72)', stroke: 'rgba(245, 158, 11, 0.25)'
    }));
    pinBox.append(svgEl('text', {
      x: 32, y: 242, fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700'
    }, ['PINOUT & PWM MAPPING · DRI0044 / TB6612FNG']));

    spec.pinout.forEach((p, idx) => {
      const py = 258 + idx * 56;
      pinBox.append(svgEl('rect', {
        x: 32, y: py, width: 464, height: 46, rx: 9,
        fill: 'rgba(15, 23, 42, 0.9)', stroke: 'rgba(245, 158, 11, 0.32)'
      }));
      pinBox.append(svgEl('text', {
        x: 48, y: py + 28, fill: '#F8FAFC', 'font-size': '15', 'font-weight': '700'
      }, [`${p.wheel}轮 → 物理电机 ${p.motor}`]));
      pinBox.append(svgEl('text', {
        x: 480, y: py + 28, 'text-anchor': 'end',
        fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '13', 'font-weight': '600'
      }, [`DIR GPIO${p.dirGpio} · PWM${p.pwmPort} GPIO${p.pwmGpio}`]));
    });

    /* PWM Ceiling Bars */
    pinBox.append(svgEl('text', {
      x: 32, y: 388, fill: '#CBD5E1', 'font-size': '12.5'
    }, ['输入 [-30, 30]：峰值≤15保持；轮值20普通映射30% · 满幅上限：']));
    // Normal 60% bar
    pinBox.append(svgEl('rect', { x: 32, y: 402, width: 215, height: 42, rx: 8, fill: 'rgba(34,211,238,0.10)', stroke: 'rgba(34,211,238,0.35)' }));
    pinBox.append(svgEl('rect', { x: 40, y: 428, width: 199 * 0.6, height: 7, rx: 3.5, fill: '#22D3EE' }));
    pinBox.append(svgEl('text', { x: 42, y: 420, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700' }, ['普通上限 60% PWM']));
    // Fast 100% bar
    pinBox.append(svgEl('rect', { x: 281, y: 402, width: 215, height: 42, rx: 8, fill: 'rgba(245,158,11,0.12)', stroke: 'rgba(245,158,11,0.38)' }));
    pinBox.append(svgEl('rect', { x: 289, y: 428, width: 199, height: 7, rx: 3.5, fill: '#F59E0B' }));
    pinBox.append(svgEl('text', { x: 291, y: 420, fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700' }, ['急速上限 100% (GPIO高)']));
    svg.append(pinBox);

    /* Bottom-Right Zone: Independent Safety Timers (Step 4) */
    const timerBox = svgEl('g', { 'data-step-bind': '4' });
    timerBox.append(svgEl('rect', {
      x: 532, y: 214, width: 514, height: 248, rx: 14,
      fill: 'rgba(11, 18, 34, 0.72)', stroke: 'rgba(16, 185, 129, 0.28)'
    }));
    timerBox.append(svgEl('text', {
      x: 550, y: 242, fill: '#34D399', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700'
    }, ['INDEPENDENT SAFETY TIMERS · 双重超时边界区分']));

    const timers = [
      { title: '无线会话过期', val: '600 ms', ratio: 0.82, tone: '#22D3EE', sub: 'wireless.c:90 · 下一次 control 请求到达时检查' },
      { title: '电机看门狗主动停', val: '700 ms', ratio: 0.96, tone: '#F59E0B', sub: 'motor_test.c:266 · MotorTask 约 10ms 周期主动轮询' },
      { title: '正反换向保护间隔', val: '100 ms', ratio: 0.22, tone: '#10B981', sub: 'motor_test.c:282 · 换向必须先停满 100ms 防冲击' }
    ];
    timers.forEach((tm, idx) => {
      const ty = 260 + idx * 63;
      timerBox.append(svgEl('text', { x: 550, y: ty + 15, fill: '#F8FAFC', 'font-size': '14', 'font-weight': '700' }, [tm.title]));
      timerBox.append(svgEl('text', {
        x: 1026, y: ty + 15, 'text-anchor': 'end',
        fill: tm.tone, 'font-family': 'JetBrains Mono, monospace', 'font-size': '15', 'font-weight': '700'
      }, [tm.val]));
      timerBox.append(svgEl('rect', { x: 550, y: ty + 23, width: 476, height: 9, rx: 4.5, fill: 'rgba(148,163,184,0.14)' }));
      timerBox.append(svgEl('rect', { x: 550, y: ty + 23, width: Math.round(476 * tm.ratio), height: 9, rx: 4.5, fill: tm.tone }));
      timerBox.append(svgEl('text', { x: 550, y: ty + 47, fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11' }, [tm.sub]));
    });
    svg.append(timerBox);

    /* Build Pipeline Strip */
    const buildStrip = svgEl('g', {});
    buildStrip.append(svgEl('rect', {
      x: 14, y: 476, width: 1032, height: 66, rx: 12,
      fill: 'rgba(15, 23, 42, 0.80)', stroke: 'rgba(148, 163, 184, 0.16)'
    }));
    spec.buildFlow.forEach((stepText, idx) => {
      const bx = 30 + idx * 254;
      buildStrip.append(svgEl('text', {
        x: bx, y: 502, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11', 'font-weight': '700'
      }, [`BUILD 0${idx + 1}`]));
      buildStrip.append(svgEl('text', {
        x: bx, y: 524, fill: '#CBD5E1', 'font-size': '12'
      }, [stepText]));
    });
    svg.append(buildStrip);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 5: Cyber Telemetry Monitor (cockpit.gif) + Input Mixing SVG --- */
  function renderSlide5CockpitDemo(stageEl, spec) {
    if (!spec) return;
    const origImg = stageEl.querySelector('img');
    const origCaption = stageEl.querySelector('.visual-caption');
    if (!origImg || stageEl.querySelector('.cyber-monitor')) return;

    const timecodeEl = el('span', {
      className: 'cyber-spec-tag',
      id: 'cyber-timecode',
      text: 'TC 00:00:01:08 · 100ms TICK'
    });

    const monitorBar = el('div', { className: 'cyber-monitor-bar', 'aria-hidden': 'true' }, [
      el('div', { className: 'cyber-rec-group' }, [
        el('span', { className: 'cyber-rec-pill' }, [
          el('span', { className: 'cyber-rec-dot' }),
          el('span', { text: 'UI REC // WEB COCKPIT' })
        ]),
        el('span', { text: 'board_transport.js → POST /control' })
      ]),
      timecodeEl
    ]);

    const screen = el('div', { className: 'cyber-screen' }, [origImg]);
    const monitorFoot = el('div', { className: 'cyber-monitor-foot' }, [
      origCaption || el('p', { className: 'visual-caption', text: '驾驶台网页录屏 · 非车辆轨迹录像' }),
      el('span', {
        className: 'cyber-spec-tag',
        text: `${spec.asset.width}×${spec.asset.height} · ${spec.asset.frames}f · localStorage ${spec.recording.format}`
      })
    ]);

    const monitor = el('div', { className: 'cyber-monitor' }, [monitorBar, screen, monitorFoot]);

    /* Compact Input-to-Wheel Mixing Vector Diagram below Monitor */
    const mixWrap = el('div', { className: 'diagram-svg-wrap' });
    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1040 206' });
    svg.append(createDiagramDefs('s5'));

    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const inputs = [
      { id: 'web',      y: 6,   tone: 'cyan',    step: 1, proto: '100ms tick /control' },
      { id: 'joystick', y: 74,  tone: 'amber',   step: 2, proto: 'AT+JOY · 150ms刷新' },
      { id: 'route',    y: 142, tone: 'emerald', step: 2, proto: 'AT+CAR · 匹配回执' }
    ];

    inputs.forEach(inp => {
      const n = nMap[inp.id];
      svg.append(drawEdgePath('s5', {
        source: inp.id, target: 'wheels',
        d: `M 342 ${inp.y + 29} C 476 ${inp.y + 29}, 536 103, 682 103`,
        lx: 508, ly: inp.y + (inp.id === 'web' ? 35 : inp.id === 'route' ? 23 : 29),
        label: inp.proto, tone: inp.tone, step: inp.step
      }));
      svg.append(drawNodeCard('s5', {
        id: inp.id, x: 18, y: inp.y, w: 324, h: 58,
        title: n.title, subtitle: n.subtitle, file: '',
        tone: inp.tone, step: inp.step, badge: n.source?.file || ''
      }));
    });

    const wNode = nMap.wheels;
    svg.append(drawNodeCard('s5', {
      id: 'wheels', x: 682, y: 50, w: 340, h: 106,
      title: wNode.title,
      subtitle: `${wNode.subtitle} · 松手/失焦立即触发 stop`,
      file: wNode.source?.file,
      tone: 'amber', step: 3, badge: 'MIXER'
    }));

    mixWrap.append(svg);
    stageEl.replaceChildren(monitor, mixWrap);
  }

  function startMonitorClock() {
    stopMonitorClock();
    if (prefersReducedMotion()) return;
    const tcEl = document.getElementById('cyber-timecode');
    if (!tcEl) return;
    let frame = 0;
    controllers.monitorClock = window.setInterval(() => {
      frame = (frame + 1) % 17;
      const sec = String(Math.floor(Date.now() / 1000) % 60).padStart(2, '0');
      tcEl.textContent = `TC 00:00:${sec}:${String(frame).padStart(2, '0')} · 100ms TICK`;
    }, 140);
  }

  function stopMonitorClock() {
    if (controllers.monitorClock) {
      clearInterval(controllers.monitorClock);
      controllers.monitorClock = null;
    }
  }

  /* --- Slide 6: Voice State (3-Thread RTOS Swimlane + Priority Cancel) --- */
  function renderSlide6VoiceState(stageEl, spec) {
    if (!spec) return;
    const defaultHint = spec.caveat;
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `RTOS 3-THREAD VOICE // ${spec.title}`,
      defaultHint,
      [
        { tone: 'cyan', text: `I²C1 ${spec.registers.address7bit} (SDK ${spec.registers.sdkAddress}) · REG ${spec.registers.command}读ID / ${spec.registers.reply}应答` },
        { tone: 'amber', text: 'VOICE_LEFT/RIGHT_ID 默认0未启用 · 转向轮值18' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1060 555' });
    svg.append(createDiagramDefs('s6'));

    /* 3 Horizontal Thread Swimlanes */
    const bands = [
      { y: 12,  h: 136, label: 'THREAD 01 · VoiceReader (采集与去重)', color: '#22D3EE' },
      { y: 162, h: 136, label: 'THREAD 02 · VoiceLocal (基础动作本地直控)', color: '#10B981' },
      { y: 312, h: 136, label: 'THREAD 03 · VoiceRemote (Wi-Fi与队列上报)', color: '#F59E0B' }
    ];
    bands.forEach(b => {
      svg.append(svgEl('rect', {
        x: 14, y: b.y, width: 1032, height: b.h, rx: 14,
        fill: 'rgba(11, 18, 34, 0.68)', stroke: 'rgba(148,163,184,0.14)'
      }));
      svg.append(svgEl('text', {
        x: 30, y: b.y + 24, fill: b.color, 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5', 'font-weight': '700'
      }, [b.label]));
    });

    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const pos = {
      reader:   { x: 34,  y: 42,  w: 266, h: 90, tone: 'cyan',    step: 1, badge: '100ms I²C' },
      baseline: { x: 382, y: 42,  w: 280, h: 90, tone: 'cyan',    step: 2, badge: 'DEDUP' },
      local:    { x: 382, y: 192, w: 280, h: 90, tone: 'emerald', step: 3, badge: '500/300ms' },
      queue:    { x: 86,  y: 342, w: 256, h: 90, tone: 'amber',   step: 2, badge: '8项/500ms' },
      remote:   { x: 416, y: 342, w: 246, h: 90, tone: 'amber',   step: 2, badge: 'BSSID/DHCP' },
      http:     { x: 786, y: 192, w: 244, h: 240, tone: 'cyan',   step: 3, badge: '180ms BOUND' }
    };

    const edges = [
      { source: 'reader', target: 'baseline', d: 'M 300 87 L 382 87', lx: 341, ly: 66, label: '100ms读ID', tone: 'cyan', step: 1 },
      { source: 'baseline', target: 'local', d: 'M 492 132 L 492 192', lx: 444, ly: 162, label: '22/23前后', tone: 'emerald', step: 3 },
      { source: 'baseline', target: 'local', d: 'M 580 132 L 580 192', lx: 632, ly: 162, label: '24取消本地', tone: 'amber', step: 4 },
      { source: 'baseline', target: 'queue', d: 'M 412 132 C 365 215, 345 305, 294 342', lx: 332, ly: 294, label: '扩展ID / 24停车', tone: 'amber', step: 4 },
      { source: 'queue', target: 'remote', d: 'M 342 387 L 416 387', lx: 379, ly: 363, label: '在线未超时', tone: 'amber', step: 2 },
      { source: 'local', target: 'http', d: 'M 662 237 L 786 237', lx: 724, ly: 215, label: 'POST /control', tone: 'emerald', step: 3 },
      { source: 'remote', target: 'http', d: 'M 662 387 L 786 387', lx: 724, ly: 365, label: '/voice/command', tone: 'amber', step: 4 }
    ];

    edges.forEach(e => svg.append(drawEdgePath('s6', e)));
    Object.entries(pos).forEach(([id, p]) => {
      const n = nMap[id];
      svg.append(drawNodeCard('s6', {
        id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, step: p.step, badge: p.badge
      }));
    });

    /* Extra HTTP details inside tall HTTP card */
    svg.append(svgEl('text', {
      x: 794, y: 278, fill: '#94A3B8', 'font-size': '11.8'
    }, ['· 连接/发送/接收共180ms']));
    svg.append(svgEl('text', {
      x: 794, y: 300, fill: '#94A3B8', 'font-size': '11.8'
    }, ['· 单次尝试，超时不重发']));
    svg.append(svgEl('text', {
      x: 794, y: 322, fill: '#67E8F9', 'font-size': '11.8'
    }, ['· 仍需连车端热点 AP']));

    /* Bottom Module Index Strip */
    const modGroup = svgEl('g', {});
    spec.modules.forEach((m, idx) => {
      const mx = 14 + idx * 174;
      modGroup.append(svgEl('rect', {
        x: mx, y: 466, width: 162, height: 74, rx: 10,
        fill: 'rgba(15, 23, 42, 0.82)', stroke: 'rgba(148,163,184,0.16)'
      }));
      modGroup.append(svgEl('text', {
        x: mx + 14, y: 494, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700'
      }, [m.file]));
      modGroup.append(svgEl('text', {
        x: mx + 14, y: 518, fill: '#CBD5E1', 'font-size': '12'
      }, [m.role]));
    });
    svg.append(modGroup);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 7: Voice Pipeline (Task Chain + Monitor Bypass + Command Map) --- */
  function renderSlide7VoicePipeline(stageEl, spec) {
    if (!spec) return;
    const defaultHint = spec.monitor.reportMs;
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `EXTENDED VOICE PIPELINE // ${spec.title}`,
      defaultHint,
      spec.knownGaps.map(g => ({ tone: 'amber', text: `已知缺口：${g}` }))
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1060 545' });
    svg.append(createDiagramDefs('s7'));

    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const pos = {
      id:      { x: 18,  y: 36,  w: 214, h: 84, tone: 'cyan',    step: 1, badge: 'ASR ID' },
      mailbox: { x: 288, y: 36,  w: 218, h: 84, tone: 'amber',   step: 2, badge: '4项 / 2s' },
      map:     { x: 562, y: 36,  w: 218, h: 84, tone: 'cyan',    step: 3, badge: 'voice_map' },
      execute: { x: 836, y: 36,  w: 206, h: 84, tone: 'emerald', step: 1, badge: 'EXECUTOR' },
      monitor: { x: 392, y: 162, w: 318, h: 78, tone: 'cyan',    step: 4, badge: 'BYPASS :8770' }
    };

    svg.append(drawEdgePath('s7', { source: 'id', target: 'mailbox', d: 'M 232 78 L 288 78', lx: 260, ly: 20, label: 'POST /voice/command', tone: 'amber', step: 1 }));
    svg.append(drawEdgePath('s7', { source: 'mailbox', target: 'map', d: 'M 506 78 L 562 78', lx: 534, ly: 20, label: 'GET /tasks/next', tone: 'cyan', step: 2 }));
    svg.append(drawEdgePath('s7', { source: 'map', target: 'execute', d: 'M 780 78 L 836 78', lx: 808, ly: 20, label: '9类意图映射', tone: 'emerald', step: 3 }));
    svg.append(drawEdgePath('s7', {
      source: 'id', target: 'monitor',
      d: 'M 125 120 C 125 201, 280 201, 392 201',
      lx: 248, ly: 184, label: 'USB串口 115200 日志', tone: 'slate', dashed: true, step: 4
    }));
    svg.append(drawEdgePath('s7', {
      source: 'execute', target: 'monitor',
      d: 'M 939 120 C 939 201, 810 201, 710 201',
      lx: 840, ly: 184, label: '网关状态查询', tone: 'cyan', dashed: true, step: 4
    }));

    Object.entries(pos).forEach(([id, p]) => {
      const n = nMap[id];
      svg.append(drawNodeCard('s7', {
        id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, step: p.step, badge: p.badge
      }));
    });

    /* Real voice_map.json Command Grid */
    const tableGroup = svgEl('g', { 'data-step-bind': '3' });
    tableGroup.append(svgEl('rect', {
      x: 18, y: 256, width: 1024, height: 274, rx: 14,
      fill: 'rgba(11, 18, 34, 0.76)', stroke: 'rgba(34, 211, 238, 0.22)'
    }));
    tableGroup.append(svgEl('text', {
      x: 38, y: 284, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700'
    }, ['VOICE_MAP.JSON 真实配置表（学习ID为配置项，非模块固定词表；未知映射返回 422）']));

    const cmdEntries = [
      ['ID 22', 'forward · 500ms', 'cyan'],
      ['ID 23', 'backward · 500ms', 'cyan'],
      ['ID 24', 'stop · 优先清队停车', 'emerald'],
      ['ID 5 / 6', 'turn · +30° / -30°', 'cyan'],
      ['ID 7', 'target · blue_cup', 'emerald'],
      ['ID 8', 'target · figurine*', 'amber'],
      ['ID 9', 'home · 返程检查', 'cyan'],
      ['ID 10', 'macro · 90°→400ms→stop*', 'amber'],
      ['ID 11 / 12', 'fast* / level +5', 'amber']
    ];

    cmdEntries.forEach(([cid, desc, tone], idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = 38 + col * 332;
      const cy = 302 + row * 72;
      const pal = accentPalette(tone);

      tableGroup.append(svgEl('rect', {
        x: cx, y: cy, width: 316, height: 58, rx: 10,
        fill: 'rgba(15, 23, 42, 0.88)', stroke: pal.soft
      }));
      tableGroup.append(svgEl('text', {
        x: cx + 14, y: cy + 24, fill: pal.text, 'font-family': 'JetBrains Mono, monospace', 'font-size': '12.5', 'font-weight': '700'
      }, [cid]));
      tableGroup.append(svgEl('text', {
        x: cx + 14, y: cy + 44, fill: '#E2E8F0', 'font-family': 'JetBrains Mono, HarmonyOS Sans SC, monospace', 'font-size': '12.5'
      }, [desc]));
    });
    svg.append(tableGroup);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 8: 3D Reconstruction & Semantic Dual-Stream DAG --- */
  function renderSlide8Reconstruction(stageEl, spec) {
    if (!spec) return;
    const cfg = spec.configurations;
    const defaultHint = spec.note;
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `GEOMETRY × SEMANTIC DAG // ${spec.title}`,
      defaultHint,
      [
        { tone: 'cyan', text: `Brush 配置上限：max-res ${cfg.maxResolution} · max-splats ${cfg.maxSplats} · ${cfg.brushGatewaySteps}/${cfg.brushStandaloneSteps} steps` },
        { tone: 'amber', text: '外壳与GS轮廓仅改善展示 · 不放宽导航通路检查' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1080 550' });
    svg.append(createDiagramDefs('s8'));

    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    const pos = {
      photos:    { x: 18,  y: 216, w: 198, h: 96, tone: 'cyan',    step: 1, badge: 'RGB INPUT' },
      sfm:       { x: 262, y: 74,  w: 226, h: 94, tone: 'cyan',    step: 1, badge: 'GEOMETRY' },
      mask:      { x: 262, y: 362, w: 226, h: 94, tone: 'emerald', step: 3, badge: 'SEMANTIC' },
      gs:        { x: 544, y: 32,  w: 224, h: 88, tone: 'amber',   step: 2, badge: '3DGS PLY' },
      associate: { x: 544, y: 216, w: 224, h: 96, tone: 'cyan',    step: 4, badge: '≥3 TRACKS' },
      hull:      { x: 544, y: 422, w: 224, h: 90, tone: 'slate',   step: 4, badge: 'DISPLAY', dashed: true },
      outline:   { x: 844, y: 74,  w: 220, h: 92, tone: 'amber',   step: 2, badge: 'DISPLAY', dashed: true },
      targets:   { x: 844, y: 216, w: 220, h: 98, tone: 'emerald', step: 4, badge: 'VERIFIED 3D' }
    };

    const edges = [
      { source: 'photos', target: 'sfm', d: 'M 216 246 C 242 246, 236 121, 262 121', lx: 228, ly: 158, label: 'RGB照片', tone: 'cyan', step: 1 },
      { source: 'photos', target: 'mask', d: 'M 216 282 C 242 282, 236 409, 262 409', lx: 228, ly: 368, label: '图像', tone: 'emerald', step: 3 },
      { source: 'sfm', target: 'gs', d: 'M 488 98 C 516 98, 516 76, 544 76', lx: 514, ly: 18, label: '注册相机', tone: 'amber', step: 2 },
      { source: 'sfm', target: 'associate', d: 'M 488 138 C 518 138, 514 246, 544 246', lx: 516, ly: 188, label: '3D轨迹', tone: 'cyan', step: 4 },
      { source: 'mask', target: 'associate', d: 'M 488 392 C 518 392, 514 284, 544 284', lx: 516, ly: 342, label: '实例掩码', tone: 'emerald', step: 4 },
      { source: 'associate', target: 'targets', d: 'M 768 264 L 844 264', lx: 806, ly: 202, label: '多视角一致', tone: 'emerald', step: 4 },
      { source: 'gs', target: 'outline', d: 'M 768 76 C 806 76, 806 108, 844 108', lx: 806, ly: 58, label: 'GS中心', tone: 'amber', dashed: true, step: 2 },
      { source: 'mask', target: 'outline', d: 'M 488 409 C 782 409, 800 142, 844 142', lx: 794, ly: 176, label: '掩码筛选', tone: 'slate', dashed: true, step: 3 },
      { source: 'sfm', target: 'hull', d: 'M 462 168 C 462 320, 512 450, 544 450', lx: 492, ly: 392, label: '位姿', tone: 'slate', dashed: true, step: 4 },
      { source: 'mask', target: 'hull', d: 'M 488 432 C 516 432, 516 478, 544 478', lx: 514, ly: 500, label: '体素求交', tone: 'slate', dashed: true, step: 4 }
    ];

    edges.forEach(e => svg.append(drawEdgePath('s8', e)));
    Object.entries(pos).forEach(([id, p]) => {
      const n = nMap[id];
      svg.append(drawNodeCard('s8', {
        id, x: p.x, y: p.y, w: p.w, h: p.h,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: p.tone, step: p.step, badge: p.badge, dashed: p.dashed
      }));
    });

    /* Right-bottom Threshold Legend Box */
    const legend = svgEl('g', { 'data-step-bind': '4' }, [
      svgEl('rect', {
        x: 834, y: 356, width: 228, height: 156, rx: 12,
        fill: 'rgba(15, 23, 42, 0.85)', stroke: 'rgba(16, 185, 129, 0.30)'
      }),
      svgEl('text', {
        x: 850, y: 382, fill: '#34D399', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5', 'font-weight': '700'
      }, ['FILTER THRESHOLDS']),
      svgEl('text', { x: 850, y: 408, fill: '#CBD5E1', 'font-size': '12' }, [`· 共享轨迹 ≥ ${cfg.sharedTracksMinimum} 条 (占比≥25%)`]),
      svgEl('text', { x: 850, y: 432, fill: '#CBD5E1', 'font-size': '12' }, ['· 互为最佳匹配 / 拒绝重叠歧义']),
      svgEl('text', { x: 850, y: 456, fill: '#CBD5E1', 'font-size': '12' }, ['· 目标 ≥ 2 视角 / ≥ 6 可靠点']),
      svgEl('text', { x: 850, y: 480, fill: '#94A3B8', 'font-size': '11.5' }, [`· 外壳膨胀 ${cfg.visualHullDilationPx}px · 仅展示用途`])
    ]);
    svg.append(legend);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 9: 2.5D Tactical Spatial Navigation Visualizer (Blue Cup Case) --- */
  function renderSlide9NavigationDemo(stageEl, spec) {
    if (!spec) return;
    const pts = spec.topView.points; // start [0,0], front [11.518,0], stop [36.215,6.609], target [47.199,8.614]
    const raw = spec.rawScene;

    const replayBtn = el('button', {
      type: 'button',
      className: 'nav-replay-btn',
      text: '↻ 重播推演'
    });
    const statusReadout = el('span', {
      className: 'stage-inspector',
      text: `θ = +${raw.turn_deg.toFixed(4)}° · d = ${raw.distance_cm.toFixed(4)} cm · 间隙输入 ${raw.measured_gap_cm} cm`
    });
    const topBar = el('div', { className: 'stage-hud-top' }, [
      el('div', { className: 'stage-hud-title' }, [
        el('span', { className: 'stage-hud-dot' }),
        el('span', { text: '2.5D CALIBRATED TOP-VIEW // 真实蓝杯投影 (cm)' })
      ]),
      el('div', { className: 'nav-controls' }, [statusReadout, replayBtn])
    ]);

    const wrap = el('div', { className: 'diagram-svg-wrap' });
    const foot = el('div', { className: 'stage-footer-strip' }, [
      el('span', { className: 'stage-badge stage-badge-cyan', text: 't直行=d/v · t转向=|θ|/ω · scene_id/revision/motion_epoch门禁' }),
      el('span', { className: 'stage-badge stage-badge-emerald', text: 'return_navigation.py：矩形车逆序倒车扫掠（暂借前进速度估算）' }),
      el('span', { className: 'stage-badge stage-badge-amber', text: '预计位姿开环 · 不伪造桌面物理边界或2D物体3D位置' })
    ]);
    stageEl.replaceChildren(topBar, wrap, foot);

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1080 545' });
    svg.append(createDiagramDefs('s9'));

    /* Left Tactical Coordinate Plane (x: 16..732, y: 12..394)
       Mapping cm -> SVG px:
       X_cm in [-6, 55] -> px, Y_cm in [-8, 16] -> py (Y_cm positive is LEFT = upward on top-view!) */
    const mapX = (cmX) => 112 + cmX * 10.4;
    const mapY = (cmY) => 272 - cmY * 12.2;

    svg.append(svgEl('rect', {
      x: 16, y: 12, width: 720, height: 382, rx: 16,
      fill: 'rgba(7, 12, 22, 0.90)', stroke: 'rgba(34, 211, 238, 0.28)', 'stroke-width': '1.4'
    }));

    /* Subtle 2.5D Radar Rings & 5cm Coordinate Grid */
    const sx0 = mapX(0), sy0 = mapY(0);
    for (let gx = -5; gx <= 55; gx += 5) {
      const px = mapX(gx);
      if (px < 24 || px > 728) continue;
      svg.append(svgEl('line', {
        x1: px, y1: 24, x2: px, y2: 382,
        stroke: gx % 10 === 0 ? 'rgba(34,211,238,0.12)' : 'rgba(148,163,184,0.05)',
        'stroke-width': '1'
      }));
      if (gx >= 0 && gx % 10 === 0) {
        svg.append(svgEl('text', {
          x: px, y: 376, 'text-anchor': 'middle',
          fill: '#64748B', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10'
        }, [`${gx}cm`]));
      }
    }
    for (let gy = -5; gy <= 15; gy += 5) {
      const py = mapY(gy);
      if (py < 24 || py > 382) continue;
      svg.append(svgEl('line', {
        x1: 24, y1: py, x2: 728, y2: py,
        stroke: gy === 0 ? 'rgba(34,211,238,0.22)' : 'rgba(148,163,184,0.06)',
        'stroke-width': '1'
      }));
      if (gy % 5 === 0) {
        svg.append(svgEl('text', {
          x: 34, y: py - 4,
          fill: '#64748B', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10'
        }, [`Y=${gy}`]));
      }
    }

    [10, 20, 30, 40, 50].forEach(rCm => {
      svg.append(svgEl('ellipse', {
        cx: sx0, cy: sy0, rx: rCm * 10.4, ry: rCm * 12.2,
        fill: 'none', stroke: 'rgba(34, 211, 238, 0.08)', 'stroke-dasharray': '3 6'
      }));
    });

    svg.append(svgEl('text', {
      x: 34, y: 38, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5', 'font-weight': '700'
    }, ['TOP-VIEW PROJECTION · 原点=start(0,0) · +X=初始车头 · +Y=左侧 (cm_per_scene_unit=5.1641)']));

    const pStart = [mapX(pts.start[0]), mapY(pts.start[1])];
    const pFront = [mapX(pts.front[0]), mapY(pts.front[1])];
    const pStop = [mapX(pts.stop[0]), mapY(pts.stop[1])];
    const pTarget = [mapX(pts.target[0]), mapY(pts.target[1])];
    /* Also compute baselineScene stop (stand_off_cm = +10cm -> 23.8129cm along route) */
    const routeRatioBase = spec.baselineScene.distance_cm / raw.distance_cm;
    const pBaseStop = [
      pStart[0] + (pStop[0] - pStart[0]) * routeRatioBase,
      pStart[1] + (pStop[1] - pStart[1]) * routeRatioBase
    ];

    /* 1. Initial Heading Vector (start -> front) */
    svg.append(svgEl('line', {
      x1: pStart[0], y1: pStart[1], x2: pFront[0] + 160, y2: pFront[1],
      stroke: 'rgba(148, 163, 184, 0.35)', 'stroke-width': '1.5', 'stroke-dasharray': '6 5'
    }));
    svg.append(svgEl('line', {
      x1: pStart[0], y1: pStart[1], x2: pFront[0], y2: pFront[1],
      stroke: '#94A3B8', 'stroke-width': '2.4', 'marker-end': 'url(#s9-arr-slate)'
    }));
    svg.append(svgEl('circle', { cx: pFront[0], cy: pFront[1], r: 4, fill: '#CBD5E1' }));
    svg.append(svgEl('text', {
      x: pFront[0], y: pFront[1] + 20, 'text-anchor': 'middle',
      fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10.8'
    }, ['front (11.52, 0)']));

    /* 2. Turn Angle Arc (+10.3423 deg left) */
    const arcR = 96;
    const routeAngleScreen = Math.atan2(pStop[1] - pStart[1], pStop[0] - pStart[0]);
    const arcEndX = pStart[0] + Math.cos(routeAngleScreen) * arcR;
    const arcEndY = pStart[1] + Math.sin(routeAngleScreen) * arcR;
    svg.append(svgEl('path', {
      d: `M ${pStart[0] + arcR} ${pStart[1]} A ${arcR} ${arcR} 0 0 0 ${arcEndX} ${arcEndY}`,
      fill: 'none', stroke: '#F59E0B', 'stroke-width': '2.2'
    }));
    svg.append(svgEl('text', {
      x: pStart[0] + arcR + 12, y: pStart[1] - 10,
      fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12', 'font-weight': '700'
    }, ['左转 +10.3423°']));

    /* 3. Planned Route Track (start -> stop -> target) */
    svg.append(svgEl('line', {
      x1: pStop[0], y1: pStop[1], x2: pTarget[0], y2: pTarget[1],
      stroke: 'rgba(34, 211, 238, 0.35)', 'stroke-width': '1.6', 'stroke-dasharray': '4 4'
    }));

    svg.append(svgEl('line', {
      x1: pStart[0], y1: pStart[1], x2: pStop[0], y2: pStop[1],
      stroke: 'rgba(34, 211, 238, 0.25)', 'stroke-width': '6', 'stroke-linecap': 'round'
    }));

    const activeRouteLine = svgEl('line', {
      x1: pStart[0], y1: pStart[1], x2: pStop[0], y2: pStop[1],
      stroke: '#22D3EE', 'stroke-width': '2.8', 'stroke-linecap': 'round',
      'marker-end': 'url(#s9-arr-cyan)'
    });
    svg.append(activeRouteLine);

    /* Baseline stand_off +10cm marker vs push_cm +3cm stop marker */
    svg.append(svgEl('circle', {
      cx: pBaseStop[0], cy: pBaseStop[1], r: 4.5,
      fill: '#080C14', stroke: '#94A3B8', 'stroke-width': '1.8'
    }));
    svg.append(svgEl('text', {
      x: pBaseStop[0] - 28, y: pBaseStop[1] - 18, 'text-anchor': 'middle',
      fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10.2'
    }, ['stand_off 10cm (23.81cm)']));

    /* Blue Cup Semantic Target Marker */
    const targetGroup = svgEl('g', {}, [
      svgEl('circle', { cx: pTarget[0], cy: pTarget[1], r: 22, fill: 'rgba(34,211,238,0.12)', stroke: '#22D3EE', 'stroke-dasharray': '4 3' }),
      svgEl('circle', { cx: pTarget[0], cy: pTarget[1], r: 8, fill: '#22D3EE' }),
      svgEl('text', {
        x: pTarget[0], y: pTarget[1] - 30, 'text-anchor': 'middle',
        fill: '#67E8F9', 'font-size': '13.5', 'font-weight': '700'
      }, ['蓝杯 target']),
      svgEl('text', {
        x: pTarget[0], y: pTarget[1] + 38, 'text-anchor': 'middle',
        fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10.5'
      }, ['(47.20, 8.61) cm'])
    ]);
    svg.append(targetGroup);

    /* Arrival Stop Point + Animated Ripples */
    const ripple1 = svgEl('circle', {
      cx: pStop[0], cy: pStop[1], r: 10,
      fill: 'none', stroke: '#10B981', 'stroke-width': '2', opacity: '0.75'
    });
    const ripple2 = svgEl('circle', {
      cx: pStop[0], cy: pStop[1], r: 18,
      fill: 'none', stroke: '#22D3EE', 'stroke-width': '1.4', opacity: '0.45'
    });
    svg.append(ripple1, ripple2);
    svg.append(svgEl('circle', { cx: pStop[0], cy: pStop[1], r: 5.5, fill: '#10B981' }));
    svg.append(svgEl('text', {
      x: pStop[0] + 8, y: pStop[1] + 38, 'text-anchor': 'middle',
      fill: '#34D399', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11', 'font-weight': '700'
    }, ['stop (36.21, 6.61) · push 3cm']));

    /* Ghost Start Chassis at (0,0) */
    svg.append(svgEl('rect', {
      x: pStart[0] - 18, y: pStart[1] - 12, width: 36, height: 24, rx: 5,
      fill: 'none', stroke: 'rgba(148,163,184,0.45)', 'stroke-dasharray': '3 3'
    }));
    svg.append(svgEl('text', {
      x: pStart[0], y: pStart[1] + 30, 'text-anchor': 'middle',
      fill: '#CBD5E1', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11'
    }, ['start (0, 0)']));

    /* Animated BearPi-Car Tactical Vehicle Icon (default placed at stop for overview/print fallback!) */
    const rotDegFinal = (routeAngleScreen * 180) / Math.PI;
    const carVehicle = svgEl('g', {
      transform: `translate(${pStop[0].toFixed(1)}, ${pStop[1].toFixed(1)}) rotate(${rotDegFinal.toFixed(2)})`
    }, [
      svgEl('rect', { x: -22, y: -15, width: 44, height: 30, rx: 7, fill: '#0F172A', stroke: '#F59E0B', 'stroke-width': '2' }),
      svgEl('rect', { x: -14, y: -19, width: 12, height: 4, rx: 1.5, fill: '#F59E0B' }),
      svgEl('rect', { x: -14, y: 15, width: 12, height: 4, rx: 1.5, fill: '#F59E0B' }),
      svgEl('polygon', { points: '16,0 6,-7 6,7', fill: '#22D3EE' })
    ]);
    svg.append(carVehicle);

    /* Right Side HUD Panel (x: 752..1064): 2D Image-Only Observations & Auto-Scene Comparison */
    const sideHud = svgEl('g', {});
    sideHud.append(svgEl('rect', {
      x: 752, y: 12, width: 312, height: 382, rx: 16,
      fill: 'rgba(11, 18, 34, 0.78)', stroke: 'rgba(148, 163, 184, 0.16)'
    }));
    sideHud.append(svgEl('text', {
      x: 770, y: 38, fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5', 'font-weight': '700'
    }, ['2D OBSERVATIONS · 无3D坐标/不可达目标']));

    spec.otherObjects.forEach((obj, idx) => {
      const oy = 52 + idx * 82;
      const views = Object.keys(obj.observations).join(', ');
      sideHud.append(svgEl('rect', {
        x: 768, y: oy, width: 280, height: 70, rx: 10,
        fill: 'rgba(15, 23, 42, 0.88)', stroke: 'rgba(245, 158, 11, 0.25)'
      }));
      sideHud.append(svgEl('text', {
        x: 782, y: oy + 22, fill: '#F8FAFC', 'font-size': '13.5', 'font-weight': '700'
      }, [`${obj.name} (${obj.id})`]));
      sideHud.append(svgEl('text', {
        x: 1036, y: oy + 22, 'text-anchor': 'end',
        fill: '#94A3B8', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10'
      }, [views]));
      sideHud.append(svgEl('text', {
        x: 782, y: oy + 45, fill: '#CBD5E1', 'font-size': '11.2'
      }, [obj.unavailable_reason.slice(0, 21)]));
      if (obj.unavailable_reason.length > 21) {
        sideHud.append(svgEl('text', {
          x: 782, y: oy + 61, fill: '#94A3B8', 'font-size': '10.8'
        }, [obj.unavailable_reason.slice(21)]));
      }
    });

    /* ArUco 50mm & Contact Comparison Note inside Right Panel */
    sideHud.append(svgEl('rect', {
      x: 768, y: 304, width: 280, height: 76, rx: 10,
      fill: 'rgba(16, 185, 129, 0.09)', stroke: 'rgba(16, 185, 129, 0.32)'
    }));
    sideHud.append(svgEl('text', {
      x: 782, y: 326, fill: '#34D399', 'font-size': '12.5', 'font-weight': '700'
    }, ['新自动流程 vs 历史蓝杯方案']));
    sideHud.append(svgEl('text', {
      x: 782, y: 346, fill: '#CBD5E1', 'font-size': '11.2'
    }, ['· ArUco ID0 黑边5cm标定 + A*/矩形扫掠']));
    sideHud.append(svgEl('text', {
      x: 782, y: 365, fill: '#CBD5E1', 'font-size': '11.2'
    }, ['· 新contact近杯2cm/入界1cm，执行后场景失效']));
    svg.append(sideHud);

    /* Bottom Execution Pipeline Chain (spec.nodes) */
    const pipeY = 412;
    const pNodes = ['scale', 'plan', 'time', 'execute', 'view'];
    const nMap = Object.fromEntries(spec.nodes.map(n => [n.id, n]));
    pNodes.forEach((id, idx) => {
      const n = nMap[id];
      const px = 16 + idx * 214;
      if (idx > 0) {
        svg.append(drawEdgePath('s9', {
          source: pNodes[idx - 1], target: id,
          d: `M ${px - 22} ${pipeY + 58} L ${px - 2} ${pipeY + 58}`,
          tone: idx === 3 ? 'amber' : 'cyan', pulse: true
        }));
      }
      svg.append(drawNodeCard('s9', {
        id, x: px, y: pipeY, w: 192, h: 116,
        title: n.title, subtitle: n.subtitle, file: n.source?.file,
        tone: idx === 3 ? 'amber' : idx === 1 ? 'emerald' : 'cyan',
        step: Math.min(4, idx + 1)
      }));
    });

    wrap.append(svg);

    /* 60fps Choreographed Trajectory Replay Controller */
    let navRaf = 0;
    function stopNavAnim() {
      if (navRaf) {
        cancelAnimationFrame(navRaf);
        navRaf = 0;
      }
    }

    function setFinalPose() {
      carVehicle.setAttribute(
        'transform',
        `translate(${pStop[0].toFixed(1)}, ${pStop[1].toFixed(1)}) rotate(${rotDegFinal.toFixed(2)})`
      );
      activeRouteLine.setAttribute('x2', String(pStop[0]));
      activeRouteLine.setAttribute('y2', String(pStop[1]));
      ripple1.setAttribute('r', '13');
      ripple1.setAttribute('opacity', '0.8');
      ripple2.setAttribute('r', '22');
      ripple2.setAttribute('opacity', '0.45');
    }

    function replay() {
      stopNavAnim();
      if (prefersReducedMotion()) {
        setFinalPose();
        return;
      }
      const totalMs = 2500;
      const t0 = performance.now();

      function frame(now) {
        const elapsed = now - t0;
        const p = Math.min(1, elapsed / totalMs);

        if (p < 0.28) {
          /* Phase 1: In-place turn +10.3423 deg at start (0,0) */
          const tp = p / 0.28;
          const ease = 1 - Math.pow(1 - tp, 3);
          const curRot = rotDegFinal * ease;
          const curDeg = raw.turn_deg * ease;
          carVehicle.setAttribute('transform', `translate(${pStart[0]}, ${pStart[1]}) rotate(${curRot.toFixed(2)})`);
          activeRouteLine.setAttribute('x2', String(pStart[0] + 1));
          activeRouteLine.setAttribute('y2', String(pStart[1]));
          ripple1.setAttribute('opacity', '0');
          ripple2.setAttribute('opacity', '0');
          statusReadout.classList.add('is-active');
          statusReadout.textContent = `阶段 1/2 原地转向：θ = +${curDeg.toFixed(2)}° / +${raw.turn_deg.toFixed(4)}°`;
        } else if (p < 0.82) {
          /* Phase 2: Smooth forward translation 36.8129 cm to stop */
          const dp = (p - 0.28) / 0.54;
          const ease = dp < 0.5 ? 2 * dp * dp : 1 - Math.pow(-2 * dp + 2, 2) / 2;
          const cx = pStart[0] + (pStop[0] - pStart[0]) * ease;
          const cy = pStart[1] + (pStop[1] - pStart[1]) * ease;
          const curDist = raw.distance_cm * ease;
          carVehicle.setAttribute('transform', `translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${rotDegFinal.toFixed(2)})`);
          activeRouteLine.setAttribute('x2', cx.toFixed(1));
          activeRouteLine.setAttribute('y2', cy.toFixed(1));
          statusReadout.textContent = `阶段 2/2 标定直行：d = ${curDist.toFixed(2)} / ${raw.distance_cm.toFixed(4)} cm`;
        } else {
          /* Phase 3: Arrival Contact-Push Ripple */
          const rp = (p - 0.82) / 0.18;
          carVehicle.setAttribute('transform', `translate(${pStop[0].toFixed(1)}, ${pStop[1].toFixed(1)}) rotate(${rotDegFinal.toFixed(2)})`);
          activeRouteLine.setAttribute('x2', String(pStop[0]));
          activeRouteLine.setAttribute('y2', String(pStop[1]));
          ripple1.setAttribute('r', (8 + rp * 18).toFixed(1));
          ripple1.setAttribute('opacity', (1 - rp * 0.6).toFixed(2));
          ripple2.setAttribute('r', (14 + rp * 26).toFixed(1));
          ripple2.setAttribute('opacity', (0.8 - rp * 0.65).toFixed(2));
          statusReadout.textContent = `到达规划终点：+${raw.turn_deg.toFixed(4)}° · ${raw.distance_cm.toFixed(4)} cm (push 3cm)`;
        }

        if (p < 1) {
          navRaf = requestAnimationFrame(frame);
        } else {
          navRaf = 0;
          statusReadout.classList.remove('is-active');
          setFinalPose();
        }
      }
      navRaf = requestAnimationFrame(frame);
    }

    replayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      replay();
    });

    controllers.navDemo = { replay, stop: stopNavAnim };
  }

  /* --- Slide 10: Stratified Verification Matrix --- */
  function renderSlide10Verification(stageEl, spec) {
    if (!spec) return;
    const defaultHint = '严格区分构建清单、历史v12启动记录、模拟回归与待测实车边界';
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `STRATIFIED VERIFICATION // ${spec.title}`,
      defaultHint,
      [
        { tone: 'amber', text: `当前 motor_test.c SHA-256: ${spec.currentMotorSha256.slice(0, 16)}…（异于v12清单）` }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 1060 555' });
    svg.append(createDiagramDefs('s10'));

    const v12 = spec.manifests.v12;
    const layerMeta = [
      {
        tone: 'cyan', step: 1, badge: 'SOURCE_CONFIGURATION',
        extra: `${v12.program} bin:${v12.sha256.slice(0, 12)}… · src:${v12.source_sha256.slice(0, 12)}…`
      },
      {
        tone: 'emerald', step: 1, badge: 'HISTORICAL_BOOT',
        extra: '历史 v12 串口摘录：上电 STOPPED · 版本输出 · BearPi-Car AP 就绪'
      },
      {
        tone: 'emerald', step: 3, badge: 'SOFTWARE_TEST · 146 CASES + 4 NODE',
        extra: '17个Python模块146用例+4个Node脚本通过：覆盖旧scene门禁、未知栅格阻挡、矩形扫掠与松手回执'
      }
    ];

    spec.layers.forEach((layer, idx) => {
      const isMultiLineFiles = layer.files.length > 3;
      const ly = idx === 0 ? 12 : idx === 1 ? 140 : 268;
      const cardH = isMultiLineFiles ? 136 : 116;
      const m = layerMeta[idx];
      const pal = accentPalette(m.tone);
      const g = svgEl('g', { class: 'svg-node', 'data-node-id': layer.id, 'data-accent': m.tone, 'data-step-bind': String(m.step), 'data-info': `${layer.title}｜${layer.status}` });

      g.append(svgEl('rect', {
        class: 'node-card',
        x: 16, y: ly, width: 1028, height: cardH, rx: 14,
        fill: 'url(#s10-card-bg)', stroke: pal.soft, 'stroke-width': '1.4'
      }));
      g.append(svgEl('rect', { x: 17, y: ly + 14, width: 4, height: cardH - 28, rx: 2, fill: pal.stroke }));

      g.append(svgEl('text', {
        x: 38, y: ly + 32, fill: '#F8FAFC', 'font-size': '18', 'font-weight': '700'
      }, [`L${idx + 1} · ${layer.title}`]));
      g.append(svgEl('text', {
        x: 1024, y: ly + 32, 'text-anchor': 'end',
        fill: pal.text, 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5', 'font-weight': '700'
      }, [`${m.badge} // ${layer.status}`]));

      g.append(svgEl('text', {
        x: 38, y: ly + 60, fill: '#CBD5E1', 'font-size': '13.5'
      }, [m.extra]));

      if (isMultiLineFiles) {
        g.append(svgEl('text', {
          x: 38, y: ly + 90, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.2'
        }, [`证据文件：${layer.files.slice(0, 3).join(' · ')}`]));
        g.append(svgEl('text', {
          x: 106, y: ly + 114, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.2'
        }, [layer.files.slice(3).join(' · ')]));
      } else {
        g.append(svgEl('text', {
          x: 38, y: ly + 92, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '11.5'
        }, [`证据文件：${layer.files.join(' · ')}`]));
      }

      svg.append(g);
    });

    /* Layer 4: Pending Hardware Retest Gate (Amber) */
    const gate = svgEl('g', { 'data-step-bind': '4' });
    gate.append(svgEl('rect', {
      x: 16, y: 422, width: 1028, height: 120, rx: 14,
      fill: 'rgba(245, 158, 11, 0.10)', stroke: 'rgba(245, 158, 11, 0.42)', 'stroke-width': '1.6'
    }));
    gate.append(svgEl('text', {
      x: 38, y: 452, fill: '#FBBF24', 'font-family': 'JetBrains Mono, monospace', 'font-size': '13', 'font-weight': '700'
    }, ['PENDING HARDWARE ACCEPTANCE GATE · 尚待烧录与实车测量项']));

    spec.unsatisfied.forEach((u, idx) => {
      const ux = 38 + idx * 336;
      gate.append(svgEl('rect', {
        x: ux, y: 468, width: 316, height: 56, rx: 10,
        fill: 'rgba(8, 12, 20, 0.78)', stroke: 'rgba(245, 158, 11, 0.30)'
      }));
      gate.append(svgEl('text', {
        x: ux + 16, y: 501, fill: '#F8FAFC', 'font-size': '14', 'font-weight': '600'
      }, [`0${idx + 1} · ${u}`]));
    });
    svg.append(gate);

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* --- Slide 11: Closing Roadmap & Proposed Closed-Loop Feedback --- */
  function renderSlide11Roadmap(stageEl, spec) {
    if (!spec) return;
    const defaultHint = '实线代表当前可追溯实现，虚线代表下一阶段运动反馈规划';
    const { wrap, inspector } = buildStageShell(
      stageEl,
      `NEXT-STAGE ROADMAP // ${spec.title}`,
      defaultHint,
      [
        { tone: 'emerald', text: 'IMPLEMENTED：当前源码与软件验证就绪' },
        { tone: 'amber', text: 'PENDING / GAP：实车复测与并发专项' },
        { tone: 'cyan', text: 'PROPOSED（虚线）：闭环定位与动态避障规划' }
      ]
    );

    const svg = svgEl('svg', { class: 'diagram-svg', viewBox: '0 0 980 545' });
    svg.append(createDiagramDefs('s11'));

    /* Top 2x2 Milestone Cards from spec.items */
    const statusMap = {
      implemented: { tone: 'emerald', badge: 'IMPLEMENTED', dashed: false },
      pending_hardware: { tone: 'amber', badge: 'PENDING HW', dashed: false },
      known_gap: { tone: 'amber', badge: 'KNOWN GAP', dashed: false },
      proposed: { tone: 'cyan', badge: 'PROPOSED', dashed: true }
    };

    spec.items.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 20 + col * 478;
      const y = 16 + row * 144;
      const st = statusMap[item.status] || statusMap.proposed;
      svg.append(drawNodeCard('s11', {
        id: item.id, x, y, w: 462, h: 122,
        title: `0${idx + 1} · ${item.title}`,
        subtitle: item.subtitle,
        file: spec.sources[idx % spec.sources.length]?.file || '',
        tone: st.tone,
        step: idx + 1,
        badge: st.badge,
        dashed: st.dashed
      }));
    });

    /* Bottom Closed-Loop Evolution Diagram (Solid Open-Loop vs Dashed Proposed Feedback) */
    svg.append(svgEl('rect', {
      x: 20, y: 318, width: 940, height: 210, rx: 16,
      fill: 'rgba(9, 15, 28, 0.80)', stroke: 'rgba(148, 163, 184, 0.16)'
    }));
    svg.append(svgEl('text', {
      x: 40, y: 346, fill: '#67E8F9', 'font-family': 'JetBrains Mono, monospace', 'font-size': '12', 'font-weight': '700'
    }, ['ARCHITECTURE EVOLUTION · 当前标定开环任务链 (实线) vs 拟议运动反馈闭环 (虚线)']));

    const chain = [
      { id: 'c1', x: 42,  title: '多端/语音/场景', sub: '现有输入与3D目标', tone: 'emerald' },
      { id: 'c2', x: 372, title: '几何规划与时长', sub: 'A* / 扫掠 / t=d/v', tone: 'emerald' },
      { id: 'c3', x: 702, title: '差速轮控执行', sub: 'Hi3861 PWM + 看门狗', tone: 'amber' }
    ];
    chain.forEach((c, idx) => {
      if (idx > 0) {
        svg.append(drawEdgePath('s11', {
          source: chain[idx - 1].id, target: c.id,
          d: `M ${chain[idx - 1].x + 236} 404 L ${c.x} 404`,
          lx: chain[idx - 1].x + 283, ly: 356,
          label: idx === 1 ? '候选路线' : '标定时长',
          tone: 'emerald', pulse: true
        }));
      }
      svg.append(drawNodeCard('s11', {
        id: c.id, x: c.x, y: 368, w: 236, h: 72,
        title: c.title, subtitle: c.sub, file: '', tone: c.tone
      }));
    });

    /* Dashed Proposed Feedback Return Arc */
    svg.append(drawEdgePath('s11', {
      source: 'c3', target: 'c2',
      d: 'M 820 440 C 820 512, 490 512, 490 440',
      lx: 655, ly: 498,
      label: 'PROPOSED 拟议反馈：编码器 / 视觉定位实测位姿 / 动态障碍观测',
      tone: 'cyan', dashed: true, pulse: false, step: 4
    }));

    wrap.append(svg);
    wireInteractiveGraph(svg, inspector, defaultHint);
  }

  /* ==========================================================================
     5. Step Choreography Sync (Highlighting Current Card + Bound SVG Elements)
     ========================================================================== */
  function syncSlideSteps(slideEl, step) {
    if (!slideEl) return;
    const cards = Array.from(slideEl.querySelectorAll('.key-points > li[data-step]'));
    cards.forEach((li, idx) => {
      const sNum = idx + 1;
      li.classList.toggle('is-current-step', step > 0 && sNum === step);
    });

    /* Synchronize SVG step-bound nodes/edges:
       When step === 0 or step === total, keep full diagram bright for clarity;
       when stepping 1..N, spotlight the active step's SVG nodes! */
    const bound = Array.from(slideEl.querySelectorAll('.visual-stage [data-step-bind]'));
    bound.forEach(elNode => {
      const bindVal = Number(elNode.getAttribute('data-step-bind'));
      if (!bindVal) return;
      if (step === 0) {
        elNode.style.opacity = '0.92';
        elNode.classList.remove('is-highlighted');
      } else {
        const revealed = bindVal <= step;
        const active = bindVal === step;
        elNode.style.opacity = revealed ? '1' : '0.32';
        if (elNode.classList.contains('svg-node')) {
          elNode.classList.toggle('is-highlighted', active);
        }
      }
    });
  }

  /* ==========================================================================
     6. Interactive Progress Bar Scrubber (Hover Preview + Click Jump)
     ========================================================================== */
  function enhanceProgressBar(slides) {
    const progress = document.getElementById('progress');
    if (!progress || progress.dataset.enhanced) return;
    progress.dataset.enhanced = '1';

    const ticks = el('div', { className: 'progress-ticks', 'aria-hidden': 'true' },
      slides.map(() => el('i'))
    );
    progress.append(ticks);

    const tooltip = el('div', { className: 'progress-tooltip', hidden: 'hidden' });
    document.body.append(tooltip);

    function targetIndexFromEvent(e) {
      const rect = progress.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / Math.max(1, rect.width)));
      return Math.floor(ratio * slides.length) + 1;
    }

    progress.addEventListener('pointermove', (e) => {
      const idx = targetIndexFromEvent(e);
      const title = slides[idx - 1]?.querySelector('h1')?.textContent || '';
      tooltip.textContent = `${String(idx).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')} · ${title}`;
      const clampedX = Math.max(110, Math.min(window.innerWidth - 110, e.clientX));
      tooltip.style.left = `${clampedX}px`;
      tooltip.hidden = false;
    });

    progress.addEventListener('pointerleave', () => {
      tooltip.hidden = true;
    });

    progress.addEventListener('click', (e) => {
      const idx = targetIndexFromEvent(e);
      window.BearPiPresentation?.goTo(idx, { reset: true });
    });
  }

  /* ==========================================================================
     7. Lifecycle Orchestration (Activate / Deactivate per Slide)
     ========================================================================== */
  function deactivateSlide(slideIndex) {
    controllers.gsHero.get(slideIndex)?.stop();
    if (slideIndex === 9) controllers.navDemo?.stop();
    if (slideIndex === 5) stopMonitorClock();
    cancelAllCountUps();
  }

  function activateSlide(slideIndex, slideEl, step) {
    controllers.activeSlideIndex = slideIndex;
    if (!slideEl) return;

    /* Trigger subtle spatial enter transition */
    if (!prefersReducedMotion()) {
      slideEl.classList.remove('is-entering');
      void slideEl.offsetWidth;
      slideEl.classList.add('is-entering');
    }

    syncSlideSteps(slideEl, step);
    runCountUps(slideEl);

    /* Start active-only 60fps loops */
    controllers.gsHero.get(slideIndex)?.start();
    if (slideIndex === 5) startMonitorClock();
    if (slideIndex === 9) controllers.navDemo?.replay();
  }

  function init() {
    const slides = Array.from(document.querySelectorAll('#stage > .slide'));
    const specs = window.PRESENTATION_DIAGRAMS || {};
    if (!slides.length) return;

    enhanceHeadersAndCards(slides);
    enhanceProgressBar(slides);

    /* Mount 3DGS Hero Canvas on Cover (1) and Closing (11) */
    mount3DGSBackdrop(slides[0], 'hero');
    mount3DGSBackdrop(slides[10], 'closing');

    /* Hydrate all 11 Visual Stages upfront so Overview (G) & Print PDF are 100% populated */
    const renderers = {
      'capability-map': (st) => renderSlide1CapabilityMap(st, specs.capabilityMap),
      'evolution': (st) => renderSlide2Evolution(st, specs.evolution),
      'system-arch': (st) => renderSlide3SystemArch(st, specs.systemArch),
      'firmware-control': (st) => renderSlide4Firmware(st, specs.firmwareControl),
      'cockpit-demo': (st) => renderSlide5CockpitDemo(st, specs.interaction),
      'voice-state': (st) => renderSlide6VoiceState(st, specs.voiceState),
      'voice-pipeline': (st) => renderSlide7VoicePipeline(st, specs.voicePipeline),
      'reconstruction-pipeline': (st) => renderSlide8Reconstruction(st, specs.reconstructionPipeline),
      'navigation-demo': (st) => renderSlide9NavigationDemo(st, specs.navigationDemo),
      'verification-board': (st) => renderSlide10Verification(st, specs.verification),
      'roadmap': (st) => renderSlide11Roadmap(st, specs.roadmap)
    };

    slides.forEach(slide => {
      const stageEl = slide.querySelector('.visual-stage');
      const vid = stageEl?.dataset.visualId;
      if (stageEl && vid && renderers[vid]) {
        renderers[vid](stageEl);
      }
    });

    /* Bind engine.js lifecycle events */
    window.addEventListener('slideleave', ({ detail }) => {
      deactivateSlide(detail.index);
    });

    window.addEventListener('slidechange', ({ detail }) => {
      if (detail.previousIndex && detail.previousIndex !== detail.index) {
        deactivateSlide(detail.previousIndex);
      }
      activateSlide(detail.index, detail.slideEl, detail.step);
    });

    window.addEventListener('stepchange', ({ detail }) => {
      syncSlideSteps(detail.slideEl, detail.step);
      if (detail.step > 0 && detail.slideEl) {
        const revealedCard = detail.slideEl.querySelectorAll('.key-points > li[data-step]')[detail.step - 1];
        if (revealedCard) runCountUps(revealedCard);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        deactivateSlide(controllers.activeSlideIndex);
      } else {
        const st = window.BearPiPresentation?.getState();
        if (st) activateSlide(st.index, slides[st.index - 1], st.step);
      }
    });

    /* Activate initial slide if engine already booted */
    const initial = window.BearPiPresentation?.getState();
    if (initial) {
      activateSlide(initial.index, slides[initial.index - 1], initial.step);
    } else {
      window.addEventListener('presentationready', ({ detail }) => {
        activateSlide(detail.index, detail.slideEl, detail.step);
      }, { once: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
